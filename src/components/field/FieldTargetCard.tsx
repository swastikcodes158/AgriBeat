"use client";

import { useEffect, useState } from "react";
import { Target, TrendingDown, TrendingUp } from "lucide-react";
import { fetchWithTimeout } from "@/lib/fetchWithTimeout";
import { formatKg } from "@/lib/weightUtils";
import type { Lang } from "@/lib/i18n";
import type { SalesTargetSummaryRow } from "@/types/database";

function formatINR(value: number): string {
  return `₹${Number(value || 0).toLocaleString("en-IN", {
    maximumFractionDigits: 2,
  })}`;
}

function formatPct(value: number | null, showPlus = false): string {
  if (value === null || !Number.isFinite(value)) return "—";
  const prefix = showPlus && value > 0 ? "+" : "";
  return `${prefix}${value.toFixed(1)}%`;
}

/**
 * Read-only "My Sales & Target" card for /field Dashboard (in KG & ₹).
 * Silently hides itself whenever `companies.enable_sales_targets` is false or offline.
 */
export function FieldTargetCard({ lang }: { lang: Lang }) {
  const isHi = lang === "hi";
  const [row, setRow] = useState<SalesTargetSummaryRow | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    let active = true;
    const t = window.setTimeout(() => {
      if (!active) return;
      if (typeof navigator !== "undefined" && !navigator.onLine) return;

      void fetchWithTimeout("/api/admin/feature-flags", {
        method: "GET",
        cache: "no-store",
        credentials: "same-origin",
      })
        .then((r) => (r.ok ? r.json() : null))
        .then(async (flag: { enable_sales_targets?: boolean } | null) => {
          if (!active || !flag?.enable_sales_targets) return;
          const res = await fetchWithTimeout("/api/sales-targets", {
            method: "GET",
            cache: "no-store",
            credentials: "same-origin",
          });
          if (!res.ok) return;
          const data = (await res.json().catch(() => null)) as {
            self?: SalesTargetSummaryRow;
          } | null;
          if (!active || !data?.self) return;
          setRow(data.self);
          setVisible(true);
        })
        .catch(() => {});
    }, 0);

    return () => {
      active = false;
      window.clearTimeout(t);
    };
  }, []);

  if (!visible || !row) return null;

  const currKg = Number(row.current_kg ?? row.current_packets ?? 0);
  const currVal = Number(row.current_value ?? 0);
  const tgtKg = Number(row.target_kg ?? row.target_packets ?? 0);
  const tgtVal = Number(row.target_value ?? 0);
  const lyKg = Number(row.last_year_total_kg ?? row.last_year_total_packets ?? 0);
  const lyVal = Number(row.last_year_total_value ?? 0);

  const achKgPctRaw = row.achievement_kg_pct ?? row.achievement_packets_pct;
  const achKgBarPct =
    achKgPctRaw !== null ? Math.min(100, Math.max(0, achKgPctRaw)) : 0;
  const yoyKg = row.yoy_kg_pct ?? row.yoy_packets_pct;
  const yoyVal = row.yoy_value_pct;

  return (
    <section className="mb-3 rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50/80 via-white to-slate-50 p-3.5 shadow-2xs">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-emerald-950">
          <Target className="h-4 w-4 text-emerald-700" />
          <span>{isHi ? "मेरी बिक्री और लक्ष्य" : "My Sales & Target"}</span>
        </span>
        {row.period_label && (
          <span className="rounded-full bg-white px-2 py-0.5 font-mono text-[10px] font-bold text-slate-700 ring-1 ring-slate-200">
            {row.period_label}
          </span>
        )}
      </div>

      {/* Current Sales vs Sales Target (KG & ₹) */}
      <div className="mt-2.5 grid grid-cols-2 gap-2 text-xs">
        <div className="rounded-xl bg-white p-2.5 ring-1 ring-slate-200/80">
          <p className="text-[10px] font-bold uppercase text-slate-500">
            {isHi ? "वर्तमान बिक्री" : "Current Sales"}
          </p>
          <p className="mt-0.5 text-sm font-extrabold tabular-nums text-emerald-900">
            {formatKg(currKg)}
          </p>
          <p className="text-[11px] font-semibold tabular-nums text-slate-600">
            {formatINR(currVal)}
          </p>
        </div>

        <div className="rounded-xl bg-white p-2.5 ring-1 ring-slate-200/80">
          <p className="text-[10px] font-bold uppercase text-slate-500">
            {isHi ? "बिक्री लक्ष्य" : "Sales Target"}
          </p>
          <p className="mt-0.5 text-sm font-extrabold tabular-nums text-slate-900">
            {formatKg(tgtKg)}
          </p>
          <p className="text-[11px] font-semibold tabular-nums text-slate-600">
            {formatINR(tgtVal)}
          </p>
        </div>
      </div>

      {/* Progress Bar */}
      <div className="mt-2.5">
        <div className="h-2 overflow-hidden rounded-full bg-emerald-100">
          <div
            className="h-full rounded-full bg-emerald-600 transition-all duration-300"
            style={{ width: `${achKgBarPct}%` }}
          />
        </div>
        <div className="mt-1 flex items-center justify-between text-[10px] font-bold text-slate-600">
          <span>
            {isHi ? "उपलब्धि" : "Achievement"}:{" "}
            <span className="text-emerald-800">{formatPct(achKgPctRaw)}</span>
          </span>
          <span>₹: {formatPct(row.achievement_value_pct)}</span>
        </div>
      </div>

      {/* Last Year Comparison */}
      <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-white/90 px-2.5 py-2 text-[11px]">
        <div className="min-w-0">
          <p className="text-[9px] font-bold uppercase text-slate-400">
            {isHi ? "पिछले वर्ष की बिक्री" : "Last Year's Sales"}
          </p>
          <p className="font-bold tabular-nums text-slate-800">
            {formatKg(lyKg)} • {formatINR(lyVal)}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p
            className={`inline-flex items-center gap-0.5 font-extrabold tabular-nums ${
              yoyKg === null
                ? "text-slate-400"
                : yoyKg > 0
                  ? "text-emerald-700"
                  : yoyKg < 0
                    ? "text-rose-700"
                    : "text-slate-600"
            }`}
          >
            {yoyKg !== null && yoyKg > 0 && <TrendingUp className="h-3 w-3" />}
            {yoyKg !== null && yoyKg < 0 && (
              <TrendingDown className="h-3 w-3" />
            )}
            <span>YoY {formatPct(yoyKg, true)}</span>
          </p>
          <p className="text-[9px] font-semibold tabular-nums text-slate-400">
            ₹: {formatPct(yoyVal, true)}
          </p>
        </div>
      </div>
    </section>
  );
}
