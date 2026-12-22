import {
  COMPANY_CODE,
  EMPLOYEE_COLUMNS,
  REGION_NAME,
  SESSION_STORAGE_KEY,
  type BlockedAccessStatus,
} from "@/lib/constants";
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
  const prefixes = ["Lg", "Ag", "Kp", "Mp"];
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
  employee: Pick<Employee, "id" | "company_id" | "designation" | "access_status">
): Promise<{ ok: true } | { ok: false; status: number; message: string }> {
  if (typeof window === "undefined") {
    return { ok: true };
  }
  try {
    const res = await fetch("/api/auth/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: employee.id,
        company_id: employee.company_id,
        designation: employee.designation,
        access_status: employee.access_status,
      }),
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as { error?: string } | null;
      return {
        ok: false,
        status: res.status,
        message: body?.error || "Failed to create secure server session cookie.",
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
          : "Network error creating server session cookie.",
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
  const session: StoredSession = {
    emp_id: employee.id,
    mobile: employee.mobile,
    company_id: employee.company_id,
    logged_in_at: new Date().toISOString(),
  };
  window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
}

export function readSession(): StoredSession | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(SESSION_STORAGE_KEY);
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
}

export async function getLimagrainCompany(): Promise<Company> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("companies")
    .select("*")
    .eq("code", COMPANY_CODE)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to fetch company (${COMPANY_CODE}): ${error.message}`);
  }
  if (!data) {
    throw new Error(
      `Company with code '${COMPANY_CODE}' was not found in the companies table.`
    );
  }
  return data;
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
  const supabase = getSupabaseClient();
  const company = companyId
    ? ({ id: companyId, code: COMPANY_CODE } as Company)
    : await getLimagrainCompany();

  const { data, error } = await supabase
    .from("employees")
    .select(EMPLOYEE_COLUMNS)
    .eq("company_id", company.id)
    .eq("region_name", REGION_NAME)
    .order("name", { ascending: true });

  if (error) {
    throw new Error(`Failed to load MPSR employees: ${error.message}`);
  }

  if (!data || data.length === 0) {
    const { data: fallbackData, error: fallbackError } = await supabase
      .from("employees")
      .select(EMPLOYEE_COLUMNS)
      .eq("company_id", company.id)
      .order("name", { ascending: true });

    if (fallbackError) {
      throw new Error(`Failed to load employees: ${fallbackError.message}`);
    }

    return { company, employees: (fallbackData ?? []) as Employee[] };
  }

  return { company, employees: data as Employee[] };
}

export function sortDemoEmployees(employees: Employee[]): Employee[] {
  const score = (emp: Employee): number => {
    const name = emp.name.toLowerCase();
    const desig = emp.designation.toLowerCase();
    const status = normalizeAccessStatus(emp.access_status);

    if (desig.includes("zonal") || desig === "zh" || name.includes("zonal head")) {
      return 0;
    }
    if (name.includes("gyarsilal")) {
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
 * Primary login using Supabase RPC `login_with_mobile_password({ p_mobile, p_password })`.
 * Passwords are NEVER saved in localStorage.
 */
export async function loginWithMobilePassword(
  rawMobile: string,
  rawPassword: string
): Promise<LoginResult> {
  if (!isSupabaseConfigured()) {
    return { kind: "error", message: getSupabaseConfigHint() };
  }

  // Strictly clean to 10-digit Indian mobile (stripping spaces and +91) and trim password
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
    const supabase = getSupabaseClient();
    const company = await getLimagrainCompany();

    // Run expiry check before evaluating login access
    const rpcExpiry = await runExpireTemporaryEmployees();
    const rpcWarning = rpcExpiry.ok ? undefined : rpcExpiry.warning;

    // Call Supabase RPC with exact parameter names p_mobile and p_password
    const { data, error } = await supabase.rpc("login_with_mobile_password", {
      p_mobile: cleanMobile,
      p_password: cleanPassword,
    });

    if (error) {
      console.error("login_with_mobile_password RPC error:", error);
      return {
        kind: "error",
        message: error.message || "RPC error while signing in.",
      };
    }

    // Surface explicit RPC payload error message (e.g., "Invalid mobile number or password")
    const rpcDataError = extractRpcErrorMessage(data);
    if (rpcDataError) {
      return {
        kind: "error",
        message: rpcDataError,
      };
    }

    const employee = extractSingleEmployee(data);
    if (!employee) {
      console.error("Unexpected login_with_mobile_password payload:", data);
      return {
        kind: "error",
        message: "Invalid mobile number or password.",
      };
    }

    // Keep full employee row (fallback to RPC object if direct SELECT is RLS-restricted)
    let fullEmployee = employee;
    if (employee.id) {
      const { data: refreshed } = await supabase
        .from("employees")
        .select(EMPLOYEE_COLUMNS)
        .eq("id", employee.id)
        .maybeSingle();
      if (refreshed) {
        fullEmployee = refreshed as Employee;
      }
    }

    const evaluated = evaluateEmployeeAccess(fullEmployee, company, rpcWarning);
    if (evaluated.kind === "active") {
      const cookieRes = await createServerSessionCookie(evaluated.employee);
      if (!cookieRes.ok) {
        clearSession();
        return {
          kind: "error",
          message: cookieRes.message,
        };
      }
    }
    return evaluated;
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
    const company = await getLimagrainCompany();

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
    const company = await getLimagrainCompany();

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
 * Sets or resets an employee's password via Supabase RPC `set_employee_password`.
 * Passes `p_actor_id` for server-side audit & authorization enforcement.
 */
export async function setEmployeePassword(
  empId: string,
  newPassword: string,
  actorId?: string
): Promise<{ ok: true } | { ok: false; message: string }> {
  if (!isSupabaseConfigured()) {
    return { ok: false, message: getSupabaseConfigHint() };
  }

  if (!newPassword || newPassword.length < MIN_PASSWORD_LENGTH) {
    return {
      ok: false,
      message: `Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`,
    };
  }

  try {
    const supabase = getSupabaseClient();
    const { error } = await supabase.rpc("set_employee_password", {
      p_emp_id: empId,
      p_new_password: newPassword,
      ...(actorId ? { p_actor_id: actorId } : {}),
    });

    if (error) {
      return {
        ok: false,
        message: `Failed to update password: ${error.message}`,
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
    const supabase = getSupabaseClient();
    const company = await getLimagrainCompany();

    const { data, error } = await supabase.rpc("claim_employee_profile", {
      p_emp_id: payload.empId,
      p_activation_code: cleanCode,
      p_real_mobile: cleanMobile,
      p_new_password: cleanPassword,
    });

    if (error) {
      console.error("claim_employee_profile RPC error:", error);
      return {
        kind: "error",
        message: error.message || "Failed to activate profile.",
      };
    }

    const rpcErr = extractRpcErrorMessage(data);
    if (rpcErr) {
      return { kind: "error", message: rpcErr };
    }

    const employee = extractSingleEmployee(data);
    if (!employee) {
      console.error("Unexpected claim_employee_profile payload:", data);
      return {
        kind: "error",
        message: "Activation failed. Please verify the activation code and try again.",
      };
    }

    let fullEmployee = employee;
    if (employee.id) {
      const { data: refreshed } = await supabase
        .from("employees")
        .select(EMPLOYEE_COLUMNS)
        .eq("id", employee.id)
        .maybeSingle();
      if (refreshed) {
        fullEmployee = refreshed as Employee;
      }
    }

    const evaluated = evaluateEmployeeAccess(fullEmployee, company);
    if (evaluated.kind === "active") {
      const cookieRes = await createServerSessionCookie(evaluated.employee);
      if (!cookieRes.ok) {
        clearSession();
        return {
          kind: "error",
          message: cookieRes.message,
        };
      }
    }
    return evaluated;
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
