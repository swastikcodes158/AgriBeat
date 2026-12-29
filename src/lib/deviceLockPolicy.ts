export const DEVICE_ID_COOKIE_NAME = "agribeat_device_id";
export const DEVICE_ID_HEADER_NAME = "x-device-id";

/**
 * Evaluates whether single-device lock should be enforced for a specific company tenant.
 * - Reads `companies.enforce_single_device` (defaults to `true` for new companies).
 * - Allows env override (`ALLOW_LOCAL_DEVICE_LOCK_BYPASS=true`) ONLY in non-production
 *   local dev/demo environments, or explicit `ENABLE_SINGLE_DEVICE_LOCK=false`.
 */
export function shouldEnforceSingleDeviceForCompany(
  company: { enforce_single_device?: boolean | null } | null | undefined
): boolean {
  const isProd = process.env.NODE_ENV === "production";
  if (
    !isProd &&
    process.env.ALLOW_LOCAL_DEVICE_LOCK_BYPASS?.trim().toLowerCase() === "true"
  ) {
    return false;
  }

  if (
    process.env.ENABLE_SINGLE_DEVICE_LOCK?.trim().toLowerCase() === "false"
  ) {
    return false;
  }

  if (company && typeof company.enforce_single_device === "boolean") {
    return company.enforce_single_device;
  }

  // Default true for new companies when column is present or unconfigured in prod
  return isProd;
}
