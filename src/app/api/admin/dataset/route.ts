import { NextResponse, type NextRequest } from "next/server";
import { getDownlineEmployeeIds } from "@/lib/adminAnalytics";
import { EMPLOYEE_COLUMNS, REGION_NAME } from "@/lib/constants";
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
    const downlineIds = getDownlineEmployeeIds(auth.session.id, allEmployees);
    const scopedEmployees = allEmployees.filter((e) => downlineIds.has(e.id));

    const [allVillages, allFarmers, allRetailers, actResult] = await Promise.all([
      fetchPaginated<VillageBeat>(async (from, to) => {
        const { data, error } = await supabase
          .from("villages_beat")
          .select(
            "id, company_id, region_name, district, taluka, village_name, lat, lng, assigned_emp_id, beat_day"
          )
          .eq("company_id", companyId)
          .eq("region_name", REGION_NAME)
          .order("district", { ascending: true })
          .order("village_name", { ascending: true })
          .range(from, to);
        if (error) throw new Error(`Failed to load villages: ${error.message}`);
        return (data ?? []) as VillageBeat[];
      }),
      fetchPaginated<Farmer>(async (from, to) => {
        const { data, error } = await supabase
          .from("farmers")
          .select(
            "id, company_id, mobile, name, village_id, total_acres, user_status, kh26_pkts, kh27_planned_pkts, survey_count, last_visited_at"
          )
          .eq("company_id", companyId)
          .range(from, to);
        if (error) throw new Error(`Failed to load farmers: ${error.message}`);
        return (data ?? []) as Farmer[];
      }),
      fetchPaginated<Retailer>(async (from, to) => {
        const { data, error } = await supabase
          .from("retailers")
          .select(
            "id, company_id, mobile, firm_name, place, village_id, kh27_sales_plan, survey_count, last_visited_at"
          )
          .eq("company_id", companyId)
          .range(from, to);
        if (error) throw new Error(`Failed to load retailers: ${error.message}`);
        return (data ?? []) as Retailer[];
      }),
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

    // Strictly enforce downline scoping on the server so out-of-scope data never leaves the backend
    const scopedVillages = allVillages.filter(
      (v) => v.assigned_emp_id && downlineIds.has(v.assigned_emp_id)
    );
    const scopedVillageIds = new Set(scopedVillages.map((v) => v.id));
    const scopedActivities = actResult.activities.filter((a) =>
      downlineIds.has(a.emp_id)
    );
    const touchedFarmerIds = new Set(
      scopedActivities.map((a) => a.farmer_id).filter(Boolean) as string[]
    );
    const touchedRetailerIds = new Set(
      scopedActivities.map((a) => a.retailer_id).filter(Boolean) as string[]
    );
    const scopedFarmers = allFarmers.filter(
      (f) =>
        (f.village_id ? scopedVillageIds.has(f.village_id) : false) ||
        touchedFarmerIds.has(f.id)
    );
    const scopedRetailers = allRetailers.filter(
      (r) =>
        (r.village_id ? scopedVillageIds.has(r.village_id) : false) ||
        touchedRetailerIds.has(r.id)
    );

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
