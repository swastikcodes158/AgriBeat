import { EMPLOYEE_COLUMNS, REGION_NAME } from "@/lib/constants";
import { isExcludedLegacyFormField } from "@/lib/fieldConstants";
import { getSupabaseClient } from "@/lib/supabase";
import type {
  Activity,
  Employee,
  Farmer,
  FormField,
  Json,
  Retailer,
  VillageBeat,
} from "@/types/database";

export async function fetchFieldVillages(
  companyId: string,
  assignedEmpId?: string
): Promise<VillageBeat[]> {
  const supabase = getSupabaseClient();
  let query = supabase
    .from("villages_beat")
    .select(
      "id, company_id, region_name, district, taluka, village_name, lat, lng, assigned_emp_id, beat_day"
    )
    .eq("company_id", companyId)
    .eq("region_name", REGION_NAME);

  if (assignedEmpId) {
    query = query.eq("assigned_emp_id", assignedEmpId);
  }

  const { data, error } = await query
    .order("village_name", { ascending: true })
    .order("district", { ascending: true });

  if (error) {
    throw new Error(`Failed to load villages: ${error.message}`);
  }

  return (data ?? []) as VillageBeat[];
}

export interface AddFieldVillageInput {
  companyId: string;
  empId: string;
  district: string;
  villageName: string;
  lat: number | null;
  lng: number | null;
}

export async function addFieldVillage(
  input: AddFieldVillageInput
): Promise<VillageBeat> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.rpc("add_field_village", {
    p_company_id: input.companyId,
    p_emp_id: input.empId,
    p_region: REGION_NAME,
    p_district: input.district.trim(),
    p_village_name: input.villageName.trim(),
    p_lat: input.lat,
    p_lng: input.lng,
  });

  if (error) {
    throw new Error(error.message || "Failed to add new village.");
  }

  let village: VillageBeat | null = null;
  if (Array.isArray(data) && data[0] && typeof data[0] === "object") {
    village = data[0] as VillageBeat;
  } else if (data && typeof data === "object") {
    const obj = data as Record<string, unknown>;
    if (typeof obj.error === "string" && obj.error.trim()) {
      throw new Error(obj.error.trim());
    }
    if (obj.village && typeof obj.village === "object") {
      village = obj.village as VillageBeat;
    } else if ("id" in obj && "village_name" in obj) {
      village = data as VillageBeat;
    }
  }

  if (!village) {
    throw new Error("Village was saved but could not be read back from the server.");
  }

  return village;
}

export async function fetchFarmersForVillage(
  companyId: string,
  villageId: string
): Promise<Farmer[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("farmers")
    .select(
      "id, company_id, mobile, name, village_id, total_acres, user_status, kh26_pkts, kh27_planned_pkts, survey_count, last_visited_at"
    )
    .eq("company_id", companyId)
    .eq("village_id", villageId)
    .order("name", { ascending: true });

  if (error) {
    throw new Error(`Failed to load village farmers: ${error.message}`);
  }

  return (data ?? []) as Farmer[];
}

export async function fetchFarmerCountsByVillage(
  companyId: string,
  villageIds: string[]
): Promise<Record<string, number>> {
  if (villageIds.length === 0) return {};
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("farmers")
    .select("village_id")
    .eq("company_id", companyId)
    .in("village_id", villageIds);

  if (error) {
    return {};
  }

  const map: Record<string, number> = {};
  for (const row of data ?? []) {
    if (!row.village_id) continue;
    map[row.village_id] = (map[row.village_id] ?? 0) + 1;
  }
  return map;
}

export async function scanFarmerByMobile(
  companyId: string,
  mobile: string
): Promise<Farmer | null> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("farmers")
    .select(
      "id, company_id, mobile, name, village_id, total_acres, user_status, kh26_pkts, kh27_planned_pkts, survey_count, last_visited_at"
    )
    .eq("company_id", companyId)
    .eq("mobile", mobile)
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }

  return (data as Farmer | null) ?? null;
}

