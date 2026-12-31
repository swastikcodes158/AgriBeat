import type { Employee } from "@/types/database";
import {
  BLOCKED_ACCESS_STATUSES,
  type BlockedAccessStatus,
} from "@/lib/constants";

/**
 * Full Regional / Zonal Head / Admin rights (view & edit entire region).
 */
export function isZonalHeadDesignation(designation: string | null | undefined): boolean {
  if (!designation) return false;
  const normalized = String(designation)
    .trim()
    .toLowerCase()
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ");
  return (
    normalized === "zh" ||
    normalized === "zm" ||
    normalized === "bh" ||
    normalized === "swbh" ||
    normalized === "admin" ||
    normalized === "super admin" ||
    normalized.includes("zonal") ||
    normalized.includes("business head") ||
    normalized.includes("regional head")
  );
}

/**
 * Roles allowed to open /admin: Zonal Head (full region) and TBM / SO_SA (downline-scoped).
 */
export function canAccessAdminDashboard(designation: string | null | undefined): boolean {
  if (isZonalHeadDesignation(designation)) return true;
  if (!designation) return false;
  const normalized = String(designation).trim().toUpperCase();
  return normalized === "TBM" || normalized === "SO_SA" || normalized.includes("TBM");
}

/**
 * Determines whether an employee should be routed to the Zonal Head /admin dashboard.
 * Adjust here if your seeded designation uses a different exact code.
 */
export function isAdminDesignation(designation: string | null | undefined): boolean {
  return isZonalHeadDesignation(designation);
}

/**
 * Route immediately on login / activation:
 * ONLY ZONAL_HEAD lands directly on /admin.
 * All other active designations (TBM, SO_SA, FS, FA) land on /field.
 */
export function getHomeRouteForEmployee(employee: Pick<Employee, "designation">): "/admin" | "/field" {
  return isZonalHeadDesignation(employee.designation) ? "/admin" : "/field";
}

export function normalizeAccessStatus(status: string | null | undefined): string {
  return String(status ?? "").trim().toLowerCase();
}

export function isBlockedAccessStatus(
  status: string | null | undefined
): status is BlockedAccessStatus {
  const normalized = normalizeAccessStatus(status);
  return (BLOCKED_ACCESS_STATUSES as readonly string[]).includes(normalized);
}

export function isActiveAccessStatus(status: string | null | undefined): boolean {
  return normalizeAccessStatus(status) === "active";
}

export function formatMobile(mobile: string): string {
  const digits = mobile.replace(/\D/g, "");
  if (digits.length === 10) {
    return `${digits.slice(0, 5)} ${digits.slice(5)}`;
  }
  return mobile;
}

export function normalizeMobileInput(value: string): string {
  // Strip spaces, dashes, and leading +91 / 91 country code when present
  const stripped = value.trim().replace(/^\+91[\s-]*/, "");
  let digits = stripped.replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) {
    digits = digits.slice(2);
  }
  if (digits.length > 10 && digits.startsWith("0")) {
    digits = digits.slice(1);
  }
  return digits.slice(0, 10);
}

export function isValidMobile(value: string): boolean {
  return /^\d{10}$/.test(value);
}

export function formatEmploymentType(value: string | null | undefined): string {
  if (!value) return "—";
  const lower = value.toLowerCase();
  if (lower.includes("temp")) return "1-Month Temporary";
  if (lower.includes("perm")) return "Permanent";
  return value;
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return "No expiry";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export function getStatusBadgeClasses(status: string | null | undefined): string {
  switch (normalizeAccessStatus(status)) {
    case "active":
      return "bg-emerald-100 text-emerald-800 border-emerald-200";
    case "pending":
      return "bg-amber-100 text-amber-800 border-amber-200";
    case "rejected":
      return "bg-rose-100 text-rose-800 border-rose-200";
    case "expired":
      return "bg-orange-100 text-orange-800 border-orange-200";
    case "blocked":
      return "bg-red-100 text-red-800 border-red-200";
    case "terminated":
      return "bg-rose-900 text-white border-rose-950";
    default:
      return "bg-slate-100 text-slate-700 border-slate-200";
  }
}

export function getDemoRoleHint(employee: Employee): string {
  const status = normalizeAccessStatus(employee.access_status);
  if (status === "pending") return "Pending Approval Gate";
  if (status === "rejected") return "Rejected Gate";
  if (status === "blocked") return "Blocked Gate";
  if (status === "expired") return "Expired Gate";
  if (status === "terminated") return "Terminated Gate";
  if (isAdminDesignation(employee.designation)) return "Admin → /admin";
  return "Field → /field";
}
