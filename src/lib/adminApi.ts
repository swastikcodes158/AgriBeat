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

async function apiRequest<T>(
  url: string,
  init: RequestInit = {}
): Promise<T> {
  const res = await fetch(url, {
    credentials: "same-origin",
    headers: {
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
    ...init,
  });

  const payload = (await res.json().catch(() => null)) as
    | (T & { error?: string })
    | null;

  if (!res.ok) {
    throw new Error(
      payload?.error || `Request failed (${res.status}): ${url}`
    );
  }

  return (payload ?? {}) as T;
}

export async function fetchAdminDataset(companyId: string): Promise<AdminDataset> {
  // companyId is kept in signature for caller compatibility; server derives company_id from verified cookie
  void companyId;
  return apiRequest<AdminDataset>("/api/admin/dataset", { method: "GET" });
}

export async function updateEmployeeHierarchy(
  empId: string,
  updates: {
    manager_id: string | null;
    designation: string;
    territory_name: string | null;
  }
): Promise<Employee> {
  const res = await apiRequest<{ employee: Employee }>(
    `/api/admin/employees/${encodeURIComponent(empId)}/hierarchy`,
    {
      method: "PATCH",
      body: JSON.stringify(updates),
    }
  );
  return res.employee;
}

export async function reassignVillagesToEmployee(
  villageIds: string[],
  targetEmpId: string
): Promise<number> {
  if (villageIds.length === 0) return 0;
  const res = await apiRequest<{ movedCount: number }>(
    "/api/admin/villages/reassign",
    {
      method: "POST",
      body: JSON.stringify({ villageIds, targetEmpId }),
    }
  );
  return Number(res.movedCount ?? 0);
}

export async function updateEmployeeAccessStatus(
  empId: string,
  status: "active" | "blocked" | "pending" | "expired"
): Promise<void> {
  await apiRequest<{ ok: boolean }>(
    `/api/admin/employees/${encodeURIComponent(empId)}/status`,
    {
      method: "PATCH",
      body: JSON.stringify({ status }),
    }
  );
}

/**
 * Terminates an employee server-side and transfers all assigned villages_beat rows.
 */
export async function terminateEmployeeAndTransferVillages(
  terminatedEmpId: string,
  replacementEmpId: string
): Promise<{ transferredCount: number }> {
  return apiRequest<{ transferredCount: number }>(
    `/api/admin/employees/${encodeURIComponent(terminatedEmpId)}/terminate`,
    {
      method: "POST",
      body: JSON.stringify({ replacementEmpId }),
    }
  );
}

// ---------- Custom Form Builder CRUD (Server-Side Admin Protected) ----------

export async function fetchAllFormFieldsForAdmin(companyId: string): Promise<{
  fields: FormField[];
  hasSegmentColumn: boolean;
}> {
  void companyId;
  return apiRequest<{ fields: FormField[]; hasSegmentColumn: boolean }>(
    "/api/admin/form-fields",
    { method: "GET" }
  );
}

export interface FormFieldTarget {
  activity_type: string;
  farmer_segment: string;
}

export interface CreateFormFieldInput {
  company_id: string;
  activity_type?: string;
  farmer_segment?: string;
  targets?: FormFieldTarget[];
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
  const res = await apiRequest<{ field: FormField; fields?: FormField[] }>(
    "/api/admin/form-fields",
    {
      method: "POST",
      body: JSON.stringify(input),
    }
  );
  return res.field;
}

export async function createFormFieldsBatch(
  input: CreateFormFieldInput
): Promise<FormField[]> {
  const res = await apiRequest<{ field: FormField | null; fields?: FormField[] }>(
    "/api/admin/form-fields",
    {
      method: "POST",
      body: JSON.stringify(input),
    }
  );
  if (Array.isArray(res.fields)) return res.fields;
  return res.field ? [res.field] : [];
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
  const res = await apiRequest<{ field: FormField }>(
    `/api/admin/form-fields/${encodeURIComponent(fieldId)}`,
    {
      method: "PATCH",
      body: JSON.stringify(input),
    }
  );
  return res.field;
}

export async function toggleFormFieldActive(
  fieldId: string,
  isActive: boolean
): Promise<void> {
  await apiRequest<{ ok: boolean }>(
    `/api/admin/form-fields/${encodeURIComponent(fieldId)}`,
    {
      method: "PATCH",
      body: JSON.stringify({ is_active: isActive }),
    }
  );
}

export async function deleteFormField(fieldId: string): Promise<void> {
  await apiRequest<{ ok: boolean }>(
    `/api/admin/form-fields/${encodeURIComponent(fieldId)}`,
    {
      method: "DELETE",
    }
  );
}

export async function batchUpdateFormFieldOrders(
  updates: Array<{ id: string; sort_order: number }>
): Promise<void> {
  if (updates.length === 0) return;
  await apiRequest<{ ok: boolean }>("/api/admin/form-fields/reorder", {
    method: "POST",
    body: JSON.stringify({ updates }),
  });
}
