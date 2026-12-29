import {
  COMPANY_CODE,
  DEMO_COMPANY_ID,
  EMPLOYEE_COLUMNS,
  FIELD_SESSION_STORAGE_KEY,
  REGION_NAME,
  SESSION_STORAGE_KEY,
  type BlockedAccessStatus,
} from "@/lib/constants";
import {
  getDeviceInfo,
  getOrCreateDeviceId,
  isSingleDeviceLockEnabled,
} from "@/lib/deviceLock";
import {
  getHomeRouteForEmployee,
  isActiveAccessStatus,
  isBlockedAccessStatus,
  isValidMobile,
  normalizeAccessStatus,
  normalizeMobileInput,
} from "@/lib/routing";
import {
  getSupabaseClient,
  getSupabaseConfigHint,
  isSupabaseConfigured,
} from "@/lib/supabase";
import { saveAuthSnapshot } from "@/lib/offlineCache";
import type { Company, Employee } from "@/types/database";

export const MIN_PASSWORD_LENGTH = 8;

export function isDemoModeEnabled(): boolean {
  return process.env.NEXT_PUBLIC_ENABLE_DEMO === "true";
}

/**
 * Generates an easy-to-type 8-character strong password (e.g., Lg@48291).
 */
export function generateEasyStrongPassword(): string {
  const prefixes = ["Ab", "Ag", "Kp", "Sd"];
  const symbols = ["@", "#", "$", "*"];
  const prefix = prefixes[Math.floor(Math.random() * prefixes.length)];
  const symbol = symbols[Math.floor(Math.random() * symbols.length)];
  const digits = String(Math.floor(10000 + Math.random() * 90000));
  return `${prefix}${symbol}${digits}`;
}

export interface StoredSession {
  emp_id: string;
  mobile: string;
  company_id: string;
  logged_in_at: string;
}

export type LoginResult =
  | {
      kind: "active";
      employee: Employee;
      company: Company;
      redirectTo: "/admin" | "/field";
      rpcWarning?: string;
    }
  | {
      kind: "gate";
      status: BlockedAccessStatus | "inactive";
      employee: Employee;
      company: Company;
      rpcWarning?: string;
    }
  | {
      kind: "device_locked";
      deviceInfo: string;
      message: string;
    }
  | {
      kind: "error";
      message: string;
    };

export interface RegisterPayload {
  name: string;
  mobile: string;
  designation: string;
  employment_type: string;
  password: string;
}

export type RegisterResult =
  | {
      kind: "pending";
      employee: Employee;
      company: Company;
    }
  | {
      kind: "error";
      message: string;
    };

function extractSingleEmployee(data: unknown): Employee | null {
  if (!data) return null;
  if (Array.isArray(data)) {
    const first = data[0];
    return extractSingleEmployee(first);
  }
  if (typeof data === "object") {
    const obj = data as Record<string, unknown>;
    if (obj.valid === false || obj.active === false) {
      return null;
    }
    // Handle RPC response shape: { employee: { ... } }
    if (obj.employee && typeof obj.employee === "object") {
      const emp = obj.employee as Record<string, unknown>;
      if ("id" in emp) {
        return obj.employee as Employee;
      }
    }
    // Fallback: direct employee row returned from RPC
    if ("id" in obj && "mobile" in obj) {
      return data as Employee;
    }
  }
  return null;
}

