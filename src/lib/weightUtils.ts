import type {
  PackingSizeOption,
  Product,
  SalesOrder,
  SalesOrderLineItem,
} from "@/types/database";

/**
 * Parses common packing labels (e.g. "4 kg Bag", "2.5kg", "500 g Pouch") into kg.
 * Returns null if no weight unit is recognized.
 */
export function parsePackWeightKg(packingType?: string | null): number | null {
  const s = String(packingType ?? "").trim().toLowerCase();
  if (!s) return null;
  const kgMatch = s.match(/(\d+(?:\.\d+)?)\s*(?:kg|kgs|kilo|kilogram)\b/);
  if (kgMatch) {
    const val = Number(kgMatch[1]);
    return Number.isFinite(val) && val > 0 ? roundKg(val) : null;
  }
  const gMatch = s.match(/(\d+(?:\.\d+)?)\s*(?:g|gm|gms|gram|grams)\b/);
  if (gMatch) {
    const val = Number(gMatch[1]) / 1000;
    return Number.isFinite(val) && val > 0 ? roundKg(val) : null;
  }
  return null;
}

export function formatDefaultPackingLabel(sizeKg: number): string {
  const rounded = Math.round(sizeKg * 1000) / 1000;
  return `${rounded} kg`;
}

/**
 * Normalizes structured `packing_sizes` (`[{ label, size_kg }]`), falling back
 * to parsing legacy `packing_types` string arrays so dropdowns never break.
 */
export function normalizePackingSizes(
  rawPackingSizes: unknown,
  legacyPackingTypes?: unknown
): PackingSizeOption[] {
  const result: PackingSizeOption[] = [];
  const seenLabels = new Set<string>();

  if (Array.isArray(rawPackingSizes)) {
    for (const item of rawPackingSizes) {
      if (!item || typeof item !== "object") continue;
      const obj = item as { label?: unknown; size_kg?: unknown };
      const size = Number(obj.size_kg);
      if (!Number.isFinite(size) || size <= 0) continue;
      const cleanSize = Math.round(size * 1000) / 1000;
      const label =
        typeof obj.label === "string" && obj.label.trim()
          ? obj.label.trim()
          : formatDefaultPackingLabel(cleanSize);
      const key = `${label.toLowerCase()}::${cleanSize}`;
      if (seenLabels.has(key)) continue;
      seenLabels.add(key);
      result.push({ label, size_kg: cleanSize });
    }
  }

  if (result.length > 0) return result;

  if (Array.isArray(legacyPackingTypes)) {
    for (const raw of legacyPackingTypes) {
      const label = String(raw ?? "").trim();
      if (!label) continue;
      const parsed = parsePackWeightKg(label) ?? 1;
      const key = `${label.toLowerCase()}::${parsed}`;
      if (seenLabels.has(key)) continue;
      seenLabels.add(key);
      result.push({ label, size_kg: parsed });
    }
  }

  return result;
}

/**
 * Looks up the packet weight (kg) for a chosen product & packing variant label.
 */
export function getPackingSizeKg(
  product: Partial<Product> | undefined,
  packingLabel?: string | null
): number {
  const target = String(packingLabel ?? "").trim().toLowerCase();
  const variants = Array.isArray(product?.packing_sizes)
    ? product!.packing_sizes!
    : [];

  if (target && variants.length > 0) {
    const exact = variants.find(
      (v) => v.label.trim().toLowerCase() === target
    );
    if (exact && Number.isFinite(exact.size_kg) && exact.size_kg > 0) {
      return Math.round(exact.size_kg * 1000) / 1000;
    }
  }

  const parsed = parsePackWeightKg(packingLabel);
  if (parsed && parsed > 0) return parsed;

  if (variants.length > 0 && variants[0].size_kg > 0) {
    return Math.round(variants[0].size_kg * 1000) / 1000;
  }

  const prodWeight = Number(product?.pack_weight_kg);
  if (Number.isFinite(prodWeight) && prodWeight > 0) {
    return Math.round(prodWeight * 1000) / 1000;
  }

  return 1;
}

/**
 * Computes a single line item's weight in kg:
 * 1. Uses `item.total_kg` if explicitly present and > 0.
 * 2. Otherwise multiplies quantity by `packet_size_kg` / `pack_weight_kg` / product variant / parsed label (fallback 1 kg).
 */
export function computeLineItemKg(
  item: SalesOrderLineItem,
  productMap?: Map<string, Partial<Product>>
): number {
  const rawItem = item as SalesOrderLineItem & {
    total_kg?: number | string | null;
    packet_size_kg?: number | string | null;
    pack_weight_kg?: number | string | null;
    qty?: number | string | null;
    quantity?: number | string | null;
  };

  const qty = Math.max(
    0,
    Number(
      rawItem.qty_packets ??
        rawItem.qty ??
        rawItem.quantity ??
        rawItem.quantity_packets ??
        0
    ) || 0
  );

  if (
    rawItem.total_kg !== undefined &&
    rawItem.total_kg !== null &&
    String(rawItem.total_kg).trim() !== ""
  ) {
    const explicit = Number(rawItem.total_kg);
    if (Number.isFinite(explicit) && explicit > 0) {
      return roundKg(explicit);
    }
  }

  if (qty <= 0) return 0;

  const pktSize = Number(rawItem.packet_size_kg);
  if (Number.isFinite(pktSize) && pktSize > 0) {
    return roundKg(qty * pktSize);
  }

  const lineWeight = Number(rawItem.pack_weight_kg);
  if (Number.isFinite(lineWeight) && lineWeight > 0) {
    return roundKg(qty * lineWeight);
  }

  const prod = rawItem.product_id ? productMap?.get(rawItem.product_id) : undefined;
  const resolved = getPackingSizeKg(prod, rawItem.packing_type);
  return roundKg(qty * resolved);
}

/**
 * Computes a SalesOrder's total weight in kg:
 * 1. Uses `order.total_kg` if explicitly present and > 0.
 * 2. Otherwise sums `computeLineItemKg` across `items_json`.
 * 3. Otherwise falls back to `total_packets * 1` kg.
 */
export function computeOrderWeightKg(
  order: Partial<SalesOrder> & { total_kg?: number | string | null },
  productMap?: Map<string, Partial<Product>>
): number {
  if (
    order.total_kg !== undefined &&
    order.total_kg !== null &&
    String(order.total_kg).trim() !== ""
  ) {
    const explicit = Number(order.total_kg);
    if (Number.isFinite(explicit) && explicit > 0) {
      return roundKg(explicit);
    }
  }

  const items = Array.isArray(order.items_json) ? order.items_json : [];
  if (items.length > 0) {
    const sum = items.reduce(
      (acc, li) => acc + computeLineItemKg(li, productMap),
      0
    );
    return roundKg(sum);
  }

  const fallbackPkts = Math.max(0, Number(order.total_packets ?? 0) || 0);
  return roundKg(fallbackPkts);
}

export function roundKg(value: number): number {
  return Math.round(value * 1000) / 1000;
}

export function formatKgNumber(value: number | null | undefined): string {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num) || num <= 0) return "0";
  return num.toLocaleString("en-IN", { maximumFractionDigits: 3 });
}

export function formatKg(value: number | null | undefined): string {
  return `${formatKgNumber(value)} kg`;
}
