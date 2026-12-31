"use client";

import { useRef, useState, type PointerEvent } from "react";
import {
  Award,
  CheckCircle2,
  CloudOff,
  MapPin,
  MapPinOff,
  RefreshCw,
  X,
} from "lucide-react";
import { t, type Lang } from "@/lib/i18n";

export interface ToastPayload {
  kind: "point" | "duplicate" | "saved" | "queued" | "synced";
  gpsVerified: boolean;
  distanceKm: number | null;
  gpsReason: string;
  accuracyMeters?: number | null;
  syncedCount?: number;
}

interface SurveyToastProps {
  toast: ToastPayload | null;
  lang: Lang;
  onDismiss: () => void;
}

const SWIPE_DISMISS_THRESHOLD = 88;

export function SurveyToast({ toast, lang, onDismiss }: SurveyToastProps) {
  const [dragX, setDragX] = useState(0);
  const [dragging, setDragging] = useState(false);
  const startXRef = useRef<number | null>(null);

  if (!toast) return null;

  const isPoint = toast.kind === "point";
  const isDuplicate = toast.kind === "duplicate";
  const isQueued = toast.kind === "queued";
  const isSynced = toast.kind === "synced";

  const title = isPoint
    ? t(lang, "toastPointAwarded")
    : isDuplicate
      ? t(lang, "toastDuplicateMobile")
      : isQueued
        ? t(lang, "toastQueuedOffline")
        : isSynced
          ? `${t(lang, "toastSyncedPrefix")} ${toast.syncedCount ?? 0} ${t(lang, "toastSyncedSuffix")}`
          : t(lang, "toastSaved");

  const cardClasses =
    isPoint || isSynced
      ? "border-emerald-300 bg-emerald-900 text-white"
      : isDuplicate || isQueued
        ? "border-amber-300 bg-amber-900 text-white"
        : "border-slate-600 bg-slate-900 text-white";

  function handlePointerDown(e: PointerEvent<HTMLDivElement>) {
    startXRef.current = e.clientX;
    setDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function handlePointerMove(e: PointerEvent<HTMLDivElement>) {
    if (!dragging || startXRef.current === null) return;
    setDragX(e.clientX - startXRef.current);
  }

  function handlePointerUp() {
    if (!dragging) return;
    const absX = Math.abs(dragX);
    setDragging(false);
    startXRef.current = null;
    if (absX >= SWIPE_DISMISS_THRESHOLD) {
      setDragX(0);
      onDismiss();
    } else {
      // Snap back smoothly
      setDragX(0);
    }
  }

  const opacity = Math.max(0.2, 1 - Math.abs(dragX) / 220);

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-0 top-[118px] z-40 mx-auto max-w-[430px] px-3.5"
    >
      <div
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        style={{
          transform: `translate3d(${dragX}px, 0, 0)`,
          opacity,
          touchAction: "pan-y",
          transition: dragging
            ? "none"
            : "transform 220ms cubic-bezier(0.22,1,0.36,1), opacity 220ms ease",
        }}
        className={`flex cursor-grab select-none items-start gap-2.5 rounded-2xl border p-3.5 shadow-xl active:cursor-grabbing ${cardClasses}`}
      >
        <div className="mt-0.5 shrink-0">
          {isPoint ? (
            <Award className="h-5 w-5 text-amber-300" />
          ) : isQueued ? (
            <CloudOff className="h-5 w-5 text-amber-200" />
          ) : isDuplicate ? (
            <RefreshCw className="h-5 w-5 text-amber-200" />
          ) : (
            <CheckCircle2 className="h-5 w-5 text-emerald-300" />
          )}
        </div>

        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold leading-snug">{title}</p>
          {!isSynced && (
            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] opacity-95">
              {toast.gpsVerified ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2 py-0.5 font-medium">
                  <MapPin className="h-3 w-3 text-emerald-300" />
                  {t(lang, "gpsVerifiedLabel")}
                  {toast.distanceKm !== null ? ` (${toast.distanceKm} km)` : ""}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2 py-0.5 font-medium">
                  <MapPinOff className="h-3 w-3 text-amber-200" />
                  {t(lang, "gpsUnverifiedLabel")}
                  {toast.distanceKm !== null
                    ? ` (${toast.distanceKm} ${t(lang, "distanceAway")})`
                    : toast.gpsReason === "permission_denied" ||
                        toast.gpsReason === "timeout" ||
                        toast.gpsReason === "unavailable"
                      ? ` • ${t(lang, "gpsDeniedNote")}`
                      : ""}
                </span>
              )}
              {typeof toast.accuracyMeters === "number" && (
                <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-semibold">
                  ±{Math.round(toast.accuracyMeters)}m
                </span>
              )}
            </div>
          )}
          <p className="mt-1 text-[9px] font-medium uppercase tracking-wide opacity-60">
            {lang === "hi" ? "हटाने के लिए स्वाइप करें" : "Swipe left/right to dismiss"}
          </p>
        </div>

        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss"
          className="rounded-lg p-1 text-white/75 transition hover:bg-white/15 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