export async function createServerSessionCookie(
  _employee?: Pick<Employee, "id" | "company_id" | "designation" | "access_status">
): Promise<{ ok: true } | { ok: false; status: number; message: string }> {
  void _employee;
  if (typeof window === "undefined") {
    return { ok: true };
  }
  try {
    // Refreshes an already authenticated cookie; never sends an untrusted employee id
    const res = await fetch("/api/auth/session", {
      method: "POST",
      credentials: "same-origin",
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as { error?: string } | null;
      return {
        ok: false,
        status: res.status,
        message: body?.error || "Failed to refresh secure server session cookie.",
      };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      message:
        err instanceof Error
          ? err.message
          : "Network error refreshing server session cookie.",
    };
  }
}

export async function clearServerSessionCookie(): Promise<void> {
  if (typeof window === "undefined") return;
  try {
    await fetch("/api/auth/session", {
      method: "DELETE",
      credentials: "same-origin",
    });
  } catch {
    // Ignore offline errors when clearing cookie client-side
  }
}

/**
 * Verifies server-side that the current device UUID still holds the active_device_id lock
 * on `public.employees`. Returns `{ valid: true }` when offline to avoid locking out field staff mid-survey.
 */
export async function verifyActiveDeviceLock(): Promise<
  | { valid: true }
  | { valid: false; reason: string; activeDeviceInfo?: string | null }
> {
  if (typeof window === "undefined") return { valid: true };
  if (!isSingleDeviceLockEnabled()) return { valid: true };
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return { valid: true };
  }
  const deviceId = getOrCreateDeviceId();
  if (!deviceId) return { valid: true };

  try {
    const res = await fetch("/api/auth/device/verify", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ deviceId }),
    });
    if (res.status === 401 || res.status === 403) {
      return { valid: false, reason: "SESSION_REVOKED" };
    }
    if (!res.ok) {
      return { valid: true };
    }
    const payload = (await res.json().catch(() => null)) as {
      valid?: boolean;
      reason?: string;
      activeDeviceInfo?: string | null;
    } | null;

    if (payload?.valid === false) {
      return {
        valid: false,
        reason: payload.reason || "DEVICE_LOCK_RESET",
        activeDeviceInfo: payload.activeDeviceInfo ?? null,
      };
    }
    return { valid: true };
  } catch {
    // Network blip: keep working seamlessly until connectivity resumes
    return { valid: true };
  }
}

/**
 * Releases this device's lock on explicit logout BEFORE clearing localStorage & cookie.
 */
export async function releaseCurrentDeviceLock(): Promise<void> {
  if (typeof window === "undefined") return;
  if (!isSingleDeviceLockEnabled()) return;
  const deviceId = getOrCreateDeviceId();
  try {
    await fetch("/api/auth/device/release", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ deviceId }),
    });
  } catch {
    // Best-effort if offline during logout
  }
}

function extractRpcErrorMessage(data: unknown): string | null {
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  const obj = data as Record<string, unknown>;
  if (typeof obj.error === "string" && obj.error.trim().length > 0) {
    return obj.error.trim();
  }
  return null;
}

function evaluateEmployeeAccess(
  employee: Employee,
  company: Company,
  rpcWarning?: string
): LoginResult {
  if (isBlockedAccessStatus(employee.access_status)) {
    clearSession();
    return {
      kind: "gate",
      status: normalizeAccessStatus(employee.access_status) as BlockedAccessStatus,
      employee,
      company,
      rpcWarning,
    };
  }

  if (!isActiveAccessStatus(employee.access_status)) {
    clearSession();
    return {
      kind: "gate",
      status: "inactive",
      employee,
      company,
      rpcWarning,
    };
  }

  // Extra client-side safety check if access_expires_at is already past
  if (employee.access_expires_at) {
    const expiresAt = new Date(employee.access_expires_at);
    if (!Number.isNaN(expiresAt.getTime()) && expiresAt.getTime() < Date.now()) {
      clearSession();
      return {
        kind: "gate",
        status: "expired",
        employee: { ...employee, access_status: "expired" },
        company,
        rpcWarning,
      };
    }
  }

  saveSession(employee);
  saveAuthSnapshot(employee, company);

  return {
    kind: "active",
    employee,
    company,
    redirectTo: getHomeRouteForEmployee(employee),
    rpcWarning,
  };
}

