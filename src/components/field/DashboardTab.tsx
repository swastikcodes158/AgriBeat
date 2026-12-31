"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertOctagon,
  Calendar,
  ChevronRight,
  FlaskConical,
  MapPin,
  MapPinOff,
  Plus,
  Sprout,
  Store,
  Users,
} from "lucide-react";
import {
  fetchEmployeeDashboardData,
  type DrilldownCategory,
  type EmployeeDashboardMetrics,
} from "@/lib/fieldApi";
import { t, type Lang } from "@/lib/i18n";
import { OdometerNumber } from "@/components/OdometerNumber";
import {
  formatDistrictVillageLabel,
  sortVillagesByDistrictAndName,
} from "@/lib/villageSort";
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
  onOpenDrilldown: (category: DrilldownCategory) => void;
  onOpenComplaint?: () => void;
  onOpenReadings?: () => void;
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
  onOpenDrilldown,
  onOpenComplaint,
  onOpenReadings,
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

  const coveredPct =
    assignedVillages.length > 0
      ? Math.round((visitedAssignedCount / assignedVillages.length) * 100)
      : 0;

  const presaPosaTotal =
    (metrics?.presaCount ?? 0) + (metrics?.posaCount ?? 0);

  const quickVillages = useMemo(
    () => sortVillagesByDistrictAndName(assignedVillages).slice(0, 6),
    [assignedVillages]
  );

  // Keep totalPoints prop consumed gracefully for future badge use
  void totalPoints;

  return (
    <div className="space-y-3.5 pb-6">
      {/* Primary CTA Row */}
      <div className="space-y-2">
        <button
          type="button"
          onClick={onStartNewSurvey}
          className="flex min-h-[54px] w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-800 via-emerald-700 to-emerald-600 px-4 py-3 text-sm font-extrabold text-white shadow-lg shadow-emerald-900/20 transition hover:from-emerald-900 hover:to-emerald-700 active:scale-[0.98]"
        >
          <Plus className="h-5 w-5" strokeWidth={2.8} />
          <span>{t(lang, "dashStartCta")}</span>
        </button>

        {(onOpenComplaint || onOpenReadings) && (
          <div className="grid grid-cols-2 gap-2">
            {onOpenReadings && (
              <button
                type="button"
                onClick={onOpenReadings}
                className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50/90 px-2.5 py-2 text-[11px] font-extrabold text-emerald-900 transition hover:bg-emerald-100 active:scale-[0.99]"
              >
                <Calendar className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
                <span className="truncate">
                  {lang === "hi" ? "मेरी रीडिंग / लॉग" : "My Readings & Log"}
                </span>
              </button>
            )}
            {onOpenComplaint && (
              <button
                type="button"
                onClick={onOpenComplaint}
                className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50/90 px-2.5 py-2 text-[11px] font-extrabold text-rose-900 transition hover:bg-rose-100 active:scale-[0.99]"
              >
                <AlertOctagon className="h-3.5 w-3.5 shrink-0 text-rose-700" />
                <span className="truncate">
                  {lang === "hi" ? "उत्पाद शिकायत" : "Product Complaint"}
                </span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Upgraded 2x3 Activity Breakdown KPI Grid */}
      <section className="grid grid-cols-2 gap-2.5">
        {/* 1. Total Activities Taken */}
        <article className="rounded-2xl border border-emerald-200/90 bg-gradient-to-br from-emerald-50 to-white p-3.5 shadow-xs">
          <div className="flex items-center justify-between gap-1">
            <span className="truncate text-[11px] font-bold text-emerald-900">
              {t(lang, "dashTotalActivities")}
            </span>
            <Activity className="h-4 w-4 shrink-0 text-emerald-700" />
          </div>
          <p className="mt-1 text-2xl font-extrabold tabular-nums text-emerald-900">
            {loadingMetrics && !metrics ? (
              "…"
            ) : (
              <OdometerNumber value={metrics?.totalActivities ?? 0} />
            )}
          </p>
          <p className="truncate text-[10px] font-bold text-emerald-700">
            {t(lang, "dashAppSub")}: {metrics?.appActivitiesCount ?? 0} •{" "}
            {t(lang, "dashPreloadedSub")}:{" "}
            {metrics?.historicalVisitsTotal ?? 0}
          </p>
        </article>

        {/* 2. Farmer Visits (Interactive Drill-Down) */}
        <button
          type="button"
          onClick={() => onOpenDrilldown("farmers")}
          className="cursor-pointer rounded-2xl border border-slate-200/90 bg-white p-3.5 text-left shadow-xs transition hover:-translate-y-0.5 hover:shadow-md hover:ring-2 hover:ring-teal-400/60 active:scale-[0.98]"
        >
          <div className="flex items-center justify-between gap-1">
            <span className="truncate text-[11px] font-bold text-slate-500">
              {t(lang, "dashFarmerVisits")}
            </span>
            <Users className="h-4 w-4 shrink-0 text-teal-600" />
          </div>
          <p className="mt-1 text-2xl font-extrabold tabular-nums text-slate-900">
            {loadingMetrics && !metrics ? (
              "…"
            ) : (
              <OdometerNumber value={metrics?.farmerVisits ?? 0} />
            )}
          </p>
          <p className="truncate text-[10px] font-medium text-slate-500">
            {t(lang, "dashFarmerVisitsSub")}:{" "}
            <strong className="text-slate-700">
              {metrics?.mappedFarmersCount ?? 0}
            </strong>
          </p>
          <span className="mt-1.5 inline-flex items-center gap-0.5 text-[10px] font-bold text-teal-700">
            {t(lang, "dashViewDetails")}
            <ChevronRight className="h-3 w-3" />
          </span>
        </button>

        {/* 3. Retailer Visits (Interactive Drill-Down) */}
        <button
          type="button"
          onClick={() => onOpenDrilldown("retailers")}
          className="cursor-pointer rounded-2xl border border-slate-200/90 bg-white p-3.5 text-left shadow-xs transition hover:-translate-y-0.5 hover:shadow-md hover:ring-2 hover:ring-sky-400/60 active:scale-[0.98]"
        >
          <div className="flex items-center justify-between gap-1">
            <span className="truncate text-[11px] font-bold text-slate-500">
              {t(lang, "dashRetailerVisits")}
            </span>
            <Store className="h-4 w-4 shrink-0 text-sky-600" />
          </div>
          <p className="mt-1 text-2xl font-extrabold tabular-nums text-slate-900">
            {loadingMetrics && !metrics ? (
              "…"
            ) : (
              <OdometerNumber value={metrics?.retailerVisits ?? 0} />
            )}
          </p>
          <p className="truncate text-[10px] font-medium text-slate-500">
            {t(lang, "dashRetailerVisitsSub")}:{" "}
            <strong className="text-slate-700">
              {metrics?.mappedRetailersCount ?? 0}
            </strong>
          </p>
          <span className="mt-1.5 inline-flex items-center gap-0.5 text-[10px] font-bold text-sky-700">
            {t(lang, "dashViewDetails")}
            <ChevronRight className="h-3 w-3" />
          </span>
        </button>

        {/* 4. Demo / Hybrid (Interactive Drill-Down) */}
        <button
          type="button"
          onClick={() => onOpenDrilldown("demo")}
          className="cursor-pointer rounded-2xl border border-slate-200/90 bg-white p-3.5 text-left shadow-xs transition hover:-translate-y-0.5 hover:shadow-md hover:ring-2 hover:ring-indigo-400/60 active:scale-[0.98]"
        >
          <div className="flex items-center justify-between gap-1">
            <span className="truncate text-[11px] font-bold text-slate-500">
              {t(lang, "dashDemoVisits")}
            </span>
            <FlaskConical className="h-4 w-4 shrink-0 text-indigo-600" />
          </div>
          <p className="mt-1 text-2xl font-extrabold tabular-nums text-slate-900">
            {loadingMetrics && !metrics ? (
              "…"
            ) : (
              <OdometerNumber value={metrics?.demoVisits ?? 0} />
            )}
          </p>
          <p className="text-[10px] font-medium text-slate-500">
            {t(lang, "dashDemoVisitsSub")}
          </p>
          <span className="mt-1.5 inline-flex items-center gap-0.5 text-[10px] font-bold text-indigo-700">
            {t(lang, "dashViewDetails")}
            <ChevronRight className="h-3 w-3" />
          </span>
        </button>

        {/* 5. PRESA & POSA (Interactive Drill-Down) */}
        <button
          type="button"
          onClick={() => onOpenDrilldown("presa_posa")}
          className="cursor-pointer rounded-2xl border border-slate-200/90 bg-white p-3.5 text-left shadow-xs transition hover:-translate-y-0.5 hover:shadow-md hover:ring-2 hover:ring-amber-400/60 active:scale-[0.98]"
        >
          <div className="flex items-center justify-between gap-1">
            <span className="truncate text-[11px] font-bold text-slate-500">
              {t(lang, "dashPresaPosa")}
            </span>
            <Sprout className="h-4 w-4 shrink-0 text-amber-600" />
          </div>
          <p className="mt-1 text-2xl font-extrabold tabular-nums text-slate-900">
            {loadingMetrics && !metrics ? (
              "…"
            ) : (
              <OdometerNumber value={presaPosaTotal} />
            )}
          </p>
          <p className="truncate text-[10px] font-semibold text-slate-500">
            PRESA: {metrics?.presaCount ?? 0} • POSA: {metrics?.posaCount ?? 0}
          </p>
          <span className="mt-1.5 inline-flex items-center gap-0.5 text-[10px] font-bold text-amber-700">
            {t(lang, "dashViewDetails")}
            <ChevronRight className="h-3 w-3" />
          </span>
        </button>

        {/* 6. Villages Covered */}
        <article className="rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-xs">
          <div className="flex items-center justify-between gap-1">
            <span className="truncate text-[11px] font-bold text-slate-500">
              {t(lang, "dashVillagesCovered")}
            </span>
            <MapPin className="h-4 w-4 shrink-0 text-emerald-700" />
          </div>
          <p className="mt-1 text-xl font-extrabold tabular-nums text-slate-900">
            {loadingMetrics && !metrics ? (
              "…"
            ) : (
              <OdometerNumber value={visitedAssignedCount} />
            )}
            <span className="text-sm font-semibold text-slate-400">
              /{assignedVillages.length}
            </span>
          </p>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-emerald-600 transition-all"
              style={{ width: `${coveredPct}%` }}
            />
          </div>
        </article>
      </section>

      {/* Assigned Villages Quick-Cards (Alphabetical, no day separators) */}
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
                        {formatDistrictVillageLabel(village)}
                      </p>
                      {visited && (
                        <span className="shrink-0 rounded-full bg-emerald-100 px-1.5 py-0.5 text-[9px] font-bold text-emerald-800">
                          ✓ {t(lang, "dashVisitedBadge")}
                        </span>
                      )}
                    </div>
                    {village.taluka && (
                      <p className="truncate text-[11px] text-slate-500">
                        {village.taluka}
                      </p>
                    )}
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

      {/* My Recent Activities Today */}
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
