import { EMPLOYEE_COLUMNS, REGION_NAME } from "@/lib/constants";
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

export interface AdminDataset {
  employees: Employee[];
  villages: VillageBeat[];
  farmers: Farmer[];
  retailers: Retailer[];
  activities: Activity[];
  hasCreatedAtAudit: boolean;
}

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

async function fetchActivitiesWithAuditFallback(
  companyId: string
): Promise<{ activities: Activity[]; hasCreatedAtAudit: boolean }> {
  const supabase = getSupabaseClient();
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
}

export async function fetchAdminDataset(companyId: string): Promise<AdminDataset> {
  const supabase = getSupabaseClient();

  const [employees, villages, farmers, retailers, activityResult] =
    await Promise.all([
      (async () => {
        const { data, error } = await supabase
          .from("employees")
          .select(EMPLOYEE_COLUMNS)
          .eq("company_id", companyId)
          .eq("region_name", REGION_NAME)
          .order("name", { ascending: true });
        if (error) throw new Error(`Failed to load employees: ${error.message}`);
        return (data ?? []) as Employee[];
      })(),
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
      fetchActivitiesWithAuditFallback(companyId),
    ]);

  return {
    employees,
    villages,
    farmers,
    retailers,
    activities: activityResult.activities,
    hasCreatedAtAudit: activityResult.hasCreatedAtAudit,
  };
}

export async function updateEmployeeHierarchy(
  empId: string,
  updates: {
    manager_id: string | null;
    designation: string;
    territory_name: string | null;
  }
): Promise<Employee> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("employees")
    .update({
      manager_id: updates.manager_id,
      designation: updates.designation,
      territory_name: updates.territory_name?.trim() || null,
    })
    .eq("id", empId)
    .select(EMPLOYEE_COLUMNS)
    .single();

  if (error) {
    throw new Error(`Failed to update employee hierarchy: ${error.message}`);
  }
  return data as Employee;
}

export async function reassignVillagesToEmployee(
  villageIds: string[],
  targetEmpId: string
): Promise<number> {
  if (villageIds.length === 0) return 0;
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("villages_beat")
    .update({ assigned_emp_id: targetEmpId })
    .in("id", villageIds)
    .select("id");

  if (error) {
    throw new Error(`Failed to reassign villages: ${error.message}`);
  }
  return (data ?? []).length;
}

export async function updateEmployeeAccessStatus(
  empId: string,
  status: "active" | "blocked" | "pending" | "expired"
): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase
    .from("employees")
    .update({ access_status: status })
    .eq("id", empId);

  if (error) {
    throw new Error(`Failed to update employee status: ${error.message}`);
  }
}

/**
 * Terminates an employee (sets access_status = 'terminated', terminated_at = now())
 * and transfers all of their assigned villages_beat rows to replacementEmpId.
 * Historical activities stay intact under the departing employee's emp_id.
 */
export async function terminateEmployeeAndTransferVillages(
  terminatedEmpId: string,
  replacementEmpId: string
): Promise<{ transferredCount: number }> {
  const supabase = getSupabaseClient();
  const nowIso = new Date().toISOString();

  // Attempt with terminated_at; fallback gracefully if column isn't added yet
  const terminatePrimary = await supabase
    .from("employees")
    .update({
      access_status: "terminated",
      terminated_at: nowIso,
    })
    .eq("id", terminatedEmpId);

  if (terminatePrimary.error) {
    const terminateFallback = await supabase
      .from("employees")
      .update({ access_status: "terminated" })
      .eq("id", terminatedEmpId);

    if (terminateFallback.error) {
      throw new Error(
        `Failed to terminate employee: ${terminateFallback.error.message}`
      );
    }
  }

  const { data: moved, error: moveError } = await supabase
    .from("villages_beat")
    .update({ assigned_emp_id: replacementEmpId })
    .eq("assigned_emp_id", terminatedEmpId)
    .select("id");

  if (moveError) {
    throw new Error(
      `Employee terminated, but failed to transfer villages: ${moveError.message}`
    );
  }

  return { transferredCount: (moved ?? []).length };
}

// ---------- Custom Form Builder CRUD ----------

