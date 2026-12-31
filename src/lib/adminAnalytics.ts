import {
  HIGH_VOLUME_DEALER_PLANS,
  RETAILER_PLAN_TIERS,
  TRACKED_LG_HYBRIDS,
  type DateFilter,
} from "@/lib/adminConstants";
import { getOrgSortRank, isTopLeadershipTitle } from "@/lib/hierarchyPermissions";
import { normalizeAccessStatus } from "@/lib/routing";
import { normalizeVillageMatchKey } from "@/lib/rowNormalizers";
import type {
  Activity,
  CompanyPosition,
  Employee,
  Farmer,
  Json,
  Retailer,
  VillageBeat,
} from "@/types/database";

// ---------- Hierarchy Graph Helpers ----------

/**
 * Returns a Set containing `rootEmpId` plus all direct & indirect subordinates.
 * Guards against malformed cycles using a visited set.
 */
export function getDownlineIds(
  rootEmpId: string,
  employees: Employee[]
): Set<string> {
  const childrenMap = new Map<string, string[]>();
  for (const emp of employees) {
    if (!emp.manager_id) continue;
    const list = childrenMap.get(emp.manager_id) ?? [];
    list.push(emp.id);
    childrenMap.set(emp.manager_id, list);
  }

  const visited = new Set<string>([rootEmpId]);
  const queue = [rootEmpId];
  while (queue.length > 0) {
    const current = queue.shift()!;
    const kids = childrenMap.get(current) ?? [];
    for (const childId of kids) {
      if (!visited.has(childId)) {
        visited.add(childId);
        queue.push(childId);
      }
    }
  }
  return visited;
}

/**
 * Alias matching the requested naming for strict recursive hierarchy scoping.
 */
export const getDownlineEmployeeIds = getDownlineIds;

/**
 * Returns valid reporting managers for an employee:
 * - Excludes self and all descendants (prevents circular reporting loops)
 * - Prioritizes higher-ranking designations in the region
 */
export function getValidManagersForEmployee(
  target: Employee,
  employees: Employee[],
  positionMap?: Map<string, CompanyPosition>
): Employee[] {
  const blockedIds = getDownlineIds(target.id, employees);
  const targetSortRank = getOrgSortRank(target, positionMap);

  return employees
    .filter((emp) => !blockedIds.has(emp.id))
    .filter((emp) => {
      const status = normalizeAccessStatus(emp.access_status);
      return status !== "blocked" && status !== "expired" && status !== "terminated";
    })
    .sort((a, b) => {
      const rankA = getOrgSortRank(a, positionMap);
      const rankB = getOrgSortRank(b, positionMap);
      const aAbove = rankA <= targetSortRank ? 0 : 1;
      const bAbove = rankB <= targetSortRank ? 0 : 1;
      if (aAbove !== bAbove) return aAbove - bAbove;
      if (rankA !== rankB) return rankA - rankB;
      return a.name.localeCompare(b.name);
    });
}

export interface OrgTreeNode {
  employee: Employee;
  children: OrgTreeNode[];
  directReportsCount: number;
  downlineStaffCount: number;
  assignedVillagesCount: number;
  downlineVillagesCount: number;
  individualActivitiesCount: number;
  downlineActivitiesCount: number;
  individualPoints: number;
  rolledUpTeamPoints: number;
}