export function saveSession(employee: Employee): void {
  if (typeof window === "undefined") return;
  const nowIso = new Date().toISOString();
  const session: StoredSession = {
    emp_id: employee.id,
    mobile: employee.mobile,
    company_id: employee.company_id,
    logged_in_at: nowIso,
  };
  window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
  // Persist full authenticated profile (never password) for instant Remember Device restore
  const fieldDeviceSession = {
    emp_id: employee.id,
    mobile: employee.mobile,
    company_id: employee.company_id,
    employee,
    saved_at: nowIso,
  };
  window.localStorage.setItem(
    FIELD_SESSION_STORAGE_KEY,
    JSON.stringify(fieldDeviceSession)
  );
}

export function readSession(): StoredSession | null {
  if (typeof window === "undefined") return null;
  try {
    const raw =
      window.localStorage.getItem(SESSION_STORAGE_KEY) ??
      window.localStorage.getItem(FIELD_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredSession>;
    if (!parsed.emp_id || !parsed.mobile || !parsed.company_id) return null;
    return parsed as StoredSession;
  } catch {
    return null;
  }
}

export function clearSession(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(SESSION_STORAGE_KEY);
  window.localStorage.removeItem(FIELD_SESSION_STORAGE_KEY);
}

export async function getActiveCompany(): Promise<Company> {
  const supabase = getSupabaseClient();
  // Prefer neutral demo tenant UUID, then code, then first available company row
  const byId = await supabase
    .from("companies")
    .select("*")
    .eq("id", DEMO_COMPANY_ID)
    .maybeSingle();
  if (byId.data) return byId.data;

  const byCode = await supabase
    .from("companies")
    .select("*")
    .eq("code", COMPANY_CODE)
    .maybeSingle();
  if (byCode.data) return byCode.data;

  const first = await supabase.from("companies").select("*").limit(1).maybeSingle();
  if (first.data) return first.data;

  if (byId.error || byCode.error || first.error) {
    throw new Error(
      `Failed to fetch company: ${
        first.error?.message || byCode.error?.message || byId.error?.message
      }`
    );
  }
  throw new Error(
    `No company tenant found in the companies table (expected '${DEMO_COMPANY_ID}').`
  );
}

/**
 * Calls the Supabase RPC `expire_temporary_employees()` before granting access.
 */
export async function runExpireTemporaryEmployees(): Promise<{
  ok: boolean;
  warning?: string;
}> {
  const supabase = getSupabaseClient();
  const { error } = await supabase.rpc("expire_temporary_employees");
  if (error) {
    return {
      ok: false,
      warning: `RPC expire_temporary_employees() failed: ${error.message}`,
    };
  }
  return { ok: true };
}

export async function fetchMpsrEmployees(companyId?: string): Promise<{
  company: Company;
  employees: Employee[];
}> {
  // 1) Try server API first when demo mode is enabled so service_role bypasses strict RLS cleanly
  if (typeof window !== "undefined" && isDemoModeEnabled()) {
    try {
      const res = await fetch("/api/auth/demo-users", {
        method: "GET",
        cache: "no-store",
      });
      if (res.ok) {
        const payload = (await res.json().catch(() => null)) as {
          company?: Company;
          employees?: Employee[];
        } | null;
        if (payload?.company && Array.isArray(payload.employees)) {
          return {
            company: payload.company,
            employees: payload.employees,
          };
        }
      }
    } catch {
      // fall through to direct client query below
    }
  }

  // 2) Direct Supabase client query scoped by company_id without over-filtering by region_name
  const supabase = getSupabaseClient();
  const company = companyId
    ? ({ id: companyId, code: COMPANY_CODE } as Company)
    : await getActiveCompany();

  const { data, error } = await supabase
    .from("employees")
    .select("*")
    .eq("company_id", company.id)
    .order("name", { ascending: true });

  if (error) {
    throw new Error(`Failed to load employees: ${error.message}`);
  }

  const rows = ((data ?? []) as unknown as Array<Record<string, unknown>>)
    .filter((row) => {
      const status = String(row.access_status ?? "").trim().toLowerCase();
      const terminatedAt = row.terminated_at;
      if (status === "terminated") return false;
      if (terminatedAt && String(terminatedAt).trim().length > 0) return false;
      return true;
    })
    .map((row) => row as unknown as Employee);

  return { company, employees: rows };
}

export function sortDemoEmployees(employees: Employee[]): Employee[] {
  const score = (emp: Employee): number => {
    const name = emp.name.toLowerCase();
    const desig = emp.designation.toLowerCase();
    const status = normalizeAccessStatus(emp.access_status);

    if (desig.includes("business head") || desig.includes("zonal") || desig === "zh" || name.includes("demo admin")) {
      return 0;
    }
    if (name.includes("demo tbm") || desig === "tbm") {
      return 1;
    }
    if (status === "pending" && emp.employment_type.toLowerCase().includes("temp")) {
      return 2;
    }
    if (status === "pending") {
      return 3;
    }
    if (status === "active") {
      return 4;
    }
    return 5;
  };

  return [...employees].sort((a, b) => {
    const diff = score(a) - score(b);
    if (diff !== 0) return diff;
    return a.name.localeCompare(b.name);
  });
}

/**
 * Primary login authenticated strictly server-side via POST /api/auth/login
 * (which calls Supabase RPC `login_with_mobile_password` and mints the signed HttpOnly cookie).
 * Passwords are NEVER saved in localStorage.
 */
export async function loginWithMobilePassword(
  rawMobile: string,
  rawPassword: string
): Promise<LoginResult> {
  if (!isSupabaseConfigured()) {
    return { kind: "error", message: getSupabaseConfigHint() };
  }

  const cleanMobile = normalizeMobileInput(rawMobile);
  const cleanPassword = rawPassword.trim();

  if (!isValidMobile(cleanMobile)) {
    return {
      kind: "error",
      message: "Please enter a valid 10-digit mobile number.",
    };
  }

  if (cleanPassword.length < MIN_PASSWORD_LENGTH) {
    return {
      kind: "error",
      message: `Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`,
    };
  }

  try {
    const deviceId = getOrCreateDeviceId();
    const deviceInfo = getDeviceInfo();

    const res = await fetch("/api/auth/login", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mobile: cleanMobile,
        password: cleanPassword,
        deviceId,
        deviceInfo,
      }),
    });

    const payload = (await res.json().catch(() => null)) as {
      employee?: Employee;
      company?: Company;
      rpcWarning?: string;
      error?: string;
      code?: string;
      deviceInfo?: string;
    } | null;

    if (
      res.status === 409 &&
      payload?.code === "ALREADY_LOGGED_IN_OTHER_DEVICE"
    ) {
      return {
        kind: "device_locked",
        deviceInfo: payload.deviceInfo || "Another Device",
        message:
          payload.error ||
          `This account is currently logged in on another phone (${payload.deviceInfo || "Another Device"}). To log in here, please log out from the previous device first (or contact your Admin to reset your device lock).`,
      };
    }

    if (!res.ok) {
      return {
        kind: "error",
        message: payload?.error || "Invalid mobile number or password.",
      };
    }

    if (!payload?.employee || !payload?.company) {
      return {
        kind: "error",
        message: "Unexpected login response from server.",
      };
    }

    return evaluateEmployeeAccess(
      payload.employee,
      payload.company,
      payload.rpcWarning
    );
  } catch (err) {
    console.error("Login exception:", err);
    return {
      kind: "error",
      message: err instanceof Error ? err.message : "Unexpected login error.",
    };
  }
}