export async function scanRetailerByMobile(
  companyId: string,
  mobile: string
): Promise<Retailer | null> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("retailers")
    .select("id, company_id, mobile, firm_name, place, village_id, kh27_sales_plan, survey_count, last_visited_at")
    .eq("company_id", companyId)
    .eq("mobile", mobile)
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }

  return (data as Retailer | null) ?? null;
}

export async function fetchActiveFormFields(
  companyId: string,
  activityType: string
): Promise<FormField[]> {
  const supabase = getSupabaseClient();
  const colsWithSegment =
    "id, company_id, activity_type, field_key, label_en, label_hi, field_type, options_json, is_required, sort_order, is_active, farmer_segment";
  const colsBase =
    "id, company_id, activity_type, field_key, label_en, label_hi, field_type, options_json, is_required, sort_order, is_active";

  const { data, error } = await supabase
    .from("form_fields")
    .select(colsWithSegment)
    .eq("company_id", companyId)
    .eq("activity_type", activityType)
    .eq("is_active", true)
    .order("sort_order", { ascending: true });

  if (!error) {
    return ((data ?? []) as unknown as FormField[]).filter(
      (f) => !isExcludedLegacyFormField(f)
    );
  }

  // Fallback if farmer_segment column isn't added yet
  const fallback = await supabase
    .from("form_fields")
    .select(colsBase)
    .eq("company_id", companyId)
    .eq("activity_type", activityType)
    .eq("is_active", true)
    .order("sort_order", { ascending: true });

  if (fallback.error) {
    throw new Error(`Failed to load form fields: ${fallback.error.message}`);
  }

  return ((fallback.data ?? []) as unknown as FormField[]).filter(
    (f) => !isExcludedLegacyFormField(f)
  );
}

export interface SaveFarmerInput {
  existingId?: string;
  existingUserStatus?: string | null;
  isLgUser?: boolean;
  companyId: string;
  mobile: string;
  name: string;
  villageId: string;
  totalAcres: number | null;
  kh26Pkts: number;
  kh27PlannedPkts: number;
}

export async function upsertFarmerRecord(input: SaveFarmerInput): Promise<Farmer> {
  const supabase = getSupabaseClient();
  // Critical rule: ONLY mark 'User Farmer' if explicitly selected as LG User OR kh26_pkts > 0.
  // Never promote a Non-LG farmer to 'User Farmer' solely because kh27_planned_pkts > 0.
  // KH26 packets are now unlocked for all farmers and saved as entered.
  const isUserFarmer = Boolean(input.isLgUser) || input.kh26Pkts > 0;
  const userStatus = isUserFarmer ? "User Farmer" : "New Farmer";
  const effectiveKh26 = Math.max(0, input.kh26Pkts);

  if (input.existingId) {
    const { data, error } = await supabase
      .from("farmers")
      .update({
        name: input.name.trim(),
        village_id: input.villageId,
        total_acres: input.totalAcres,
        user_status: userStatus,
        kh26_pkts: effectiveKh26,
        kh27_planned_pkts: input.kh27PlannedPkts,
      })
      .eq("id", input.existingId)
      .select(
        "id, company_id, mobile, name, village_id, total_acres, user_status, kh26_pkts, kh27_planned_pkts, survey_count, last_visited_at"
      )
      .single();

    if (error) {
      throw new Error(`Farmer update failed: ${error.message}`);
    }
    return data as Farmer;
  }

  const { data, error } = await supabase
    .from("farmers")
    .insert({
      company_id: input.companyId,
      mobile: input.mobile,
      name: input.name.trim(),
      village_id: input.villageId,
      total_acres: input.totalAcres,
      user_status: userStatus,
      kh26_pkts: effectiveKh26,
      kh27_planned_pkts: input.kh27PlannedPkts,
    })
    .select(
      "id, company_id, mobile, name, village_id, total_acres, user_status, kh26_pkts, kh27_planned_pkts, survey_count, last_visited_at"
    )
    .single();

  if (error) {
    throw new Error(`Farmer save failed: ${error.message}`);
  }
  return data as Farmer;
}

export interface SaveRetailerInput {
  existingId?: string;
  companyId: string;
  mobile: string;
  firmName: string;
  place: string;
  villageId: string;
  kh27SalesPlan: string | null;
}

