import type { I18nKey } from "@/lib/i18n";

const KNOWN_DUMMY_NUMBERS = new Set([
  "1234567890",
  "0123456789",
  "9876543210",
  "8765432109",
  "7654321098",
  "6543210987",
  "6789012345",
  "9999900000",
  "9000000000",
  "8000000000",
  "7000000000",
  "6000000000",
  "9876598765",
  "9988776655",
  "9123456789",
]);

export type MobileValidationResult =
  | { valid: true; normalized: string }
  | { valid: false; errorKey: I18nKey };

export function sanitizeDigits10(value: string): string {
  return value.replace(/\D/g, "").slice(0, 10);
}

/**
 * Validates Indian field-survey mobile numbers:
 * - Exactly 10 digits
 * - Starts with 6, 7, 8, or 9
 * - Blocks all-same digits (e.g., 9999999999)
 * - Blocks sequential dummy runs (e.g., 1234567890, 9876543210)
 * - Blocks simple repeating pairs/halves (e.g., 9898989898, 9876598765)
 */
export function validateFieldMobile(raw: string): MobileValidationResult {
  const digits = sanitizeDigits10(raw);

  if (digits.length !== 10) {
    return { valid: false, errorKey: "mobileErrLength" };
  }

  if (!/^[6-9]/.test(digits)) {
    return { valid: false, errorKey: "mobileErrStart" };
  }

  // Block all 10 digits identical (e.g., 8888888888)
  if (/^(\d)\1{9}$/.test(digits)) {
    return { valid: false, errorKey: "mobileErrRepeated" };
  }

  // Block known placeholder/dummy numbers
  if (KNOWN_DUMMY_NUMBERS.has(digits)) {
    return { valid: false, errorKey: "mobileErrSequence" };
  }

  // Block strictly ascending or descending sequences of 8+ digits
  const diffs: number[] = [];
  for (let i = 1; i < digits.length; i++) {
    diffs.push(Number(digits[i]) - Number(digits[i - 1]));
  }
  const allInc = diffs.every((d) => d === 1 || d === -9);
  const allDec = diffs.every((d) => d === -1 || d === 9);
  if (allInc || allDec) {
    return { valid: false, errorKey: "mobileErrSequence" };
  }

  // Block repeating 2-digit pattern (e.g. 9090909090) or 5-digit half repeat (9876598765)
  if (/^(\d{2})\1{4}$/.test(digits) || /^(\d{5})\1$/.test(digits)) {
    return { valid: false, errorKey: "mobileErrPattern" };
  }

  // Block 7+ trailing identical digits (e.g., 9100000000, 9877777777)
  if (/(\d)\1{6,}$/.test(digits)) {
    return { valid: false, errorKey: "mobileErrPattern" };
  }

  return { valid: true, normalized: digits };
}
