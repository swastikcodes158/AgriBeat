import { NextResponse, type NextRequest } from "next/server";
import { getDownlineEmployeeIds } from "@/lib/adminAnalytics";
import { EMPLOYEE_COLUMNS } from "@/lib/constants";
import {
  normalizeFarmerRow,
  normalizeRetailerRow,
  normalizeVillageMatchKey,
} from "@/lib/rowNormalizers";
import {
  CACHE_TTL_VILLAGES_SEC,
  cacheKeyVillages,
  cacheReadThrough,
} from "@/lib/serverCache";
import {
  requireAdminSession,
  resolveServerHierarchyPermissions,
} from "@/lib/serverAuth";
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

    // Resolve custom positions + editor & root-scope permissions strictly server-side
    const permissions =
      auth.permissions ??
      (await resolveServerHierarchyPermissions(auth.session));

    // Fetch all company employees (supports optional position_id, device lock & rejection cols)
    let allEmployees: Employee[] = [];
    const empSelectAttempts = [
      `${EMPLOYEE_COLUMNS}, position_id, profile_name_confirmed, active_device_id, active_device_info, device_locked_at, rejected_at, rejection_reason`,
      `${EMPLOYEE_COLUMNS}, position_id, active_device_id, active_device_info, device_locked_at, rejected_at, rejection_reason`,
      `${EMPLOYEE_COLUMNS}, position_id, active_device_id, active_device_info, device_locked_at`,
      `${EMPLOYEE_COLUMNS}, active_device_id, active_device_info, device_locked_at`,
      `${EMPLOYEE_COLUMNS}, position_id`,
      EMPLOYEE_COLUMNS,
    ];
    let lastEmpErr: string | null = null;
    for (const cols of empSelectAttempts) {
      const res = await supabase
        .from("employees")
        .select(cols)
        .eq("company_id", companyId)
        .order("name", { ascending: true });
      if (!res.error) {
        allEmployees = (res.data ?? []) as unknown as Employee[];
        lastEmpErr = null;
        break;
      }
      lastEmpErr = res.error.message;
    }
    if (lastEmpErr) {
      return NextResponse.json(
        { error: `Failed to load employees: ${lastEmpErr}` },
        { status: 500 }
      );
    }

    // Strict recursive downline traversal matching get_downline_employee_ids(company_id, currentUser.id).
    // Falls back to company-wide scope for root / rank_level <= 1 Business Heads,
    // or top-tier leadership accounts when no subtree edges exist yet.
    const downlineIds = getDownlineEmployeeIds(auth.session.id, allEmployees);
    const hasSubtreeEdges = downlineIds.size > 1;
    const callerRank = permissions.currentPosition?.rank_level;
    const isCompanyWideScope =
      permissions.isCompanyRootAdmin ||
      (typeof callerRank === "number" && callerRank <= 1) ||
      (permissions.canEditHierarchy && !hasSubtreeEdges);

    const canAdoptOrphans =
      permissions.canEditHierarchy ||
      (typeof callerRank === "number" && callerRank <= 2);

    const scopedEmployees = isCompanyWideScope
      ? allEmployees
      : allEmployees.filter(
          (e) =>
            downlineIds.has(e.id) ||
            (canAdoptOrphans &&
              (!e.manager_id || e.manager_id.trim().length === 0))
        );

    const [allVillages, allFarmers, allRetailers, actResult] = await Promise.all([
      cacheReadThrough<VillageBeat[]>(
        cacheKeyVillages(companyId),
        CACHE_TTL_VILLAGES_SEC,
        async () => {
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
                .order("district", { ascending: true })
                .order("village_name", { ascending: true })
                .range(from, to);
              if (error) throw new Error(`Failed to load villages: ${error.message}`);
              return (data ?? []) as unknown as VillageBeat[];
            });
          }
        }
      ).then((r) => r.data),
      fetchPaginated<Farmer>(async (from, to) => {
        const { data, error: farmersError } = await supabase
          .from("farmers")
          .select("*")
          .eq("company_id", companyId)
          .order("id", { ascending: true })
          .range(from, to);
        if (farmersError) {
          console.error("farmersError:", farmersError);
          throw new Error(`Failed to load farmers: ${farmersError.message}`);
        }
        return (data ?? []).map(normalizeFarmerRow);
      }, 25000),
      fetchPaginated<Retailer>(async (from, to) => {
        const { data, error } = await supabase
          .from("retailers")
          .select("*")
          .eq("company_id", companyId)
          .order("id", { ascending: true })
          .range(from, to);
        if (error) throw new Error(`Failed to load retailers: ${error.message}`);
        return (data ?? []).map(normalizeRetailerRow);
      }, 15000),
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

    // Full company-wide view for root/super-admin accounts (and top leaders with no subtree edges yet).
    // All other leaders see strictly their recursive downline subtree.
    const norm = (s: string | null | undefined) => normalizeVillageMatchKey(s);

    const scopedVillages = isCompanyWideScope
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

    const scopedActivities = isCompanyWideScope
      ? actResult.activities
      : actResult.activities.filter((a) => downlineIds.has(a.emp_id));

    const touchedFarmerIds = new Set(
      scopedActivities.map((a) => a.farmer_id).filter(Boolean) as string[]
    );
    const touchedRetailerIds = new Set(
      scopedActivities.map((a) => a.retailer_id).filter(Boolean) as string[]
    );

    const scopedFarmers = isCompanyWideScope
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

    const scopedRetailers = isCompanyWideScope
      ? allRetailers
      : allRetailers.filter((r) => {
          if (r.emp_id && downlineIds.has(r.emp_id)) return true;
          if (r.village_id && scopedVillageIds.has(r.village_id)) return true;
          if (touchedRetailerIds.has(r.id)) return true;
          if (r.place && scopedVillageNames.has(norm(r.place))) return true;
          if (r.district && scopedDistricts.has(norm(r.district))) return true;
          return false;
        });

    // Also load form_fields via service_role so Form Builder never hits client RLS errors
    let formFields: unknown[] = [];
    let hasFormSegmentColumn = true;
    try {
      const ffPrimary = await supabase
        .from("form_fields")
        .select(
          "id, company_id, activity_type, field_key, label_en, label_hi, field_type, options_json, is_required, sort_order, is_active, farmer_segment"
        )
        .eq("company_id", companyId)
        .order("activity_type", { ascending: true })
        .order("sort_order", { ascending: true });
      if (!ffPrimary.error) {
        formFields = ffPrimary.data ?? [];
      } else {
        hasFormSegmentColumn = false;
        const ffFallback = await supabase
          .from("form_fields")
          .select(
            "id, company_id, activity_type, field_key, label_en, label_hi, field_type, options_json, is_required, sort_order, is_active"
          )
          .eq("company_id", companyId)
          .order("activity_type", { ascending: true })
          .order("sort_order", { ascending: true });
        if (!ffFallback.error) {
          formFields = ffFallback.data ?? [];
        }
      }
    } catch {
      formFields = [];
    }

    return NextResponse.json({
      employees: scopedEmployees,
      villages: scopedVillages,
      farmers: scopedFarmers,
      retailers: scopedRetailers,
      activities: scopedActivities,
      hasCreatedAtAudit: actResult.hasCreatedAtAudit,
      positions: permissions.positions,
      positionsTableAvailable: permissions.positionsTableAvailable,
      formFields,
      hasFormSegmentColumn,
      permissions: {
        canEditHierarchy: permissions.canEditHierarchy,
        isCompanyRootAdmin: isCompanyWideScope,
        currentPositionId: permissions.currentPosition?.id ?? null,
        currentPositionName: permissions.currentPosition?.position_name ?? null,
        downlineCount: scopedEmployees.length,
      },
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