export async function fetchAllFormFieldsForAdmin(companyId: string): Promise<{
  fields: FormField[];
  hasSegmentColumn: boolean;
}> {
  const supabase = getSupabaseClient();
  const colsWithSegment =
    "id, company_id, activity_type, field_key, label_en, label_hi, field_type, options_json, is_required, sort_order, is_active, farmer_segment";
  const colsBase =
    "id, company_id, activity_type, field_key, label_en, label_hi, field_type, options_json, is_required, sort_order, is_active";

  const primary = await supabase
    .from("form_fields")
    .select(colsWithSegment)
    .eq("company_id", companyId)
    .order("activity_type", { ascending: true })
    .order("sort_order", { ascending: true });

  if (!primary.error) {
    return {
      fields: (primary.data ?? []) as unknown as FormField[],
      hasSegmentColumn: true,
    };
  }

  const fallback = await supabase
    .from("form_fields")
    .select(colsBase)
    .eq("company_id", companyId)
    .order("activity_type", { ascending: true })
    .order("sort_order", { ascending: true });

  if (fallback.error) {
    throw new Error(`Failed to load form fields: ${fallback.error.message}`);
  }

  return {
    fields: (fallback.data ?? []) as unknown as FormField[],
    hasSegmentColumn: false,
  };
}

export interface CreateFormFieldInput {
  company_id: string;
  activity_type: string;
  farmer_segment: string;
  field_key: string;
  label_en: string;
  label_hi?: string | null;
  field_type: string;
  options_json?: Json | null;
  is_required: boolean;
  sort_order: number;
}

export async function createFormField(
  input: CreateFormFieldInput
): Promise<FormField> {
  const supabase = getSupabaseClient();
  const cleanLabelEn = input.label_en.trim();
  const cleanKey =
    input.field_key.trim() ||
    cleanLabelEn
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 48);

  const safeOptions: Json = Array.isArray(input.options_json)
    ? input.options_json
    : [];

  const { data, error } = await supabase
    .from("form_fields")
    .insert({
      company_id: input.company_id,
      activity_type: input.activity_type,
      farmer_segment: input.farmer_segment,
      field_key: cleanKey,
      label_en: cleanLabelEn,
      label_hi: input.label_hi?.trim() || cleanLabelEn,
      field_type: input.field_type,
      options_json: safeOptions,
      is_required: input.is_required,
      sort_order: input.sort_order,
      is_active: true,
    })
    .select("*")
    .single();

  if (error) {
    throw new Error(`Failed to create field: ${error.message}`);
  }
  return data as unknown as FormField;
}

export interface UpdateFormFieldInput {
  farmer_segment: string;
  label_en: string;
  label_hi: string | null;
  field_type: string;
  options_json: Json;
  is_required: boolean;
}

export async function updateFormField(
  fieldId: string,
  input: UpdateFormFieldInput
): Promise<FormField> {
  const supabase = getSupabaseClient();
  const cleanLabelEn = input.label_en.trim();
  const safeOptions: Json = Array.isArray(input.options_json)
    ? input.options_json
    : [];

  const { data, error } = await supabase
    .from("form_fields")
    .update({
      farmer_segment: input.farmer_segment,
      label_en: cleanLabelEn,
      label_hi: input.label_hi?.trim() || cleanLabelEn,
      field_type: input.field_type,
      options_json: safeOptions,
      is_required: input.is_required,
    })
    .eq("id", fieldId)
    .select("*")
    .single();

  if (error) {
    throw new Error(`Failed to update question: ${error.message}`);
  }
  return data as unknown as FormField;
}

export async function toggleFormFieldActive(
  fieldId: string,
  isActive: boolean
): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase
    .from("form_fields")
    .update({ is_active: isActive })
    .eq("id", fieldId);
  if (error) {
    throw new Error(`Failed to update field status: ${error.message}`);
  }
}

export async function deleteFormField(fieldId: string): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase
    .from("form_fields")
    .delete()
    .eq("id", fieldId);
  if (error) {
    throw new Error(`Failed to delete field: ${error.message}`);
  }
}

export async function batchUpdateFormFieldOrders(
  updates: Array<{ id: string; sort_order: number }>
): Promise<void> {
  if (updates.length === 0) return;
  const supabase = getSupabaseClient();
  const results = await Promise.all(
    updates.map((u) =>
      supabase
        .from("form_fields")
        .update({ sort_order: u.sort_order })
        .eq("id", u.id)
    )
  );
  const failed = results.find((r) => r.error);
  if (failed?.error) {
    throw new Error(`Failed to save question order: ${failed.error.message}`);
  }
}