export function buildOrgTree(
  scopedEmployees: Employee[],
  villages: VillageBeat[],
  activities: Activity[] = [],
  positionMap?: Map<string, CompanyPosition>
): {
  roots: OrgTreeNode[];
  unassigned: Employee[];
} {
  const empMap = new Map<string, Employee>();
  const childrenMap = new Map<string, Employee[]>();
  const villageCounts = new Map<string, number>();
  const activityCounts = new Map<string, number>();

  for (const emp of scopedEmployees) {
    empMap.set(emp.id, emp);
  }
  for (const v of villages) {
    if (!v.assigned_emp_id) continue;
    villageCounts.set(
      v.assigned_emp_id,
      (villageCounts.get(v.assigned_emp_id) ?? 0) + 1
    );
  }
  for (const a of activities) {
    if (!a.emp_id) continue;
    activityCounts.set(a.emp_id, (activityCounts.get(a.emp_id) ?? 0) + 1);
  }

  const roots: Employee[] = [];
  const unassigned: Employee[] = [];

  for (const emp of scopedEmployees) {
    const hasManagerInScope = emp.manager_id && empMap.has(emp.manager_id);
    if (hasManagerInScope && emp.manager_id !== emp.id) {
      const list = childrenMap.get(emp.manager_id!) ?? [];
      list.push(emp);
      childrenMap.set(emp.manager_id!, list);
    } else {
      roots.push(emp);
      const posName = emp.position_id ? positionMap?.get(emp.position_id)?.position_name : null;
      const isTopRoot = isTopLeadershipTitle(posName || emp.designation);
      if (!emp.manager_id && !isTopRoot) {
        unassigned.push(emp);
      }
    }
  }

  const sortEmployees = (list: Employee[]) =>
    [...list].sort((a, b) => {
      const rankDiff =
        getOrgSortRank(a, positionMap) - getOrgSortRank(b, positionMap);
      if (rankDiff !== 0) return rankDiff;
      return a.name.localeCompare(b.name);
    });

  const buildNode = (emp: Employee, seen: Set<string>): OrgTreeNode => {
    const nextSeen = new Set(seen);
    nextSeen.add(emp.id);

    const rawKids = sortEmployees(childrenMap.get(emp.id) ?? []);
    const children = rawKids
      .filter((kid) => !nextSeen.has(kid.id))
      .map((kid) => buildNode(kid, nextSeen));

    const individualPoints = Number(emp.total_points ?? 0);
    const assignedVillagesCount = villageCounts.get(emp.id) ?? 0;
    const individualActivitiesCount = activityCounts.get(emp.id) ?? 0;

    const childTeamPoints = children.reduce(
      (sum, c) => sum + c.rolledUpTeamPoints,
      0
    );
    const downlineStaffCount = children.reduce(
      (sum, c) => sum + 1 + c.downlineStaffCount,
      0
    );
    const downlineVillagesCount =
      assignedVillagesCount +
      children.reduce((sum, c) => sum + c.downlineVillagesCount, 0);
    const downlineActivitiesCount =
      individualActivitiesCount +
      children.reduce((sum, c) => sum + c.downlineActivitiesCount, 0);

    return {
      employee: emp,
      children,
      directReportsCount: children.length,
      downlineStaffCount,
      assignedVillagesCount,
      downlineVillagesCount,
      individualActivitiesCount,
      downlineActivitiesCount,
      individualPoints,
      rolledUpTeamPoints: individualPoints + childTeamPoints,
    };
  };

  return {
    roots: sortEmployees(roots).map((r) => buildNode(r, new Set())),
    unassigned: sortEmployees(unassigned),
  };
}

// ---------- Date & District Filtering ----------

function toIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function resolveDateBounds(filter: DateFilter): {
  from: string;
  to: string;
} {
  if (filter.preset === "all") return { from: "", to: "" };
  const today = new Date();
  const todayIso = toIsoDate(today);

  if (filter.preset === "today") {
    return { from: todayIso, to: todayIso };
  }
  if (filter.preset === "7d") {
    const start = new Date(today);
    start.setDate(today.getDate() - 6);
    return { from: toIsoDate(start), to: todayIso };
  }
  if (filter.preset === "30d") {
    const start = new Date(today);
    start.setDate(today.getDate() - 29);
    return { from: toIsoDate(start), to: todayIso };
  }
  return { from: filter.from, to: filter.to };
}

export function isDateInRange(
  activityDate: string | null | undefined,
  bounds: { from: string; to: string }
): boolean {
  if (!bounds.from && !bounds.to) return true;
  if (!activityDate) return false;
  const normalized = String(activityDate).slice(0, 10);
  if (bounds.from && normalized < bounds.from) return false;
  if (bounds.to && normalized > bounds.to) return false;
  return true;
}

// ---------- Executive Analytics Computation ----------

export interface ExecutiveKpis {
  totalSurveys: number;
  appActivitiesCount: number;
  historicalVisitsCount: number;
  farmerVisits: number;
  retailerVisits: number;
  demoVisits: number;
  groupMeetings: number;
  hqVisits: number;

  totalAcres: number;
  lgUserAcres: number;
  lgAcreSharePct: number;
  lgUsersCount: number;
  lgNonUsersCount: number;

  kh26Pkts: number;
  kh27PlannedPkts: number;
  yoyGrowthPct: number | null;

  farmersSurveyedCount: number;
  zeroToBuyerConverts: number;

  retailersCoveredCount: number;
  highVolumeDealersCount: number;
  totalRetailerPotentialKg: number;

