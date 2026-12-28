export const LANG_STORAGE_KEY = "agribeat_lang_v1";

export type ActivityType =
  | "One to One Farmer Visit"
  | "One to One Retailer Visit"
  | "Demo / Commercial Hybrid Visit"
  | "PRESA RB 26"
  | "POSA KH 26";

export type ActivityMode = "farmer" | "retailer" | "presa" | "posa";

export interface ActivityTypeConfig {
  value: ActivityType;
  labelKey:
    | "activityFarmer"
    | "activityRetailer"
    | "activityDemo"
    | "activityPresa"
    | "activityPosa";
  shortKey:
    | "activityFarmerShort"
    | "activityRetailerShort"
    | "activityDemoShort"
    | "activityPresaShort"
    | "activityPosaShort";
  mode: ActivityMode;
}

export const ACTIVITY_TYPES: ActivityTypeConfig[] = [
  {
    value: "One to One Farmer Visit",
    labelKey: "activityFarmer",
    shortKey: "activityFarmerShort",
    mode: "farmer",
  },
  {
    value: "One to One Retailer Visit",
    labelKey: "activityRetailer",
    shortKey: "activityRetailerShort",
    mode: "retailer",
  },
  {
    value: "Demo / Commercial Hybrid Visit",
    labelKey: "activityDemo",
    shortKey: "activityDemoShort",
    mode: "farmer",
  },
  {
    value: "PRESA RB 26",
    labelKey: "activityPresa",
    shortKey: "activityPresaShort",
    mode: "presa",
  },
  {
    value: "POSA KH 26",
    labelKey: "activityPosa",
    shortKey: "activityPosaShort",
    mode: "posa",
  },
];

/**
 * Defensive filter ensuring retired legacy questions
 * ("Number of LG packets sown?" and "Current Crop / Sowing Stage")
 * never appear anywhere in /field across all segments or activity types.
 */
export function isExcludedLegacyFormField(field: {
  field_key?: string | null;
  label_en?: string | null;
  label_hi?: string | null;
}): boolean {
  const key = String(field.field_key ?? "").trim().toLowerCase();
  const en = String(field.label_en ?? "").trim().toLowerCase();
  const hi = String(field.label_hi ?? "").trim().toLowerCase();
  const combined = `${key} ${en} ${hi}`;

  if (
    combined.includes("number of lg packets sown") ||
    combined.includes("lg packets sown") ||
    combined.includes("lg_packets_sown") ||
    combined.includes("current crop / sowing stage") ||
    combined.includes("current crop") ||
    combined.includes("sowing stage") ||
    combined.includes("sowing_stage")
  ) {
    return true;
  }
  return false;
}

// PRESA (Rabi Campaign) & POSA (Kharif Campaign) under Group Activity
export type GroupCampaign = "PRESA" | "POSA";

export const PRESA_ACTIVITY_TYPE_DB = "PRESA RB 26";
export const POSA_ACTIVITY_TYPE_DB = "POSA KH 26";

export const PRESA_MEETING_TYPES = [
  "Group Meeting (GM)",
  "OFM",
  "Projector Meeting (PM)",
  "BFM",
  "MFM",
] as const;

export const POSA_MEETING_TYPES = [
  "Field Day (FD - 70 Farmers)",
  "Crop Show / Harvest Day",
] as const;

export const GROUP_MEETING_HYBRIDS = [
  "AB-101",
  "AB-204",
  "AB-309",
  "AB-412",
] as const;

export const RETAILER_KH27_PLAN_OPTIONS = [
  "10 bag",
  "15 Bag",
  "20 Bag",
  "30 Bag",
  "30 Bag & Above",
] as const;

// 2 Retailer Activity Types with distinct form_fields segments
export const RETAILER_SURVEY_SUBTYPES = [
  {
    value: "POG",
    segment: "retailer_pog",
    labelEn: "POG",
    labelHi: "POG",
  },
  {
    value: "Sales Plan",
    segment: "retailer_sales_plan",
    labelEn: "Sales Plan",
    labelHi: "सेल्स प्लान",
  },
] as const;

export type RetailerSurveySubType = (typeof RETAILER_SURVEY_SUBTYPES)[number];

export const FARMER_SEGMENT_OPTIONS = [
  {
    value: "all",
    label: "All Farmers/Common",
    shortLabel: "All Farmers/Common",
    activity_type: "One to One Farmer Visit",
    badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
  },
  {
    value: "lg_user",
    label: "User",
    shortLabel: "User",
    activity_type: "One to One Farmer Visit",
    badgeClass: "bg-emerald-100 text-emerald-900 border-emerald-300",
  },
  {
    value: "lg_non_user",
    label: "Non-User",
    shortLabel: "Non-User",
    activity_type: "One to One Farmer Visit",
    badgeClass: "bg-amber-100 text-amber-900 border-amber-300",
  },
  {
    value: "retailer_pog",
    label: "Retailer - POG",
    shortLabel: "Retailer - POG",
    activity_type: "One to One Retailer Visit",
    badgeClass: "bg-purple-100 text-purple-900 border-purple-300",
  },
  {
    value: "retailer_sales_plan",
    label: "Retailer - Sales Plan",
    shortLabel: "Retailer - Sales Plan",
    activity_type: "One to One Retailer Visit",
    badgeClass: "bg-cyan-100 text-cyan-900 border-cyan-300",
  },
  {
    value: "demo_commercial",
    label: "Demo / Commercial",
    shortLabel: "Demo / Commercial",
    activity_type: "Demo / Commercial Hybrid Visit",
    badgeClass: "bg-indigo-100 text-indigo-900 border-indigo-300",
  },
] as const;

