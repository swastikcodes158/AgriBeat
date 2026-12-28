export interface VillageSortable {
  district?: string | null;
  village_name?: string | null;
}

/**
 * Formats a village label as `${district} - ${village_name}`,
 * falling back to `${village_name}` when `district` is empty.
 */
export function formatDistrictVillageLabel(village: VillageSortable): string {
  const district = String(village.district ?? "").trim();
  const villageName = String(village.village_name ?? "").trim();
  if (district && villageName) return `${district} - ${villageName}`;
  return villageName || district;
}

/**
 * Returns a new array sorted alphabetically (case-insensitive)
 * by `${district} - ${village_name}`.
 */
export function sortVillagesByDistrictAndName<T extends VillageSortable>(
  villages: T[]
): T[] {
  return [...villages].sort((a, b) =>
    formatDistrictVillageLabel(a).localeCompare(
      formatDistrictVillageLabel(b),
      undefined,
      { sensitivity: "base" }
    )
  );
}