export async function upsertRetailerRecord(
  input: SaveRetailerInput
): Promise<Retailer> {
  const supabase = getSupabaseClient();

  if (input.existingId) {
    const { data, error } = await supabase
      .from("retailers")
      .update({
        firm_name: input.firmName.trim(),
        place: input.place.trim() || null,
        village_id: input.villageId,
        kh27_sales_plan: input.kh27SalesPlan,
      })
      .eq("id", input.existingId)
      .select("id, company_id, mobile, firm_name, place, village_id, kh27_sales_plan, survey_count, last_visited_at")
      .single();

    if (error) {
      throw new Error(`Retailer update failed: ${error.message}`);
    }
    return data as Retailer;
  }

  const { data, error } = await supabase
    .from("retailers")
    .insert({
      company_id: input.companyId,
      mobile: input.mobile,
      firm_name: input.firmName.trim(),
      place: input.place.trim() || null,
      village_id: input.villageId,
      kh27_sales_plan: input.kh27SalesPlan,
    })
    .select("id, company_id, mobile, firm_name, place, village_id, kh27_sales_plan, survey_count, last_visited_at")
    .single();

  if (error) {
    throw new Error(`Retailer save failed: ${error.message}`);
  }
  return data as Retailer;
}

export async function fetchAllFarmersForCache(
  companyId: string,
  maxRows = 5000
): Promise<Farmer[]> {
  const supabase = getSupabaseClient();
  const pageSize = 1000;
  const rows: Farmer[] = [];

  for (let offset = 0; offset < maxRows; offset += pageSize) {
    const { data, error } = await supabase
      .from("farmers")
      .select(
        "id, company_id, mobile, name, village_id, total_acres, user_status, kh26_pkts, kh27_planned_pkts, survey_count, last_visited_at"
      )
      .eq("company_id", companyId)
      .range(offset, offset + pageSize - 1);

    if (error) {
      throw new Error(`Failed to cache farmers: ${error.message}`);
    }

    const batch = (data ?? []) as Farmer[];
    rows.push(...batch);
    if (batch.length < pageSize) break;
  }

  return rows;
}

export async function fetchAllRetailersForCache(
  companyId: string,
  maxRows = 2000
): Promise<Retailer[]> {
  const supabase = getSupabaseClient();
  const pageSize = 1000;
  const rows: Retailer[] = [];

  for (let offset = 0; offset < maxRows; offset += pageSize) {
    const { data, error } = await supabase
      .from("retailers")
      .select("id, company_id, mobile, firm_name, place, village_id, kh27_sales_plan, survey_count, last_visited_at")
      .eq("company_id", companyId)
      .range(offset, offset + pageSize - 1);

    if (error) {
      throw new Error(`Failed to cache retailers: ${error.message}`);
    }

    const batch = (data ?? []) as Retailer[];
    rows.push(...batch);
    if (batch.length < pageSize) break;
  }

  return rows;
}

export async function fetchAllActiveFormFields(
  companyId: string
): Promise<Record<string, FormField[]>> {
  const supabase = getSupabaseClient();
  const colsWithSegment =
    "id, company_id, activity_type, field_key, label_en, label_hi, field_type, options_json, is_required, sort_order, is_active, farmer_segment";
  const colsBase =
    "id, company_id, activity_type, field_key, label_en, label_hi, field_type, options_json, is_required, sort_order, is_active";

  let rows: FormField[] = [];
  const primary = await supabase
    .from("form_fields")
    .select(colsWithSegment)
    .eq("company_id", companyId)
    .eq("is_active", true)
    .order("sort_order", { ascending: true });

  if (!primary.error) {
    rows = (primary.data ?? []) as unknown as FormField[];
  } else {
    const fallback = await supabase
      .from("form_fields")
      .select(colsBase)
      .eq("company_id", companyId)
      .eq("is_active", true)
      .order("sort_order", { ascending: true });

    if (fallback.error) {
      throw new Error(`Failed to cache form fields: ${fallback.error.message}`);
    }
    rows = (fallback.data ?? []) as unknown as FormField[];
  }

  const grouped: Record<string, FormField[]> = {};
  for (const field of rows) {
    if (isExcludedLegacyFormField(field)) continue;
    const list = grouped[field.activity_type] ?? [];
    list.push(field);
    grouped[field.activity_type] = list;
  }
  return grouped;
}

