import type { CustomPotentialEntry, VillageBeat } from "@/types/database";

export function slugifyPotentialKey(label: string): string {
  const slug = label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return slug || "custom";
}

export function normalizeCustomPotentials(raw: unknown): CustomPotentialEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: CustomPotentialEntry[] = [];
  const seen = new Set<string>();

  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const label = String(obj.label ?? obj.key ?? "").trim();
    if (!label) continue;
    const rawKey = typeof obj.key === "string" && obj.key.trim() ? obj.key : label;
    const baseKey = slugifyPotentialKey(rawKey);
    let key = baseKey;
    let suffix = 2;
    while (seen.has(key)) {
      key = `${baseKey}_${suffix}`;
      suffix += 1;
    }
    seen.add(key);
    const num = Number(obj.kg);
    const kg = Number.isFinite(num) && num >= 0 ? Math.round(num * 100) / 100 : 0;
    out.push({ key, label: label.slice(0, 60), kg });
  }
  return out;
}

export interface VillagePotentialSummary {
  cornKg: number;
  bajraKg: number;
  othersKg: number;
  custom: CustomPotentialEntry[];
  totalKg: number;
  legacyRabiKg: number;
  legacyKharifKg: number;
  isLegacyOnly: boolean;
}

export function getVillagePotentialSummary(
  v: Partial<VillageBeat> | null | undefined
): VillagePotentialSummary {
  const cornKg = Math.max(0, Number(v?.corn_potential_kg ?? 0) || 0);
  const bajraKg = Math.max(0, Number(v?.bajra_potential_kg ?? 0) || 0);
  const othersKg = Math.max(0, Number(v?.others_potential_kg ?? 0) || 0);
  const custom = normalizeCustomPotentials(v?.custom_potentials);
  const customSum = custom.reduce((sum, item) => sum + item.kg, 0);

  const legacyRabiKg = Math.max(
    0,
    Number(v?.rabi_corn_potential_kg ?? v?.rabi_potential_kg ?? 0) || 0
  );
  const legacyKharifKg = Math.max(
    0,
    Number(v?.kharif_corn_potential_kg ?? v?.kharif_potential_kg ?? 0) || 0
  );

  const hasNewValues =
    v?.corn_potential_kg !== undefined && v?.corn_potential_kg !== null ||
    v?.bajra_potential_kg !== undefined && v?.bajra_potential_kg !== null ||
    v?.others_potential_kg !== undefined && v?.others_potential_kg !== null ||
    custom.length > 0;

  const newSum = cornKg + bajraKg + othersKg + customSum;
  const legacySum = legacyRabiKg + legacyKharifKg;
  const isLegacyOnly = !hasNewValues && legacySum > 0;

  return {
    cornKg,
    bajraKg,
    othersKg,
    custom,
    totalKg: Math.round((isLegacyOnly ? legacySum : newSum) * 100) / 100,
    legacyRabiKg,
    legacyKharifKg,
    isLegacyOnly,
  };
}
