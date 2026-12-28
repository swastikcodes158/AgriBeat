"use client";

import { CloudOff, MapPin, MapPinOff, Plus } from "lucide-react";
import type { ToastPayload } from "@/components/field/SurveyToast";
import { CheckmarkDraw } from "@/components/ui/CheckmarkDraw";
import { t, type Lang } from "@/lib/i18n";

interface SurveyConfirmOverlayProps {
  payload: ToastPayload | null;
  lang: Lang;
  onDismiss: () => void;
  onLogAnother?: () => void;
}

/**
 * Celebratory Checkmark Draw confirmation card on /field activity submission.
 * Uses reusable <CheckmarkDraw /> SVG stroke-dashoffset animation (~350-450ms)
 * plus quick action ("Log Another") before dismissing.
 */
export function SurveyConfirmOverlay({
  payload,
  lang,
  onDismiss,
  onLogAnother,
}: SurveyConfirmOverlayProps) {
  if (!payload || payload.kind === "synced") return null;

  const isPoint = payload.kind === "point";
  const isQueued = payload.kind === "queued";
  const isDuplicate = payload.kind === "duplicate";

  const strokeColor = isPoint
    ? "#059669"
    : isQueued || isDuplicate
      ? "#d97706"
      : "#047857";
  const bgColor = isPoint
    ? "#ecfdf5"
    : isQueued || isDuplicate
      ? "#fffbeb"
      : "#ecfdf5";

  const headline = isPoint
    ? t(lang, "toastPointAwarded")
    : isQueued
      ? t(lang, "toastQueuedOffline")
      : isDuplicate
        ? t(lang, "toastDuplicateMobile")
        : t(lang, "toastSaved");

  const subline = isQueued
    ? lang === "hi"
      ? "इंटरनेट आने पर ऑटो-सिंक होगा"
      : "Stored safely • Will auto-sync online"
    : isDuplicate
      ? lang === "hi"
        ? "रिकॉर्ड सफलतापूर्वक अपडेट हुआ"
        : "Record Updated"
      : lang === "hi"
        ? "गतिविधि सफलतापूर्वक दर्ज हुई"
        : "Activity registered successfully";

  return (
    <div
      role="status"
      aria-live="polite"
      onClick={onDismiss}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/35 px-6 backdrop-blur-[2px]"
    >
      <div
        className="ab-pop-in flex w-full max-w-[320px] flex-col items-center rounded-3xl border border-slate-200 bg-white px-6 py-7 text-center shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <CheckmarkDraw
          size={76}
          strokeColor={strokeColor}
          bgColor={bgColor}
          className="mb-3"
        />

        <h3 className="text-lg font-extrabold leading-tight text-slate-900">
          {headline}
        </h3>
        <p className="mt-1 flex items-center justify-center gap-1 text-xs font-medium text-slate-500">
          {isQueued && <CloudOff className="h-3.5 w-3.5 text-amber-600" />}
          <span>{subline}</span>
        </p>

        <div className="mt-3">
          {payload.gpsVerified ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-3 py-1 text-[11px] font-bold text-emerald-800">
              <MapPin className="h-3.5 w-3.5" />
              {t(lang, "gpsVerifiedLabel")}
              {payload.distanceKm !== null ? ` • ${payload.distanceKm} km` : ""}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-3 py-1 text-[11px] font-bold text-amber-900">
              <MapPinOff className="h-3.5 w-3.5" />
              {t(lang, "gpsUnverifiedLabel")}
            </span>
          )}
        </div>

        <div className="mt-5 flex w-full gap-2">
          {onLogAnother && (
            <button
              type="button"
              onClick={onLogAnother}
              className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl bg-emerald-700 px-3 py-2.5 text-xs font-bold text-white transition hover:bg-emerald-800"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{lang === "hi" ? "एक और दर्ज करें" : "Log Another"}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onDismiss}
            className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-bold text-slate-700 transition hover:bg-slate-50"
          >
            {lang === "hi" ? "ठीक है" : "Done"}
          </button>
        </div>
      </div>
    </div>
  );
}
