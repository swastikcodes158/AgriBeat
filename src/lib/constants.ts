export const DEMO_COMPANY_ID = "11111111-1111-4111-8111-111111111111";
export const DEMO_COMPANY_CODE = "AGRIBEAT_DEMO";
export const DEMO_COMPANY_NAME = "AgriBeat Demo Seeds";
export const DEFAULT_COMPANY_NAME = "AgriBeat";

export const COMPANY_CODE = DEMO_COMPANY_CODE;
export const REGION_NAME = "West Zone";

export const DEMO_ACCOUNTS = [
  {
    id: "demo-admin",
    label: "Demo Admin (/admin)",
    name: "Aarav Mehta (Demo Admin)",
    designation: "Business Head",
    mobile: "9000000001",
    password: "Demo@1234",
    route: "/admin" as const,
  },
  {
    id: "demo-field",
    label: "Demo Field (/field)",
    name: "Rohan Verma (Demo TBM/SO)",
    designation: "TBM",
    mobile: "9000000002",
    password: "Demo@1234",
    route: "/field" as const,
  },
] as const;

export const SESSION_STORAGE_KEY = "agribeat_session_v1";
export const FIELD_SESSION_STORAGE_KEY = "agribeat_field_session";

export const EMPLOYEE_COLUMNS =
  "id, company_id, emp_code, name, mobile, designation, region_name, access_status, employment_type, access_expires_at, approved_by, total_points, manager_id, territory_name, is_claimed";

export const SELF_REGISTER_DESIGNATIONS = [
  { value: "FA_TEMP", label: "Field Assistant (Temp)", shortLabel: "FA_TEMP" },
  { value: "FA", label: "Field Assistant", shortLabel: "FA" },
  { value: "FS", label: "Field Supervisor", shortLabel: "FS" },
  { value: "SO_SA", label: "Sales Officer / SA", shortLabel: "SO_SA" },
] as const;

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