  gpsVerifiedCount: number;
  gpsVerifiedPct: number;
  totalBeatVillages: number;
  visitedVillagesCount: number;
  pendingVillagesCount: number;
  beatCoveragePct: number;
}

export interface DistrictPerformanceRow {
  district: string;
  activeStaff: number;
  totalVillages: number;
  villagesCovered: number;
  farmersSurveyed: number;
  totalAcres: number;
  kh26Pkts: number;
  kh27PlannedPkts: number;
  growthPct: number | null;
  gpsVerifiedPct: number;
  surveysCount: number;
}

export interface CountBarItem {
  label: string;
  count: number;
  pct: number;
}

export interface FieldAuditRow {
  empId: string;
  name: string;
  designation: string;
  totalEntries: number;
  gpsVerified: number;
  locationFlagged: number;
  gpsVerifiedPct: number;
  lateNightBatch: number;
}

export interface ComputedAdminAnalytics {
  kpis: ExecutiveKpis;
  districtRows: DistrictPerformanceRow[];
  hybridBreakdown: CountBarItem[];
  competitorBreakdown: CountBarItem[];
  retailerPlanBreakdown: CountBarItem[];
  auditRows: FieldAuditRow[];
  lateNightTotal: number;
}

function toRecord(json: Json | null | undefined): Record<string, Json | undefined> {
  if (json && typeof json === "object" && !Array.isArray(json)) {
    return json as Record<string, Json | undefined>;
  }
  return {};
}

function normalizeHybridLabel(raw: string): string {
  const upper = raw.trim().toUpperCase().replace(/\s+/g, " ");
  for (const known of TRACKED_LG_HYBRIDS) {
    if (upper === known.toUpperCase() || upper.includes(known.replace(/\s+/g, ""))) {
      return known;
    }
    if (upper.includes(known.toUpperCase())) {
      return known;
    }
  }
  return raw.trim();
}

function extractCompetitorsFromJson(
  customJson: Json | null | undefined
): string[] {
  const obj = toRecord(customJson);
  const found: string[] = [];
  for (const [key, val] of Object.entries(obj)) {
    if (!val) continue;
    const k = key.toLowerCase();
    const isCompKey =
      k.includes("competitor") ||
      k.includes("comp_") ||
      k.includes("brand") ||
      k.includes("other_hybrid") ||
      k.includes("prev_hybrid") ||
      k.includes("current_seed");
    if (!isCompKey) continue;

    if (typeof val === "string") {
      const cleaned = val.trim();
      if (cleaned && !/^none|na|n\/a|-|nil$/i.test(cleaned)) {
        found.push(cleaned);
      }
    } else if (Array.isArray(val)) {
      for (const item of val) {
        if (typeof item === "string" && item.trim()) {
          found.push(item.trim());
        }
      }
    }
  }
  return found;
}

function isLateNightIst(createdAt: string | null | undefined): boolean {
  if (!createdAt) return false;
  const date = new Date(createdAt);
  if (Number.isNaN(date.getTime())) return false;
  // Convert to IST (UTC +5:30)
  const utcMinutes = date.getUTCHours() * 60 + date.getUTCMinutes();
  const istMinutes = (utcMinutes + 330) % 1440;
  const istHour = Math.floor(istMinutes / 60);
  // Late night batch window: 20:00 (8 PM) through 05:59 (6 AM)
  return istHour >= 20 || istHour < 6;
}

