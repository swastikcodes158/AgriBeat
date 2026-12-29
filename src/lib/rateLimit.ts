import type { NextRequest } from "next/server";

interface BucketState {
  timestamps: number[];
}

const MAX_KEYS = 5000;
const buckets = new Map<string, BucketState>();

export function getClientIp(request: NextRequest): string {
  const fwd = request.headers.get("x-forwarded-for");
  if (fwd) {
    const first = fwd.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "unknown";
}

function pruneIfNeeded(nowMs: number, maxWindowMs: number) {
  if (buckets.size < MAX_KEYS) return;
  for (const [k, v] of buckets.entries()) {
    const kept = v.timestamps.filter((t) => nowMs - t < maxWindowMs);
    if (kept.length === 0) buckets.delete(k);
    else v.timestamps = kept;
  }
  if (buckets.size >= MAX_KEYS) {
    const oldestKey = buckets.keys().next().value;
    if (oldestKey) buckets.delete(oldestKey);
  }
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSec: number;
}

/**
 * In-process sliding-window rate limiter keyed by scope, IP, and optional identifier.
 */
export function checkRateLimit(options: {
  scope: string;
  ip: string;
  identifier?: string;
  limit: number;
  windowSec: number;
}): RateLimitResult {
  const nowMs = Date.now();
  const windowMs = options.windowSec * 1000;
  pruneIfNeeded(nowMs, windowMs);

  const checks = [
    `${options.scope}:ip:${options.ip}`,
    ...(options.identifier
      ? [`${options.scope}:id:${options.identifier.toLowerCase()}`]
      : []),
  ];

  let minRemaining = options.limit;
  let retryAfterSec = 0;
  let blocked = false;

  for (const key of checks) {
    const existing = buckets.get(key)?.timestamps ?? [];
    const active = existing.filter((t) => nowMs - t < windowMs);
    if (active.length >= options.limit) {
      blocked = true;
      const oldest = active[0] ?? nowMs;
      const wait = Math.max(1, Math.ceil((oldest + windowMs - nowMs) / 1000));
      if (wait > retryAfterSec) retryAfterSec = wait;
      minRemaining = 0;
    } else {
      minRemaining = Math.min(minRemaining, options.limit - active.length - 1);
    }
    buckets.set(key, { timestamps: active });
  }

  if (blocked) {
    return { allowed: false, remaining: 0, retryAfterSec };
  }

  for (const key of checks) {
    const entry = buckets.get(key);
    if (entry) entry.timestamps.push(nowMs);
    else buckets.set(key, { timestamps: [nowMs] });
  }

  return {
    allowed: true,
    remaining: Math.max(0, minRemaining),
    retryAfterSec: 0,
  };
}
