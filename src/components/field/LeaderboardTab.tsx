"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Award, Medal, RefreshCw, Trophy } from "lucide-react";
import { fetchMpsrLeaderboard } from "@/lib/fieldApi";
import {
  LEADERBOARD_FILTERS,
  matchesLeaderboardFilter,
  type LeaderboardFilter,
} from "@/lib/fieldConstants";
import { t, type Lang } from "@/lib/i18n";
import type { Employee } from "@/types/database";

interface LeaderboardTabProps {
  companyId: string;
  currentEmpId: string;
  currentPoints: number;
  lang: Lang;
}

export function LeaderboardTab({
  companyId,
  currentEmpId,
  currentPoints,
  lang,
}: LeaderboardTabProps) {
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<LeaderboardFilter>("ALL");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const rows = await fetchMpsrLeaderboard(companyId);
      setEmployees(rows);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load leaderboard."
      );
    } finally {
      setLoading(false);
    }
  }, [companyId]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [load, currentPoints]);

  const ranked = useMemo(() => {
    return employees
      .filter((emp) => matchesLeaderboardFilter(emp.designation, filter))
      .sort((a, b) => {
        const diff = Number(b.total_points ?? 0) - Number(a.total_points ?? 0);
        if (diff !== 0) return diff;
        return a.name.localeCompare(b.name);
      });
  }, [employees, filter]);

  return (
    <div className="space-y-3.5 pb-6">
      <section className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="inline-flex items-center gap-1.5 text-base font-bold text-slate-900">
              <Trophy className="h-4 w-4 text-amber-500" />
              <span>{t(lang, "leaderboardTitle")}</span>
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {t(lang, "leaderboardSubtitle")}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
          >
            <RefreshCw className={`h-3 w-3 ${loading ? "animate-spin" : ""}`} />
            <span>{t(lang, "refresh")}</span>
          </button>
        </div>

        {/* Role Filter Pills: All / FA / FS / TBM */}
        <div className="mt-3 grid grid-cols-4 gap-1.5 rounded-xl bg-slate-100 p-1">
          {LEADERBOARD_FILTERS.map((item) => {
            const active = filter === item.value;
            return (
              <button
                key={item.value}
                type="button"
                onClick={() => setFilter(item.value)}
                className={`min-h-[36px] rounded-lg text-xs font-bold transition ${
                  active
                    ? "bg-emerald-700 text-white shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {t(lang, item.labelKey)}
              </button>
            );
          })}
        </div>
      </section>

      {loading ? (
        <div className="space-y-2">
          <div className="h-14 animate-pulse rounded-2xl bg-white" />
          <div className="h-14 animate-pulse rounded-2xl bg-white" />
          <div className="h-14 animate-pulse rounded-2xl bg-white" />
        </div>
      ) : error ? (
        <section className="rounded-2xl border border-red-200 bg-red-50 p-4 text-xs text-red-800">
          {error}
        </section>
      ) : ranked.length === 0 ? (
        <section className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center text-xs text-slate-500">
          {t(lang, "noEmployeesMatch")}
        </section>
      ) : (
        <ul className="space-y-2">
          {ranked.map((emp, index) => {
            const rank = index + 1;
            const isMe = emp.id === currentEmpId;
            const pts = Number(emp.total_points ?? 0);

            const rankStyle =
              rank === 1
                ? "bg-amber-400 text-amber-950"
                : rank === 2
                  ? "bg-slate-300 text-slate-900"
                  : rank === 3
                    ? "bg-orange-300 text-orange-950"
                    : "bg-slate-100 text-slate-600";

            return (
              <li
                key={emp.id}
                className={`flex items-center gap-3 rounded-2xl border px-3.5 py-3 shadow-xs transition ${
                  isMe
                    ? "border-emerald-600 bg-emerald-50 ring-1 ring-emerald-500/40"
                    : "border-slate-200/90 bg-white"
                }`}
              >
                <div
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-xs font-extrabold ${rankStyle}`}
                >
                  {rank <= 3 ? (
                    <Medal className="h-4 w-4" strokeWidth={2.4} />
                  ) : (
                    `#${rank}`
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <p className="truncate text-sm font-bold text-slate-900">
                      {emp.name}
                    </p>
                    {isMe && (
                      <span className="shrink-0 rounded-full bg-emerald-700 px-1.5 py-0.5 text-[10px] font-bold text-white">
                        {t(lang, "youBadge")}
                      </span>
                    )}
                  </div>
                  <p className="truncate text-[11px] font-medium text-slate-500">
                    {emp.designation}
                    {emp.emp_code ? ` • ${emp.emp_code}` : ""}
                  </p>
                </div>

                <div className="inline-flex shrink-0 items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-slate-900">
                  <Award className="h-3.5 w-3.5 text-amber-500" />
                  <span className="text-sm font-extrabold tabular-nums">
                    {pts}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