export function computeAdminAnalytics(params: {
  scopedEmployees: Employee[];
  villages: VillageBeat[];
  farmers: Farmer[];
  retailers: Retailer[];
  activities: Activity[];
  selectedDistrict: string; // "ALL" or exact district name
  dateFilter: DateFilter;
}): ComputedAdminAnalytics {
  const {
    scopedEmployees,
    villages,
    farmers,
    retailers,
    activities,
    selectedDistrict,
    dateFilter,
  } = params;

  const scopedEmpIds = new Set(scopedEmployees.map((e) => e.id));
  const empById = new Map(scopedEmployees.map((e) => [e.id, e]));
  const villageById = new Map(villages.map((v) => [v.id, v]));
  const districtFilterLower =
    selectedDistrict === "ALL" ? "" : selectedDistrict.trim().toLowerCase();

  const matchesDistrict = (villageId: string | null | undefined): boolean => {
    if (!districtFilterLower) return true;
    if (!villageId) return false;
    const v = villageById.get(villageId);
    return (v?.district ?? "").trim().toLowerCase() === districtFilterLower;
  };

  const normStr = (v: string | null | undefined) => normalizeVillageMatchKey(v);
  const normMob = (v: string | null | undefined) => {
    const d = String(v ?? "").replace(/\D/g, "");
    return d.length >= 10 ? d.slice(-10) : d;
  };

  const villageByName = new Map<string, VillageBeat>();

  for (const v of villages) {
    const vNameKey = normStr(v.village_name);
    if (vNameKey && !villageByName.has(vNameKey)) {
      villageByName.set(vNameKey, v);
    }
  }

  const resolveFarmerVillage = (f: Farmer): VillageBeat | undefined => {
    if (f.village_id && villageById.has(f.village_id)) {
      return villageById.get(f.village_id);
    }
    if (f.village_name) {
      return villageByName.get(normStr(f.village_name));
    }
    return undefined;
  };

  const resolveRetailerVillage = (r: Retailer): VillageBeat | undefined => {
    if (r.village_id && villageById.has(r.village_id)) {
      return villageById.get(r.village_id);
    }
    if (r.place) {
      return villageByName.get(normStr(r.place));
    }
    return undefined;
  };

  const resolveFarmerDistrict = (f: Farmer): string =>
    resolveFarmerVillage(f)?.district || f.district?.trim() || "Unspecified";

  const resolveRetailerDistrict = (r: Retailer): string =>
    resolveRetailerVillage(r)?.district || r.district?.trim() || "Unspecified";

  const filteredVillages = villages.filter((v) => {
    const inDistrict =
      !districtFilterLower || normStr(v.district) === districtFilterLower;
    if (!inDistrict) return false;
    return true;
  });

  // Filtered activities by downline, district, and date range
  const bounds = resolveDateBounds(dateFilter);
  const filteredActivities = activities.filter((act) => {
    if (!scopedEmpIds.has(act.emp_id)) return false;
    if (!matchesDistrict(act.village_id)) return false;
    if (!isDateInRange(act.activity_date, bounds)) return false;
    return true;
  });

  const farmerIdsFromActivities = new Set<string>();
  const retailerIdsFromActivities = new Set<string>();
  for (const act of filteredActivities) {
    if (act.farmer_id) farmerIdsFromActivities.add(act.farmer_id);
    if (act.retailer_id) retailerIdsFromActivities.add(act.retailer_id);
  }

  const useDateSubset = bounds.from !== "" || bounds.to !== "";
  const filteredFarmers = farmers.filter((f) => {
    const dist = resolveFarmerDistrict(f);
    if (districtFilterLower && normStr(dist) !== districtFilterLower) {
      return false;
    }
    if (useDateSubset) return farmerIdsFromActivities.has(f.id);
    // API already scopes to downline (or all for ZONAL_HEAD); keep matched unmapped master records visible
    return true;
  });

  const filteredRetailers = retailers.filter((r) => {
    const dist = resolveRetailerDistrict(r);
    if (districtFilterLower && normStr(dist) !== districtFilterLower) {
      return false;
    }
    if (useDateSubset) return retailerIdsFromActivities.has(r.id);
    return true;
  });

  // KPI 1: App activity counts + zero-double-counting historical survey_count from master tables
  let appFarmerVisits = 0;
  let appRetailerVisits = 0;
  let demoVisits = 0;
  let groupMeetings = 0;
  let hqVisits = 0;
  let gpsVerifiedCount = 0;
  const visitedVillageIds = new Set<string>();
  const appFarmerByMobile = new Map<string, number>();
  const appRetailerByMobile = new Map<string, number>();

  for (const act of filteredActivities) {
    const t = act.activity_type.toLowerCase();
    const mob = normMob(act.subject_mobile);
    if (t.includes("retailer")) {
      appRetailerVisits++;
      if (mob) appRetailerByMobile.set(mob, (appRetailerByMobile.get(mob) ?? 0) + 1);
    } else if (t.includes("demo") || t.includes("collection")) {
      demoVisits++;
    } else if (t.includes("group") || t.includes("presa") || t.includes("posa")) {
      groupMeetings++;
    } else if (t.includes("head quarter") || t.includes("hq")) {
      hqVisits++;
    } else {
      appFarmerVisits++;
      if (mob) appFarmerByMobile.set(mob, (appFarmerByMobile.get(mob) ?? 0) + 1);
    }

    if (act.gps_verified) gpsVerifiedCount++;
    if (act.village_id) visitedVillageIds.add(act.village_id);
  }

  // Historical pre-app visits (only when viewing all-time data, subtracting app counts per mobile)
  let historicalFarmerVisits = 0;
  let historicalRetailerVisits = 0;
  const districtHistVisits = new Map<string, number>();

  // KPI 2, 3, 4: Farmer acreage, LG User / Non-User split, KH26/KH27 packets, conversions
  let totalAcres = 0;
  let lgUserAcres = 0;
  let lgUsersCount = 0;
  let lgNonUsersCount = 0;
  let kh26Pkts = 0;
  let kh27PlannedPkts = 0;
  let zeroToBuyerConverts = 0;

  for (const f of filteredFarmers) {
    const acres = Math.max(0, Number(f.total_acres ?? 0));
    const p26 = Math.max(0, Number(f.kh26_pkts ?? 0));
    const p27 = Math.max(0, Number(f.kh27_planned_pkts ?? 0));
    totalAcres += acres;
    kh26Pkts += p26;
    kh27PlannedPkts += p27;

    const isLgUser =
      f.is_lg_user === true ||
      String(f.user_status ?? "").toLowerCase().includes("user farmer") ||
      p26 > 0;
    if (isLgUser) {
      lgUsersCount++;
      lgUserAcres += acres;
    } else {
      lgNonUsersCount++;
    }
    if (p26 === 0 && p27 > 0) zeroToBuyerConverts++;

    const rawCount = Math.max(0, Number(f.survey_count ?? 0));
    if (rawCount > 0) {
      const matchedVillage = resolveFarmerVillage(f);
      if (matchedVillage) visitedVillageIds.add(matchedVillage.id);
      if (!useDateSubset) {
        const mob = normMob(f.mobile);
        const appCnt = mob ? (appFarmerByMobile.get(mob) ?? 0) : 0;
        const hist = Math.max(0, rawCount - appCnt);
        if (hist > 0) {
          historicalFarmerVisits += hist;
          const dKey = resolveFarmerDistrict(f);
          districtHistVisits.set(dKey, (districtHistVisits.get(dKey) ?? 0) + hist);
        }
      }
    }
  }

  const farmerVisits = appFarmerVisits + historicalFarmerVisits;

  const lgAcreSharePct =
    totalAcres > 0 ? Math.round((lgUserAcres / totalAcres) * 100) : 0;
  const yoyGrowthPct =
    kh26Pkts > 0
      ? Math.round(((kh27PlannedPkts - kh26Pkts) / kh26Pkts) * 100)
      : kh27PlannedPkts > 0
        ? 100
        : null;

  // KPI 5: Retailers, high-volume 30 Bag+ dealers & counter_potential_kg
  let highVolumeDealersCount = 0;
  let totalRetailerPotentialKg = 0;
  const planCounts = new Map<string, number>();
  for (const tier of RETAILER_PLAN_TIERS) {
    planCounts.set(tier, 0);
  }
  for (const r of filteredRetailers) {
    totalRetailerPotentialKg += Math.max(0, Number(r.counter_potential_kg ?? 0));

    const rawCount = Math.max(0, Number(r.survey_count ?? 0));
    if (rawCount > 0) {
      const matchedVillage = resolveRetailerVillage(r);
      if (matchedVillage) visitedVillageIds.add(matchedVillage.id);
      if (!useDateSubset) {
        const mob = normMob(r.mobile);
        const appCnt = mob ? (appRetailerByMobile.get(mob) ?? 0) : 0;
        const hist = Math.max(0, rawCount - appCnt);
        if (hist > 0) {
          historicalRetailerVisits += hist;
          const dKey = resolveRetailerDistrict(r);
          districtHistVisits.set(dKey, (districtHistVisits.get(dKey) ?? 0) + hist);
        }
      }
    }

    const rawPlan = String(r.kh27_sales_plan ?? "").trim();
    if (!rawPlan) continue;
    if (HIGH_VOLUME_DEALER_PLANS.has(rawPlan.toLowerCase())) {
      highVolumeDealersCount++;
    }
    const matchedTier =
      RETAILER_PLAN_TIERS.find(
        (t) => t.toLowerCase() === rawPlan.toLowerCase()
      ) ?? rawPlan;
    planCounts.set(matchedTier, (planCounts.get(matchedTier) ?? 0) + 1);
  }

  const retailerVisits = appRetailerVisits + historicalRetailerVisits;
  const appActivitiesCount = filteredActivities.length;
  const historicalVisitsCount = historicalFarmerVisits + historicalRetailerVisits;

  // KPI 6: GPS Trust (measured strictly on app activities with GPS) & Combined Village Coverage
  const totalSurveys = appActivitiesCount + historicalVisitsCount;
  const gpsVerifiedPct =
    appActivitiesCount > 0
      ? Math.round((gpsVerifiedCount / appActivitiesCount) * 100)
      : 0;
  const totalBeatVillages = filteredVillages.length;
  const visitedInBeat = filteredVillages.filter((v) =>
    visitedVillageIds.has(v.id)
  ).length;
  const beatCoveragePct =
    totalBeatVillages > 0
      ? Math.round((visitedInBeat / totalBeatVillages) * 100)
      : 0;

  // District-Wise Performance Table
  const distMap = new Map<
    string,
    {
      staffSet: Set<string>;
      villagesSet: Set<string>;
      visitedSet: Set<string>;
      farmersSet: Set<string>;
      totalAcres: number;
      kh26Pkts: number;
      kh27PlannedPkts: number;
      surveys: number;
      gpsVerified: number;
    }
  >();

  const ensureDistrict = (name: string) => {
    const key = name.trim() || "Unspecified";
    let entry = distMap.get(key);
    if (!entry) {
      entry = {
        staffSet: new Set(),
        villagesSet: new Set(),
        visitedSet: new Set(),
        farmersSet: new Set(),
        totalAcres: 0,
        kh26Pkts: 0,
        kh27PlannedPkts: 0,
        surveys: 0,
        gpsVerified: 0,
      };
      distMap.set(key, entry);
    }
    return entry;
  };

  for (const v of filteredVillages) {
    const entry = ensureDistrict(v.district);
    entry.villagesSet.add(v.id);
    if (v.assigned_emp_id && scopedEmpIds.has(v.assigned_emp_id)) {
      entry.staffSet.add(v.assigned_emp_id);
    }
  }
  for (const act of filteredActivities) {
    const dist = act.village_id
      ? (villageById.get(act.village_id)?.district ?? "Unspecified")
      : "Unspecified";
    const entry = ensureDistrict(dist);
    entry.surveys += 1;
    entry.staffSet.add(act.emp_id);
    if (act.gps_verified) entry.gpsVerified += 1;
    if (act.village_id) entry.visitedSet.add(act.village_id);
  }
  for (const f of filteredFarmers) {
    const dist = resolveFarmerDistrict(f);
    const entry = ensureDistrict(dist);
    entry.farmersSet.add(f.id);
    entry.totalAcres += Math.max(0, Number(f.total_acres ?? 0));
    entry.kh26Pkts += Math.max(0, Number(f.kh26_pkts ?? 0));
    entry.kh27PlannedPkts += Math.max(0, Number(f.kh27_planned_pkts ?? 0));
    const mv = resolveFarmerVillage(f);
    if (mv && Number(f.survey_count ?? 0) > 0) {
      entry.visitedSet.add(mv.id);
    }
  }
  for (const [dKey, histCount] of districtHistVisits.entries()) {
    const entry = ensureDistrict(dKey);
    entry.surveys += histCount;
  }

  const districtRows: DistrictPerformanceRow[] = Array.from(distMap.entries())
    .map(([district, d]) => ({
      district,
      activeStaff: d.staffSet.size,
      totalVillages: d.villagesSet.size,
      villagesCovered: d.visitedSet.size,
      farmersSurveyed: d.farmersSet.size,
      totalAcres: Number(d.totalAcres.toFixed(1)),
      kh26Pkts: d.kh26Pkts,
      kh27PlannedPkts: d.kh27PlannedPkts,
      growthPct:
        d.kh26Pkts > 0
          ? Math.round(((d.kh27PlannedPkts - d.kh26Pkts) / d.kh26Pkts) * 100)
          : d.kh27PlannedPkts > 0
            ? 100
            : null,
      gpsVerifiedPct:
        d.surveys > 0 ? Math.round((d.gpsVerified / d.surveys) * 100) : 0,
      surveysCount: d.surveys,
    }))
    .sort((a, b) => {
      if (b.surveysCount !== a.surveysCount) return b.surveysCount - a.surveysCount;
      return b.kh27PlannedPkts - a.kh27PlannedPkts;
    });

  // Hybrid & Competitor Intelligence Breakdown
  const hybridCounts = new Map<string, number>();
  for (const h of TRACKED_LG_HYBRIDS) hybridCounts.set(h, 0);
  const competitorCounts = new Map<string, number>();

  for (const act of filteredActivities) {
    const obj = toRecord(act.custom_responses_json);
    const hybridCandidate =
      act.hybrid_name ||
      (typeof obj.hybrid_demonstrated === "string"
        ? obj.hybrid_demonstrated
        : null) ||
      (typeof obj.preferred_hybrid === "string" ? obj.preferred_hybrid : null) ||
      (typeof obj.hybrid === "string" ? obj.hybrid : null);
    if (hybridCandidate && hybridCandidate.trim()) {
      const label = normalizeHybridLabel(hybridCandidate);
      hybridCounts.set(label, (hybridCounts.get(label) ?? 0) + 1);
    }

    for (const comp of extractCompetitorsFromJson(act.custom_responses_json)) {
      competitorCounts.set(comp, (competitorCounts.get(comp) ?? 0) + 1);
    }
  }

  const toBarList = (map: Map<string, number>, maxItems = 6): CountBarItem[] => {
    const entries = Array.from(map.entries())
      .filter(([, count]) => count > 0)
      .sort((a, b) => b[1] - a[1])
      .slice(0, maxItems);
    const total = entries.reduce((s, [, c]) => s + c, 0);
    return entries.map(([label, count]) => ({
      label,
      count,
      pct: total > 0 ? Math.round((count / total) * 100) : 0,
    }));
  };

  // Field Audit & Compliance Panel per employee
  const auditMap = new Map<
    string,
    { total: number; verified: number; flagged: number; lateNight: number }
  >();
  let lateNightTotal = 0;

  for (const act of filteredActivities) {
    let entry = auditMap.get(act.emp_id);
    if (!entry) {
      entry = { total: 0, verified: 0, flagged: 0, lateNight: 0 };
      auditMap.set(act.emp_id, entry);
    }
    entry.total += 1;
    if (act.gps_verified) entry.verified += 1;
    else entry.flagged += 1;
    if (isLateNightIst(act.created_at)) {
      entry.lateNight += 1;
      lateNightTotal += 1;
    }
  }

  const auditRows: FieldAuditRow[] = Array.from(auditMap.entries())
    .map(([empId, a]) => {
      const emp = empById.get(empId);
      return {
        empId,
        name: emp?.name ?? "Unknown Rep",
        designation: emp?.designation ?? "—",
        totalEntries: a.total,
        gpsVerified: a.verified,
        locationFlagged: a.flagged,
        gpsVerifiedPct: a.total > 0 ? Math.round((a.verified / a.total) * 100) : 0,
        lateNightBatch: a.lateNight,
      };
    })
    .sort((a, b) => {
      if (b.lateNightBatch !== a.lateNightBatch) {
        return b.lateNightBatch - a.lateNightBatch;
      }
      return b.locationFlagged - a.locationFlagged;
    });

  return {
    kpis: {
      totalSurveys,
      appActivitiesCount,
      historicalVisitsCount,
      farmerVisits,
      retailerVisits,
      demoVisits,
      groupMeetings,
      hqVisits,
      totalAcres: Number(totalAcres.toFixed(1)),
      lgUserAcres: Number(lgUserAcres.toFixed(1)),
      lgAcreSharePct,
      lgUsersCount,
      lgNonUsersCount,
      kh26Pkts,
      kh27PlannedPkts,
      yoyGrowthPct,
      farmersSurveyedCount: filteredFarmers.length,
      zeroToBuyerConverts,
      retailersCoveredCount: filteredRetailers.length,
      highVolumeDealersCount,
      totalRetailerPotentialKg,
      gpsVerifiedCount,
      gpsVerifiedPct,
      totalBeatVillages,
      visitedVillagesCount: visitedInBeat,
      pendingVillagesCount: Math.max(0, totalBeatVillages - visitedInBeat),
      beatCoveragePct,
    },
    districtRows,
    hybridBreakdown: toBarList(hybridCounts, 6),
    competitorBreakdown: toBarList(competitorCounts, 6),
    retailerPlanBreakdown: toBarList(planCounts, 6),
    auditRows,
    lateNightTotal,
  };
}
