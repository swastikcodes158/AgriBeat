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

export function getVillageTehsil(
  village: Pick<VillageBeat, "tehsil" | "taluka"> | null | undefined
): string {
  if (!village) return "";
  return String(village.tehsil || village.taluka || "").trim();
}

export async function fetchFieldVillages(
  companyId: string,
  assignedEmpId?: string
): Promise<VillageBeat[]> {
  const supabase = getSupabaseClient();
  const colsExtended =
    "id, company_id, region_name, district, taluka, tehsil, village_name, rabi_corn_potential_kg, kharif_corn_potential_kg, lat, lng, assigned_emp_id, beat_day";
  const colsBase =
    "id, company_id, region_name, district, taluka, village_name, lat, lng, assigned_emp_id, beat_day";

  const runQuery = async (cols: string) => {
    let query = supabase
      .from("villages_beat")
      .select(cols)
      .eq("company_id", companyId)
      .eq("region_name", REGION_NAME);

    if (assignedEmpId) {
      query = query.eq("assigned_emp_id", assignedEmpId);
    }

    return query
      .order("village_name", { ascending: true })
      .order("district", { ascending: true });
  };

  const primary = await runQuery(colsExtended);
  if (!primary.error) {
    return (primary.data ?? []) as unknown as VillageBeat[];
  }

  const fallback = await runQuery(colsBase);
  if (fallback.error) {
    throw new Error(`Failed to load villages: ${fallback.error.message}`);
  }

  return (fallback.data ?? []) as unknown as VillageBeat[];
}