export type FarmerSegmentValue = (typeof FARMER_SEGMENT_OPTIONS)[number]["value"];

// Exact 5 selectable sections in /admin -> Custom Form Builder (multi-select & clone)
export const FORM_BUILDER_SECTIONS = [
  {
    id: "all",
    label: "All Farmers/Common",
    sublabel: "One to One Farmer Visit",
    activity_type: "One to One Farmer Visit",
    farmer_segment: "all",
    badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
  },
  {
    id: "lg_user",
    label: "User",
    sublabel: "One to One Farmer Visit",
    activity_type: "One to One Farmer Visit",
    farmer_segment: "lg_user",
    badgeClass: "bg-emerald-100 text-emerald-900 border-emerald-300",
  },
  {
    id: "lg_non_user",
    label: "Non-User",
    sublabel: "One to One Farmer Visit",
    activity_type: "One to One Farmer Visit",
    farmer_segment: "lg_non_user",
    badgeClass: "bg-amber-100 text-amber-900 border-amber-300",
  },
  {
    id: "retailer_pog",
    label: "Retailer - POG",
    sublabel: "One to One Retailer Visit",
    activity_type: "One to One Retailer Visit",
    farmer_segment: "retailer_pog",
    badgeClass: "bg-purple-100 text-purple-900 border-purple-300",
  },
  {
    id: "retailer_sales_plan",
    label: "Retailer - Sales Plan",
    sublabel: "One to One Retailer Visit",
    activity_type: "One to One Retailer Visit",
    farmer_segment: "retailer_sales_plan",
    badgeClass: "bg-cyan-100 text-cyan-900 border-cyan-300",
  },
  {
    id: "demo_commercial",
    label: "Demo / Commercial",
    sublabel: "Demo / Commercial Hybrid Visit",
    activity_type: "Demo / Commercial Hybrid Visit",
    farmer_segment: "demo_commercial",
    badgeClass: "bg-indigo-100 text-indigo-900 border-indigo-300",
  },
] as const;

export type FormBuilderSection = (typeof FORM_BUILDER_SECTIONS)[number];

// Activity types exposed in /admin -> Custom Form Builder filters
export const FORM_BUILDER_ACTIVITY_TYPES = [
  "One to One Farmer Visit",
  "One to One Retailer Visit",
  "Demo / Commercial Hybrid Visit",
  PRESA_ACTIVITY_TYPE_DB,
  POSA_ACTIVITY_TYPE_DB,
] as const;

/**
 * Normalizes any legacy segment code from Supabase into one of the 5 canonical segments.
 */
export function normalizeFarmerSegment(
  segment: string | null | undefined
): FarmerSegmentValue {
  const seg = String(segment ?? "all").trim().toLowerCase();
  if (seg === "lg_user" || seg.includes("existing_lg") || seg.includes("new_lg")) {
    return "lg_user";
  }
  if (
    seg === "lg_non_user" ||
    seg.includes("existing_non_lg") ||
    seg.includes("new_non_lg")
  ) {
    return "lg_non_user";
  }
  if (seg === "retailer_pog") return "retailer_pog";
  if (seg === "retailer_sales_plan") return "retailer_sales_plan";
  if (seg === "demo_commercial" || seg === "demo") return "demo_commercial";
  return "all";
}

export function resolveFarmerSegment(isLgUser: boolean): "lg_user" | "lg_non_user" {
  return isLgUser ? "lg_user" : "lg_non_user";
}

export function matchesFarmerSegment(
  fieldSegment: string | null | undefined,
  activeSegment: "lg_user" | "lg_non_user"
): boolean {
  const normalized = normalizeFarmerSegment(fieldSegment);
  return normalized === "all" || normalized === activeSegment;
}

export function getFarmerSegmentMeta(segment: string | null | undefined) {
  const key = normalizeFarmerSegment(segment);
  return (
    FARMER_SEGMENT_OPTIONS.find((item) => item.value === key) ??
    FARMER_SEGMENT_OPTIONS[0]
  );
}

export const LEADERBOARD_FILTERS = [
  { value: "ALL", labelKey: "filterAll" },
  { value: "FA", labelKey: "filterFA" },
  { value: "FS", labelKey: "filterFS" },
  { value: "TBM", labelKey: "filterTBM" },
] as const;

export type LeaderboardFilter = (typeof LEADERBOARD_FILTERS)[number]["value"];

export const GPS_VERIFY_RADIUS_KM = 5;

export function getActivityMode(activityType: ActivityType): ActivityMode {
  return (
    ACTIVITY_TYPES.find((item) => item.value === activityType)?.mode ?? "farmer"
  );
}

export function matchesLeaderboardFilter(
  designation: string | null | undefined,
  filter: LeaderboardFilter
): boolean {
  if (filter === "ALL") return true;
  const d = String(designation ?? "").trim().toUpperCase();
  if (filter === "FA") {
    return d === "FA" || d === "FA_TEMP" || d.startsWith("FA ") || d.startsWith("FA_");
  }
  if (filter === "FS") {
    return d === "FS" || d.startsWith("FS ") || d.startsWith("FS_");
  }
  if (filter === "TBM") {
    return d === "TBM" || d.includes("TBM") || d === "SO_SA";
  }
  return true;
}
