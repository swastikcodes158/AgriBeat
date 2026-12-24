import { EMPLOYEE_COLUMNS, REGION_NAME } from "@/lib/constants";
import { isExcludedLegacyFormField } from "@/lib/fieldConstants";
import { loadCachedDirectory } from "@/lib/offlineCache";
import {
  normalizeFarmerRow,
  normalizeRetailerRow,
  normalizeVillageMatchKey,
} from "@/lib/rowNormalizers";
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

export function normalizeVillageScope(
  scope: string | null | undefined
): "farmer" | "retailer" {
  return String(scope ?? "").trim().toLowerCase() === "retailer"
    ? "retailer"
    : "farmer";
}

export async function fetchFieldVillages(
  companyId: string,
  assignedEmpId?: string,
  scope?: "farmer" | "retailer"
): Promise<VillageBeat[]> {
  const supabase = getSupabaseClient();
  const colsFull =
    "id, company_id, region_name, district, taluka, tehsil, village_name, rabi_corn_potential_kg, kharif_corn_potential_kg, lat, lng, center_lat, center_lng, scope, assigned_emp_id, beat_day";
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

  let rows: VillageBeat[] = [];
  const fullRes = await runQuery(colsFull);
  if (!fullRes.error) {
    rows = (fullRes.data ?? []) as unknown as VillageBeat[];
  } else {
    const primary = await runQuery(colsExtended);
    if (!primary.error) {
      rows = (primary.data ?? []) as unknown as VillageBeat[];
    } else {
      const fallback = await runQuery(colsBase);
      if (fallback.error) {
        throw new Error(`Failed to load villages: ${fallback.error.message}`);
      }
      rows = (fallback.data ?? []) as unknown as VillageBeat[];
    }
  }

  const normalized = rows.map((v) => ({
    ...v,
    scope: normalizeVillageScope(v.scope),
  }));

  if (!scope) return normalized;
  return normalized.filter((v) => normalizeVillageScope(v.scope) === scope);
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
  scope?: "farmer" | "retailer";
}

function parseAddedVillageResponse(data: unknown): VillageBeat | null {
  if (Array.isArray(data) && data[0] && typeof data[0] === "object") {
    return data[0] as VillageBeat;
  }
  if (data && typeof data === "object") {
    const obj = data as Record<string, unknown>;
    if (typeof obj.error === "string" && obj.error.trim()) {
      throw new Error(obj.error.trim());
    }
    if (obj.village && typeof obj.village === "object") {
      return obj.village as VillageBeat;
    }
    if ("id" in obj && "village_name" in obj) {
      return data as VillageBeat;
    }
  }
  return null;
}

