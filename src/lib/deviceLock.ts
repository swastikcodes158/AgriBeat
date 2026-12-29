export const DEVICE_UUID_STORAGE_KEY = "agribeat_device_uuid";
export const DEVICE_RESET_NOTICE_KEY = "agribeat_device_reset_notice";

/**
 * Feature flag controlling single-device / one-time device binding.
 * Defaults to `false` in dev/staging until explicitly set to `"true"`.
 * Underlying DB schema, RPCs, and lock logic stay intact for production rollout.
 */
export function isSingleDeviceLockEnabled(): boolean {
  const serverFlag =
    typeof process !== "undefined"
      ? process.env.ENABLE_SINGLE_DEVICE_LOCK
      : undefined;
  const publicFlag =
    typeof process !== "undefined"
      ? process.env.NEXT_PUBLIC_ENABLE_SINGLE_DEVICE_LOCK
      : undefined;

  if (serverFlag !== undefined && serverFlag !== "") {
    return serverFlag.trim().toLowerCase() === "true";
  }
  if (publicFlag !== undefined && publicFlag !== "") {
    return publicFlag.trim().toLowerCase() === "true";
  }
  return false;
}

function generateFallbackUuid(): string {
  const bytes = new Uint8Array(16);
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  // Set RFC 4122 v4 version & variant bits
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * Returns the persistent UUID identifying this physical browser/device.
 * Intentionally preserved across logouts so the device retains its identity.
 */
export function getOrCreateDeviceId(): string {
  if (typeof window === "undefined") return "";
  try {
    const existing = window.localStorage.getItem(DEVICE_UUID_STORAGE_KEY);
    if (existing && existing.trim().length >= 8) {
      return existing.trim();
    }
    const created =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : generateFallbackUuid();
    window.localStorage.setItem(DEVICE_UUID_STORAGE_KEY, created);
    return created;
  } catch {
    return generateFallbackUuid();
  }
}

/**
 * Builds a concise human-readable device label from `navigator.userAgent`
 * (e.g., "Android • Chrome", "iPhone • Safari", "Windows • Edge").
 */
export function getDeviceInfo(): string {
  if (typeof navigator === "undefined") return "Unknown Device";
  const ua = navigator.userAgent || "";

  let os = "Device";
  if (/android/i.test(ua)) os = "Android";
  else if (/iphone/i.test(ua)) os = "iPhone";
  else if (/ipad/i.test(ua)) os = "iPad";
  else if (/windows/i.test(ua)) os = "Windows";
  else if (/mac os x|macintosh/i.test(ua)) os = "macOS";
  else if (/linux/i.test(ua)) os = "Linux";

  let browser = "Browser";
  if (/edga?\//i.test(ua)) browser = "Edge";
  else if (/opr\/|opera/i.test(ua)) browser = "Opera";
  else if (/samsungbrowser/i.test(ua)) browser = "Samsung Internet";
  else if (/firefox|fxios/i.test(ua)) browser = "Firefox";
  else if (/crios|chrome/i.test(ua)) browser = "Chrome";
  else if (/safari/i.test(ua)) browser = "Safari";

  return `${os} • ${browser}`;
}

export function setDeviceResetNotice(message: string): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(DEVICE_RESET_NOTICE_KEY, message);
  } catch {
    // ignore storage restrictions
  }
}

export function consumeDeviceResetNotice(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const msg = window.sessionStorage.getItem(DEVICE_RESET_NOTICE_KEY);
    if (msg) {
      window.sessionStorage.removeItem(DEVICE_RESET_NOTICE_KEY);
      return msg;
    }
    return null;
  } catch {
    return null;
  }
}