/**
 * Re-verifies an already authenticated session stored in localStorage
 * live against Supabase RPC `verify_employee_session`.
 */
export async function verifyStoredSession(): Promise<LoginResult | { kind: "none" }> {
  const session = readSession();
  if (!session) return { kind: "none" };

  if (!isSupabaseConfigured()) {
    return { kind: "error", message: getSupabaseConfigHint() };
  }

  try {
    const supabase = getSupabaseClient();
    const company = await getActiveCompany();

    const rpcExpiry = await runExpireTemporaryEmployees();
    const rpcWarning = rpcExpiry.ok ? undefined : rpcExpiry.warning;

    const { data, error } = await supabase.rpc("verify_employee_session", {
      p_emp_id: session.emp_id,
    });

    if (error) {
      return {
        kind: "error",
        message: `Unable to verify session: ${error.message}`,
      };
    }

    const rpcErr = extractRpcErrorMessage(data);
    if (rpcErr) {
      clearSession();
      await clearServerSessionCookie();
      return { kind: "none" };
    }

    // Handle explicit `{ valid: false }` or `{ active: false }` payloads
    if (
      data &&
      typeof data === "object" &&
      !Array.isArray(data) &&
      ((data as Record<string, unknown>).valid === false ||
        (data as Record<string, unknown>).active === false)
    ) {
      clearSession();
      await clearServerSessionCookie();
      return { kind: "none" };
    }

    const verifiedEmp = extractSingleEmployee(data);
    if (!verifiedEmp) {
      clearSession();
      await clearServerSessionCookie();
      return { kind: "none" };
    }

    // Refresh full employee record if permitted by RLS, keeping verified status intact
    let fullEmployee = verifiedEmp;
    if (verifiedEmp.id) {
      const { data: refreshed } = await supabase
        .from("employees")
        .select(EMPLOYEE_COLUMNS)
        .eq("company_id", company.id)
        .eq("id", verifiedEmp.id)
        .maybeSingle();
      if (refreshed) {
        fullEmployee = {
          ...(refreshed as Employee),
          access_status: verifiedEmp.access_status ?? (refreshed as Employee).access_status,
        };
      }
    }

    return evaluateEmployeeAccess(fullEmployee, company, rpcWarning);
  } catch (err) {
    return {
      kind: "error",
      message: err instanceof Error ? err.message : "Session verification error.",
    };
  }
}

