"use client";

import { useDelayedLoading } from "@/hooks/useDelayedLoading";

/**
 * Slim indeterminate progress bar + `Syncing...` label shown only
 * after `delayMs` (default 150ms) to avoid flashing on fast cached reads.
 */
export function SyncProgressBar({
  active,
  label = "Syncing...",
  className = "",
}: {
  active: boolean;
  label?: string;
  className?: string;
}) {
  const show = useDelayedLoading(active, 150);
  if (!show) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`overflow-hidden rounded-xl border border-emerald-200/80 bg-emerald-50/90 px-3 py-1.5 ${className}`}
    >
      <div className="flex items-center justify-between text-[11px] font-bold text-emerald-900">
        <span>{label}</span>
      </div>
      <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-emerald-200/70">
        <div className="ab-sync-slide h-full w-1/3 rounded-full bg-emerald-700" />
      </div>
    </div>
  );
}

/**
 * Lightweight shimmer skeleton rows matching table/list heights (CLS-safe).
 */
export function TableSkeleton({
  rows = 5,
  cols = 5,
  delayMs = 0,
}: {
  rows?: number;
  cols?: number;
  delayMs?: number;
}) {
  const ready = useDelayedLoading(true, delayMs);
  if (delayMs > 0 && !ready) {
    return <div className="min-h-[240px]" aria-hidden="true" />;
  }

  return (
    <div className="space-y-3 p-4" aria-hidden="true">
      {Array.from({ length: rows }).map((_, rIdx) => (
        <div
          key={rIdx}
          className="grid min-h-[44px] items-center gap-3"
          style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
        >
          {Array.from({ length: cols }).map((__, cIdx) => (
            <div key={cIdx} className="ab-shimmer h-5 rounded-lg" />
          ))}
        </div>
      ))}
    </div>
  );
}

/**
 * Lightweight shimmer skeleton cards matching field/admin summary cards.
 */
export function CardSkeleton({
  count = 3,
  minHeightClass = "min-h-[96px]",
}: {
  count?: number;
  minHeightClass?: string;
}) {
  return (
    <div className="space-y-2.5" aria-hidden="true">
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className={`${minHeightClass} rounded-2xl border border-slate-200/80 bg-white p-3.5`}
        >
          <div className="ab-shimmer h-4 w-2/3 rounded-md" />
          <div className="ab-shimmer mt-2 h-3 w-1/2 rounded-md" />
          <div className="ab-shimmer mt-3 h-8 w-full rounded-xl" />
        </div>
      ))}
    </div>
  );
}

/**
 * Skeleton matching KPI strip card dimensions to prevent CLS.
 */
export function KpiStripSkeleton({ count = 5 }: { count?: number }) {
  return (
    <div
      className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5"
      aria-hidden="true"
    >
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="min-h-[82px] rounded-2xl border border-slate-200/85 bg-white p-3.5"
        >
          <div className="ab-shimmer h-3 w-2/3 rounded" />
          <div className="ab-shimmer mt-2.5 h-7 w-1/2 rounded-md" />
        </div>
      ))}
    </div>
  );
}

/**
 * Skeleton matching Beat Village rows (`min-h-[76px]`).
 */
export function VillageListSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div
      className="divide-y divide-slate-100 rounded-2xl border border-slate-200/90 bg-white"
      aria-hidden="true"
    >
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="flex min-h-[76px] items-center justify-between gap-3 px-3.5 py-3"
        >
          <div className="min-w-0 flex-1 space-y-2">
            <div className="ab-shimmer h-4 w-3/5 rounded" />
            <div className="ab-shimmer h-3 w-2/5 rounded" />
          </div>
          <div className="ab-shimmer h-10 w-20 shrink-0 rounded-xl" />
        </div>
      ))}
    </div>
  );
}
