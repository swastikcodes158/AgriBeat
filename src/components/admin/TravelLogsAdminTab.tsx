"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, Gauge, RefreshCw } from "lucide-react";
import { fetchWithTimeout } from "@/lib/fetchWithTimeout";
import { EmptyState } from "@/components/ui/EmptyState";
import { TableSkeleton } from "@/components/ui/Skeleton";
import type { TravelLog } from "@/types/database";

interface EnrichedTravelLog extends TravelLog {
  employee_name?: string | null;
  employee_role?: string | null;
}

export function TravelLogsAdminTab() {
  const [travelLogs, setTravelLogs] = useState<EnrichedTravelLog[]>([]);
  const [available, setAvailable] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadTravelLogs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchWithTimeout("/api/travel-logs?scope=team", {
        method: "GET",
        cache: "no-store",
        credentials: "same-origin",
      });
      const data = (await res.json().catch(() => null)) as {
        logs?: EnrichedTravelLog[];
        tablesAvailable?: boolean;
        message?: string;
        error?: string;
      } | null;
      if (!res.ok) {
        throw new Error(data?.error || `HTTP ${res.status}`);
      }
      setAvailable(data?.tablesAvailable !== false);
      setTravelLogs(Array.isArray(data?.logs) ? data.logs : []);
      if (data?.tablesAvailable === false && data?.message) {
        setError(data.message);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load travel logs."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => void loadTravelLogs(), 0);
    return () => window.clearTimeout(t);
  }, [loadTravelLogs]);

  const summary = useMemo(() => {
    let totalKm = 0;
    let openCount = 0;
    let flaggedCount = 0;
    for (const log of travelLogs) {
      const km = Number(log.distance_km ?? 0);
      if (Number.isFinite(km) && km > 0) totalKm += km;
      if (log.status === "open") openCount += 1;
      if (km > 350) flaggedCount += 1;
    }
    return {
      totalKm: Math.round(totalKm * 10) / 10,
      openCount,
      flaggedCount,
      totalRows: travelLogs.length,
    };
  }, [travelLogs]);

  return (
    <div className="space-y-4">
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/85 bg-white p-4 shadow-sm">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
            <Gauge className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-extrabold text-slate-900">
                Team Travel Logs
              </h2>
              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold tabular-nums text-emerald-900">
                {travelLogs.length}
              </span>
            </div>
            <p className="text-[11px] text-slate-500">
              Daily odometer check-in / check-out logs scoped to your reporting tree
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void loadTravelLogs()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          <span>Refresh</span>
        </button>
      </section>

      <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <article className="rounded-2xl border border-slate-200/85 bg-white p-4 shadow-sm">
          <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
            Total Logged Distance
          </p>
          <p className="mt-1 text-2xl font-extrabold tabular-nums text-emerald-900">
            {summary.totalKm.toLocaleString("en-IN")} km
          </p>
          <p className="text-[11px] text-slate-500">
            Across {summary.totalRows} shift log(s)
          </p>
        </article>
        <article className="rounded-2xl border border-slate-200/85 bg-white p-4 shadow-sm">
          <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
            Open Shifts (Active)
          </p>
          <p className="mt-1 text-2xl font-extrabold tabular-nums text-sky-900">
            {summary.openCount}
          </p>
          <p className="text-[11px] text-slate-500">
            Started today, awaiting odometer check-out
          </p>
        </article>
        <article className="rounded-2xl border border-slate-200/85 bg-white p-4 shadow-sm">
          <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
            High-Delta Warnings (&gt;350 km)
          </p>
          <p className="mt-1 text-2xl font-extrabold tabular-nums text-amber-800">
            {summary.flaggedCount}
          </p>
          <p className="text-[11px] text-slate-500">
            Logs flagged for manager verification
          </p>
        </article>
      </section>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-medium text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
          <span>{error}</span>
        </div>
      )}

      <section className="overflow-hidden rounded-2xl border border-slate-200/85 bg-white shadow-sm">
        {loading ? (
          <TableSkeleton rows={5} cols={6} />
        ) : !available ? (
          <EmptyState
            compact
            icon={<Gauge className="h-5 w-5" />}
            title="Travel Logs migration pending"
            description="Run supabase/wave4_travel_complaints_visibility.sql in your Supabase SQL Editor to enable odometer travel logs."
          />
        ) : travelLogs.length === 0 ? (
          <EmptyState
            compact
            icon={<Gauge className="h-5 w-5" />}
            title="No travel logs yet"
            description="When employees record Day Start / Day End odometer readings on /field, they appear here."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] text-left text-xs">
              <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Employee</th>
                  <th className="px-3 py-3">Date</th>
                  <th className="px-3 py-3 text-right">Start Odometer</th>
                  <th className="px-3 py-3 text-right">End Odometer</th>
                  <th className="px-3 py-3 text-right">Distance (KM)</th>
                  <th className="px-4 py-3 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {travelLogs.map((log) => {
                  const km =
                    log.distance_km !== null && log.distance_km !== undefined
                      ? Number(log.distance_km)
                      : null;
                  const isHighDelta = km !== null && km > 350;
                  return (
                    <tr key={log.id} className="hover:bg-emerald-50/35">
                      <td className="px-4 py-3">
                        <p className="font-bold text-slate-900">
                          {log.employee_name || "Employee"}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {log.employee_role || "—"}
                        </p>
                      </td>
                      <td className="px-3 py-3 tabular-nums text-slate-700">
                        {log.log_date}
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-800">
                        {Number(log.start_odometer).toLocaleString("en-IN")}
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-800">
                        {log.end_odometer !== null &&
                        log.end_odometer !== undefined
                          ? Number(log.end_odometer).toLocaleString("en-IN")
                          : "—"}
                      </td>
                      <td className="px-3 py-3 text-right font-bold tabular-nums">
                        {km === null ? (
                          <span className="text-slate-400">—</span>
                        ) : (
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] ${
                              isHighDelta
                                ? "bg-amber-100 text-amber-900"
                                : "bg-emerald-50 text-emerald-800"
                            }`}
                          >
                            {isHighDelta && (
                              <AlertTriangle className="h-3 w-3" />
                            )}
                            {km.toLocaleString("en-IN")} km
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <span
                          className={`inline-flex min-w-[72px] items-center justify-center rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                            log.status === "open"
                              ? "bg-sky-100 text-sky-800"
                              : "bg-emerald-100 text-emerald-800"
                          }`}
                        >
                          {log.status === "open" ? "Open" : "Closed"}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
