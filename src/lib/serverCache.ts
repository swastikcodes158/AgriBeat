import { logStructured } from "@/lib/serverLogger";

export const CACHE_TTL_PRODUCTS_SEC = 60;
export const CACHE_TTL_DIST_MAP_SEC = 45;
export const CACHE_TTL_VILLAGES_SEC = 90;

export function cacheKeyProducts(companyId: string): string {
  return `products:${companyId}`;
}

export function cacheKeyDistMap(companyId: string, employeeId: string): string {
  return `dist_map:${companyId}:${employeeId}`;
}

export function cacheKeyVillages(companyId: string): string {
  return `villages:${companyId}`;
}

interface MemoryEntry {
  value: string;
  expiresAt: number;
}

// Bounded in-process fallback cache when Redis env vars are unset
const MAX_MEM_KEYS = 500;
const memoryCache = new Map<string, MemoryEntry>();

function getUpstashConfig(): { url: string; token: string } | null {
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!url || !token) return null;
  return { url: url.replace(/\/+$/, ""), token };
}

async function upstashCommand(
  args: Array<string | number>
): Promise<unknown | null> {
  const cfg = getUpstashConfig();
  if (!cfg) return null;
  try {
    const res = await fetch(cfg.url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(args),
      cache: "no-store",
    });
    if (!res.ok) return null;
    const payload = (await res.json().catch(() => null)) as {
      result?: unknown;
    } | null;
    return payload?.result ?? null;
  } catch (err) {
    logStructured({
      level: "warn",
      route: "serverCache",
      error_code: "REDIS_UNAVAILABLE",
      message:
        err instanceof Error ? err.message : "Redis request failed; using fallback.",
    });
    return null;
  }
}

export async function cacheGet<T>(key: string): Promise<T | null> {
  const upstash = getUpstashConfig();
  if (upstash) {
    const raw = await upstashCommand(["GET", key]);
    if (typeof raw === "string") {
      try {
        return JSON.parse(raw) as T;
      } catch {
        return null;
      }
    }
    return null;
  }

  // Fallback in-process bounded TTL cache (single-instance safe)
  const mem = memoryCache.get(key);
  if (!mem) return null;
  if (Date.now() > mem.expiresAt) {
    memoryCache.delete(key);
    return null;
  }
  try {
    return JSON.parse(mem.value) as T;
  } catch {
    memoryCache.delete(key);
    return null;
  }
}

export async function cacheSet<T>(
  key: string,
  value: T,
  ttlSec: number
): Promise<void> {
  const serialized = JSON.stringify(value);
  const upstash = getUpstashConfig();
  if (upstash) {
    await upstashCommand(["SET", key, serialized, "EX", Math.max(5, Math.round(ttlSec))]);
    return;
  }

  if (memoryCache.size >= MAX_MEM_KEYS) {
    const oldestKey = memoryCache.keys().next().value;
    if (oldestKey) memoryCache.delete(oldestKey);
  }
  memoryCache.set(key, {
    value: serialized,
    expiresAt: Date.now() + Math.max(5, ttlSec) * 1000,
  });
}

export async function cacheDel(keys: string | string[]): Promise<void> {
  const list = (Array.isArray(keys) ? keys : [keys]).filter(Boolean);
  if (list.length === 0) return;

  const upstash = getUpstashConfig();
  if (upstash) {
    await upstashCommand(["DEL", ...list]);
    return;
  }

  for (const key of list) {
    memoryCache.delete(key);
  }
}

/**
 * Read-through cache helper: returns cached value when warm, otherwise runs `loader`,
 * stores with `ttlSec`, and returns fresh data.
 */
export async function cacheReadThrough<T>(
  key: string,
  ttlSec: number,
  loader: () => Promise<T>
): Promise<{ data: T; hit: boolean }> {
  const cached = await cacheGet<T>(key);
  if (cached !== null) {
    return { data: cached, hit: true };
  }
  const fresh = await loader();
  await cacheSet(key, fresh, ttlSec);
  return { data: fresh, hit: false };
}