export async function addFieldVillage(
  input: AddFieldVillageInput
): Promise<VillageBeat> {
  const supabase = getSupabaseClient();
  const targetScope: "farmer" | "retailer" =
    input.scope === "retailer" ? "retailer" : "farmer";
  const safeLat =
    typeof input.lat === "number" && Number.isFinite(input.lat)
      ? input.lat
      : null;
  const safeLng =
    typeof input.lng === "number" && Number.isFinite(input.lng)
      ? input.lng
      : null;

  const baseParams = {
    p_company_id: input.companyId,
    p_emp_id: input.empId,
    p_region: REGION_NAME,
    p_district: input.district.trim(),
    p_tehsil: input.tehsil.trim(),
    p_village_name: input.villageName.trim(),
    p_rabi_corn_potential_kg: Number(input.rabiCornPotentialKg),
    p_kharif_corn_potential_kg: Number(input.kharifCornPotentialKg),
    p_lat: safeLat,
    p_lng: safeLng,
  };

  // Attempt 1: updated RPC with nullable center_lat/center_lng + scope
  const extendedParams = {
    ...baseParams,
    p_scope: targetScope,
    p_center_lat: safeLat,
    p_center_lng: safeLng,
  };

  const extendedRes = await supabase.rpc("add_field_village", extendedParams);
  if (!extendedRes.error) {
    const village = parseAddedVillageResponse(extendedRes.data);
    if (village) {
      return {
        ...village,
        scope: normalizeVillageScope(village.scope ?? targetScope),
      };
    }
  }

  // Attempt 2: legacy RPC signature without p_scope / p_center_lat / p_center_lng
  const legacyRes = await supabase.rpc("add_field_village", baseParams);
  if (!legacyRes.error) {
    const village = parseAddedVillageResponse(legacyRes.data);
    if (village) {
      // Best-effort update for scope & center coordinates on the saved row
      const patchPayload: Partial<VillageBeat> = { scope: targetScope };
      if (safeLat !== null) patchPayload.center_lat = safeLat;
      if (safeLng !== null) patchPayload.center_lng = safeLng;
      try {
        await supabase
          .from("villages_beat")
          .update(patchPayload)
          .eq("id", village.id);
      } catch {
        // Ignore if columns not yet added via SQL migration
      }
      return {
        ...village,
        scope: targetScope,
        center_lat: safeLat ?? village.center_lat ?? null,
        center_lng: safeLng ?? village.center_lng ?? null,
      };
    }
  }

  // Attempt 3: direct insert fallback (handles missing RPC or center_lat/center_lng constraint)
  const insertBase: Partial<VillageBeat> = {
    company_id: input.companyId,
    region_name: REGION_NAME,
    district: input.district.trim(),
    taluka: input.tehsil.trim(),
    village_name: input.villageName.trim(),
    lat: safeLat,
    lng: safeLng,
    assigned_emp_id: input.empId,
  };
  const insertWithNewCols: Partial<VillageBeat> = {
    ...insertBase,
    tehsil: input.tehsil.trim(),
    rabi_corn_potential_kg: Number(input.rabiCornPotentialKg),
    kharif_corn_potential_kg: Number(input.kharifCornPotentialKg),
    scope: targetScope,
    ...(safeLat !== null ? { center_lat: safeLat } : {}),
    ...(safeLng !== null ? { center_lng: safeLng } : {}),
  };

  const directFull = await supabase
    .from("villages_beat")
    .insert(insertWithNewCols)
    .select("*")
    .single();
  if (!directFull.error && directFull.data) {
    const v = directFull.data as unknown as VillageBeat;
    return { ...v, scope: normalizeVillageScope(v.scope ?? targetScope) };
  }

  const directMinimal = await supabase
    .from("villages_beat")
    .insert({
      ...insertBase,
      ...(safeLat !== null ? { center_lat: safeLat } : {}),
      ...(safeLng !== null ? { center_lng: safeLng } : {}),
    })
    .select("*")
    .single();

  if (!directMinimal.error && directMinimal.data) {
    const v = directMinimal.data as unknown as VillageBeat;
    return { ...v, scope: targetScope };
  }

  const errMsg =
    extendedRes.error?.message ||
    legacyRes.error?.message ||
    directFull.error?.message ||
    directMinimal.error?.message ||
    "Failed to add new village.";
  throw new Error(errMsg);
}

function normName(value: string | null | undefined): string {
  return normalizeVillageMatchKey(value);
}

