import type { KeyboardEvent } from "react";

/**
 * Prevents typing negative sign or scientific notation (`-`, `e`, `E`)
 * into `<input type="number">` fields.
 */
export function blockNegativeKeyDown(
  e: KeyboardEvent<HTMLInputElement>
): void {
  if (e.key === "-" || e.key === "e" || e.key === "E") {
    e.preventDefault();
  }
}

/**
 * Clamps any negative numeric string (including pasted values like `-5`) to `"0"`,
 * leaving empty string `""` intact so users can clear the field cleanly.
 */
export function clampNonNegativeString(raw: string): string {
  if (raw === "") return "";
  const cleaned = raw.replace(/-/g, "");
  const parsed = Number(cleaned);
  if (!Number.isFinite(parsed)) return "";
  if (parsed < 0) return "0";
  return cleaned;
}

/**
 * Clamps a numeric or string value to `>= 0` with no upper limit.
 */
export function clampNonNegativeNumber(
  raw: string | number,
  integer = false
): number {
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return integer ? Math.floor(parsed) : parsed;
}
