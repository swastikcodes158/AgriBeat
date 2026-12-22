"use client";

import { CloudOff, MapPin, MapPinOff } from "lucide-react";
import type { ToastPayload } from "@/components/field/SurveyToast";
import { t, type Lang } from "@/lib/i18n";

interface SurveyConfirmOverlayProps {
  payload: ToastPayload | null;
  lang: Lang;
  onDismiss: () => void;
}

/**
 * Celebratory ~1.8s Checkmark Draw confirmation card on /field survey submission.
 * Uses pure SVG stroke-dasharray / stroke-dashoffset animations.
 */
export function SurveyConfirmOverlay({
  payload,
  lang,
  onDismiss,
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
        className="ab-pop-in flex w-full max-w-[310px] flex-col items-center rounded-3xl border border-slate-200 bg-white px-6 py-7 text-center shadow-2xl"
        onClick={(e) => {
          e.stopPropagation();
          onDismiss();
        }}
      >
        {/* Animated SVG Checkmark Draw */}
        <div className="mb-3 flex h-[76px] w-[76px] items-center justify-center">
          <svg
            viewBox="0 0 60 60"
            className="h-[76px] w-[76px]"
            aria-hidden="true"
          >
            <circle
              cx="30"
              cy="30"
              r="26"
              fill={isPoint ? "#ecfdf5" : isQueued || isDuplicate ? "#fffbeb" : "#ecfdf5"}
              stroke={strokeColor}
              strokeWidth="4"
              strokeLinecap="round"
              className="ab-circle-anim"
            />
            <path
              d="M18 31 L26 39 L43 22"
              fill="none"
              stroke={strokeColor}
              strokeWidth="4.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="ab-check-anim"
            />
          </svg>
        </div>

        <h3 className="text-lg font-extrabold leading-tight text-slate-900">
          {headline}
        </h3>
        <p className="mt-1 flex items-center justify-center gap-1 text-xs font-medium text-slate-500">
          {isQueued && <CloudOff className="h-3.5 w-3.5 text-amber-600" />}
          <span>{subline}</span>
        </p>

        <div className="mt-3.5">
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
      </div>
    </div>
  );
}
