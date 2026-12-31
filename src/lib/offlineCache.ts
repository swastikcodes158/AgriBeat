import type {
  Company,
  Employee,
  Farmer,
  FormField,
  Retailer,
  VillageBeat,
} from "@/types/database";

const CACHE_KEY_PREFIX = "agribeat_offline_dir_v1";
const AUTH_SNAPSHOT_KEY = "agribeat_auth_snapshot_v1";

export interface CachedDirectory {
  companyId: string;
  empId: string;
  updatedAt: string;
  assignedVillages: VillageBeat[];
  allRegionalVillages: VillageBeat[];
  farmers: Farmer[];
  retailers: Retailer[];
  formFieldsByActivity: Record<string, FormField[]>;
}

export interface CachedAuthSnapshot {
  employee: Employee;
  company: Company;
  savedAt: string;
}

function getCacheKey(companyId: string, empId: string): string {
  return `${CACHE_KEY_PREFIX}:${companyId}:${empId}`;
}

export function saveAuthSnapshot(employee: Employee, company: Company): void {
  if (typeof window === "undefined") return;
  try {
    const payload: CachedAuthSnapshot = {
      employee,
      company,
      savedAt: new Date().toISOString(),
    };
    window.localStorage.setItem(AUTH_SNAPSHOT_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota issues
  }
}

export function loadAuthSnapshot(empId?: string): CachedAuthSnapshot | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(AUTH_SNAPSHOT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedAuthSnapshot;
    if (!parsed?.employee?.id || !parsed?.company?.id) return null;
    if (empId && parsed.employee.id !== empId) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function clearAuthSnapshot(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(AUTH_SNAPSHOT_KEY);
  } catch {
    // ignore
  }
}

export function saveCachedDirectory(data: CachedDirectory): {
  ok: boolean;
  truncated?: boolean;
} {
  if (typeof window === "undefined") return { ok: false };
  const key = getCacheKey(data.companyId, data.empId);

  try {
    window.localStorage.setItem(key, JSON.stringify(data));
    return { ok: true };
  } catch {
    // Budget Android fallback if localStorage quota is tight:
    // keep villages, form fields, and most recent trimmed farmer/retailer directory
    try {
      const trimmed: CachedDirectory = {
        ...data,
        farmers: data.farmers.slice(0, 1500),
        retailers: data.retailers.slice(0, 500),
      };
      window.localStorage.setItem(key, JSON.stringify(trimmed));
      return { ok: true, truncated: true };
    } catch {
      return { ok: false };
    }
  }
}

export function loadCachedDirectory(
  companyId: string,
  empId: string
): CachedDirectory | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(getCacheKey(companyId, empId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedDirectory>;
    if (!parsed.companyId || !parsed.empId) return null;
    return {
      companyId: parsed.companyId,
      empId: parsed.empId,
      updatedAt: parsed.updatedAt ?? "",
      assignedVillages: parsed.assignedVillages ?? [],
      allRegionalVillages: parsed.allRegionalVillages ?? [],
      farmers: parsed.farmers ?? [],
      retailers: parsed.retailers ?? [],
      formFieldsByActivity: parsed.formFieldsByActivity ?? {},
    };
  } catch {
    return null;
  }
}

export function lookupCachedFarmer(
  companyId: string,
  empId: string,
  mobile: string
): Farmer | null {
  const dir = loadCachedDirectory(companyId, empId);
  if (!dir) return null;
  return dir.farmers.find((f) => f.mobile === mobile) ?? null;
}

export function lookupCachedRetailer(
  companyId: string,
  empId: string,
  mobile: string
): Retailer | null {
  const dir = loadCachedDirectory(companyId, empId);
  if (!dir) return null;
  return dir.retailers.find((r) => r.mobile === mobile) ?? null;
}

export function upsertCachedFarmer(
  companyId: string,
  empId: string,
  farmer: Farmer
): void {
  const dir = loadCachedDirectory(companyId, empId);
  if (!dir) return;
  const idx = dir.farmers.findIndex((f) => f.mobile === farmer.mobile);
  const nextFarmers = [...dir.farmers];
  if (idx >= 0) {
    nextFarmers[idx] = farmer;
  } else {
    nextFarmers.unshift(farmer);
  }
  saveCachedDirectory({
    ...dir,
    farmers: nextFarmers,
    updatedAt: new Date().toISOString(),
  });
}

export function upsertCachedRetailer(
  companyId: string,
  empId: string,
  retailer: Retailer
): void {
  const dir = loadCachedDirectory(companyId, empId);
  if (!dir) return;
  const idx = dir.retailers.findIndex((r) => r.mobile === retailer.mobile);
  const nextRetailers = [...dir.retailers];
  if (idx >= 0) {
    nextRetailers[idx] = retailer;
  } else {
    nextRetailers.unshift(retailer);
  }
  saveCachedDirectory({
    ...dir,
    retailers: nextRetailers,
    updatedAt: new Date().toISOString(),
  });
}

export function isLikelyNetworkError(err: unknown): boolean {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return true;
  }
  const message =
    err instanceof Error
      ? err.message.toLowerCase()
      : String(err ?? "").toLowerCase();
  return (
    message.includes("failed to fetch") ||
    message.includes("networkerror") ||
    message.includes("network request failed") ||
    message.includes("fetch failed") ||
    message.includes("load failed") ||
    message.includes("timeout") ||
    message.includes("err_internet") ||
    message.includes("offline")
  );
}
