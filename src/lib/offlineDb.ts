/**
 * Zero-dependency IndexedDB FIFO offline queue for /field submissions
 * (activities, sales orders, GPS metadata, and compressed photo proof Blobs).
 * Gracefully falls back to memory/localStorage when IndexedDB is unavailable.
 */

export type OfflineSubmissionKind =
  | "activity"
  | "sales_order"
  | "travel_start"
  | "travel_end"
  | "complaint";

export interface OfflinePhotoAttachment {
  name: string;
  mimeType: string;
  blob: Blob;
}

export interface OfflineSubmissionItem {
  id: string;
  idempotencyKey: string;
  kind: OfflineSubmissionKind;
  companyId: string;
  empId: string;
  createdAt: string;
  payload: Record<string, unknown>;
  photos?: OfflinePhotoAttachment[];
  attempts: number;
  lastError?: string;
}

const DB_NAME = "agribeat_offline_v1";
const DB_VERSION = 1;
const STORE_NAME = "pending_submissions";

const memoryFallback = new Map<string, OfflineSubmissionItem>();

function openOfflineDb(): Promise<IDBDatabase | null> {
  if (typeof window === "undefined" || !("indexedDB" in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: "id" });
          store.createIndex("by_created_at", "createdAt", { unique: false });
          store.createIndex("by_owner", ["companyId", "empId"], {
            unique: false,
          });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function idbEnqueueSubmission(
  item: OfflineSubmissionItem
): Promise<void> {
  const db = await openOfflineDb();
  if (!db) {
    memoryFallback.set(item.id, item);
    return;
  }
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put(item);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error("IndexedDB write failed."));
    };
  });
}

export async function idbListSubmissions(
  companyId: string,
  empId: string
): Promise<OfflineSubmissionItem[]> {
  const db = await openOfflineDb();
  if (!db) {
    return Array.from(memoryFallback.values())
      .filter((i) => i.companyId === companyId && i.empId === empId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => {
      db.close();
      const rows = (req.result ?? []) as OfflineSubmissionItem[];
      resolve(
        rows
          .filter((i) => i.companyId === companyId && i.empId === empId)
          .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      );
    };
    req.onerror = () => {
      db.close();
      resolve([]);
    };
  });
}

export async function idbRemoveSubmission(id: string): Promise<void> {
  const db = await openOfflineDb();
  if (!db) {
    memoryFallback.delete(id);
    return;
  }
  await new Promise<void>((resolve) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      resolve();
    };
  });
}

export async function idbCountSubmissions(
  companyId: string,
  empId: string
): Promise<number> {
  const items = await idbListSubmissions(companyId, empId);
  return items.length;
}
