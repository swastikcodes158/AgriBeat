import { NextResponse, type NextRequest } from "next/server";
import { getDownlineEmployeeIds } from "@/lib/adminAnalytics";
import { EMPLOYEE_COLUMNS, REGION_NAME } from "@/lib/constants";
import { isZonalHeadDesignation } from "@/lib/routing";
import { requireAdminSession } from "@/lib/serverAuth";
import { getSupabaseAdminClient } from "@/lib/supabaseAdmin";
import type {
  Activity,
  Employee,
  Farmer,
  Retailer,
  VillageBeat,
} from "@/types/database";

const PAGE_SIZE = 1000;

async function fetchPaginated<T>(
  fetchPage: (from: number, to: number) => Promise<T[]>,
  maxRows = 10000
): Promise<T[]> {
  const all: T[] = [];
  for (let offset = 0; offset < maxRows; offset += PAGE_SIZE) {
    const batch = await fetchPage(offset, offset + PAGE_SIZE - 1);
    all.push(...batch);
    if (batch.length < PAGE_SIZE) break;
  }
  return all;
}

export async function GET(request: NextRequest) {
  const auth = await requireAdminSession(request);
  if (!auth.ok) return auth.response;

  try {
    const supabase = getSupabaseAdminClient();
    const companyId = auth.session.company_id;

    const { data: empData, error: empErr } = await supabase
      .from("employees")
      .select(EMPLOYEE_COLUMNS)
      .eq("company_id", companyId)
      .eq("region_name", REGION_NAME)
      .order("name", { ascending: true });

    if (empErr) {
      return NextResponse.json(
        { error: `Failed to load employees: ${empErr.message}` },
        { status: 500 }
      );
    }

    const allEmployees = (empData ?? []) as Employee[];
    const isZonalHead = isZonalHeadDesignation(auth.session.designation);
    const downlineIds = getDownlineEmployeeIds(auth.session.id, allEmployees);
    const scopedEmployees = isZonalHead
      ? allEmployees
      : allEmployees.filter((e) => downlineIds.has(e.id));

    const [allVillages, allFarmers, allRetailers, actResult] = await Promise.all([
      (async () => {
        const colsExtended =
          "id, company_id, region_name, district, taluka, tehsil, village_name, rabi_corn_potential_kg, kharif_corn_potential_kg, lat, lng, assigned_emp_id, beat_day";
        const colsBase =
          "id, company_id, region_name, district, taluka, village_name, lat, lng, assigned_emp_id, beat_day";
        try {
          return await fetchPaginated<VillageBeat>(async (from, to) => {
            const { data, error } = await supabase
              .from("villages_beat")
              .select(colsExtended)
              .eq("company_id", companyId)
              .eq("region_name", REGION_NAME)
              .order("district", { ascending: true })
              .order("village_name", { ascending: true })
              .range(from, to);
            if (error) throw new Error(error.message);
            return (data ?? []) as unknown as VillageBeat[];
          });
        } catch {
          return fetchPaginated<VillageBeat>(async (from, to) => {
            const { data, error } = await supabase
              .from("villages_beat")
              .select(colsBase)
              .eq("company_id", companyId)
              .eq("region_name", REGION_NAME)
              .order("district", { ascending: true })
              .order("village_name", { ascending: true })
              .range(from, to);
            if (error) throw new Error(`Failed to load villages: ${error.message}`);
            return (data ?? []) as unknown as VillageBeat[];
          });
        }
      })(),
      (async () => {
        const colsExtended =
          "id, company_id, emp_id, mobile, name, village_id, village_name, district, total_acres, user_status, is_lg_user, kh26_pkts, kh27_planned_pkts, survey_count, last_visited_at";
        const colsBase =
          "id, company_id, mobile, name, village_id, total_acres, user_status, kh26_pkts, kh27_planned_pkts, survey_count, last_visited_at";
        try {
          return await fetchPaginated<Farmer>(async (from, to) => {
            const { data, error } = await supabase
              .from("farmers")
              .select(colsExtended)
              .eq("company_id", companyId)
              .range(from, to);
            if (error) throw new Error(error.message);
            return (data ?? []) as unknown as Farmer[];
          });
        } catch {
          return fetchPaginated<Farmer>(async (from, to) => {
            const { data, error } = await supabase
              .from("farmers")
              .select(colsBase)
              .eq("company_id", companyId)
              .range(from, to);
            if (error) throw new Error(`Failed to load farmers: ${error.message}`);
            return (data ?? []) as unknown as Farmer[];
          });
        }
      })(),
      (async () => {
        const colsExtended =
          "id, company_id, emp_id, mobile, firm_name, place, district, village_id, kh27_sales_plan, counter_potential_kg, survey_count, last_visited_at";
        const colsBase =
          "id, company_id, mobile, firm_name, place, village_id, kh27_sales_plan, survey_count, last_visited_at";
        try {
          return await fetchPaginated<Retailer>(async (from, to) => {
            const { data, error } = await supabase
              .from("retailers")
              .select(colsExtended)
              .eq("company_id", companyId)
              .range(from, to);
            if (error) throw new Error(error.message);
            return (data ?? []) as unknown as Retailer[];
          });
        } catch {
          return fetchPaginated<Retailer>(async (from, to) => {
            const { data, error } = await supabase
              .from("retailers")
              .select(colsBase)
              .eq("company_id", companyId)
              .range(from, to);
            if (error) throw new Error(`Failed to load retailers: ${error.message}`);
            return (data ?? []) as unknown as Retailer[];
          });
        }
      })(),
      (async () => {
        const colsWithCreatedAt =
          "id, company_id, emp_id, village_id, activity_type, sub_type, hybrid_name, farmer_id, retailer_id, subject_mobile, custom_responses_json, gps_lat, gps_lng, gps_verified, point_awarded, activity_date, created_at";
        const colsBase =
          "id, company_id, emp_id, village_id, activity_type, sub_type, hybrid_name, farmer_id, retailer_id, subject_mobile, custom_responses_json, gps_lat, gps_lng, gps_verified, point_awarded, activity_date";
        try {
          const activities = await fetchPaginated<Activity>(async (from, to) => {
            const { data, error } = await supabase
              .from("activities")
              .select(colsWithCreatedAt)
              .eq("company_id", companyId)
              .order("activity_date", { ascending: false })
              .range(from, to);
            if (error) throw new Error(error.message);
            return (data ?? []) as unknown as Activity[];
          });
          return { activities, hasCreatedAtAudit: true };
        } catch {
          const activities = await fetchPaginated<Activity>(async (from, to) => {
            const { data, error } = await supabase
              .from("activities")
              .select(colsBase)
              .eq("company_id", companyId)
              .order("activity_date", { ascending: false })
              .range(from, to);
            if (error) throw new Error(`Failed to load activities: ${error.message}`);
            return (data ?? []) as unknown as Activity[];
          });
          return { activities, hasCreatedAtAudit: false };
        }
      })(),
    ]);

    // ZONAL_HEAD sees ALL company master data (so unmapped preloaded farmers/retailers/villages are never hidden).
    // TBM / SO_SA strictly scopes to downline subtree + matched village_name / place / district.
    const norm = (s: string | null | undefined) =>
      String(s ?? "").trim().toLowerCase();

    const scopedVillages = isZonalHead
      ? allVillages
      : allVillages.filter(
          (v) => v.assigned_emp_id && downlineIds.has(v.assigned_emp_id)
        );
    const scopedVillageIds = new Set(scopedVillages.map((v) => v.id));
    const scopedVillageNames = new Set(
      scopedVillages.map((v) => norm(v.village_name)).filter(Boolean)
    );
    const scopedDistricts = new Set(
      scopedVillages.map((v) => norm(v.district)).filter(Boolean)
    );

    const scopedActivities = isZonalHead
      ? actResult.activities
      : actResult.activities.filter((a) => downlineIds.has(a.emp_id));

    const touchedFarmerIds = new Set(
      scopedActivities.map((a) => a.farmer_id).filter(Boolean) as string[]
    );
    const touchedRetailerIds = new Set(
      scopedActivities.map((a) => a.retailer_id).filter(Boolean) as string[]
    );

    const scopedFarmers = isZonalHead
      ? allFarmers
      : allFarmers.filter((f) => {
          if (f.emp_id && downlineIds.has(f.emp_id)) return true;
          if (f.village_id && scopedVillageIds.has(f.village_id)) return true;
          if (touchedFarmerIds.has(f.id)) return true;
          if (f.village_name && scopedVillageNames.has(norm(f.village_name))) {
            return true;
          }
          if (f.district && scopedDistricts.has(norm(f.district))) return true;
          return false;
        });

    const scopedRetailers = isZonalHead
      ? allRetailers
      : allRetailers.filter((r) => {
          if (r.emp_id && downlineIds.has(r.emp_id)) return true;
          if (r.village_id && scopedVillageIds.has(r.village_id)) return true;
          if (touchedRetailerIds.has(r.id)) return true;
          if (r.place && scopedVillageNames.has(norm(r.place))) return true;
          if (r.district && scopedDistricts.has(norm(r.district))) return true;
          return false;
        });

    return NextResponse.json({
      employees: scopedEmployees,
      villages: scopedVillages,
      farmers: scopedFarmers,
      retailers: scopedRetailers,
      activities: scopedActivities,
      hasCreatedAtAudit: actResult.hasCreatedAtAudit,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to load admin dataset.",
      },
      { status: 500 }
    );
  }
}
