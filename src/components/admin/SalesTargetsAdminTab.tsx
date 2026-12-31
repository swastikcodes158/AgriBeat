"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Check,
  Loader2,
  Power,
  RefreshCw,
  Save,
  Search,
  Target,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { fetchWithTimeout } from "@/lib/fetchWithTimeout";
import {
  blockNegativeKeyDown,
  clampNonNegativeString,
} from "@/lib/numberInput";
import { formatKg, formatKgNumber } from "@/lib/weightUtils";
import type { SalesTargetSummaryRow } from "@/types/database";

interface SalesTargetsAdminTabProps {
  onModuleDisabled: () => void;
}

interface RowDraft {
  target_kg: string;
  target_value: string;
  last_year_kg: string;
  last_year_value: string;
}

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

function achievementBadgeClass(pct: number | null): string {
  if (pct === null) return "bg-slate-100 text-slate-500";
  if (pct >= 100) return "bg-emerald-100 text-emerald-800";
  if (pct >= 70) return "bg-amber-100 text-amber-800";
  return "bg-rose-100 text-rose-800";
}

function yoyBadgeClass(pct: number | null): string {
  if (pct === null) return "text-slate-400";
  if (pct > 0) return "text-emerald-700";
  if (pct < 0) return "text-rose-700";
  return "text-slate-600";
}

