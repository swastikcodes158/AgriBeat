export const COMPANY_CODE = "LIMAGRAIN";
export const REGION_NAME = "MPSR";

export const SESSION_STORAGE_KEY = "agribeat_mpsr_session_v1";
export const FIELD_SESSION_STORAGE_KEY = "agribeat_field_session";

export const EMPLOYEE_COLUMNS =
  "id, company_id, emp_code, name, mobile, designation, region_name, access_status, employment_type, access_expires_at, approved_by, total_points, manager_id, territory_name, is_claimed";

export const SELF_REGISTER_DESIGNATIONS = [
  { value: "FA_TEMP", label: "Field Assistant (Temp)", shortLabel: "FA_TEMP" },
  { value: "FA", label: "Field Assistant", shortLabel: "FA" },
  { value: "FS", label: "Field Supervisor", shortLabel: "FS" },
  { value: "SO_SA", label: "Sales Officer / SA", shortLabel: "SO_SA" },
] as const;

/**
 * Values sent to `employees.employment_type` on self-registration.
 * Change `value` here if your Supabase schema uses display labels instead
 * (e.g., "Permanent" / "1-Month Temporary").
 */
export const EMPLOYMENT_TYPE_OPTIONS = [
  {
    value: "permanent",
    label: "Permanent",
    description: "Ongoing staff access once approved",
  },
  {
    value: "temporary",
    label: "1-Month Temporary",
    description: "Auto-expires after 30 days via expire_temporary_employees()",
  },
] as const;

export const BLOCKED_ACCESS_STATUSES = [
  "pending",
  "rejected",
  "blocked",
  "expired",
  "terminated",
] as const;
export type BlockedAccessStatus = (typeof BLOCKED_ACCESS_STATUSES)[number];