export interface RecentSurveyDisplay {
  id: string;
  activityType: string;
  subjectName: string;
  subjectMobile: string | null;
  villageName: string;
  gpsVerified: boolean;
  activityDate: string;
}

export interface EmployeeDashboardMetrics {
  totalActivities: number;
  activitiesToday: number;
  farmerVisits: number;
  retailerVisits: number;
  demoVisits: number;
  presaCount: number;
  posaCount: number;
  visitedVillageIds: string[];
  kh27PlannedPktsTotal: number;
  recentToday: RecentSurveyDisplay[];
}

export async function fetchEmployeeDashboardData(
  companyId: string,
  empId: string,
  villages: VillageBeat[]
): Promise<EmployeeDashboardMetrics> {
  const supabase = getSupabaseClient();
  const todayIso = getLocalIsoDate();

  type ActivityRow = {
    id: string;
    activity_type: string;
    sub_type: string | null;
    hybrid_name: string | null;
    farmer_id: string | null;
    retailer_id: string | null;
    subject_mobile: string | null;
    village_id: string | null;
    gps_verified: boolean | null;
    activity_date: string;
  };

  // Paginate through all activities logged by this employee for accurate lifetime KPIs
  const activities: ActivityRow[] = [];
  const pageSize = 1000;
  const maxRows = 10000;

  for (let offset = 0; offset < maxRows; offset += pageSize) {
    const { data: actData, error } = await supabase
      .from("activities")
      .select(
        "id, activity_type, sub_type, hybrid_name, farmer_id, retailer_id, subject_mobile, village_id, gps_verified, activity_date"
      )
      .eq("company_id", companyId)
      .eq("emp_id", empId)
      .order("activity_date", { ascending: false })
      .range(offset, offset + pageSize - 1);

    if (error) {
      throw new Error(`Failed to load dashboard activities: ${error.message}`);
    }

    const batch = (actData ?? []) as ActivityRow[];
    activities.push(...batch);
    if (batch.length < pageSize) break;
  }

  let farmerVisits = 0;
  let retailerVisits = 0;
  let demoVisits = 0;
  let presaCount = 0;
  let posaCount = 0;

  const visitedSet = new Set<string>();
  const todayRows: ActivityRow[] = [];

  for (const a of activities) {
    if (a.village_id) visitedSet.add(a.village_id);
    if (String(a.activity_date).slice(0, 10) === todayIso) {
      todayRows.push(a);
    }

    const type = String(a.activity_type ?? "").trim();
    if (type === "One to One Farmer Visit") farmerVisits += 1;
    else if (type === "One to One Retailer Visit") retailerVisits += 1;
    else if (type === "Demo / Commercial Hybrid Visit") demoVisits += 1;
    else if (type === "PRESA RB 26") presaCount += 1;
    else if (type === "POSA KH 26") posaCount += 1;
  }

  // Sum KH27 planned packets across mapped farmers in the employee's assigned villages
  let kh27PlannedPktsTotal = 0;
  const assignedVillageIds = villages.map((v) => v.id).filter(Boolean);
  if (assignedVillageIds.length > 0) {
    const chunkSize = 100;
    for (let i = 0; i < assignedVillageIds.length; i += chunkSize) {
      const chunk = assignedVillageIds.slice(i, i + chunkSize);
      const { data: fPkts } = await supabase
        .from("farmers")
        .select("kh27_planned_pkts")
        .eq("company_id", companyId)
        .in("village_id", chunk)
        .limit(5000);
      for (const row of fPkts ?? []) {
        kh27PlannedPktsTotal += Math.max(0, Number(row.kh27_planned_pkts ?? 0));
      }
    }
  }

  // Lookup farmer/retailer names only for today's recent list (fast on mobile 4G)
  const recentSlice = todayRows.slice(0, 20);
  const farmerIds = Array.from(
    new Set(recentSlice.map((a) => a.farmer_id).filter(Boolean) as string[])
  );
  const retailerIds = Array.from(
    new Set(recentSlice.map((a) => a.retailer_id).filter(Boolean) as string[])
  );

  const farmerNameMap = new Map<string, string>();
  if (farmerIds.length > 0) {
    const { data: fData } = await supabase
      .from("farmers")
      .select("id, name")
      .in("id", farmerIds);
    for (const f of fData ?? []) {
      farmerNameMap.set(f.id, f.name);
    }
  }

  const retailerNameMap = new Map<string, string>();
  if (retailerIds.length > 0) {
    const { data: rData } = await supabase
      .from("retailers")
      .select("id, firm_name")
      .in("id", retailerIds);
    for (const r of rData ?? []) {
      retailerNameMap.set(r.id, r.firm_name);
    }
  }

  const villageNameMap = new Map(villages.map((v) => [v.id, v.village_name]));
  const recentToday: RecentSurveyDisplay[] = recentSlice.map((a) => {
    const subjectName =
      (a.farmer_id ? farmerNameMap.get(a.farmer_id) : undefined) ||
      (a.retailer_id ? retailerNameMap.get(a.retailer_id) : undefined) ||
      a.sub_type ||
      a.hybrid_name ||
      a.activity_type;

    return {
      id: a.id,
      activityType: a.activity_type,
      subjectName,
      subjectMobile: a.subject_mobile,
      villageName: a.village_id
        ? (villageNameMap.get(a.village_id) ?? "—")
        : "—",
      gpsVerified: Boolean(a.gps_verified),
      activityDate: a.activity_date,
    };
  });

  return {
    totalActivities: activities.length,
    activitiesToday: todayRows.length,
    farmerVisits,
    retailerVisits,
    demoVisits,
    presaCount,
    posaCount,
    visitedVillageIds: Array.from(visitedSet),
    kh27PlannedPktsTotal,
    recentToday,
  };
}

