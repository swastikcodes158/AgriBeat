import { fetchWithTimeout } from "@/lib/fetchWithTimeout";
import type {
  Activity,
  CompanyPosition,
  Distributor,
  Employee,
  Farmer,
  FormField,
  Json,
  Retailer,
  VillageBeat,
} from "@/types/database";

export interface AdminPermissions {
  canEditHierarchy: boolean;
  isCompanyRootAdmin: boolean;
  currentPositionId: string | null;
  currentPositionName: string | null;
  downlineCount: number;
}

export interface AdminDataset {
  employees: Employee[];
  villages: VillageBeat[];
  farmers: Farmer[];
  retailers: Retailer[];
  activities: Activity[];
  hasCreatedAtAudit: boolean;
  positions: CompanyPosition[];
  positionsTableAvailable: boolean;
  formFields?: FormField[];
  hasFormSegmentColumn?: boolean;
  permissions: AdminPermissions;
}

async function apiRequest<T>(
  url: string,
  init: RequestInit = {}
): Promise<T> {
  const res = await fetchWithTimeout(url, {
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
  return apiRequest<AdminDataset>("/api/admin/dataset", {
    method: "GET",
    cache: "no-store",
  });
}

export async function updateEmployeeHierarchy(
  empId: string,
  updates: {
    name?: string;
    manager_id: string | null;
    designation: string;
    position_id?: string | null;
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

// ---------- Custom Position Builder CRUD ----------

export async function createCompanyPosition(input: {
  position_name: string;
  rank_level: number;
  can_edit_hierarchy: boolean;
}): Promise<CompanyPosition> {
  const res = await apiRequest<{ position: CompanyPosition }>(
    "/api/admin/positions",
    {
      method: "POST",
      body: JSON.stringify(input),
    }
  );
  return res.position;
}

export async function updateCompanyPosition(
  positionId: string,
  input: Partial<{
    position_name: string;
    rank_level: number;
    can_edit_hierarchy: boolean;
  }>
): Promise<CompanyPosition> {
  const res = await apiRequest<{ position: CompanyPosition }>(
    `/api/admin/positions/${encodeURIComponent(positionId)}`,
    {
      method: "PATCH",
      body: JSON.stringify(input),
    }
  );
  return res.position;
}

export async function deleteCompanyPosition(positionId: string): Promise<void> {
  await apiRequest<{ ok: boolean }>(
    `/api/admin/positions/${encodeURIComponent(positionId)}`,
    {
      method: "DELETE",
    }
  );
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

// ---------- Employee Distributor Assignments (Role / Manager Step 3) ----------

export interface EmployeeDistributorsPayload {
  distributors: Distributor[];
  assignedDistributorIds: string[];
  tablesAvailable: boolean;
  message?: string;
}

export async function fetchEmployeeDistributors(
  empId: string
): Promise<EmployeeDistributorsPayload> {
  return apiRequest<EmployeeDistributorsPayload>(
    `/api/admin/employees/${encodeURIComponent(empId)}/distributors`,
    {
      method: "GET",
      cache: "no-store",
    }
  );
}

export async function setEmployeeDistributors(
  empId: string,
  distributorIds: string[]
): Promise<{ assignedDistributorIds: string[]; method: string }> {
  return apiRequest<{ assignedDistributorIds: string[]; method: string }>(
    `/api/admin/employees/${encodeURIComponent(empId)}/distributors`,
    {
      method: "PUT",
      body: JSON.stringify({ distributor_ids: distributorIds }),
    }
  );
}

export async function updateEmployeeAccessStatus(
  empId: string,
  status: "active" | "blocked" | "pending" | "rejected" | "expired",
  options?: { rejectionReason?: string }
): Promise<void> {
  await apiRequest<{ ok: boolean }>(
    `/api/admin/employees/${encodeURIComponent(empId)}/status`,
    {
      method: "PATCH",
      body: JSON.stringify({
        status,
        ...(options?.rejectionReason
          ? { rejection_reason: options.rejectionReason }
          : {}),
      }),
    }
  );
}

/**
 * Releases an employee's single-device lock so they can log in on a replacement phone.
 */
export async function resetEmployeeDeviceLock(empId: string): Promise<void> {
  await apiRequest<{ ok: boolean }>(
    `/api/admin/employees/${encodeURIComponent(empId)}/reset-device`,
    {
      method: "POST",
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