/**
 * Registers a new MPSR employee with a password via Supabase RPC `register_employee_with_password`.
 */
export async function registerEmployeeWithPassword(
  payload: RegisterPayload
): Promise<RegisterResult> {
  if (!isSupabaseConfigured()) {
    return { kind: "error", message: getSupabaseConfigHint() };
  }

  const name = payload.name.trim();
  const mobile = normalizeMobileInput(payload.mobile);
  const password = payload.password;

  if (name.length < 2) {
    return { kind: "error", message: "Please enter your full name." };
  }
  if (!isValidMobile(mobile)) {
    return {
      kind: "error",
      message: "Please enter a valid 10-digit mobile number.",
    };
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    return {
      kind: "error",
      message: `Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`,
    };
  }

  try {
    const supabase = getSupabaseClient();
    const company = await getActiveCompany();

    const { data, error } = await supabase.rpc(
      "register_employee_with_password",
      {
        p_company_id: company.id,
        p_name: name,
        p_mobile: mobile,
        p_designation: payload.designation,
        p_employment_type: payload.employment_type,
        p_region_name: REGION_NAME,
        p_password: password,
      }
    );

    if (error) {
      return {
        kind: "error",
        message: `Registration failed: ${error.message}`,
      };
    }

    let employee = extractSingleEmployee(data);
    if (!employee) {
      const { data: fetched } = await supabase
        .from("employees")
        .select(EMPLOYEE_COLUMNS)
        .eq("company_id", company.id)
        .eq("mobile", mobile)
        .maybeSingle();
      if (fetched) {
        employee = fetched as Employee;
      }
    }

    // Ensure brand-new self-registered hires are marked as is_claimed = true
    if (employee?.id && employee.id !== "pending") {
      await supabase
        .from("employees")
        .update({ is_claimed: true })
        .eq("id", employee.id);
    }

    if (!employee) {
      // Fallback display object if RPC succeeded without returning the row
      employee = {
        id: "pending",
        company_id: company.id,
        emp_code: null,
        name,
        mobile,
        designation: payload.designation,
        region_name: REGION_NAME,
        access_status: "pending",
        employment_type: payload.employment_type,
        access_expires_at: null,
        approved_by: null,
        total_points: 0,
      };
    }

    clearSession();

    return {
      kind: "pending",
      employee,
      company,
    };
  } catch (err) {
    return {
      kind: "error",
      message: err instanceof Error ? err.message : "Unexpected registration error.",
    };
  }
}

