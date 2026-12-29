export type LogLevel = "info" | "warn" | "error";

export interface StructuredLogEntry {
  timestamp: string;
  level: LogLevel;
  route: string;
  company_id?: string | null;
  request_id?: string | null;
  job_id?: string | null;
  duration_ms?: number | null;
  error_code?: string | null;
  message: string;
  meta?: Record<string, unknown>;
}

const REDACTED_KEY_PATTERN =
  /password|token|secret|authorization|cookie|mobile|phone|anon_key|service_role|email/i;

function sanitizeMeta(
  input: Record<string, unknown> | undefined
): Record<string, unknown> | undefined {
  if (!input) return undefined;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input)) {
    if (REDACTED_KEY_PATTERN.test(k)) {
      out[k] = "[REDACTED]";
    } else if (v && typeof v === "object" && !Array.isArray(v)) {
      out[k] = sanitizeMeta(v as Record<string, unknown>);
    } else {
      out[k] = v;
    }
  }
  return out;
}

export function createRequestId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `req-${Date.now()}-${Math.floor(Math.random() * 1_000_000)}`;
}

/**
 * Emits single-line JSON structured logs on the server.
 * Automatically redacts passwords, tokens, cookies, and PII fields.
 */
export function logStructured(
  entry: Omit<StructuredLogEntry, "timestamp">
): void {
  const payload: StructuredLogEntry = {
    timestamp: new Date().toISOString(),
    level: entry.level,
    route: entry.route,
    company_id: entry.company_id ?? null,
    request_id: entry.request_id ?? null,
    job_id: entry.job_id ?? null,
    duration_ms:
      typeof entry.duration_ms === "number"
        ? Math.round(entry.duration_ms)
        : null,
    error_code: entry.error_code ?? null,
    message: entry.message,
    ...(entry.meta ? { meta: sanitizeMeta(entry.meta) } : {}),
  };

  const line = JSON.stringify(payload);
  if (entry.level === "error") {
    console.error(line);
  } else if (entry.level === "warn") {
    console.warn(line);
  } else {
    console.info(line);
  }
}

/**
 * Convenience timer scoped to a single API request.
 */
export function startRequestLogger(route: string, companyId?: string | null) {
  const requestId = createRequestId();
  const startedAt = Date.now();

  return {
    requestId,
    info(message: string, meta?: Record<string, unknown>) {
      logStructured({
        level: "info",
        route,
        company_id: companyId,
        request_id: requestId,
        duration_ms: Date.now() - startedAt,
        message,
        meta,
      });
    },
    warn(
      message: string,
      errorCode?: string | null,
      meta?: Record<string, unknown>
    ) {
      logStructured({
        level: "warn",
        route,
        company_id: companyId,
        request_id: requestId,
        duration_ms: Date.now() - startedAt,
        error_code: errorCode,
        message,
        meta,
      });
    },
    error(
      message: string,
      errorCode?: string | null,
      meta?: Record<string, unknown>
    ) {
      logStructured({
        level: "error",
        route,
        company_id: companyId,
        request_id: requestId,
        duration_ms: Date.now() - startedAt,
        error_code: errorCode,
        message,
        meta,
      });
    },
  };
}
