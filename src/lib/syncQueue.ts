import {
  fetchEmployeeTotalPoints,
  insertActivityRecord,
  scanFarmerByMobile,
  scanRetailerByMobile,
  upsertFarmerRecord,
  upsertRetailerRecord,
  type InsertActivityInput,
  type SaveFarmerInput,
  type SaveRetailerInput,
} from "@/lib/fieldApi";
import { isLikelyNetworkError } from "@/lib/offlineCache";
import {
  idbCountSubmissions,
  idbListSubmissions,
  idbRemoveSubmission,
  type OfflinePhotoAttachment,
} from "@/lib/offlineDb";
import { fetchWithTimeout } from "@/lib/fetchWithTimeout";

const QUEUE_STORAGE_KEY = "agribeat_pending_queue_v1";

export interface QueuedSurveyItem {
  id: string;
  createdAt: string;
  companyId: string;
  empId: string;
  villageId: string;
  activityType: string;
  farmerPayload?: SaveFarmerInput;
  retailerPayload?: SaveRetailerInput;
  activityPayload: InsertActivityInput;
  attempts: number;
  lastError?: string;
}

export interface FlushQueueResult {
  synced: number;
  failed: number;
  remaining: number;
  pointsAwardedCount: number;
  latestPoints?: number;
  lastError?: string;
}

let flushInFlight = false;

