import { getDesignationRank } from "@/lib/adminConstants";
import type { CompanyPosition, Employee } from "@/types/database";

/**
 * Normalizes a position/designation string for leadership-tier comparisons.
 */
function normTitle(value: string | null | undefined): string {
  return String(value ?? "")
    .toLowerCase()
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Matches the top leadership slots allowed to operate the Team Hierarchy Editor
 * when no explicit custom position row is assigned yet:
 *   1. Business Head
 *   2. Regional Business Head
 *   3. Regional / Zonal Heads (and legacy ZONAL_HEAD / ZH / ZM / ADMIN aliases)
 */
export function isTopLeadershipTitle(title: string | null | undefined): boolean {
  const n = normTitle(title);
  if (!n) return false;
  if (
    n === "admin" ||
    n === "super admin" ||
    n === "superadmin" ||
    n === "zh" ||
    n === "zm" ||
    n === "bh" ||
    n === "swbh" ||
    n === "zonal head"
  ) {
    return true;
  }
  if (n.includes("business head")) return true;
  if (n.includes("regional head")) return true;
  if (n.includes("zonal head") || n.includes("zonal")) return true;
  return false;
}

/**
 * Identifies root/super-admin company accounts (not bound to a subtree under a manager).
 */
export function isCompanyRootTitle(title: string | null | undefined): boolean {
  const n = normTitle(title);
  if (!n) return false;
  if (
    n === "admin" ||
    n === "super admin" ||
    n === "superadmin" ||
    n === "bh" ||
    n === "business head" ||
    n === "national business head"
  ) {
    return true;
  }
  if (n === "zonal head" || n === "zh" || n === "zm") return true;
  return n.includes("business head") && !n.includes("south west") && !n.includes("south-west");
}

/**
 * Returns true if the employee is allowed to edit the Team Hierarchy,
 * reassign reporting lines, and create custom positions.
 */
export function canUserEditHierarchy(
  designation: string | null | undefined,
  position: CompanyPosition | null | undefined
): boolean {
  if (position?.can_edit_hierarchy === true) return true;
  if (isTopLeadershipTitle(position?.position_name)) return true;
  if (isTopLeadershipTitle(designation)) return true;
  return false;
}

/**
 * Returns true if the employee is a root company-wide admin not bound to a subtree.
 * Upper leaders who report to another manager (e.g., Regional Head -> Business Head)
 * stay strictly scoped to their own recursive downline tree.
 */
export function isCompanyRootAdminUser(
  employee: { designation?: string | null; manager_id?: string | null },
  position: CompanyPosition | null | undefined
): boolean {
  const hasManager =
    typeof employee.manager_id === "string" && employee.manager_id.trim().length > 0;
  if (hasManager) return false;

  const title = position?.position_name ?? employee.designation;
  if (isCompanyRootTitle(title)) return true;
  if (position && position.rank_level === 1 && position.can_edit_hierarchy) {
    return true;
  }
  return false;
}

/**
 * Computes an employee's display rank for ordering (lower number = HIGHER in org chart).
 */
export function getOrgSortRank(
  employee: Pick<Employee, "designation" | "position_id">,
  positionMap?: Map<string, CompanyPosition>
): number {
  if (employee.position_id && positionMap) {
    const pos = positionMap.get(employee.position_id);
    if (pos && Number.isFinite(pos.rank_level)) {
      return pos.rank_level;
    }
  }
  // Invert legacy 1..6 rank (6=top -> 1=top, 1=bottom -> 6=bottom)
  const legacyRank = getDesignationRank(employee.designation);
  return Math.max(1, 10 - legacyRank);
}

/**
 * Returns the employee's display role label (custom position name if assigned, else designation).
 */
export function getEmployeePositionLabel(
  employee: Pick<Employee, "designation" | "position_id">,
  positionMap?: Map<string, CompanyPosition>
): string {
  if (employee.position_id && positionMap) {
    const pos = positionMap.get(employee.position_id);
    if (pos?.position_name) return pos.position_name;
  }
  return employee.designation;
}

/**
 * Returns badge styling based on resolved custom rank or legacy designation.
 */
export function getPositionBadgeClasses(
  employee: Pick<Employee, "designation" | "position_id">,
  positionMap?: Map<string, CompanyPosition>
): string {
  const pos =
    employee.position_id && positionMap
      ? positionMap.get(employee.position_id)
      : undefined;

  if (pos) {
    if (pos.rank_level <= 1) return "bg-emerald-950 text-white border-emerald-950";
    if (pos.rank_level === 2) return "bg-emerald-800 text-white border-emerald-900";
    if (pos.rank_level === 3 || pos.can_edit_hierarchy) {
      return "bg-emerald-900 text-white border-emerald-950";
    }
    if (pos.rank_level === 4) return "bg-indigo-100 text-indigo-900 border-indigo-200";
    if (pos.rank_level === 5) return "bg-sky-100 text-sky-900 border-sky-200";
    if (pos.rank_level === 6) return "bg-teal-100 text-teal-900 border-teal-200";
    return "bg-slate-100 text-slate-800 border-slate-200";
  }

  const label = normTitle(employee.designation);
  if (label.includes("business head") && !label.includes("south")) {
    return "bg-emerald-950 text-white border-emerald-950";
  }
  if (label.includes("south west") || label.includes("swbh")) {
    return "bg-emerald-800 text-white border-emerald-900";
  }
  if (label.includes("regional head") || label.includes("zonal") || label === "zh") {
    return "bg-emerald-900 text-white border-emerald-950";
  }
  const legacyRank = getDesignationRank(employee.designation);
  if (legacyRank >= 6) return "bg-emerald-900 text-white border-emerald-950";
  if (legacyRank === 5) return "bg-indigo-100 text-indigo-900 border-indigo-200";
  if (legacyRank === 4) return "bg-sky-100 text-sky-900 border-sky-200";
  if (legacyRank === 3) return "bg-teal-100 text-teal-900 border-teal-200";
  if (legacyRank === 2) return "bg-emerald-100 text-emerald-900 border-emerald-200";
  return "bg-amber-100 text-amber-900 border-amber-200";
}
