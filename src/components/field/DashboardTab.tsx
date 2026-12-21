"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Award,
  CalendarCheck2,
  ClipboardPlus,
  MapPin,
  MapPinOff,
  Plus,
  Sprout,
  UserPlus,
} from "lucide-react";
import {
  fetchEmployeeDashboardData,
  type EmployeeDashboardMetrics,
} from "@/lib/fieldApi";
import { t, type Lang } from "@/lib/i18n";
import { OdometerNumber } from "@/components/OdometerNumber";
import { sortVillagesAlphabetically } from "@/components/field/VillageBeatSelector";
import type { Company, Employee, VillageBeat } from "@/types/database";

interface DashboardTabProps {
  employee: Employee;
  company: Company;
  assignedVillages: VillageBeat[];
  villagesLoading: boolean;
  totalPoints: number;
  refreshToken: number;
  isOnline: boolean;
  lang: Lang;
  onStartNewSurvey: () => void;
  onStartSurveyInVillage: (villageId: string) => void;
}

export function DashboardTab({
  employee,
  company,
  assignedVillages,
  villagesLoading,
  totalPoints,
  refreshToken,
  isOnline,
  lang,
  onStartNewSurvey,
  onStartSurveyInVillage,
}: DashboardTabProps) {
  const [metrics, setMetrics] = useState<EmployeeDashboardMetrics | null>(null);
  const [loadingMetrics, setLoadingMetrics] = useState(true);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      if (!active) return;
      if (!isOnline) {
        setLoadingMetrics(false);
        return;
      }
      setLoadingMetrics(true);
      fetchEmployeeDashboardData(company.id, employee.id, assignedVillages)
        .then((data) => {
          if (active) setMetrics(data);
        })
        .catch(() => {
          // keep prior metrics if offline/failed
        })
        .finally(() => {
          if (active) setLoadingMetrics(false);
        });
    }, 0);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [assignedVillages, company.id, employee.id, isOnline, refreshToken]);

  const visitedSet = useMemo(
    () => new Set(metrics?.visitedVillageIds ?? []),
    [metrics?.visitedVillageIds]
  );

  const visitedAssignedCount = useMemo(
    () => assignedVillages.filter((v) => visitedSet.has(v.id)).length,
    [assignedVillages, visitedSet]
  );

  const beatPct =
    assignedVillages.length > 0
      ? Math.round((visitedAssignedCount / assignedVillages.length) * 100)
      : 0;

  const acreSharePct =
    metrics && metrics.totalAcres > 0
      ? Math.round((metrics.convertedAcres / metrics.totalAcres) * 100)
      : 0;

  const quickVillages = useMemo(
    () => sortVillagesAlphabetically(assignedVillages).slice(0, 6),
    [assignedVillages]
  );

  return (
    <div className="space-y-3.5 pb-6">
      {/* Primary CTA Button */}
      <button
        type="button"
        onClick={onStartNewSurvey}
        className="flex min-h-[54px] w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-800 via-emerald-700 to-emerald-600 px-4 py-3 text-sm font-extrabold text-white shadow-lg shadow-emerald-900/20 transition hover:from-emerald-900 hover:to-emerald-700 active:scale-[0.98]"
      >
        <Plus className="h-5 w-5" strokeWidth={2.8} />
        <span>{t(lang, "dashStartCta")}</span>
      </button>

      {/* 4 Personal KPI Cards */}
      <section className="grid grid-cols-2 gap-2.5">
        <article className="rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-xs">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-bold text-slate-500">
              {t(lang, "dashTotalPoints")}
            </span>
            <Award className="h-4 w-4 text-amber-500" />
          </div>
          <p className="mt-1 text-2xl font-extrabold tabular-nums text-emerald-800">
            <OdometerNumber value={totalPoints} />
          </p>
          <p className="text-[10px] font-medium text-slate-500">
            {t(lang, "dashPointsSub")}
          </p>
        </article>

        <article className="rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-xs">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-bold text-slate-500">
              {t(lang, "dashTodaySurveys")}
            </span>
            <ClipboardPlus className="h-4 w-4 text-sky-600" />
          </div>
          <p className="mt-1 text-2xl font-extrabold tabular-nums text-slate-900">
            {loadingMetrics && !metrics ? (
              "…"
            ) : (
              <OdometerNumber value={metrics?.surveysToday ?? 0} />
            )}
          </p>
          <p className="text-[10px] font-medium text-slate-500">
            {new Date().toLocaleDateString("en-IN", {
              day: "2-digit",
              month: "short",
            })}
          </p>
        </article>

        <article className="rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-xs">
          <div className="flex items-center justify-between gap-1">
            <span className="truncate text-[11px] font-bold text-slate-500">
              {t(lang, "dashBeatProgress")}
            </span>
            <CalendarCheck2 className="h-4 w-4 shrink-0 text-emerald-700" />
          </div>
          <p className="mt-1 text-xl font-extrabold tabular-nums text-slate-900">
            <OdometerNumber value={visitedAssignedCount} />
            <span className="text-sm font-semibold text-slate-400">
              /{assignedVillages.length}
            </span>
          </p>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-emerald-600"
              style={{ width: `${beatPct}%` }}
            />
          </div>
        </article>

        <article className="rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-xs">
          <div className="flex items-center justify-between gap-1">
            <span className="truncate text-[11px] font-bold text-slate-500">
              {t(lang, "dashConverted")}
            </span>
            <UserPlus className="h-4 w-4 shrink-0 text-indigo-600" />
          </div>
          <p className="mt-1 text-2xl font-extrabold tabular-nums text-slate-900">
            {loadingMetrics && !metrics ? (
              "…"
            ) : (
              <OdometerNumber value={metrics?.convertedFarmersCount ?? 0} />
            )}
          </p>
          <p className="truncate text-[10px] font-semibold text-emerald-700">
            {acreSharePct}% • {t(lang, "dashTargetSub")}
          </p>
        </article>
      </section>

      {/* Assigned Beat Villages Quick-Cards (Alphabetical, no day separators) */}
      <section className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs">
        <div className="flex items-center justify-between border-b border-slate-100 bg-emerald-50/70 px-3.5 py-2.5">
          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-950">
            <Sprout className="h-3.5 w-3.5 text-emerald-700" />
            <span>{t(lang, "tabMyBeat")}</span>
          </div>
          <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-emerald-800 ring-1 ring-emerald-200">
            {assignedVillages.length}
          </span>
        </div>

        {villagesLoading ? (
          <div className="space-y-2 p-3">
            <div className="h-12 animate-pulse rounded-xl bg-slate-100" />
            <div className="h-12 animate-pulse rounded-xl bg-slate-100" />
          </div>
        ) : quickVillages.length === 0 ? (
          <p className="p-4 text-center text-xs text-slate-500">
            {t(lang, "noBeatVillages")}
          </p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {quickVillages.map((village) => {
              const visited = visitedSet.has(village.id);
              return (
                <li
                  key={village.id}
                  className="flex items-center justify-between gap-2 px-3.5 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="truncate text-sm font-bold text-slate-900">
                        {village.village_name}
                      </p>
                      {visited && (
                        <span className="shrink-0 rounded-full bg-emerald-100 px-1.5 py-0.5 text-[9px] font-bold text-emerald-800">
                          ✓ {t(lang, "dashVisitedBadge")}
                        </span>
                      )}
                    </div>
                    <p className="truncate text-[11px] text-slate-500">
                      {village.district}
                      {village.taluka ? ` • ${village.taluka}` : ""}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onStartSurveyInVillage(village.id)}
                    className="shrink-0 rounded-xl bg-emerald-700 px-2.5 py-2 text-[11px] font-bold text-white transition hover:bg-emerald-800 active:scale-95"
                  >
                    {t(lang, "dashStartSurveyBtn")}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* My Recent Surveys Today */}
      <section className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs">
        <div className="flex items-center justify-between border-b border-slate-100 px-3.5 py-2.5">
          <h3 className="text-xs font-bold uppercase tracking-wide text-slate-700">
            {t(lang, "dashRecentToday")}
          </h3>
          <span className="text-[11px] font-bold text-slate-500">
            {metrics?.recentToday.length ?? 0}
          </span>
        </div>

        {loadingMetrics && !metrics ? (
          <div className="space-y-2 p-3">
            <div className="h-12 animate-pulse rounded-xl bg-slate-100" />
          </div>
        ) : !metrics || metrics.recentToday.length === 0 ? (
          <p className="p-4 text-center text-xs text-slate-500">
            {t(lang, "dashNoSurveysToday")}
          </p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {metrics.recentToday.map((item) => (
              <li
                key={item.id}
                className="flex items-center justify-between gap-2 px-3.5 py-2.5"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-slate-900">
                    {item.subjectName}
                  </p>
                  <p className="truncate text-[11px] text-slate-500">
                    {item.subjectMobile ? `${item.subjectMobile} • ` : ""}
                    {item.villageName}
                  </p>
                </div>
                <span
                  className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    item.gpsVerified
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-red-100 text-red-700"
                  }`}
                >
                  {item.gpsVerified ? (
                    <MapPin className="h-3 w-3" />
                  ) : (
                    <MapPinOff className="h-3 w-3" />
                  )}
                  {item.gpsVerified
                    ? t(lang, "gpsVerifiedLabel")
                    : t(lang, "gpsUnverifiedLabel")}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
