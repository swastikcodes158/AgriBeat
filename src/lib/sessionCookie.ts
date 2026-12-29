export const SESSION_COOKIE_NAME = "agribeat_session";
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7; // 7 days
const MIN_SECRET_LENGTH = 16;

export interface SessionCookiePayload {
  id: string;
  company_id: string;
  designation: string;
  access_status: string;
  iat?: number; // Issued-at Unix timestamp in seconds (for forced revocation checks)
  exp: number; // Unix timestamp in seconds
}

/**
 * Strictly reads server-only SESSION_SECRET.
 * NEVER falls back to NEXT_PUBLIC_SUPABASE_ANON_KEY (which is exposed in browser bundles).
 */
function getSigningSecret(): string | null {
  const secret = process.env.SESSION_SECRET?.trim();
  if (!secret || secret.length < MIN_SECRET_LENGTH) {
    return null;
  }
  return secret;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlToBytes(input: string): Uint8Array<ArrayBuffer> {
  const padded = input.replace(/-/g, "+").replace(/_/g, "/");
  const padLen = (4 - (padded.length % 4)) % 4;
  const binary = atob(padded + "=".repeat(padLen));
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function importHmacKey(
  secret: string,
  usages: KeyUsage[]
): Promise<CryptoKey> {
  const enc = new TextEncoder();
  return crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    usages
  );
}

/**
 * Signs an AgriBeat session payload with HMAC-SHA256 using server-only SESSION_SECRET.
 * Format: `<base64url-json>.<base64url-hmac>`
 */
export async function signSessionToken(
  input: Omit<SessionCookiePayload, "exp">,
  ttlSeconds: number = SESSION_MAX_AGE_SECONDS
): Promise<string> {
  const secret = getSigningSecret();
  if (!secret) {
    throw new Error(
      "Server configuration error: SESSION_SECRET environment variable must be set (min 16 characters)."
    );
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const payload: SessionCookiePayload = {
    ...input,
    iat: nowSec,
    exp: nowSec + ttlSeconds,
  };

  const enc = new TextEncoder();
  const payloadB64 = bytesToBase64Url(enc.encode(JSON.stringify(payload)));
  const key = await importHmacKey(secret, ["sign"]);
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    enc.encode(payloadB64)
  );
  const sigB64 = bytesToBase64Url(new Uint8Array(signature));
  return `${payloadB64}.${sigB64}`;
}

/**
 * Verifies an HMAC-SHA256 signed `agribeat_session` cookie token.
 * Fails closed: returns null if SESSION_SECRET is missing or token is invalid/tampered/expired.
 */
export async function verifySessionToken(
  token: string | null | undefined
): Promise<SessionCookiePayload | null> {
  if (!token || typeof token !== "string") return null;
  const secret = getSigningSecret();
  if (!secret) return null;

  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  try {
    const enc = new TextEncoder();
    const key = await importHmacKey(secret, ["verify"]);
    const sigBytes = base64UrlToBytes(sigB64);
    const valid = await crypto.subtle.verify(
      "HMAC",
      key,
      sigBytes,
      enc.encode(payloadB64)
    );
    if (!valid) return null;

    const payloadBytes = base64UrlToBytes(payloadB64);
    const parsed = JSON.parse(
      new TextDecoder().decode(payloadBytes)
    ) as Partial<SessionCookiePayload>;

    if (
      !parsed ||
      typeof parsed.id !== "string" ||
      !parsed.id.trim() ||
      typeof parsed.company_id !== "string" ||
      typeof parsed.designation !== "string" ||
      typeof parsed.access_status !== "string" ||
      typeof parsed.exp !== "number"
    ) {
      return null;
    }

    const nowSec = Math.floor(Date.now() / 1000);
    if (parsed.exp <= nowSec) {
      return null;
    }

    return parsed as SessionCookiePayload;
  } catch {
    return null;
  }
}