function makeQueueId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `q-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export function readPendingQueue(): QueuedSurveyItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(QUEUE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as QueuedSurveyItem[]) : [];
  } catch {
    return [];
  }
}

function writePendingQueue(items: QueuedSurveyItem[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(QUEUE_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // ignore storage errors
  }
}

export function getPendingCountForEmployee(
  companyId: string,
  empId: string
): number {
  return readPendingQueue().filter(
    (item) => item.companyId === companyId && item.empId === empId
  ).length;
}

export function enqueuePendingSurvey(
  entry: Omit<QueuedSurveyItem, "id" | "createdAt" | "attempts">
): QueuedSurveyItem {
  const item: QueuedSurveyItem = {
    ...entry,
    id: makeQueueId(),
    createdAt: new Date().toISOString(),
    attempts: 0,
  };
  const queue = readPendingQueue();
  queue.push(item);
  writePendingQueue(queue);
  return item;
}

export async function getTotalPendingCountForEmployee(
  companyId: string,
  empId: string
): Promise<number> {
  const localCount = getPendingCountForEmployee(companyId, empId);
  const idbCount = await idbCountSubmissions(companyId, empId);
  return localCount + idbCount;
}

async function uploadOfflinePhotos(
  photos: OfflinePhotoAttachment[] | undefined
): Promise<string[]> {
  if (!photos || photos.length === 0) return [];
  const uploaded: string[] = [];
  for (const photo of photos) {
    const fd = new FormData();
    fd.append("file", photo.blob, photo.name || "proof.jpg");
    const res = await fetchWithTimeout("/api/uploads/activity-photo", {
      method: "POST",
      credentials: "same-origin",
      body: fd,
    });
    if (!res.ok) {
      const payload = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      throw new Error(payload?.error || "Failed to upload photo proof.");
    }
    const payload = (await res.json().catch(() => null)) as {
      path?: string;
      signedUrl?: string | null;
    } | null;
    if (payload?.path) uploaded.push(payload.path);
  }
  return uploaded;
}

/**
 * Drains the IndexedDB FIFO queue (activities with photo proofs + sales orders)
 * using idempotency keys so retries never duplicate records or double-award points.
 */
export async function flushOfflineIdbQueue(
  companyId: string,
  empId: string
): Promise<{ synced: number; failed: number; remaining: number; lastError?: string }> {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return {
      synced: 0,
      failed: 0,
      remaining: await idbCountSubmissions(companyId, empId),
    };
  }

  const items = await idbListSubmissions(companyId, empId);
  let synced = 0;
  let failed = 0;
  let lastError: string | undefined;

  for (const item of items) {
    try {
      if (item.kind === "sales_order") {
        const res = await fetchWithTimeout("/api/sales-orders", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...item.payload,
            idempotency_key: item.idempotencyKey,
          }),
        });
        if (!res.ok) {
          const errPayload = (await res.json().catch(() => null)) as {
            error?: string;
          } | null;
          throw new Error(errPayload?.error || "Failed to sync sales order.");
        }
        await idbRemoveSubmission(item.id);
        synced += 1;
      } else if (item.kind === "travel_start") {
        const photoUrls = await uploadOfflinePhotos(item.photos);
        const res = await fetchWithTimeout("/api/travel-logs", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...item.payload,
            start_photo_url: photoUrls[0] ?? item.payload.start_photo_url ?? null,
            idempotency_key: item.idempotencyKey,
          }),
        });
        if (!res.ok) {
          const errPayload = (await res.json().catch(() => null)) as {
            error?: string;
          } | null;
          throw new Error(errPayload?.error || "Failed to sync day start log.");
        }
        await idbRemoveSubmission(item.id);
        synced += 1;
      } else if (item.kind === "travel_end") {
        const logId = String(item.payload.log_id ?? "");
        const photoUrls = await uploadOfflinePhotos(item.photos);
        const res = await fetchWithTimeout(
          `/api/travel-logs/${encodeURIComponent(logId)}/checkout`,
          {
            method: "POST",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              ...item.payload,
              end_photo_url: photoUrls[0] ?? item.payload.end_photo_url ?? null,
              idempotency_key: item.idempotencyKey,
            }),
          }
        );
        if (!res.ok) {
          const errPayload = (await res.json().catch(() => null)) as {
            error?: string;
          } | null;
          throw new Error(errPayload?.error || "Failed to sync day end log.");
        }
        await idbRemoveSubmission(item.id);
        synced += 1;
      } else if (item.kind === "complaint") {
        const photoUrls = await uploadOfflinePhotos(item.photos);
        const existingPhotos = Array.isArray(item.payload.photo_urls)
          ? (item.payload.photo_urls as string[])
          : [];
        const res = await fetchWithTimeout("/api/complaints", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...item.payload,
            idempotency_key: item.idempotencyKey,
            photo_urls: [...existingPhotos, ...photoUrls],
          }),
        });
        if (!res.ok) {
          const errPayload = (await res.json().catch(() => null)) as {
            error?: string;
          } | null;
          throw new Error(errPayload?.error || "Failed to sync complaint.");
        }
        await idbRemoveSubmission(item.id);
        synced += 1;
      } else {
        const photoUrls = await uploadOfflinePhotos(item.photos);
        const existingPhotos = Array.isArray(item.payload.photo_urls)
          ? (item.payload.photo_urls as string[])
          : [];
        const res = await fetchWithTimeout("/api/activities", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...item.payload,
            idempotency_key: item.idempotencyKey,
            photo_urls: [...existingPhotos, ...photoUrls],
          }),
        });
        if (!res.ok) {
          const errPayload = (await res.json().catch(() => null)) as {
            error?: string;
          } | null;
          throw new Error(errPayload?.error || "Failed to sync activity.");
        }
        await idbRemoveSubmission(item.id);
        synced += 1;
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Sync failed";
      lastError = msg;
      failed += 1;
      if (isLikelyNetworkError(err)) {
        break; // Preserve FIFO ordering until connectivity returns
      }
    }
  }

  return {
    synced,
    failed,
    remaining: await idbCountSubmissions(companyId, empId),
    lastError,
  };
}

/**
 * Mutex-guarded FIFO queue flusher.
 * Replays offline-captured surveys into Supabase preserving original activity_date.
 */
export async function flushPendingQueue(
  companyId: string,
  empId: string
): Promise<FlushQueueResult> {
  if (flushInFlight) {
    return {
      synced: 0,
      failed: 0,
      remaining: getPendingCountForEmployee(companyId, empId),
      pointsAwardedCount: 0,
    };
  }

  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return {
      synced: 0,
      failed: 0,
      remaining: getPendingCountForEmployee(companyId, empId),
      pointsAwardedCount: 0,
    };
  }

  flushInFlight = true;
  let synced = 0;
  let failed = 0;
  let pointsAwardedCount = 0;
  let lastError: string | undefined;

  try {
    const allItems = readPendingQueue();
    const kept: QueuedSurveyItem[] = [];
    let stopForNetwork = false;

    for (const item of allItems) {
      if (item.companyId !== companyId || item.empId !== empId) {
        kept.push(item);
        continue;
      }

      if (stopForNetwork) {
        kept.push(item);
        continue;
      }

      try {
        let farmerId: string | null = item.activityPayload.farmerId ?? null;
        let retailerId: string | null = item.activityPayload.retailerId ?? null;

        if (item.farmerPayload) {
          let existingId = item.farmerPayload.existingId;
          // Ignore temporary offline IDs when syncing to Supabase
          if (existingId?.startsWith("offline-")) {
            existingId = undefined;
          }
          if (!existingId) {
            const existingRemote = await scanFarmerByMobile(
              item.companyId,
              item.farmerPayload.mobile
            );
            existingId = existingRemote?.id;
          }
          const savedFarmer = await upsertFarmerRecord({
            ...item.farmerPayload,
            existingId,
          });
          farmerId = savedFarmer.id;
        }

        if (item.retailerPayload) {
          let existingId = item.retailerPayload.existingId;
          if (existingId?.startsWith("offline-")) {
            existingId = undefined;
          }
          if (!existingId) {
            const existingRemote = await scanRetailerByMobile(
              item.companyId,
              item.retailerPayload.mobile
            );
            existingId = existingRemote?.id;
          }
          const savedRetailer = await upsertRetailerRecord({
            ...item.retailerPayload,
            existingId,
          });
          retailerId = savedRetailer.id;
        }

        const inserted = await insertActivityRecord({
          ...item.activityPayload,
          farmerId,
          retailerId,
        });

        synced += 1;
        if (Number(inserted.point_awarded ?? 0) > 0) {
          pointsAwardedCount += Number(inserted.point_awarded);
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : "Sync failed";
        lastError = message;
        if (isLikelyNetworkError(err)) {
          stopForNetwork = true;
          kept.push({ ...item, attempts: item.attempts + 1, lastError: message });
        } else {
          failed += 1;
          kept.push({ ...item, attempts: item.attempts + 1, lastError: message });
        }
      }
    }

    writePendingQueue(kept);

    // Also drain IndexedDB FIFO queue (activities with photo proofs + sales orders)
    const idbRes = await flushOfflineIdbQueue(companyId, empId);
    synced += idbRes.synced;
    failed += idbRes.failed;
    if (idbRes.lastError && !lastError) {
      lastError = idbRes.lastError;
    }

    let latestPoints: number | undefined;
    if (synced > 0) {
      try {
        latestPoints = await fetchEmployeeTotalPoints(empId);
      } catch {
        // leave undefined if refresh fails
      }
    }

    return {
      synced,
      failed,
      remaining:
        kept.filter(
          (item) => item.companyId === companyId && item.empId === empId
        ).length + idbRes.remaining,
      pointsAwardedCount,
      latestPoints,
      lastError,
    };
  } finally {
    flushInFlight = false;
  }
}
