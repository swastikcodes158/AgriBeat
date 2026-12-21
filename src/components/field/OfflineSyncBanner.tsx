"use client";

import { CloudOff, RefreshCw, WifiOff } from "lucide-react";
import { t, type Lang } from "@/lib/i18n";

interface OfflineSyncBannerProps {
  isOnline: boolean;
  pendingCount: number;
  syncing: boolean;
  lastSyncError: string | null;
  lang: Lang;
  onSyncNow: () => void;
}

export function OfflineSyncBanner({
  isOnline,
  pendingCount,
  syncing,
  lastSyncError,
  lang,
  onSyncNow,
}: OfflineSyncBannerProps) {
  if (isOnline && pendingCount === 0 && !syncing) {
    return null;
  }

  if (pendingCount > 0) {
    const label =
      pendingCount === 1
        ? t(lang, "offlineBannerSingle")
        : lang === "hi"
          ? `${pendingCount} ${t(lang, "offlineBannerPlural")}`
          : `${pendingCount} ${t(lang, "offlineBannerPlural")}`;

    return (
      <div className="mb-3 rounded-2xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-amber-950 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <CloudOff className="h-4 w-4 shrink-0 text-amber-700" />
            <p className="text-xs font-bold leading-snug">{label}</p>
          </div>
          <button
            type="button"
            onClick={onSyncNow}
            disabled={syncing || !isOnline}
            className="inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-xl bg-amber-600 px-3 py-1.5 text-[11px] font-bold text-white shadow-xs transition hover:bg-amber-700 active:scale-95 disabled:opacity-50"
          >
            <RefreshCw className={`h-3 w-3 ${syncing ? "animate-spin" : ""}`} />
            <span>{syncing ? t(lang, "syncingBtn") : t(lang, "syncNowBtn")}</span>
          </button>
        </div>
        {lastSyncError && (
          <p className="mt-1.5 text-[11px] text-amber-800">{lastSyncError}</p>
        )}
      </div>
    );
  }

  return (
    <div className="mb-3 flex items-center gap-2 rounded-xl border border-slate-300 bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-700">
      <WifiOff className="h-3.5 w-3.5 shrink-0 text-slate-600" />
      <span>{t(lang, "offlineModeLabel")}</span>
    </div>
  );
}
