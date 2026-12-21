export const MPSR_DISTRICTS = [
  "Barwani",
  "Khargone",
  "Betul",
  "Harda",
  "Chhindwara",
  "Sagar",
  "Dhar",
  "Burhanpur",
  "Khandwa",
  "Seoni",
  "Alirajpur",
] as const;

export const TRACKED_LG_HYBRIDS = [
  "LG 36815",
  "LG 36814",
  "LG 38619",
  "LG 90462",
] as const;

export const RETAILER_PLAN_TIERS = [
  "10 bag",
  "15 Bag",
  "20 Bag",
  "30 Bag",
  "30 Bag & Above",
] as const;

export const HIGH_VOLUME_DEALER_PLANS = new Set([
  "30 bag",
  "30 bag & above",
]);

export const DESIGNATION_OPTIONS = [
  { value: "FA_TEMP", label: "FA_TEMP — Field Assistant (Temp)", rank: 1 },
  { value: "FA", label: "FA — Field Assistant", rank: 2 },
  { value: "FS", label: "FS — Field Supervisor", rank: 3 },
  { value: "SO_SA", label: "SO_SA — Sales Officer / SA", rank: 4 },
  { value: "TBM", label: "TBM — Territory Business Manager", rank: 5 },
  { value: "ZONAL_HEAD", label: "ZONAL_HEAD — Zonal Head (MPSR)", rank: 6 },
] as const;

export type DatePreset = "all" | "today" | "7d" | "30d" | "custom";

export interface DateFilter {
  preset: DatePreset;
  from: string; // YYYY-MM-DD or ""
  to: string; // YYYY-MM-DD or ""
}

export function getDesignationRank(designation: string | null | undefined): number {
  const d = String(designation ?? "").trim().toUpperCase();
  if (d === "ZONAL_HEAD" || d === "ZH" || d === "ZM" || d.includes("ZONAL") || d === "ADMIN") {
    return 6;
  }
  if (d === "TBM" || d.includes("TBM")) return 5;
  if (d === "SO_SA" || d === "SO" || d === "SA") return 4;
  if (d === "FS") return 3;
  if (d === "FA") return 2;
  if (d === "FA_TEMP" || d.includes("TEMP")) return 1;
  return 1;
}

export function getDesignationBadgeClasses(designation: string | null | undefined): string {
  const rank = getDesignationRank(designation);
  if (rank >= 6) return "bg-emerald-900 text-white border-emerald-950";
  if (rank === 5) return "bg-indigo-100 text-indigo-900 border-indigo-200";
  if (rank === 4) return "bg-sky-100 text-sky-900 border-sky-200";
  if (rank === 3) return "bg-teal-100 text-teal-900 border-teal-200";
  if (rank === 2) return "bg-emerald-100 text-emerald-900 border-emerald-200";
  return "bg-amber-100 text-amber-900 border-amber-200";
}

export function getTempDaysLeft(expiresAt: string | null | undefined): number | null {
  if (!expiresAt) return null;
  const date = new Date(expiresAt);
  if (Number.isNaN(date.getTime())) return null;
  const diffMs = date.getTime() - Date.now();
  return Math.ceil(diffMs / (1000 * 60 * 60 * 24));
}