function normMobile10(value: string | null | undefined): string {
  const digits = String(value ?? "").replace(/\D/g, "");
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

async function fetchCompanyFarmersPaginated(
  companyId: string,
  maxRows = 20000
): Promise<Farmer[]> {
  const supabase = getSupabaseClient();
  const pageSize = 1000;
  const out: Farmer[] = [];
  for (let offset = 0; offset < maxRows; offset += pageSize) {
    const { data, error: farmersError } = await supabase
      .from("farmers")
      .select("*")
      .eq("company_id", companyId)
      .order("id", { ascending: true })
      .range(offset, offset + pageSize - 1);
    if (farmersError) {
      console.error("farmersError:", farmersError);
      throw new Error(`Failed to load farmers: ${farmersError.message}`);
    }
    const batch = (data ?? []).map(normalizeFarmerRow);
    out.push(...batch);
    if (batch.length < pageSize) break;
  }
  return out;
}

async function fetchCompanyRetailersPaginated(
  companyId: string,
  maxRows = 10000
): Promise<Retailer[]> {
  const supabase = getSupabaseClient();
  const pageSize = 1000;
  const out: Retailer[] = [];
  for (let offset = 0; offset < maxRows; offset += pageSize) {
    const { data, error: retailersError } = await supabase
      .from("retailers")
      .select("*")
      .eq("company_id", companyId)
      .order("id", { ascending: true })
      .range(offset, offset + pageSize - 1);
    if (retailersError) {
      console.error("retailersError:", retailersError);
      throw new Error(`Failed to load retailers: ${retailersError.message}`);
    }
    const batch = (data ?? []).map(normalizeRetailerRow);
    out.push(...batch);
    if (batch.length < pageSize) break;
  }
  return out;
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
      if (vNameNorm && normName(f.village_name) === vNameNorm) return true;
      if (empId && f.emp_id === empId && !f.village_id && !f.village_name) {
        return true;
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
      if (vNameNorm && normName(r.place) === vNameNorm) return true;
      if (empId && r.emp_id === empId && !r.village_id && !r.place) {
        return true;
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
    } else if (f.village_name) {
      const ids = idByName.get(normName(f.village_name));
      if (ids && ids.length > 0) matchedId = ids[0];
    } else if (empId && f.emp_id === empId && villages[0]) {
      matchedId = villages[0].id;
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
    } else if (r.place) {
      const ids = idByName.get(normName(r.place));
      if (ids && ids.length > 0) matchedId = ids[0];
    } else if (empId && r.emp_id === empId && villages[0]) {
      matchedId = villages[0].id;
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
  const idSet = new Set(villageIds);
  const all = await fetchCompanyFarmersPaginated(companyId);
  const map: Record<string, number> = {};
  for (const row of all) {
    if (!row.village_id || !idSet.has(row.village_id)) continue;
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
    .select("*")
    .eq("company_id", companyId)
    .eq("mobile", mobile)
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }

  return data ? normalizeFarmerRow(data) : null;
}

export async function scanRetailerByMobile(
  companyId: string,
  mobile: string
): Promise<Retailer | null> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("retailers")
    .select("*")
    .eq("company_id", companyId)
    .eq("mobile", mobile)
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }

  return data ? normalizeRetailerRow(data) : null;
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
  rabiPotentialKg?: number | null;
  kharifPotentialKg?: number | null;
}

export async function upsertRetailerRecord(
  input: SaveRetailerInput
): Promise<Retailer> {
  const supabase = getSupabaseClient();

  const buildPotentialFields = (): Partial<Retailer> => {
    const extra: Partial<Retailer> = {};
    if (
      typeof input.rabiPotentialKg === "number" &&
      Number.isFinite(input.rabiPotentialKg)
    ) {
      extra.rabi_potential_kg = input.rabiPotentialKg;
    }
    if (
      typeof input.kharifPotentialKg === "number" &&
      Number.isFinite(input.kharifPotentialKg)
    ) {
      extra.kharif_potential_kg = input.kharifPotentialKg;
    }
    return extra;
  };

  if (input.existingId) {
    const updatePayload: Partial<Retailer> = {
      firm_name: input.firmName.trim(),
      place: input.place.trim() || null,
      village_id: input.villageId,
    };
    // Preserve existing kh27_sales_plan when not explicitly passed from /field
    if (input.kh27SalesPlan !== undefined) {
      updatePayload.kh27_sales_plan = input.kh27SalesPlan;
    }

    const potFields = buildPotentialFields();
    if (Object.keys(potFields).length > 0) {
      const withPot = await supabase
        .from("retailers")
        .update({ ...updatePayload, ...potFields })
        .eq("id", input.existingId)
        .select("*")
        .single();
      if (!withPot.error && withPot.data) {
        return normalizeRetailerRow(withPot.data);
      }
    }

    const { data, error } = await supabase
      .from("retailers")
      .update(updatePayload)
      .eq("id", input.existingId)
      .select("*")
      .single();

    if (error) {
      throw new Error(`Retailer update failed: ${error.message}`);
    }
    return normalizeRetailerRow(data);
  }

  const insertBase: Partial<Retailer> = {
    company_id: input.companyId,
    mobile: input.mobile,
    firm_name: input.firmName.trim(),
    place: input.place.trim() || null,
    village_id: input.villageId,
    kh27_sales_plan: input.kh27SalesPlan ?? null,
  };

  const potFields = buildPotentialFields();
  if (Object.keys(potFields).length > 0) {
    const withPot = await supabase
      .from("retailers")
      .insert({ ...insertBase, ...potFields })
      .select("*")
      .single();
    if (!withPot.error && withPot.data) {
      return normalizeRetailerRow(withPot.data);
    }
  }

  const { data, error } = await supabase
    .from("retailers")
    .insert(insertBase)
    .select("*")
    .single();

  if (error) {
    throw new Error(`Retailer save failed: ${error.message}`);
  }
  return normalizeRetailerRow(data);
}

export interface LatestActivityWithEmployee {
  activity: Activity;
  empName: string | null;
}

/**
 * Fetches the most recent activity record for a scanned retailer mobile/id
 * along with the visiting employee's name for repeat-visit history display.
 */
export async function fetchLatestRetailerActivity(
  companyId: string,
  mobile: string,
  retailerId?: string | null
): Promise<LatestActivityWithEmployee | null> {
  const supabase = getSupabaseClient();
  const colsWithCreatedAt =
    "id, company_id, emp_id, village_id, activity_type, sub_type, hybrid_name, farmer_id, retailer_id, subject_mobile, custom_responses_json, gps_lat, gps_lng, gps_verified, point_awarded, activity_date, created_at";
  const colsBase =
    "id, company_id, emp_id, village_id, activity_type, sub_type, hybrid_name, farmer_id, retailer_id, subject_mobile, custom_responses_json, gps_lat, gps_lng, gps_verified, point_awarded, activity_date";

  const fetchRow = async (cols: string, orderCol: string) => {
    let q = supabase.from("activities").select(cols).eq("company_id", companyId);
    if (retailerId && mobile) {
      q = q.or(`subject_mobile.eq.${mobile},retailer_id.eq.${retailerId}`);
    } else if (retailerId) {
      q = q.eq("retailer_id", retailerId);
    } else {
      q = q.eq("subject_mobile", mobile);
    }
    return q.order(orderCol, { ascending: false }).limit(1).maybeSingle();
  };

  let row: Activity | null = null;
  const primary = await fetchRow(colsWithCreatedAt, "created_at");
  if (!primary.error) {
    row = (primary.data as unknown as Activity | null) ?? null;
  } else {
    const fallback = await fetchRow(colsBase, "activity_date");
    if (!fallback.error) {
      row = (fallback.data as unknown as Activity | null) ?? null;
    }
  }

  if (!row) return null;

  let empName: string | null = null;
  if (row.emp_id) {
    const { data: empRow } = await supabase
      .from("employees")
      .select("name")
      .eq("id", row.emp_id)
      .maybeSingle();
    if (empRow && typeof empRow.name === "string" && empRow.name.trim()) {
      empName = empRow.name.trim();
    }
  }

  return { activity: row, empName };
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
  maxRows = 20000
): Promise<Farmer[]> {
  return fetchCompanyFarmersPaginated(companyId, maxRows);
}

export async function fetchAllRetailersForCache(
  companyId: string,
  maxRows = 10000
): Promise<Retailer[]> {
  return fetchCompanyRetailersPaginated(companyId, maxRows);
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
    fetchCompanyFarmersPaginated(companyId).catch((err) => {
      console.error("Failed to load farmers for dashboard:", err);
      return [] as Farmer[];
    }),
    fetchCompanyRetailersPaginated(companyId).catch((err) => {
      console.error("Failed to load retailers for dashboard:", err);
      return [] as Retailer[];
    }),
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
    } else if (typeLower.includes("demo") || typeLower.includes("collection")) {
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

export type DrilldownCategory = "farmers" | "retailers" | "demo" | "presa_posa";

export interface FarmerDrilldownRow {
  id: string;
  name: string;
  mobile: string;
  villageName: string;
  district: string;
  isLgUser: boolean;
  kh26Pkts: number;
  kh27PlannedPkts: number;
  visits: number;
}

export interface RetailerDrilldownRow {
  id: string;
  firmName: string;
  mobile: string;
  place: string;
  taluka: string;
  distributor: string;
  kh27SalesPlan: string;
  counterPotentialKg: number | null;
  kh26SalesKg: number | null;
  visits: number;
}

export interface DemoDrilldownRow {
  id: string;
  title: string;
  villageName: string;
  hybridName: string;
  activityDate: string;
  remarks: string;
}

export interface PresaPosaDrilldownRow {
  id: string;
  campaign: "PRESA" | "POSA";
  title: string;
  mobile: string;
  villageName: string;
  activityDate: string;
}

export interface ActivityDrilldownData {
  farmers: FarmerDrilldownRow[];
  retailers: RetailerDrilldownRow[];
  demo: DemoDrilldownRow[];
  presaPosa: PresaPosaDrilldownRow[];
  fromCache: boolean;
}

function readJsonStr(obj: unknown, keys: string[]): string {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return "";
  const rec = obj as Record<string, unknown>;
  for (const key of keys) {
    const val = rec[key];
    if (typeof val === "string" && val.trim()) return val.trim();
  }
  return "";
}

export async function fetchActivityDrilldownData(
  companyId: string,
  empId: string,
  villages: VillageBeat[],
  isOnline: boolean
): Promise<ActivityDrilldownData> {
  type DrilldownActivityRow = {
    id: string;
    activity_type: string;
    sub_type: string | null;
    hybrid_name: string | null;
    farmer_id: string | null;
    retailer_id: string | null;
    subject_mobile: string | null;
    village_id: string | null;
    custom_responses_json: Json;
    activity_date: string;
  };

  let fromCache = false;
  let allFarmers: Farmer[] = [];
  let allRetailers: Retailer[] = [];
  let activities: DrilldownActivityRow[] = [];

  if (isOnline) {
    try {
      const supabase = getSupabaseClient();
      const [actList, farmersList, retailersList] = await Promise.all([
        (async () => {
          const list: DrilldownActivityRow[] = [];
          const pageSize = 1000;
          const maxRows = 10000;
          for (let offset = 0; offset < maxRows; offset += pageSize) {
            const { data, error } = await supabase
              .from("activities")
              .select(
                "id, activity_type, sub_type, hybrid_name, farmer_id, retailer_id, subject_mobile, village_id, custom_responses_json, activity_date"
              )
              .eq("company_id", companyId)
              .eq("emp_id", empId)
              .order("activity_date", { ascending: false })
              .range(offset, offset + pageSize - 1);
            if (error) throw new Error(error.message);
            const batch = (data ?? []) as DrilldownActivityRow[];
            list.push(...batch);
            if (batch.length < pageSize) break;
          }
          return list;
        })(),
        fetchCompanyFarmersPaginated(companyId),
        fetchCompanyRetailersPaginated(companyId),
      ]);
      activities = actList;
      allFarmers = farmersList;
      allRetailers = retailersList;
    } catch {
      const cached = loadCachedDirectory(companyId, empId);
      if (cached) {
        fromCache = true;
        allFarmers = cached.farmers.map(normalizeFarmerRow);
        allRetailers = cached.retailers.map(normalizeRetailerRow);
      }
    }
  } else {
    const cached = loadCachedDirectory(companyId, empId);
    if (cached) {
      fromCache = true;
      allFarmers = cached.farmers.map(normalizeFarmerRow);
      allRetailers = cached.retailers.map(normalizeRetailerRow);
    }
  }

  const assignedVillageIds = new Set(villages.map((v) => v.id).filter(Boolean));
  const villageById = new Map(villages.map((v) => [v.id, v]));
  const villageIdsByName = new Map<string, string[]>();
  const villageByName = new Map<string, VillageBeat>();

  for (const v of villages) {
    const key = normName(v.village_name);
    if (!key) continue;
    const list = villageIdsByName.get(key) ?? [];
    list.push(v.id);
    villageIdsByName.set(key, list);
    if (!villageByName.has(key)) villageByName.set(key, v);
  }

  const farmerById = new Map(allFarmers.map((f) => [f.id, f]));
  const retailerById = new Map(allRetailers.map((r) => [r.id, r]));

  const appFarmerByMobile = new Map<string, number>();
  const appRetailerByMobile = new Map<string, number>();
  const farmerActivityByMobile = new Map<string, DrilldownActivityRow>();
  const retailerActivityByMobile = new Map<string, DrilldownActivityRow>();

  const demo: DemoDrilldownRow[] = [];
  const presaPosa: PresaPosaDrilldownRow[] = [];

  for (const a of activities) {
    const typeLower = String(a.activity_type ?? "").trim().toLowerCase();
    const mob = normMobile10(a.subject_mobile);
    const villageObj = a.village_id ? villageById.get(a.village_id) : undefined;
    const villageName =
      villageObj?.village_name ||
      readJsonStr(a.custom_responses_json, ["village_name", "village"]) ||
      "—";

    if (typeLower.includes("retailer")) {
      if (mob) {
        appRetailerByMobile.set(mob, (appRetailerByMobile.get(mob) ?? 0) + 1);
        if (!retailerActivityByMobile.has(mob)) retailerActivityByMobile.set(mob, a);
      }
    } else if (typeLower.includes("demo") || typeLower.includes("collection")) {
      const linkedFarmer = a.farmer_id ? farmerById.get(a.farmer_id) : undefined;
      const title =
        linkedFarmer?.name ||
        readJsonStr(a.custom_responses_json, [
          "plot_name",
          "farmer_name",
          "name",
        ]) ||
        a.sub_type ||
        a.hybrid_name ||
        "Demo Plot";
      const remarks =
        readJsonStr(a.custom_responses_json, [
          "remarks",
          "notes",
          "status",
          "observation",
        ]) ||
        a.sub_type ||
        "";
      demo.push({
        id: a.id,
        title,
        villageName: villageName || linkedFarmer?.village_name || "—",
        hybridName:
          a.hybrid_name ||
          readJsonStr(a.custom_responses_json, ["hybrid_name", "hybrid"]) ||
          "—",
        activityDate: a.activity_date,
        remarks,
      });
    } else if (typeLower.includes("presa") || typeLower.includes("posa")) {
      const campaign: "PRESA" | "POSA" = typeLower.includes("posa")
        ? "POSA"
        : "PRESA";
      const linkedFarmer = a.farmer_id ? farmerById.get(a.farmer_id) : undefined;
      const title =
        readJsonStr(a.custom_responses_json, [
          "host_farmer_name",
          "group_name",
          "farmer_name",
          "meeting_type",
        ]) ||
        linkedFarmer?.name ||
        a.sub_type ||
        a.hybrid_name ||
        campaign;
      const mobile =
        readJsonStr(a.custom_responses_json, ["host_farmer_mobile"]) ||
        normMobile10(a.subject_mobile) ||
        "";
      presaPosa.push({
        id: a.id,
        campaign,
        title,
        mobile,
        villageName,
        activityDate: a.activity_date,
      });
    } else if (typeLower.includes("farmer")) {
      if (mob) {
        appFarmerByMobile.set(mob, (appFarmerByMobile.get(mob) ?? 0) + 1);
        if (!farmerActivityByMobile.has(mob)) farmerActivityByMobile.set(mob, a);
      }
    }
  }

  // Scope & merge farmers
  const seenFarmerMobiles = new Set<string>();
  const farmers: FarmerDrilldownRow[] = [];

  for (const f of allFarmers) {
    const inScope =
      (f.emp_id && f.emp_id === empId) ||
      (f.village_id && assignedVillageIds.has(f.village_id)) ||
      (f.village_name && villageIdsByName.has(normName(f.village_name)));
    if (!inScope) continue;

    const mob = normMobile10(f.mobile);
    if (mob) seenFarmerMobiles.add(mob);

    const matchedVillage =
      (f.village_id ? villageById.get(f.village_id) : undefined) ||
      (f.village_name ? villageByName.get(normName(f.village_name)) : undefined);
    const appCnt = mob ? (appFarmerByMobile.get(mob) ?? 0) : 0;
    const rawCnt = Math.max(0, Number(f.survey_count ?? 0));
    const visits = Math.max(rawCnt, appCnt);
    const isLgUser =
      f.is_lg_user === true ||
      String(f.user_status ?? "").toLowerCase() === "user farmer" ||
      Number(f.kh26_pkts ?? 0) > 0;

    farmers.push({
      id: f.id,
      name: f.name || "Farmer",
      mobile: mob || String(f.mobile ?? "").trim(),
      villageName: f.village_name || matchedVillage?.village_name || "—",
      district: f.district || matchedVillage?.district || "",
      isLgUser,
      kh26Pkts: Math.max(0, Number(f.kh26_pkts ?? 0)),
      kh27PlannedPkts: Math.max(0, Number(f.kh27_planned_pkts ?? 0)),
      visits,
    });
  }

  // Include any farmer-visit activities whose mobile isn't in scoped farmers yet
  for (const [mob, a] of farmerActivityByMobile.entries()) {
    if (seenFarmerMobiles.has(mob)) continue;
    const linked = a.farmer_id ? farmerById.get(a.farmer_id) : undefined;
    const matchedVillage = a.village_id ? villageById.get(a.village_id) : undefined;
    farmers.push({
      id: `act-${a.id}`,
      name:
        linked?.name ||
        readJsonStr(a.custom_responses_json, ["farmer_name", "name"]) ||
        "Farmer",
      mobile: mob,
      villageName: matchedVillage?.village_name || linked?.village_name || "—",
      district: matchedVillage?.district || linked?.district || "",
      isLgUser:
        linked?.is_lg_user === true ||
        String(linked?.user_status ?? "").toLowerCase() === "user farmer" ||
        Number(linked?.kh26_pkts ?? 0) > 0,
      kh26Pkts: Math.max(0, Number(linked?.kh26_pkts ?? 0)),
      kh27PlannedPkts: Math.max(0, Number(linked?.kh27_planned_pkts ?? 0)),
      visits: appFarmerByMobile.get(mob) ?? 1,
    });
  }

  farmers.sort((a, b) => b.visits - a.visits || a.name.localeCompare(b.name));

  // Scope & merge retailers
  const seenRetailerMobiles = new Set<string>();
  const retailers: RetailerDrilldownRow[] = [];

  for (const r of allRetailers) {
    const inScope =
      (r.emp_id && r.emp_id === empId) ||
      (r.village_id && assignedVillageIds.has(r.village_id)) ||
      (r.place && villageIdsByName.has(normName(r.place)));
    if (!inScope) continue;

    const mob = normMobile10(r.mobile);
    if (mob) seenRetailerMobiles.add(mob);

    const matchedVillage =
      (r.village_id ? villageById.get(r.village_id) : undefined) ||
      (r.place ? villageByName.get(normName(r.place)) : undefined);
    const appCnt = mob ? (appRetailerByMobile.get(mob) ?? 0) : 0;
    const rawCnt = Math.max(0, Number(r.survey_count ?? 0));
    const visits = Math.max(rawCnt, appCnt);

    retailers.push({
      id: r.id,
      firmName: r.firm_name || "Retailer",
      mobile: mob || String(r.mobile ?? "").trim(),
      place: r.place || matchedVillage?.village_name || "—",
      taluka: r.taluka || getVillageTehsil(matchedVillage) || "",
      distributor: r.distributor || "",
      kh27SalesPlan:
        r.kh27_sales_plan !== null && r.kh27_sales_plan !== undefined
          ? String(r.kh27_sales_plan).trim()
          : "",
      counterPotentialKg:
        typeof r.counter_potential_kg === "number" ? r.counter_potential_kg : null,
      kh26SalesKg: typeof r.kh26_sales_kg === "number" ? r.kh26_sales_kg : null,
      visits,
    });
  }

  // Include any retailer-visit activities whose mobile isn't in scoped retailers yet
  for (const [mob, a] of retailerActivityByMobile.entries()) {
    if (seenRetailerMobiles.has(mob)) continue;
    const linked = a.retailer_id ? retailerById.get(a.retailer_id) : undefined;
    const matchedVillage = a.village_id ? villageById.get(a.village_id) : undefined;
    retailers.push({
      id: `act-${a.id}`,
      firmName:
        linked?.firm_name ||
        readJsonStr(a.custom_responses_json, ["firm_name", "name"]) ||
        "Retailer",
      mobile: mob,
      place: linked?.place || matchedVillage?.village_name || "—",
      taluka: linked?.taluka || getVillageTehsil(matchedVillage) || "",
      distributor: linked?.distributor || "",
      kh27SalesPlan:
        linked?.kh27_sales_plan !== null && linked?.kh27_sales_plan !== undefined
          ? String(linked.kh27_sales_plan).trim()
          : "",
      counterPotentialKg:
        typeof linked?.counter_potential_kg === "number"
          ? linked.counter_potential_kg
          : null,
      kh26SalesKg:
        typeof linked?.kh26_sales_kg === "number" ? linked.kh26_sales_kg : null,
      visits: appRetailerByMobile.get(mob) ?? 1,
    });
  }

  retailers.sort(
    (a, b) => b.visits - a.visits || a.firmName.localeCompare(b.firmName)
  );

  return {
    farmers,
    retailers,
    demo,
    presaPosa,
    fromCache,
  };
}
