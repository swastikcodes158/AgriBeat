export const TIMEOUT_READ_MS = 12_000;
export const TIMEOUT_MUTATE_MS = 15_000;
export const TIMEOUT_EXPORT_MS = 30_000;

export class RequestTimeoutError extends Error {
  readonly timeoutMs: number;
  constructor(timeoutMs: number) {
    const secs = Math.round(timeoutMs / 1000);
    super(
      `Request timed out after ${secs}s. Your connection may be slow — please tap Retry.`
    );
    this.name = "RequestTimeoutError";
    this.timeoutMs = timeoutMs;
  }
}

/**
 * Wraps `fetch` with an `AbortController` timeout so hung rural-network
 * requests fail cleanly with a clear retryable message.
 */
export async function fetchWithTimeout(
  input: string | URL,
  init: RequestInit = {},
  timeoutMs?: number
): Promise<Response> {
  const method = String(init.method ?? "GET").toUpperCase();
  const effectiveTimeout =
    timeoutMs ??
    (method === "GET" || method === "HEAD" ? TIMEOUT_READ_MS : TIMEOUT_MUTATE_MS);

  const controller = new AbortController();
  const externalSignal = init.signal;
  let abortedByTimeout = false;

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener("abort", onExternalAbort, { once: true });
    }
  }

  const timer = globalThis.setTimeout(() => {
    abortedByTimeout = true;
    controller.abort();
  }, effectiveTimeout);

  try {
    return await fetch(input, {
      ...init,
      signal: controller.signal,
    });
  } catch (err) {
    if (abortedByTimeout) {
      throw new RequestTimeoutError(effectiveTimeout);
    }
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new Error("Request was cancelled. Please tap Retry.");
    }
    if (err instanceof TypeError) {
      throw new Error(
        "Network error — unable to reach server. Check internet connectivity and tap Retry."
      );
    }
    throw err;
  } finally {
    globalThis.clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener("abort", onExternalAbort);
    }
  }
}

/**
 * Races any promise (e.g. Supabase SDK export query) against a timeout.
 */
export async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs = TIMEOUT_EXPORT_MS,
  label = "Request"
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(
            new Error(
              `${label} timed out after ${Math.round(timeoutMs / 1000)}s. Please check your connection and tap Retry.`
            )
          );
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