export interface AddFieldVillageInput {
  companyId: string;
  empId: string;
  district: string;
  tehsil: string;
  villageName: string;
  rabiCornPotentialKg: number;
  kharifCornPotentialKg: number;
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
    p_tehsil: input.tehsil.trim(),
    p_village_name: input.villageName.trim(),
    p_rabi_corn_potential_kg: Number(input.rabiCornPotentialKg),
    p_kharif_corn_potential_kg: Number(input.kharifCornPotentialKg),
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

function normName(value: string | null | undefined): string {
  return String(value ?? "").trim().toLowerCase();
}

function normMobile10(value: string | null | undefined): string {
  const digits = String(value ?? "").replace(/\D/g, "");
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

const FARMER_COLS_EXTENDED =
  "id, company_id, emp_id, mobile, name, village_id, village_name, district, total_acres, user_status, is_lg_user, kh26_pkts, kh27_planned_pkts, survey_count, last_visited_at";
const FARMER_COLS_BASE =
  "id, company_id, mobile, name, village_id, total_acres, user_status, kh26_pkts, kh27_planned_pkts, survey_count, last_visited_at";

const RETAILER_COLS_EXTENDED =
  "id, company_id, emp_id, mobile, firm_name, place, district, village_id, kh27_sales_plan, counter_potential_kg, survey_count, last_visited_at";
const RETAILER_COLS_BASE =
  "id, company_id, mobile, firm_name, place, village_id, kh27_sales_plan, survey_count, last_visited_at";

async function fetchCompanyFarmersPaginated(
  companyId: string,
  maxRows = 10000
): Promise<Farmer[]> {
  const supabase = getSupabaseClient();
  const pageSize = 1000;
  const load = async (cols: string): Promise<Farmer[]> => {
    const out: Farmer[] = [];
    for (let offset = 0; offset < maxRows; offset += pageSize) {
      const { data, error } = await supabase
        .from("farmers")
        .select(cols)
        .eq("company_id", companyId)
        .range(offset, offset + pageSize - 1);
      if (error) throw new Error(error.message);
      const batch = (data ?? []) as unknown as Farmer[];
      out.push(...batch);
      if (batch.length < pageSize) break;
    }
    return out;
  };
  try {
    return await load(FARMER_COLS_EXTENDED);
  } catch {
    return load(FARMER_COLS_BASE);
  }
}

async function fetchCompanyRetailersPaginated(
  companyId: string,
  maxRows = 5000
): Promise<Retailer[]> {
  const supabase = getSupabaseClient();
  const pageSize = 1000;
  const load = async (cols: string): Promise<Retailer[]> => {
    const out: Retailer[] = [];
    for (let offset = 0; offset < maxRows; offset += pageSize) {
      const { data, error } = await supabase
        .from("retailers")
        .select(cols)
        .eq("company_id", companyId)
        .range(offset, offset + pageSize - 1);
      if (error) throw new Error(error.message);
      const batch = (data ?? []) as unknown as Retailer[];
      out.push(...batch);
      if (batch.length < pageSize) break;
    }
    return out;
  };
  try {
    return await load(RETAILER_COLS_EXTENDED);
  } catch {
    return load(RETAILER_COLS_BASE);
  }
}

export async function fetchFarmersForVillage(
  companyId: string,
  villageId: string,
  villageName?: string,
  empId?: string
): Promise<Farmer[]> {
  const all = await fetchCompanyFarmersPaginated(companyId);
  const vNameNorm = normName(villageName);
  return all
    .filter((f) => {
      if (f.village_id === villageId) return true;
      if (vNameNorm && normName(f.village_name) === vNameNorm) {
        return !empId || !f.emp_id || f.emp_id === empId;
      }
      return false;
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function fetchRetailersForVillage(
  companyId: string,
  villageId: string,
  villageName?: string,
  empId?: string
): Promise<Retailer[]> {
  const all = await fetchCompanyRetailersPaginated(companyId);
  const vNameNorm = normName(villageName);
  return all
    .filter((r) => {
      if (r.village_id === villageId) return true;
      if (vNameNorm && normName(r.place) === vNameNorm) {
        return !empId || !r.emp_id || r.emp_id === empId;
      }
      return false;
    })
    .sort((a, b) => a.firm_name.localeCompare(b.firm_name));
}

export async function fetchVillageEntityCounts(
  companyId: string,
  villages: VillageBeat[],
  empId?: string
): Promise<{
  farmerCounts: Record<string, number>;
  retailerCounts: Record<string, number>;
}> {
  if (villages.length === 0) {
    return { farmerCounts: {}, retailerCounts: {} };
  }
  const [farmers, retailers] = await Promise.all([
    fetchCompanyFarmersPaginated(companyId),
    fetchCompanyRetailersPaginated(companyId),
  ]);

  const idByName = new Map<string, string[]>();
  const idSet = new Set<string>();
  for (const v of villages) {
    idSet.add(v.id);
    const n = normName(v.village_name);
    if (n) {
      const list = idByName.get(n) ?? [];
      list.push(v.id);
      idByName.set(n, list);
    }
  }

  const farmerCounts: Record<string, number> = {};
  for (const f of farmers) {
    let matchedId: string | null = null;
    if (f.village_id && idSet.has(f.village_id)) {
      matchedId = f.village_id;
    } else if (f.village_name && (!empId || !f.emp_id || f.emp_id === empId)) {
      const ids = idByName.get(normName(f.village_name));
      if (ids && ids.length > 0) matchedId = ids[0];
    }
    if (matchedId) {
      farmerCounts[matchedId] = (farmerCounts[matchedId] ?? 0) + 1;
    }
  }

  const retailerCounts: Record<string, number> = {};
  for (const r of retailers) {
    let matchedId: string | null = null;
    if (r.village_id && idSet.has(r.village_id)) {
      matchedId = r.village_id;
    } else if (r.place && (!empId || !r.emp_id || r.emp_id === empId)) {
      const ids = idByName.get(normName(r.place));
      if (ids && ids.length > 0) matchedId = ids[0];
    }
    if (matchedId) {
      retailerCounts[matchedId] = (retailerCounts[matchedId] ?? 0) + 1;
    }
  }

  return { farmerCounts, retailerCounts };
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
  kh27SalesPlan?: string | null;
}

export async function upsertRetailerRecord(
  input: SaveRetailerInput
): Promise<Retailer> {
  const supabase = getSupabaseClient();

  if (input.existingId) {
    const updatePayload: {
      firm_name: string;
      place: string | null;
      village_id: string;
      kh27_sales_plan?: string | null;
    } = {
      firm_name: input.firmName.trim(),
      place: input.place.trim() || null,
      village_id: input.villageId,
    };
    // Preserve existing kh27_sales_plan when not explicitly passed from /field
    if (input.kh27SalesPlan !== undefined) {
      updatePayload.kh27_sales_plan = input.kh27SalesPlan;
    }

    const { data, error } = await supabase
      .from("retailers")
      .update(updatePayload)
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
      kh27_sales_plan: input.kh27SalesPlan ?? null,
    })
    .select("id, company_id, mobile, firm_name, place, village_id, kh27_sales_plan, survey_count, last_visited_at")
    .single();

  if (error) {
    throw new Error(`Retailer save failed: ${error.message}`);
  }
  return data as Retailer;
}

/**
 * Fetches the most recent activity record for a scanned farmer mobile number
 * so the employee can cross-check and edit older answers.
 */
export async function fetchLatestFarmerActivity(
  companyId: string,
  mobile: string
): Promise<Activity | null> {
  const supabase = getSupabaseClient();
  const colsWithCreatedAt =
    "id, company_id, emp_id, village_id, activity_type, sub_type, hybrid_name, farmer_id, retailer_id, subject_mobile, custom_responses_json, gps_lat, gps_lng, gps_verified, point_awarded, activity_date, created_at";
  const colsBase =
    "id, company_id, emp_id, village_id, activity_type, sub_type, hybrid_name, farmer_id, retailer_id, subject_mobile, custom_responses_json, gps_lat, gps_lng, gps_verified, point_awarded, activity_date";

  const primary = await supabase
    .from("activities")
    .select(colsWithCreatedAt)
    .eq("company_id", companyId)
    .eq("subject_mobile", mobile)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!primary.error) {
    return (primary.data as unknown as Activity | null) ?? null;
  }

  const fallback = await supabase
    .from("activities")
    .select(colsBase)
    .eq("company_id", companyId)
    .eq("subject_mobile", mobile)
    .order("activity_date", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (fallback.error) {
    return null;
  }
  return (fallback.data as unknown as Activity | null) ?? null;
}

/**
 * Updates an existing activity row in-place via authenticated PATCH /api/field/activities/[id]
 * (RLS-safe: verifies caller owns the row or is ZONAL_HEAD).
 */
export async function updatePreviousFarmerActivity(
  activityId: string,
  updates: {
    villageId?: string;
    hybridName?: string | null;
    farmerId?: string | null;
    customResponsesJson: Json;
  }
): Promise<Activity> {
  const res = await fetch(`/api/field/activities/${encodeURIComponent(activityId)}`, {
    method: "PATCH",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      village_id: updates.villageId,
      hybrid_name: updates.hybridName ?? null,
      farmer_id: updates.farmerId ?? null,
      custom_responses_json: updates.customResponsesJson,
    }),
  });

  const payload = (await res.json().catch(() => null)) as {
    activity?: Activity;
    error?: string;
  } | null;

  if (!res.ok || !payload?.activity) {
    throw new Error(
      payload?.error || "Failed to update previous activity record."
    );
  }
  return payload.activity;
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
  appActivitiesCount: number;
  historicalVisitsTotal: number;
  activitiesToday: number;
  farmerVisits: number;
  mappedFarmersCount: number;
  retailerVisits: number;
  mappedRetailersCount: number;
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

  // Load app activities + company farmers/retailers in parallel for unified aggregation
  const [activities, allFarmers, allRetailers] = await Promise.all([
    (async () => {
      const list: ActivityRow[] = [];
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
        list.push(...batch);
        if (batch.length < pageSize) break;
      }
      return list;
    })(),
    fetchCompanyFarmersPaginated(companyId).catch(() => [] as Farmer[]),
    fetchCompanyRetailersPaginated(companyId).catch(() => [] as Retailer[]),
  ]);

  const assignedVillageIds = new Set(villages.map((v) => v.id).filter(Boolean));
  const villageIdsByName = new Map<string, string[]>();
  for (const v of villages) {
    const n = normName(v.village_name);
    if (!n) continue;
    const list = villageIdsByName.get(n) ?? [];
    list.push(v.id);
    villageIdsByName.set(n, list);
  }

  let appFarmerVisits = 0;
  let appRetailerVisits = 0;
  let demoVisits = 0;
  let presaCount = 0;
  let posaCount = 0;

  const appFarmerByMobile = new Map<string, number>();
  const appRetailerByMobile = new Map<string, number>();
  const visitedSet = new Set<string>();
  const todayRows: ActivityRow[] = [];

  for (const a of activities) {
    if (a.village_id) visitedSet.add(a.village_id);
    if (String(a.activity_date).slice(0, 10) === todayIso) {
      todayRows.push(a);
    }

    const typeLower = String(a.activity_type ?? "").trim().toLowerCase();
    const mob = normMobile10(a.subject_mobile);
    if (typeLower.includes("retailer")) {
      appRetailerVisits += 1;
      if (mob) appRetailerByMobile.set(mob, (appRetailerByMobile.get(mob) ?? 0) + 1);
    } else if (typeLower.includes("demo")) {
      demoVisits += 1;
    } else if (typeLower.includes("presa")) {
      presaCount += 1;
    } else if (typeLower.includes("posa")) {
      posaCount += 1;
    } else if (typeLower.includes("farmer")) {
      appFarmerVisits += 1;
      if (mob) appFarmerByMobile.set(mob, (appFarmerByMobile.get(mob) ?? 0) + 1);
    }
  }

  // Scope farmers belonging to this employee (emp_id OR assigned village_id OR matched village_name)
  const scopedFarmers = allFarmers.filter((f) => {
    if (f.emp_id && f.emp_id === empId) return true;
    if (f.village_id && assignedVillageIds.has(f.village_id)) return true;
    if (f.village_name && villageIdsByName.has(normName(f.village_name))) {
      return true;
    }
    return false;
  });

  // Scope retailers belonging to this employee (emp_id OR assigned village_id OR matched place)
  const scopedRetailers = allRetailers.filter((r) => {
    if (r.emp_id && r.emp_id === empId) return true;
    if (r.village_id && assignedVillageIds.has(r.village_id)) return true;
    if (r.place && villageIdsByName.has(normName(r.place))) {
      return true;
    }
    return false;
  });

  // Zero double-counting historical visits from Supabase master tables
  let historicalFarmerVisits = 0;
  let kh27PlannedPktsTotal = 0;
  for (const f of scopedFarmers) {
    kh27PlannedPktsTotal += Math.max(0, Number(f.kh27_planned_pkts ?? 0));
    const mob = normMobile10(f.mobile);
    const appCnt = mob ? (appFarmerByMobile.get(mob) ?? 0) : 0;
    const rawCnt = Math.max(0, Number(f.survey_count ?? 0));
    const hist = Math.max(0, rawCnt - appCnt);
    historicalFarmerVisits += hist;

    if (rawCnt > 0) {
      if (f.village_id && assignedVillageIds.has(f.village_id)) {
        visitedSet.add(f.village_id);
      } else if (f.village_name) {
        const ids = villageIdsByName.get(normName(f.village_name));
        if (ids) ids.forEach((id) => visitedSet.add(id));
      }
    }
  }

  let historicalRetailerVisits = 0;
  for (const r of scopedRetailers) {
    const mob = normMobile10(r.mobile);
    const appCnt = mob ? (appRetailerByMobile.get(mob) ?? 0) : 0;
    const rawCnt = Math.max(0, Number(r.survey_count ?? 0));
    const hist = Math.max(0, rawCnt - appCnt);
    historicalRetailerVisits += hist;

    if (rawCnt > 0) {
      if (r.village_id && assignedVillageIds.has(r.village_id)) {
        visitedSet.add(r.village_id);
      } else if (r.place) {
        const ids = villageIdsByName.get(normName(r.place));
        if (ids) ids.forEach((id) => visitedSet.add(id));
      }
    }
  }

  const historicalVisitsTotal = historicalFarmerVisits + historicalRetailerVisits;
  const totalActivities = activities.length + historicalVisitsTotal;

  // Lookup farmer/retailer names only for today's recent list (fast on mobile 4G)
  const recentSlice = todayRows.slice(0, 20);
  const farmerNameMap = new Map(allFarmers.map((f) => [f.id, f.name]));
  const retailerNameMap = new Map(allRetailers.map((r) => [r.id, r.firm_name]));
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
    totalActivities,
    appActivitiesCount: activities.length,
    historicalVisitsTotal,
    activitiesToday: todayRows.length,
    farmerVisits: appFarmerVisits + historicalFarmerVisits,
    mappedFarmersCount: scopedFarmers.length,
    retailerVisits: appRetailerVisits + historicalRetailerVisits,
    mappedRetailersCount: scopedRetailers.length,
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
