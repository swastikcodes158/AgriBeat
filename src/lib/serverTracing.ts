import { logStructured } from "@/lib/serverLogger";

export interface SpanAttributes {
  company_id?: string | null;
  route: string;
  operation: string;
  job_id?: string | null;
  request_id?: string | null;
  status_code?: number | null;
  db_table?: string | null;
  [key: string]: string | number | boolean | null | undefined;
}

interface OtlpSpan {
  traceId: string;
  spanId: string;
  name: string;
  kind: number;
  startTimeUnixNano: string;
  endTimeUnixNano: string;
  attributes: Array<{
    key: string;
    value: { stringValue?: string; intValue?: string; boolValue?: boolean };
  }>;
  status: { code: number; message?: string };
}

const REDACTED_KEY_PATTERN =
  /password|token|secret|authorization|cookie|mobile|phone|anon_key|service_role|email/i;

const MAX_BATCH_QUEUE = 200;
const FLUSH_THRESHOLD = 20;
const FLUSH_INTERVAL_MS = 5_000;

const spanQueue: OtlpSpan[] = [];
let flushTimer: ReturnType<typeof setTimeout> | null = null;

function randomHex(byteLength: number): string {
  const bytes = new Uint8Array(byteLength);
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < byteLength; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function getOtlpEndpoint(): string | null {
  const raw = process.env.OTEL_EXPORTER_OTLP_ENDPOINT?.trim();
  if (!raw) return null;
  const clean = raw.replace(/\/+$/, "");
  return clean.endsWith("/v1/traces") ? clean : `${clean}/v1/traces`;
}

function parseOtlpHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  const raw = process.env.OTEL_EXPORTER_OTLP_HEADERS?.trim();
  if (!raw) return headers;
  for (const part of raw.split(",")) {
    const eq = part.indexOf("=");
    if (eq <= 0) continue;
    const key = part.slice(0, eq).trim();
    const val = part.slice(eq + 1).trim();
    if (key && val) headers[key] = val;
  }
  return headers;
}

function toOtlpAttributes(attrs: SpanAttributes): OtlpSpan["attributes"] {
  const out: OtlpSpan["attributes"] = [];
  for (const [key, val] of Object.entries(attrs)) {
    if (val === null || val === undefined) continue;
    if (REDACTED_KEY_PATTERN.test(key)) continue;
    if (typeof val === "boolean") {
      out.push({ key, value: { boolValue: val } });
    } else if (typeof val === "number" && Number.isFinite(val)) {
      out.push({ key, value: { intValue: String(Math.round(val)) } });
    } else {
      out.push({ key, value: { stringValue: String(val).slice(0, 200) } });
    }
  }
  return out;
}

async function flushSpanBatch(): Promise<void> {
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  const endpoint = getOtlpEndpoint();
  if (!endpoint || spanQueue.length === 0) {
    spanQueue.length = 0;
    return;
  }

  const batch = spanQueue.splice(0, FLUSH_THRESHOLD);
  const serviceName = process.env.OTEL_SERVICE_NAME?.trim() || "agribeat";

  try {
    await fetch(endpoint, {
      method: "POST",
      headers: parseOtlpHeaders(),
      body: JSON.stringify({
        resourceSpans: [
          {
            resource: {
              attributes: [
                { key: "service.name", value: { stringValue: serviceName } },
              ],
            },
            scopeSpans: [
              {
                scope: { name: "agribeat.server" },
                spans: batch,
              },
            ],
          },
        ],
      }),
      cache: "no-store",
    });
  } catch (err) {
    logStructured({
      level: "warn",
      route: "serverTracing",
      error_code: "OTLP_EXPORT_FAILED",
      message:
        err instanceof Error ? err.message : "Failed to export OTLP span batch.",
    });
  }
}

function enqueueSpan(span: OtlpSpan): void {
  if (!getOtlpEndpoint()) return; // strict no-op when unset
  if (spanQueue.length >= MAX_BATCH_QUEUE) {
    spanQueue.shift();
  }
  spanQueue.push(span);

  if (spanQueue.length >= FLUSH_THRESHOLD) {
    void flushSpanBatch();
  } else if (!flushTimer) {
    flushTimer = setTimeout(() => {
      void flushSpanBatch();
    }, FLUSH_INTERVAL_MS);
  }
}

export interface ActiveSpanHandle {
  traceId: string;
  spanId: string;
  setStatusCode: (code: number) => void;
  setAttribute: (key: string, value: string | number | boolean | null) => void;
}

/**
 * Wraps any server API handler or background worker in an OpenTelemetry-compatible
 * span exported via OTLP/HTTP JSON when `OTEL_EXPORTER_OTLP_ENDPOINT` is configured.
 * Strictly a zero-cost no-op fallback when unset, and never logs passwords/tokens/PII.
 */
export async function withServerSpan<T>(
  attributes: SpanAttributes,
  fn: (span: ActiveSpanHandle) => Promise<T>
): Promise<T> {
  const traceId = randomHex(16);
  const spanId = randomHex(8);
  const startMs = Date.now();
  const mutableAttrs: SpanAttributes = { ...attributes };

  const handle: ActiveSpanHandle = {
    traceId,
    spanId,
    setStatusCode(code: number) {
      mutableAttrs.status_code = code;
    },
    setAttribute(key, value) {
      if (!REDACTED_KEY_PATTERN.test(key)) {
        mutableAttrs[key] = value;
      }
    },
  };

  let statusCode = 1; // OTel STATUS_CODE_OK
  let statusMessage: string | undefined;
  try {
    const result = await fn(handle);
    if (
      typeof mutableAttrs.status_code === "number" &&
      mutableAttrs.status_code >= 400
    ) {
      statusCode = 2; // OTel STATUS_CODE_ERROR
    }
    return result;
  } catch (err) {
    statusCode = 2;
    statusMessage =
      err instanceof Error ? err.message.slice(0, 200) : "Unhandled span error";
    throw err;
  } finally {
    const endMs = Date.now();
    enqueueSpan({
      traceId,
      spanId,
      name: mutableAttrs.operation,
      kind: 2, // SPAN_KIND_SERVER
      startTimeUnixNano: `${startMs}000000`,
      endTimeUnixNano: `${endMs}000000`,
      attributes: toOtlpAttributes(mutableAttrs),
      status: {
        code: statusCode,
        ...(statusMessage ? { message: statusMessage } : {}),
      },
    });
  }
}
