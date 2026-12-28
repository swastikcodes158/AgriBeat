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
 * Lightweight shimmer skeleton rows matching table/list heights.
 */
export function TableSkeleton({
  rows = 5,
  cols = 5,
}: {
  rows?: number;
  cols?: number;
}) {
  return (
    <div className="space-y-2.5 p-4" aria-hidden="true">
      {Array.from({ length: rows }).map((_, rIdx) => (
        <div
          key={rIdx}
          className="grid gap-3"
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
export function CardSkeleton({ count = 3 }: { count?: number }) {
  return (
    <div className="space-y-2.5" aria-hidden="true">
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="rounded-2xl border border-slate-200/80 bg-white p-3.5"
        >
          <div className="ab-shimmer h-4 w-2/3 rounded-md" />
          <div className="ab-shimmer mt-2 h-3 w-1/2 rounded-md" />
          <div className="ab-shimmer mt-3 h-8 w-full rounded-xl" />
        </div>
      ))}
    </div>
  );
}
