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
      remaining: kept.filter(
        (item) => item.companyId === companyId && item.empId === empId
      ).length,
      pointsAwardedCount,
      latestPoints,
      lastError,
    };
  } finally {
    flushInFlight = false;
  }
}
