export interface ClientErrorEntry {
  timestamp: string;
  scope: string;
  message: string;
  code?: string;
}

const MAX_BUFFER_SIZE = 50;
const ringBuffer: ClientErrorEntry[] = [];

/**
 * Records a client error into a strictly capped 50-entry ring buffer
 * so long field shifts never accumulate unbounded memory.
 * Never pass passwords, tokens, or raw farmer/retailer PII here.
 */
export function recordClientError(
  scope: string,
  err: unknown,
  code?: string
): void {
  const message =
    err instanceof Error
      ? err.message
      : typeof err === "string"
        ? err
        : "Unknown client error";

  const entry: ClientErrorEntry = {
    timestamp: new Date().toISOString(),
    scope,
    message: message.slice(0, 300),
    ...(code ? { code } : {}),
  };

  if (ringBuffer.length >= MAX_BUFFER_SIZE) {
    ringBuffer.shift();
  }
  ringBuffer.push(entry);
}

export function getClientErrorLog(): ClientErrorEntry[] {
  return [...ringBuffer];
}

export function clearClientErrorLog(): void {
  ringBuffer.length = 0;
}

export function formatClientBugReport(): string {
  if (ringBuffer.length === 0) return "No client errors recorded.";
  return ringBuffer
    .map(
      (e, idx) =>
        `${idx + 1}. [${e.timestamp}] (${e.scope})${e.code ? ` [${e.code}]` : ""} ${e.message}`
    )
    .join("\n");
}
