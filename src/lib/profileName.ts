import type { Employee } from "@/types/database";

const GENERIC_POSITION_TITLES = new Set([
  "admin",
  "super admin",
  "superadmin",
  "business head",
  "national business head",
  "bh",
  "south west business head",
  "south-west business head",
  "sw business head",
  "swbh",
  "regional head",
  "regional head 1",
  "regional head 2",
  "zonal head",
  "zonal head regional",
  "zonal manager",
  "zh",
  "zm",
  "tbm",
  "territory business manager",
  "so sa",
  "so",
  "sa",
  "fs",
  "field supervisor",
  "fa",
  "fa temp",
  "field assistant",
  "field assistant temp",
]);

function normTitle(value: string | null | undefined): string {
  return String(value ?? "")
    .toLowerCase()
    .replace(/[_()/-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function validateRealName(raw: string):
  | { ok: true; cleanName: string }
  | { ok: false; errorEn: string; errorHi: string } {
  const cleanName = String(raw ?? "").replace(/\s+/g, " ").trim();
  if (!cleanName) {
    return {
      ok: false,
      errorEn: "Full name cannot be blank.",
      errorHi: "पूरा नाम खाली नहीं हो सकता।",
    };
  }
  const letters = cleanName.match(/\p{L}/gu) ?? [];
  if (letters.length < 2) {
    return {
      ok: false,
      errorEn: "Enter at least 2 alphabetic characters for your full name.",
      errorHi: "कृपया कम से कम 2 अक्षरों वाला अपना पूरा नाम लिखें।",
    };
  }
  if (cleanName.length > 80) {
    return {
      ok: false,
      errorEn: "Full name must be 80 characters or fewer.",
      errorHi: "पूरा नाम 80 अक्षरों से कम होना चाहिए।",
    };
  }
  return { ok: true, cleanName };
}

/**
 * Returns true if `name` is still a generic position title instead of a personal name.
 */
export function isGenericPositionName(
  name: string | null | undefined,
  designation?: string | null,
  positionName?: string | null
): boolean {
  const n = normTitle(name);
  if (!n) return true;
  if (GENERIC_POSITION_TITLES.has(n)) return true;

  const d = normTitle(designation);
  const p = normTitle(positionName);
  if (d && n === d) return true;
  if (p && n === p) return true;
  return false;
}

/**
 * Determines whether to show the gentle first-time prompt asking the user for their real name.
 */
export function shouldPromptForRealName(
  employee: Pick<Employee, "name" | "designation" | "profile_name_confirmed">,
  positionName?: string | null
): boolean {
  if (employee.profile_name_confirmed === false) return true;
  return isGenericPositionName(
    employee.name,
    employee.designation,
    positionName
  );
}
