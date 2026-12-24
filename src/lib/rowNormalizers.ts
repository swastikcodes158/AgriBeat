import type { Farmer, Retailer } from "@/types/database";

type RawRow = Record<string, unknown>;

/**
 * Collapses repeated whitespace and trims/lowercases for resilient village/place matching.
 */
export function normalizeVillageMatchKey(value: unknown): string {
  return String(value ?? "").toLowerCase().replace(/\s+/g, " ").trim();
}

function nonEmptyString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function toNumberOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

/**
 * Normalizes a Supabase `farmers` row immediately after fetching so column-name
 * differences (`farmer_name` vs `name`, `village_name` vs `village` vs `place`)
 * never hide records.
 */
export function normalizeFarmerRow(raw: unknown): Farmer {
  const row = (raw && typeof raw === "object" ? raw : {}) as RawRow;
  const farmerName = String(
    nonEmptyString(row.farmer_name) || nonEmptyString(row.name) || "Farmer"
  ).trim();
  const villageName = String(
    nonEmptyString(row.village_name) ||
      nonEmptyString(row.village) ||
      nonEmptyString(row.place) ||
      ""
  ).trim();
  const district = nonEmptyString(row.district);
  const empId =
    nonEmptyString(row.emp_id) || nonEmptyString(row.assigned_emp_id) || null;

  return {
    id: String(row.id ?? ""),
    company_id: String(row.company_id ?? ""),
    emp_id: empId,
    mobile: String(row.mobile ?? "").trim(),
    name: farmerName,
    farmer_name: farmerName,
    village_id: nonEmptyString(row.village_id) || null,
    village_name: villageName || null,
    district: district || null,
    total_acres: toNumberOrNull(row.total_acres),
    user_status: nonEmptyString(row.user_status) || null,
    is_lg_user: typeof row.is_lg_user === "boolean" ? row.is_lg_user : null,
    kh26_pkts: Number(row.kh26_pkts || 0),
    kh27_planned_pkts: Number(row.kh27_planned_pkts || 0),
    survey_count: Number(row.survey_count || 0),
    last_visited_at: nonEmptyString(row.last_visited_at) || null,
  };
}

/**
 * Normalizes a Supabase `retailers` row immediately after fetching so column-name
 * differences (`firm_name` vs `name`, `place` vs `village_name` vs `village`)
 * never hide records.
 */
export function normalizeRetailerRow(raw: unknown): Retailer {
  const row = (raw && typeof raw === "object" ? raw : {}) as RawRow;
  const firmName =
    nonEmptyString(row.firm_name) || nonEmptyString(row.name) || "Retailer";
  const place = (
    nonEmptyString(row.place) ||
    nonEmptyString(row.village_name) ||
    nonEmptyString(row.village) ||
    ""
  ).trim();
  const district = nonEmptyString(row.district);
  const taluka = nonEmptyString(row.taluka) || nonEmptyString(row.tehsil);
  const distributor =
    nonEmptyString(row.distributor) || nonEmptyString(row.distributor_name);
  const empId =
    nonEmptyString(row.emp_id) || nonEmptyString(row.assigned_emp_id) || null;

  return {
    id: String(row.id ?? ""),
    company_id: String(row.company_id ?? ""),
    emp_id: empId,
    mobile: String(row.mobile ?? "").trim(),
    firm_name: firmName,
    place: place || null,
    taluka: taluka || null,
    distributor: distributor || null,
    district: district || null,
    village_id: nonEmptyString(row.village_id) || null,
    kh27_sales_plan:
      row.kh27_sales_plan !== undefined && row.kh27_sales_plan !== null
        ? (row.kh27_sales_plan as string | number)
        : null,
    counter_potential_kg: toNumberOrNull(row.counter_potential_kg),
    rabi_potential_kg: toNumberOrNull(row.rabi_potential_kg),
    kharif_potential_kg: toNumberOrNull(row.kharif_potential_kg),
    kh26_sales_kg: toNumberOrNull(row.kh26_sales_kg),
    survey_count: Number(row.survey_count || 0),
    last_visited_at: nonEmptyString(row.last_visited_at) || null,
  };
}
