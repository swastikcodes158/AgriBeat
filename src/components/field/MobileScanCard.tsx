"use client";

import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Loader2,
  Search,
  UserPlus,
  X,
} from "lucide-react";
import { t, type Lang } from "@/lib/i18n";
import { sanitizeDigits10 } from "@/lib/mobileValidation";
import { formatDate } from "@/lib/routing";

export type ScanState = "idle" | "found" | "new";

interface MobileScanCardProps {
  mode: "farmer" | "retailer";
  mobile: string;
  scanState: ScanState;
  scanning: boolean;
  error: string | null;
  surveyCount?: number | null;
  lastVisitedAt?: string | null;
  lang: Lang;
  onChangeMobile: (value: string) => void;
  onScan: () => void;
  onClear: () => void;
}

export function MobileScanCard({
  mode,
  mobile,
  scanState,
  scanning,
  error,
  surveyCount = null,
  lastVisitedAt = null,
  lang,
  onChangeMobile,
  onScan,
  onClear,
}: MobileScanCardProps) {
  const label =
    mode === "farmer"
      ? t(lang, "farmerMobileLabel")
      : t(lang, "retailerMobileLabel");

  const foundText =
    mode === "farmer"
      ? t(lang, "existingFarmerBadge")
      : t(lang, "existingRetailerBadge");

  const newText =
    mode === "farmer" ? t(lang, "newFarmerBadge") : t(lang, "newRetailerBadge");

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <label
          htmlFor="scan-mobile-input"
          className="text-xs font-bold uppercase tracking-wide text-slate-700"
        >
          {label}
        </label>
        {scanState !== "idle" && (
          <button
            type="button"
            onClick={onClear}
            className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-slate-500 hover:text-red-600"
          >
            <X className="h-3 w-3" />
            <span>{t(lang, "changeNumber")}</span>
          </button>
        )}
      </div>

      <div className="flex gap-2">
        <div className="flex min-w-0 flex-1 overflow-hidden rounded-xl border border-slate-300 bg-white transition focus-within:border-emerald-600 focus-within:ring-2 focus-within:ring-emerald-600/20">
          <span className="inline-flex shrink-0 items-center border-r border-slate-200 bg-slate-50 px-2.5 text-sm font-semibold text-slate-600">
            +91
          </span>
          <input
            id="scan-mobile-input"
            type="tel"
            inputMode="numeric"
            maxLength={10}
            value={mobile}
            onChange={(e) => onChangeMobile(sanitizeDigits10(e.target.value))}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                onScan();
              }
            }}
            placeholder={t(lang, "mobilePlaceholder")}
            className="min-h-[46px] w-full min-w-0 px-3 font-mono text-base font-semibold tracking-wider text-slate-900 placeholder:font-sans placeholder:text-xs placeholder:font-normal placeholder:tracking-normal placeholder:text-slate-400 outline-none"
          />
        </div>

        <button
          type="button"
          onClick={onScan}
          disabled={scanning}
          className="inline-flex min-h-[46px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-4 text-sm font-bold text-white shadow-xs transition hover:bg-emerald-800 active:scale-[0.98] disabled:opacity-60"
        >
          {scanning ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Search className="h-4 w-4" />
          )}
          <span>{scanning ? t(lang, "scanningBtn") : t(lang, "scanBtn")}</span>
        </button>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-600" />
          <span>{error}</span>
        </div>
      )}

      {scanState === "idle" && !error && (
        <p className="text-[11px] leading-snug text-slate-500">
          {t(lang, "scanHint")}
        </p>
      )}

      {scanState !== "idle" && (
        <div className="flex flex-wrap items-center gap-1.5">
          {scanState === "found" ? (
            <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300 bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-800">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
              <span>{foundText}</span>
            </div>
          ) : (
            <div className="inline-flex items-center gap-1.5 rounded-full border border-sky-300 bg-sky-50 px-3 py-1 text-xs font-bold text-sky-800">
              <UserPlus className="h-3.5 w-3.5 text-sky-600" />
              <span>{newText}</span>
            </div>
          )}

          <div className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-bold text-indigo-900">
            <ClipboardCheck className="h-3.5 w-3.5 text-indigo-600" />
            <span>
              {t(lang, "totalSurveysLabel")}: {Number(surveyCount ?? 0)}
            </span>
          </div>

          {lastVisitedAt && (
            <div className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600">
              <Calendar className="h-3 w-3 text-slate-500" />
              <span>
                {t(lang, "lastVisitedLabel")}: {formatDate(lastVisitedAt)}
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