/**
 * Sets or resets an employee's password strictly through server-side POST /api/auth/password.
 * The server derives `p_actor_id` from the verified HttpOnly session cookie.
 */
export async function setEmployeePassword(
  empId: string,
  newPassword: string,
  _actorId?: string
): Promise<{ ok: true } | { ok: false; message: string }> {
  void _actorId;
  if (!newPassword || newPassword.length < MIN_PASSWORD_LENGTH) {
    return {
      ok: false,
      message: `Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`,
    };
  }

  try {
    const res = await fetch("/api/auth/password", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        empId,
        newPassword,
      }),
    });

    const payload = (await res.json().catch(() => null)) as {
      error?: string;
    } | null;

    if (!res.ok) {
      return {
        ok: false,
        message: payload?.error || "Failed to update password.",
      };
    }

    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : "Unexpected password error.",
    };
  }
}

export interface UnclaimedEmployeeOption {
  id: string;
  name: string;
  designation: string;
  emp_code?: string | null;
  territory_name?: string | null;
}

export async function fetchUnclaimedEmployees(
  region: string = REGION_NAME
): Promise<{ ok: true; employees: UnclaimedEmployeeOption[] } | { ok: false; message: string }> {
  if (!isSupabaseConfigured()) {
    return { ok: false, message: getSupabaseConfigHint() };
  }

  try {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.rpc("get_unclaimed_employees", {
      p_region: region,
    });

    if (error) {
      console.error("get_unclaimed_employees RPC error:", error);
      return { ok: false, message: error.message };
    }

    const rpcErr = extractRpcErrorMessage(data);
    if (rpcErr) {
      return { ok: false, message: rpcErr };
    }

    let list: unknown[] = [];
    if (Array.isArray(data)) {
      list = data;
    } else if (data && typeof data === "object") {
      const obj = data as Record<string, unknown>;
      if (Array.isArray(obj.employees)) {
        list = obj.employees;
      }
    }

    const normalized: UnclaimedEmployeeOption[] = list
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object" && "id" in item && "name" in item))
      .map((item) => ({
        id: String(item.id),
        name: String(item.name),
        designation: String(item.designation ?? "FA"),
        emp_code: typeof item.emp_code === "string" ? item.emp_code : null,
        territory_name:
          typeof item.territory_name === "string" ? item.territory_name : null,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));

    return { ok: true, employees: normalized };
  } catch (err) {
    console.error("fetchUnclaimedEmployees exception:", err);
    return {
      ok: false,
      message: err instanceof Error ? err.message : "Failed to load unclaimed staff list.",
    };
  }
}

export interface ClaimProfilePayload {
  empId: string;
  activationCode: string;
  realMobile: string;
  newPassword: string;
}

export async function claimEmployeeProfile(
  payload: ClaimProfilePayload
): Promise<LoginResult> {
  if (!isSupabaseConfigured()) {
    return { kind: "error", message: getSupabaseConfigHint() };
  }

  const cleanMobile = normalizeMobileInput(payload.realMobile);
  const cleanCode = payload.activationCode.trim();
  const cleanPassword = payload.newPassword.trim();

  if (!payload.empId) {
    return { kind: "error", message: "Please select your name from the list." };
  }
  if (!cleanCode) {
    return { kind: "error", message: "Please enter the Zone Activation Code." };
  }
  if (!/^[6-9]\d{9}$/.test(cleanMobile)) {
    return {
      kind: "error",
      message: "Enter a valid 10-digit mobile number starting with 6, 7, 8, or 9.",
    };
  }
  if (cleanPassword.length < MIN_PASSWORD_LENGTH) {
    return {
      kind: "error",
      message: `Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`,
    };
  }

  try {
    const deviceId = getOrCreateDeviceId();
    const deviceInfo = getDeviceInfo();

    const res = await fetch("/api/auth/claim", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        empId: payload.empId,
        activationCode: cleanCode,
        realMobile: cleanMobile,
        newPassword: cleanPassword,
        deviceId,
        deviceInfo,
      }),
    });

    const data = (await res.json().catch(() => null)) as {
      employee?: Employee;
      company?: Company;
      error?: string;
    } | null;

    if (!res.ok) {
      return {
        kind: "error",
        message: data?.error || "Failed to activate profile.",
      };
    }

    if (!data?.employee || !data?.company) {
      return {
        kind: "error",
        message:
          "Activation failed. Please verify the activation code and try again.",
      };
    }

    return evaluateEmployeeAccess(data.employee, data.company);
  } catch (err) {
    console.error("claimEmployeeProfile exception:", err);
    return {
      kind: "error",
      message: err instanceof Error ? err.message : "Unexpected activation error.",
    };
  }
}