export interface InsertActivityInput {
  companyId: string;
  empId: string;
  villageId: string;
  activityType: string;
  subType?: string | null;
  hybridName?: string | null;
  farmerId?: string | null;
  retailerId?: string | null;
  subjectMobile?: string | null;
  customResponsesJson: Json;
  gpsLat: number | null;
  gpsLng: number | null;
  gpsVerified: boolean;
  activityDate?: string;
}

export function getLocalIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export async function insertActivityRecord(
  input: InsertActivityInput
): Promise<Activity> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("activities")
    .insert({
      company_id: input.companyId,
      emp_id: input.empId,
      village_id: input.villageId,
      activity_type: input.activityType,
      sub_type: input.subType ?? null,
      hybrid_name: input.hybridName ?? null,
      farmer_id: input.farmerId ?? null,
      retailer_id: input.retailerId ?? null,
      subject_mobile: input.subjectMobile ?? null,
      custom_responses_json: input.customResponsesJson,
      gps_lat: input.gpsLat,
      gps_lng: input.gpsLng,
      gps_verified: input.gpsVerified,
      activity_date: input.activityDate ?? getLocalIsoDate(),
    })
    .select(
      "id, company_id, emp_id, village_id, activity_type, sub_type, hybrid_name, farmer_id, retailer_id, subject_mobile, custom_responses_json, gps_lat, gps_lng, gps_verified, point_awarded, activity_date"
    )
    .single();

  if (error) {
    throw new Error(`Activity save failed: ${error.message}`);
  }

  return data as Activity;
}

export async function fetchEmployeeTotalPoints(empId: string): Promise<number> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("employees")
    .select("total_points")
    .eq("id", empId)
    .single();

  if (error) {
    throw new Error(`Failed to refresh points: ${error.message}`);
  }

  return Number(data?.total_points ?? 0);
}

export async function fetchMpsrLeaderboard(companyId: string): Promise<Employee[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("employees")
    .select(EMPLOYEE_COLUMNS)
    .eq("company_id", companyId)
    .eq("region_name", REGION_NAME)
    .order("total_points", { ascending: false, nullsFirst: false })
    .order("name", { ascending: true });

  if (error) {
    throw new Error(`Failed to load leaderboard: ${error.message}`);
  }

  return (data ?? []) as Employee[];
}