export function SalesTargetsAdminTab({
  onModuleDisabled,
}: SalesTargetsAdminTabProps) {
  const [periodLabel, setPeriodLabel] = useState(() =>
    new Date().toISOString().slice(0, 7)
  );
  const [customPeriodInput, setCustomPeriodInput] = useState("");
  const [savedPeriods, setSavedPeriods] = useState<string[]>([]);
  const [priorPeriodHint, setPriorPeriodHint] = useState("");
  const [rows, setRows] = useState<SalesTargetSummaryRow[]>([]);
  const [drafts, setDrafts] = useState<Record<string, RowDraft>>({});
  const [savingEmpId, setSavingEmpId] = useState<string | null>(null);
  const [savedEmpId, setSavedEmpId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [togglingFlag, setTogglingFlag] = useState(false);

  const loadData = useCallback(async (targetPeriod?: string) => {
    const activePeriod = (targetPeriod ?? periodLabel).trim();
    setLoading(true);
    setError(null);
    try {
      const res = await fetchWithTimeout(
        `/api/sales-targets?period_label=${encodeURIComponent(activePeriod)}`,
        {
          method: "GET",
          cache: "no-store",
          credentials: "same-origin",
        }
      );
      const data = (await res.json().catch(() => null)) as {
        period_label?: string;
        prior_period_hint?: string;
        periods?: string[];
        rows?: SalesTargetSummaryRow[];
        error?: string;
      } | null;

      if (!res.ok) {
        throw new Error(data?.error || `HTTP ${res.status}`);
      }

      const nextRows = Array.isArray(data?.rows) ? data.rows : [];
      setRows(nextRows);
      setPriorPeriodHint(data?.prior_period_hint ?? "");
      setSavedPeriods(Array.isArray(data?.periods) ? data.periods : [activePeriod]);

      const nextDrafts: Record<string, RowDraft> = {};
      for (const r of nextRows) {
        nextDrafts[r.emp_id] = {
          target_kg: String(r.target_kg ?? r.target_packets ?? 0),
          target_value: String(r.target_value ?? 0),
          last_year_kg: String(
            r.last_year_baseline_kg ?? r.last_year_baseline_packets ?? 0
          ),
          last_year_value: String(r.last_year_baseline_value ?? 0),
        };
      }
      setDrafts(nextDrafts);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to load Sales & Targets."
      );
    } finally {
      setLoading(false);
    }
  }, [periodLabel]);

  useEffect(() => {
    const t = window.setTimeout(() => void loadData(periodLabel), 0);
    return () => window.clearTimeout(t);
  }, [loadData, periodLabel]);

  async function handleDisableModule() {
    setTogglingFlag(true);
    setError(null);
    try {
      const res = await fetchWithTimeout("/api/admin/feature-flags", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enable_sales_targets: false }),
      });
      if (!res.ok) {
        const d = (await res.json().catch(() => null)) as {
          error?: string;
        } | null;
        throw new Error(d?.error || "Could not disable module.");
      }
      onModuleDisabled();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to toggle module.");
    } finally {
      setTogglingFlag(false);
    }
  }

  function updateDraft(
    empId: string,
    field: keyof RowDraft,
    rawValue: string
  ) {
    const clean = clampNonNegativeString(rawValue);
    setDrafts((prev) => {
      const curr = prev[empId] ?? {
        target_kg: "0",
        target_value: "0",
        last_year_kg: "0",
        last_year_value: "0",
      };
      return { ...prev, [empId]: { ...curr, [field]: clean } };
    });
    if (savedEmpId === empId) setSavedEmpId(null);
  }

  function isRowDirty(row: SalesTargetSummaryRow): boolean {
    const d = drafts[row.emp_id];
    if (!d) return false;
    return (
      Number(d.target_kg || 0) !== Number(row.target_kg ?? row.target_packets ?? 0) ||
      Number(d.target_value || 0) !== Number(row.target_value || 0) ||
      Number(d.last_year_kg || 0) !==
        Number(row.last_year_baseline_kg ?? row.last_year_baseline_packets ?? 0) ||
      Number(d.last_year_value || 0) !== Number(row.last_year_baseline_value || 0)
    );
  }

  async function handleSaveRow(row: SalesTargetSummaryRow) {
    const d = drafts[row.emp_id];
    if (!d) return;
    setSavingEmpId(row.emp_id);
    setError(null);
    try {
      const res = await fetchWithTimeout("/api/sales-targets", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          emp_id: row.emp_id,
          period_label: periodLabel,
          target_kg: Number(d.target_kg || 0),
          target_value: Number(d.target_value || 0),
          last_year_kg: Number(d.last_year_kg || 0),
          last_year_value: Number(d.last_year_value || 0),
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!res.ok) {
        throw new Error(data?.error || "Failed to save row.");
      }
      setSavedEmpId(row.emp_id);
      await loadData(periodLabel);
      window.setTimeout(() => {
        setSavedEmpId((curr) => (curr === row.emp_id ? null : curr));
      }, 2200);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save row.");
    } finally {
      setSavingEmpId(null);
    }
  }

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.employee_name.toLowerCase().includes(q) ||
        r.designation.toLowerCase().includes(q) ||
        r.territory_name.toLowerCase().includes(q) ||
        r.region_name.toLowerCase().includes(q)
    );
  }, [rows, search]);

  const totals = useMemo(() => {
    let lyKg = 0;
    let lyVal = 0;
    let currKg = 0;
    let currVal = 0;
    let tgtKg = 0;
    let tgtVal = 0;

    for (const r of filteredRows) {
      const d = drafts[r.emp_id];
      const baseKg = d
        ? Number(d.last_year_kg || 0)
        : Number(r.last_year_baseline_kg ?? r.last_year_baseline_packets ?? 0);
      const baseVal = d ? Number(d.last_year_value || 0) : r.last_year_baseline_value;
      lyKg += Number(r.last_year_orders_kg ?? r.last_year_orders_packets ?? 0) + baseKg;
      lyVal += r.last_year_orders_value + baseVal;
      currKg += Number(r.current_kg ?? r.current_packets ?? 0);
      currVal += r.current_value;
      tgtKg += d ? Number(d.target_kg || 0) : Number(r.target_kg ?? r.target_packets ?? 0);
      tgtVal += d ? Number(d.target_value || 0) : r.target_value;
    }

    return {
      lyKg,
      lyVal,
      currKg,
      currVal,
      tgtKg,
      tgtVal,
      achKgPct: tgtKg > 0 ? Math.round((currKg / tgtKg) * 1000) / 10 : null,
      achValPct: tgtVal > 0 ? Math.round((currVal / tgtVal) * 1000) / 10 : null,
      yoyKgPct:
        lyKg > 0 ? Math.round(((currKg - lyKg) / lyKg) * 1000) / 10 : null,
      yoyValPct:
        lyVal > 0 ? Math.round(((currVal - lyVal) / lyVal) * 1000) / 10 : null,
    };
  }, [filteredRows, drafts]);

  function applyCustomPeriod() {
    const clean = customPeriodInput.trim();
    if (!clean) return;
    setPeriodLabel(clean);
    setCustomPeriodInput("");
  }

  return (
    <div className="space-y-4">
      {/* Header & Controls */}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/85 bg-white p-4 shadow-sm">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
            <Target className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-sm font-extrabold text-slate-900">
              Sales &amp; Targets (KG &amp; ₹)
            </h2>
            <p className="text-[11px] text-slate-500">
              Current period vs. Last Year ({priorPeriodHint || "prior year"}) •
              All edits are logged in Audit Logs
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={savedPeriods.includes(periodLabel) ? periodLabel : ""}
            onChange={(e) => {
              if (e.target.value) setPeriodLabel(e.target.value);
            }}
            className="min-h-[38px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-800 outline-none focus:border-emerald-600"
          >
            {!savedPeriods.includes(periodLabel) && (
              <option value="">{periodLabel}</option>
            )}
            {savedPeriods.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>

          <input
            type="month"
            aria-label="Select month period"
            value={/^\d{4}-\d{2}$/.test(periodLabel) ? periodLabel : ""}
            onChange={(e) => {
              if (e.target.value) setPeriodLabel(e.target.value);
            }}
            className="min-h-[38px] rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-700 outline-none focus:border-emerald-600"
          />

          <div className="flex items-center gap-1">
            <input
              type="text"
              value={customPeriodInput}
              onChange={(e) => setCustomPeriodInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  applyCustomPeriod();
                }
              }}
              placeholder="Custom (e.g. Kharif 2026)"
              className="min-h-[38px] w-40 rounded-xl border border-slate-300 bg-white px-2.5 text-xs outline-none focus:border-emerald-600"
            />
            <button
              type="button"
              onClick={applyCustomPeriod}
              disabled={!customPeriodInput.trim()}
              className="min-h-[38px] rounded-xl border border-slate-300 bg-slate-50 px-2.5 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40"
            >
              Go
            </button>
          </div>

          <button
            type="button"
            onClick={() => void loadData(periodLabel)}
            disabled={loading}
            aria-label="Refresh Sales & Targets"
            className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>

          <button
            type="button"
            onClick={() => void handleDisableModule()}
            disabled={togglingFlag}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 text-xs font-bold text-rose-800 hover:bg-rose-100 disabled:opacity-60"
          >
            <Power className="h-3.5 w-3.5" />
            <span>Disable Module</span>
          </button>
        </div>
      </section>

      {/* Summary KPI Strip */}
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <div className="rounded-2xl border border-slate-200/85 bg-white p-3.5 shadow-2xs">
          <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
            Last Year Sales
          </p>
          <p className="mt-1 text-lg font-extrabold tabular-nums text-slate-900">
            {formatKgNumber(totals.lyKg)}{" "}
            <span className="text-xs font-semibold text-slate-500">kg</span>
          </p>
          <p className="text-[11px] font-semibold tabular-nums text-slate-600">
            {formatINR(totals.lyVal)}
          </p>
        </div>
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-3.5 shadow-2xs">
          <p className="text-[10px] font-bold uppercase tracking-wide text-emerald-800">
            Current Sales ({periodLabel})
          </p>
          <p className="mt-1 text-lg font-extrabold tabular-nums text-emerald-950">
            {formatKgNumber(totals.currKg)}{" "}
            <span className="text-xs font-semibold text-emerald-700">kg</span>
          </p>
          <p className="text-[11px] font-semibold tabular-nums text-emerald-800">
            {formatINR(totals.currVal)}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200/85 bg-white p-3.5 shadow-2xs">
          <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
            Sales Target
          </p>
          <p className="mt-1 text-lg font-extrabold tabular-nums text-slate-900">
            {formatKgNumber(totals.tgtKg)}{" "}
            <span className="text-xs font-semibold text-slate-500">kg</span>
          </p>
          <p className="text-[11px] font-semibold tabular-nums text-slate-600">
            {formatINR(totals.tgtVal)}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200/85 bg-white p-3.5 shadow-2xs">
          <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
            Achievement %
          </p>
          <p className="mt-1 text-lg font-extrabold tabular-nums text-slate-900">
            {formatPct(totals.achKgPct)}
          </p>
          <p className="text-[11px] font-semibold tabular-nums text-slate-600">
            Value: {formatPct(totals.achValPct)}
          </p>
        </div>
        <div className="col-span-2 rounded-2xl border border-slate-200/85 bg-white p-3.5 shadow-2xs lg:col-span-1">
          <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
            YoY Growth %
          </p>
          <p
            className={`mt-1 inline-flex items-center gap-1 text-lg font-extrabold tabular-nums ${yoyBadgeClass(
              totals.yoyKgPct
            )}`}
          >
            {totals.yoyKgPct !== null && totals.yoyKgPct > 0 && (
              <TrendingUp className="h-4 w-4" />
            )}
            {totals.yoyKgPct !== null && totals.yoyKgPct < 0 && (
              <TrendingDown className="h-4 w-4" />
            )}
            <span>{formatPct(totals.yoyKgPct, true)}</span>
          </p>
          <p className="text-[11px] font-semibold tabular-nums text-slate-600">
            Value: {formatPct(totals.yoyValPct, true)}
          </p>
        </div>
      </section>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-medium text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
          <span>{error}</span>
        </div>
      )}

      {/* Search Bar */}
      <div className="flex items-center justify-between gap-2">
        <div className="relative w-full max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by employee, role or territory..."
            className="min-h-[38px] w-full rounded-xl border border-slate-300 bg-white pl-9 pr-3 text-xs outline-none focus:border-emerald-600"
          />
        </div>
        <span className="text-xs font-semibold text-slate-500">
          {filteredRows.length} active employee{filteredRows.length === 1 ? "" : "s"}
        </span>
      </div>

      {/* Unified Sales & Targets Table */}
      <section className="overflow-hidden rounded-2xl border border-slate-200/85 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] text-left text-xs">
            <thead className="bg-slate-50 text-[10px] font-bold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Employee &amp; Territory / Zone</th>
                <th className="px-3 py-3">
                  Last Year Sales
                  <span className="block text-[9px] font-medium normal-case text-slate-400">
                    Prior orders + editable baseline (kg &amp; ₹)
                  </span>
                </th>
                <th className="px-3 py-3 text-right">
                  Current Sales
                  <span className="block text-[9px] font-medium normal-case text-slate-400">
                    From sales_orders (kg &amp; ₹)
                  </span>
                </th>
                <th className="px-3 py-3">
                  Sales Target
                  <span className="block text-[9px] font-medium normal-case text-slate-400">
                    Inline editable (kg &amp; ₹)
                  </span>
                </th>
                <th className="px-3 py-3 text-center">Achievement %</th>
                <th className="px-3 py-3 text-center">YoY Growth %</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading && rows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-slate-500">
                    <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin text-emerald-700" />
                    Loading Sales &amp; Targets...
                  </td>
                </tr>
              ) : filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-slate-500">
                    No active employees match your filter.
                  </td>
                </tr>
              ) : (
                filteredRows.map((row) => {
                  const d = drafts[row.emp_id] ?? {
                    target_kg: "0",
                    target_value: "0",
                    last_year_kg: "0",
                    last_year_value: "0",
                  };
                  const baseKg = Number(d.last_year_kg || 0);
                  const baseVal = Number(d.last_year_value || 0);
                  const lyOrdersKg = Number(
                    row.last_year_orders_kg ?? row.last_year_orders_packets ?? 0
                  );
                  const lyTotalKg = lyOrdersKg + baseKg;
                  const lyTotalVal = row.last_year_orders_value + baseVal;
                  const currKg = Number(row.current_kg ?? row.current_packets ?? 0);
                  const tgtKg = Number(d.target_kg || 0);
                  const tgtVal = Number(d.target_value || 0);

                  const achKg =
                    tgtKg > 0 ? Math.round((currKg / tgtKg) * 1000) / 10 : null;
                  const achVal =
                    tgtVal > 0
                      ? Math.round((row.current_value / tgtVal) * 1000) / 10
                      : null;
                  const yoyKg =
                    lyTotalKg > 0
                      ? Math.round(((currKg - lyTotalKg) / lyTotalKg) * 1000) / 10
                      : null;
                  const yoyVal =
                    lyTotalVal > 0
                      ? Math.round(
                          ((row.current_value - lyTotalVal) / lyTotalVal) * 1000
                        ) / 10
                      : null;

                  const dirty = isRowDirty(row);
                  const saving = savingEmpId === row.emp_id;
                  const saved = savedEmpId === row.emp_id;

                  return (
                    <tr
                      key={row.emp_id}
                      className={dirty ? "bg-amber-50/40" : "hover:bg-slate-50/60"}
                    >
                      {/* Employee & Territory */}
                      <td className="px-4 py-3 align-top">
                        <p className="font-bold text-slate-900">
                          {row.employee_name}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          <span className="font-semibold text-emerald-800">
                            {row.designation || "Field"}
                          </span>
                          {(row.territory_name || row.region_name) && (
                            <>
                              {" "}
                              •{" "}
                              {[row.territory_name, row.region_name]
                                .filter(Boolean)
                                .join(" / ")}
                            </>
                          )}
                        </p>
                      </td>

                      {/* Last Year Sales (Orders + Editable Baseline) */}
                      <td className="px-3 py-2.5 align-top">
                        <div className="mb-1 flex items-center justify-between gap-2 text-[11px] font-bold text-slate-800">
                          <span className="tabular-nums">
                            {formatKg(lyTotalKg)}
                          </span>
                          <span className="tabular-nums text-slate-600">
                            {formatINR(lyTotalVal)}
                          </span>
                        </div>
                        {(lyOrdersKg > 0 || row.last_year_orders_value > 0) && (
                          <p className="mb-1 text-[10px] text-slate-400">
                            Orders: {formatKg(lyOrdersKg)} •{" "}
                            {formatINR(row.last_year_orders_value)}
                          </p>
                        )}
                        <div className="grid grid-cols-2 gap-1.5">
                          <label className="block">
                            <span className="mb-0.5 block text-[9px] font-bold uppercase text-slate-400">
                              Base (kg)
                            </span>
                            <input
                              type="number"
                              min={0}
                              step="any"
                              value={d.last_year_kg}
                              onKeyDown={blockNegativeKeyDown}
                              onChange={(e) =>
                                updateDraft(
                                  row.emp_id,
                                  "last_year_kg",
                                  e.target.value
                                )
                              }
                              className="min-h-[32px] w-24 rounded-lg border border-slate-300 bg-white px-2 text-xs font-semibold tabular-nums outline-none focus:border-emerald-600"
                            />
                          </label>
                          <label className="block">
                            <span className="mb-0.5 block text-[9px] font-bold uppercase text-slate-400">
                              Base ₹
                            </span>
                            <input
                              type="number"
                              min={0}
                              step="any"
                              value={d.last_year_value}
                              onKeyDown={blockNegativeKeyDown}
                              onChange={(e) =>
                                updateDraft(
                                  row.emp_id,
                                  "last_year_value",
                                  e.target.value
                                )
                              }
                              className="min-h-[32px] w-28 rounded-lg border border-slate-300 bg-white px-2 text-xs font-semibold tabular-nums outline-none focus:border-emerald-600"
                            />
                          </label>
                        </div>
                      </td>

                      {/* Current Period Sales */}
                      <td className="px-3 py-3 text-right align-top">
                        <p className="text-sm font-extrabold tabular-nums text-emerald-900">
                          {formatKgNumber(currKg)}{" "}
                          <span className="text-[10px] font-semibold text-emerald-700">
                            kg
                          </span>
                        </p>
                        <p className="mt-0.5 text-[11px] font-semibold tabular-nums text-slate-600">
                          {formatINR(row.current_value)}
                        </p>
                      </td>

                      {/* Sales Target (inline editable) */}
                      <td className="px-3 py-2.5 align-top">
                        <div className="grid grid-cols-2 gap-1.5">
                          <label className="block">
                            <span className="mb-0.5 block text-[9px] font-bold uppercase text-slate-400">
                              Target (kg)
                            </span>
                            <input
                              type="number"
                              min={0}
                              step="any"
                              value={d.target_kg}
                              onKeyDown={blockNegativeKeyDown}
                              onChange={(e) =>
                                updateDraft(
                                  row.emp_id,
                                  "target_kg",
                                  e.target.value
                                )
                              }
                              className="min-h-[32px] w-24 rounded-lg border border-slate-300 bg-white px-2 text-xs font-bold tabular-nums outline-none focus:border-emerald-600"
                            />
                          </label>
                          <label className="block">
                            <span className="mb-0.5 block text-[9px] font-bold uppercase text-slate-400">
                              Target ₹
                            </span>
                            <input
                              type="number"
                              min={0}
                              step="any"
                              value={d.target_value}
                              onKeyDown={blockNegativeKeyDown}
                              onChange={(e) =>
                                updateDraft(
                                  row.emp_id,
                                  "target_value",
                                  e.target.value
                                )
                              }
                              className="min-h-[32px] w-28 rounded-lg border border-slate-300 bg-white px-2 text-xs font-bold tabular-nums outline-none focus:border-emerald-600"
                            />
                          </label>
                        </div>
                      </td>

                      {/* Achievement % */}
                      <td className="px-3 py-3 text-center align-top">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-bold tabular-nums ${achievementBadgeClass(
                            achKg
                          )}`}
                        >
                          {formatPct(achKg)}
                        </span>
                        <p className="mt-1 text-[10px] font-medium tabular-nums text-slate-500">
                          ₹: {formatPct(achVal)}
                        </p>
                      </td>

                      {/* YoY Growth % */}
                      <td className="px-3 py-3 text-center align-top">
                        <p
                          className={`inline-flex items-center justify-center gap-0.5 text-[11px] font-extrabold tabular-nums ${yoyBadgeClass(
                            yoyKg
                          )}`}
                        >
                          {yoyKg !== null && yoyKg > 0 && (
                            <TrendingUp className="h-3 w-3" />
                          )}
                          {yoyKg !== null && yoyKg < 0 && (
                            <TrendingDown className="h-3 w-3" />
                          )}
                          <span>{formatPct(yoyKg, true)}</span>
                        </p>
                        <p className="mt-1 text-[10px] font-medium tabular-nums text-slate-500">
                          ₹: {formatPct(yoyVal, true)}
                        </p>
                      </td>

                      {/* Save Row */}
                      <td className="px-4 py-3 text-right align-top">
                        <button
                          type="button"
                          disabled={saving || !dirty}
                          onClick={() => void handleSaveRow(row)}
                          className={`inline-flex min-h-[34px] items-center gap-1 rounded-xl px-3 text-xs font-bold transition ${
                            saved
                              ? "bg-emerald-100 text-emerald-800"
                              : dirty
                                ? "bg-emerald-700 text-white hover:bg-emerald-800"
                                : "border border-slate-200 bg-slate-50 text-slate-400"
                          }`}
                        >
                          {saving ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : saved ? (
                            <Check className="h-3.5 w-3.5" />
                          ) : (
                            <Save className="h-3.5 w-3.5" />
                          )}
                          <span>
                            {saving ? "Saving..." : saved ? "Saved" : "Save"}
                          </span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