export interface TableCounts {
  employees?: number;
  pendingEmployees?: number;
  villages?: number;
  farmers?: number;
  retailers?: number;
  formFields?: number;
  activities?: number;
}

export async function fetchConnectionSummary(
  companyId: string,
  assignedEmpId?: string
): Promise<TableCounts> {
  const supabase = getSupabaseClient();

  const [
    empRes,
    pendingRes,
    villagesRes,
    farmersRes,
    retailersRes,
    fieldsRes,
    activitiesRes,
  ] = await Promise.all([
    supabase
      .from("employees")
      .select("id", { count: "exact", head: true })
      .eq("company_id", companyId)
      .eq("region_name", REGION_NAME),
    supabase
      .from("employees")
      .select("id", { count: "exact", head: true })
      .eq("company_id", companyId)
      .eq("region_name", REGION_NAME)
      .eq("access_status", "pending"),
    assignedEmpId
      ? supabase
          .from("villages_beat")
          .select("id", { count: "exact", head: true })
          .eq("company_id", companyId)
          .eq("assigned_emp_id", assignedEmpId)
      : supabase
          .from("villages_beat")
          .select("id", { count: "exact", head: true })
          .eq("company_id", companyId)
          .eq("region_name", REGION_NAME),
    supabase
      .from("farmers")
      .select("id", { count: "exact", head: true })
      .eq("company_id", companyId),
    supabase
      .from("retailers")
      .select("id", { count: "exact", head: true })
      .eq("company_id", companyId),
    supabase
      .from("form_fields")
      .select("id", { count: "exact", head: true })
      .eq("company_id", companyId)
      .eq("is_active", true),
    assignedEmpId
      ? supabase
          .from("activities")
          .select("id", { count: "exact", head: true })
          .eq("company_id", companyId)
          .eq("emp_id", assignedEmpId)
      : supabase
          .from("activities")
          .select("id", { count: "exact", head: true })
          .eq("company_id", companyId),
  ]);

  return {
    employees: empRes.error ? undefined : (empRes.count ?? 0),
    pendingEmployees: pendingRes.error ? undefined : (pendingRes.count ?? 0),
    villages: villagesRes.error ? undefined : (villagesRes.count ?? 0),
    farmers: farmersRes.error ? undefined : (farmersRes.count ?? 0),
    retailers: retailersRes.error ? undefined : (retailersRes.count ?? 0),
    formFields: fieldsRes.error ? undefined : (fieldsRes.count ?? 0),
    activities: activitiesRes.error ? undefined : (activitiesRes.count ?? 0),
  };
}
