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
  "LG 36815",
  "LG 36814",
  "LG 38619",
  "LG 90462",
] as const;

export const RETAILER_KH27_PLAN_OPTIONS = [
  "10 bag",
  "15 Bag",
  "20 Bag",
  "30 Bag",
  "30 Bag & Above",
] as const;

// 4 Retailer Survey Sub-Types with distinct form_fields segments
export const RETAILER_SURVEY_SUBTYPES = [
  {
    value: "Sale Order & Stock",
    segment: "retailer_order_stock",
    labelEn: "Sale Order & Stock",
    labelHi: "सेल ऑर्डर और स्टॉक",
  },
  {
    value: "POG",
    segment: "retailer_pog",
    labelEn: "POG",
    labelHi: "POG",
  },
  {
    value: "Collection",
    segment: "retailer_collection",
    labelEn: "Collection",
    labelHi: "कलेक्शन",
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
    label: "All Farmers / Common",
    shortLabel: "All",
    badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
  },
  {
    value: "existing_lg_user",
    label: "Existing + LG User",
    shortLabel: "Existing • LG User",
    badgeClass: "bg-emerald-100 text-emerald-900 border-emerald-300",
  },
  {
    value: "existing_non_lg",
    label: "Existing + Non-LG User",
    shortLabel: "Existing • Non-LG",
    badgeClass: "bg-amber-100 text-amber-900 border-amber-300",
  },
  {
    value: "new_lg_user",
    label: "New + LG User",
    shortLabel: "New • LG User",
    badgeClass: "bg-teal-100 text-teal-900 border-teal-300",
  },
  {
    value: "new_non_lg",
    label: "New + Non-LG User",
    shortLabel: "New • Non-LG",
    badgeClass: "bg-sky-100 text-sky-900 border-sky-300",
  },
  {
    value: "retailer_order_stock",
    label: "Retailer • Sale Order & Stock",
    shortLabel: "Retailer • Order & Stock",
    badgeClass: "bg-indigo-100 text-indigo-900 border-indigo-300",
  },
  {
    value: "retailer_pog",
    label: "Retailer • POG",
    shortLabel: "Retailer • POG",
    badgeClass: "bg-purple-100 text-purple-900 border-purple-300",
  },
  {
    value: "retailer_collection",
    label: "Retailer • Collection",
    shortLabel: "Retailer • Collection",
    badgeClass: "bg-orange-100 text-orange-900 border-orange-300",
  },
  {
    value: "retailer_sales_plan",
    label: "Retailer • Sales Plan",
    shortLabel: "Retailer • Sales Plan",
    badgeClass: "bg-cyan-100 text-cyan-900 border-cyan-300",
  },
] as const;

export type FarmerSegmentValue = (typeof FARMER_SEGMENT_OPTIONS)[number]["value"];

// Activity types exposed in /admin -> Custom Form Builder
export const FORM_BUILDER_ACTIVITY_TYPES = [
  "One to One Farmer Visit",
  "One to One Retailer Visit",
  "Demo / Commercial Hybrid Visit",
  PRESA_ACTIVITY_TYPE_DB,
  POSA_ACTIVITY_TYPE_DB,
] as const;

export function resolveFarmerSegment(
  isExistingFarmer: boolean,
  isLgUser: boolean
): "existing_lg_user" | "existing_non_lg" | "new_lg_user" | "new_non_lg" {
  if (isExistingFarmer && isLgUser) return "existing_lg_user";
  if (isExistingFarmer && !isLgUser) return "existing_non_lg";
  if (!isExistingFarmer && isLgUser) return "new_lg_user";
  return "new_non_lg";
}

export function getFarmerSegmentMeta(segment: string | null | undefined) {
  const key = String(segment ?? "all").trim().toLowerCase();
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
