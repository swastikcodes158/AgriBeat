"use client";

import {
  Activity,
  AlertTriangle,
  Award,
  BarChart3,
  ClipboardCheck,
  MapPin,
  Moon,
  ShieldAlert,
  ShieldCheck,
  Sprout,
  Store,
  TrendingUp,
  UserPlus,
} from "lucide-react";
import { OdometerNumber } from "@/components/OdometerNumber";
import type {
  ComputedAdminAnalytics,
  CountBarItem,
} from "@/lib/adminAnalytics";

interface AnalyticsOverviewTabProps {
  analytics: ComputedAdminAnalytics;
  hasCreatedAtAudit: boolean;
  loading: boolean;
}

function HorizontalBarGroup({
  title,
  subtitle,
  items,
  barClass,
  emptyText,
}: {
  title: string;
  subtitle: string;
  items: CountBarItem[];
  barClass: string;
  emptyText: string;
}) {
  const maxCount = Math.max(1, ...items.map((i) => i.count));
  return (
    <div className="space-y-3">
      <div>
        <h4 className="text-xs font-bold uppercase tracking-wide text-slate-700">
          {title}
        </h4>
        <p className="text-[11px] text-slate-500">{subtitle}</p>
      </div>
      {items.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-3 py-4 text-center text-xs text-slate-500">
          {emptyText}
        </p>
      ) : (
        <ul className="space-y-2.5">
          {items.map((item) => {
            const widthPct = Math.max(4, Math.round((item.count / maxCount) * 100));
            return (
              <li key={item.label} className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="truncate font-semibold text-slate-800">
                    {item.label}
                  </span>
                  <span className="shrink-0 font-bold tabular-nums text-slate-700">
                    {item.count}{" "}
                    <span className="font-medium text-slate-400">
                      ({item.pct}%)
                    </span>
                  </span>
                </div>
                <div className="h-2.5 overflow-hidden rounded-full bg-slate-100">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${barClass}`}
                    style={{ width: `${widthPct}%` }}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export function AnalyticsOverviewTab({
  analytics,
  hasCreatedAtAudit,
  loading,
}: AnalyticsOverviewTabProps) {
  const {
    kpis,
    districtRows,
    hybridBreakdown,
    competitorBreakdown,
    retailerPlanBreakdown,
    auditRows,
    lateNightTotal,
  } = analytics;

  if (loading) {
    return (
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 6 }).map((_, idx) => (
          <div
            key={idx}
            className="h-36 animate-pulse rounded-2xl border border-slate-200 bg-white"
          />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* 6 Executive KPI Cards */}
      <section className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
        {/* 1. Total Activities Logged (App + Historical Master Data) */}
        <article className="rounded-2xl border border-slate-200/85 bg-white p-4 shadow-sm">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                1. Total Activities Logged
              </p>
              <p className="mt-1 text-3xl font-extrabold tabular-nums text-slate-900">
                <OdometerNumber value={kpis.totalSurveys} />
              </p>
              <p className="mt-0.5 text-[11px] font-semibold text-emerald-700">
                App: {kpis.appActivitiesCount.toLocaleString("en-IN")} • Historical:{" "}
                {kpis.historicalVisitsCount.toLocaleString("en-IN")}
              </p>
            </div>
            <div className="rounded-xl bg-emerald-50 p-2 text-emerald-700">
              <ClipboardCheck className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-2.5 flex flex-wrap gap-1.5 text-[11px]">
            <span className="rounded-full bg-slate-100 px-2 py-0.5 font-semibold text-slate-700">
              Farmer: {kpis.farmerVisits.toLocaleString("en-IN")}
            </span>
            <span className="rounded-full bg-sky-50 px-2 py-0.5 font-semibold text-sky-800">
              Retailer: {kpis.retailerVisits.toLocaleString("en-IN")}
            </span>
            <span className="rounded-full bg-indigo-50 px-2 py-0.5 font-semibold text-indigo-800">
              Demo: {kpis.demoVisits.toLocaleString("en-IN")}
            </span>
            <span className="rounded-full bg-amber-50 px-2 py-0.5 font-semibold text-amber-800">
              Group: {kpis.groupMeetings.toLocaleString("en-IN")}
            </span>
            {kpis.hqVisits > 0 && (
              <span className="rounded-full bg-slate-100 px-2 py-0.5 font-semibold text-slate-600">
                HQ: {kpis.hqVisits}
              </span>
            )}
          </div>
        </article>

        {/* 2. Total Agri Land / Farmers Mapped */}
        <article className="rounded-2xl border border-slate-200/85 bg-white p-4 shadow-sm">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                2. Total Agri Land / Farmers
              </p>
              <p className="mt-1 text-3xl font-extrabold tabular-nums text-slate-900">
                <OdometerNumber
                  value={kpis.totalAcres}
                  decimals={kpis.totalAcres % 1 !== 0 ? 1 : 0}
                />{" "}
                <span className="text-sm font-semibold text-slate-500">ac</span>
              </p>
            </div>
            <div className="rounded-xl bg-teal-50 p-2 text-teal-700">
              <Sprout className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
            <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-bold text-emerald-800">
              LG User: {kpis.lgUsersCount.toLocaleString("en-IN")}
            </span>
            <span className="rounded-full bg-amber-50 px-2 py-0.5 font-bold text-amber-800">
              LG Non-User: {kpis.lgNonUsersCount.toLocaleString("en-IN")}
            </span>
            <span className="rounded-full bg-teal-50 px-2 py-0.5 font-bold text-teal-800">
              Total: {kpis.farmersSurveyedCount.toLocaleString("en-IN")}
            </span>
          </div>
        </article>

        {/* 3. KH26 Actual vs KH27 Planned Packets */}
        <article className="rounded-2xl border border-slate-200/85 bg-white p-4 shadow-sm">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                3. KH26 Actual vs KH27 Planned
              </p>
              <p className="mt-1 text-3xl font-extrabold tabular-nums text-slate-900">
                <OdometerNumber value={kpis.kh27PlannedPkts} />{" "}
                <span className="text-sm font-semibold text-slate-500">pkts</span>
              </p>
            </div>
            <div className="rounded-xl bg-indigo-50 p-2 text-indigo-700">
              <TrendingUp className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-3 flex items-center justify-between gap-2 text-xs">
            <span className="text-slate-600">
              KH26 Actual: <strong>{kpis.kh26Pkts.toLocaleString("en-IN")}</strong> pkts
            </span>
            {kpis.yoyGrowthPct !== null ? (
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                  kpis.yoyGrowthPct >= 0
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-red-100 text-red-800"
                }`}
              >
                {kpis.yoyGrowthPct >= 0 ? "+" : ""}
                {kpis.yoyGrowthPct}% YoY
              </span>
            ) : (
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-500">
                — YoY
              </span>
            )}
          </div>
        </article>

        {/* 4. New Farmer Conversions */}
        <article className="rounded-2xl border border-slate-200/85 bg-white p-4 shadow-sm">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                4. New Farmer Conversions
              </p>
              <p className="mt-1 text-3xl font-extrabold tabular-nums text-slate-900">
                <OdometerNumber value={kpis.zeroToBuyerConverts} />
              </p>
            </div>
            <div className="rounded-xl bg-amber-50 p-2 text-amber-700">
              <UserPlus className="h-5 w-5" />
            </div>
          </div>
          <p className="mt-3 text-xs text-slate-600">
            Zero-to-buyer converts (<code className="font-mono text-[11px]">KH26=0 → KH27&gt;0</code>)
            across <strong>{kpis.farmersSurveyedCount.toLocaleString("en-IN")}</strong>{" "}
            farmer records
          </p>
        </article>

        {/* 5. Retailer Bag Commitments */}
        <article className="rounded-2xl border border-slate-200/85 bg-white p-4 shadow-sm">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                5. Retailer Bag Commitments
              </p>
              <p className="mt-1 text-3xl font-extrabold tabular-nums text-slate-900">
                <OdometerNumber value={kpis.retailersCoveredCount} />
              </p>
            </div>
            <div className="rounded-xl bg-sky-50 p-2 text-sky-700">
              <Store className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-slate-600">
              {kpis.totalRetailerPotentialKg > 0 ? (
                <>
                  Counter Potential:{" "}
                  <strong className="text-slate-900">
                    {kpis.totalRetailerPotentialKg.toLocaleString("en-IN")} kg
                  </strong>
                </>
              ) : (
                "Total dealers covered"
              )}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-900">
              <Award className="h-3 w-3 text-amber-600" />
              {kpis.highVolumeDealersCount} High-Vol (30+ Bags)
            </span>
          </div>
        </article>

        {/* 6. Field Data Trust & Coverage */}
        <article className="rounded-2xl border border-slate-200/85 bg-white p-4 shadow-sm">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                6. Field Data Trust &amp; Coverage
              </p>
              <p className="mt-1 text-3xl font-extrabold tabular-nums text-slate-900">
                <OdometerNumber value={kpis.gpsVerifiedPct} suffix="%" />{" "}
                <span className="text-sm font-semibold text-emerald-700">GPS</span>
              </p>
            </div>
            <div className="rounded-xl bg-emerald-50 p-2 text-emerald-700">
              <ShieldCheck className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-3 space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1 text-slate-600">
                <MapPin className="h-3 w-3 text-emerald-700" />
                Activity Coverage: <strong>{kpis.beatCoveragePct}%</strong>
              </span>
              <span className="font-semibold text-slate-700">
                {kpis.visitedVillagesCount} visited • {kpis.pendingVillagesCount} pending
              </span>
            </div>
            <div className="h-2.5 overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-emerald-600"
                style={{ width: `${kpis.beatCoveragePct}%` }}
              />
            </div>
          </div>
        </article>
      </section>

      {/* Visual Analytics 1: District-Wise MPSR Performance Table */}
      <section className="overflow-hidden rounded-2xl border border-slate-200/85 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-4">
          <div className="flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-emerald-700" />
            <h3 className="text-sm font-bold text-slate-900">
              District-Wise MPSR Performance
            </h3>
          </div>
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
            {districtRows.length} district(s)
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] text-left text-xs">
            <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">District</th>
                <th className="px-3 py-3 text-right">Active Staff</th>
                <th className="px-3 py-3 text-right">Villages Covered</th>
                <th className="px-3 py-3 text-right">Farmers</th>
                <th className="px-3 py-3 text-right">Total Acres</th>
                <th className="px-3 py-3 text-right">KH26 Pkts</th>
                <th className="px-3 py-3 text-right">KH27 Plan</th>
                <th className="px-3 py-3 text-right">Growth %</th>
                <th className="px-4 py-3 text-right">GPS Verified %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {districtRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={9}
                    className="px-4 py-8 text-center text-xs text-slate-500"
                  >
                    No district activity found for the selected filters.
                  </td>
                </tr>
              ) : (
                districtRows.map((row) => (
                  <tr
                    key={row.district}
                    className="transition hover:bg-emerald-50/40"
                  >
                    <td className="px-4 py-3 font-bold text-slate-900">
                      {row.district}
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums text-slate-700">
                      {row.activeStaff}
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums text-slate-700">
                      <strong>{row.villagesCovered}</strong>
                      <span className="text-slate-400"> / {row.totalVillages}</span>
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums text-slate-700">
                      {row.farmersSurveyed}
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums text-slate-700">
                      {row.totalAcres.toLocaleString("en-IN")}
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums text-slate-700">
                      {row.kh26Pkts.toLocaleString("en-IN")}
                    </td>
                    <td className="px-3 py-3 text-right font-bold tabular-nums text-emerald-800">
                      {row.kh27PlannedPkts.toLocaleString("en-IN")}
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums">
                      {row.growthPct === null ? (
                        <span className="text-slate-400">—</span>
                      ) : (
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-bold ${
                            row.growthPct >= 0
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-red-100 text-red-800"
                          }`}
                        >
                          {row.growthPct >= 0 ? "+" : ""}
                          {row.growthPct}%
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center justify-end gap-2">
                        <div className="h-2 w-14 overflow-hidden rounded-full bg-slate-100">
                          <div
                            className={`h-full rounded-full ${
                              row.gpsVerifiedPct >= 75
                                ? "bg-emerald-600"
                                : row.gpsVerifiedPct >= 40
                                  ? "bg-amber-500"
                                  : "bg-red-500"
                            }`}
                            style={{ width: `${row.gpsVerifiedPct}%` }}
                          />
                        </div>
                        <span className="w-9 text-right font-bold tabular-nums text-slate-700">
                          {row.gpsVerifiedPct}%
                        </span>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Visual Analytics 2: Hybrid & Competitor Intelligence Breakdown */}
      <section className="rounded-2xl border border-slate-200/85 bg-white p-5 shadow-sm">
        <div className="mb-4 flex items-center gap-2">
          <Activity className="h-4 w-4 text-emerald-700" />
          <h3 className="text-sm font-bold text-slate-900">
            Hybrid &amp; Competitor Intelligence Breakdown
          </h3>
        </div>
        <div className="grid gap-6 lg:grid-cols-3">
          <HorizontalBarGroup
            title="Preferred LG Hybrids"
            subtitle="From demo visits, group meetings & custom responses"
            items={hybridBreakdown}
            barClass="bg-gradient-to-r from-emerald-700 to-emerald-500"
            emptyText="No hybrid mentions recorded in this filter window."
          />
          <HorizontalBarGroup
            title="Competitor Share Mentions"
            subtitle="Parsed from activities.custom_responses_json"
            items={competitorBreakdown}
            barClass="bg-gradient-to-r from-amber-500 to-orange-500"
            emptyText="No competitor brand keys found in custom_responses_json yet."
          />
          <HorizontalBarGroup
            title="Retailer KH27 Sales Plans"
            subtitle="Distribution of committed bag tiers"
            items={retailerPlanBreakdown}
            barClass="bg-gradient-to-r from-sky-600 to-indigo-500"
            emptyText="No retailer KH27 bag commitments recorded yet."
          />
        </div>
      </section>

      {/* Visual Analytics 3: Field Audit & Compliance Panel */}
      <section className="overflow-hidden rounded-2xl border border-slate-200/85 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-4">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-amber-600" />
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Field Audit &amp; Compliance Panel
              </h3>
              <p className="text-[11px] text-slate-500">
                GPS Verified vs. Location-Flagged &amp; late-night batch entries (8 PM – 6 AM IST)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-1 font-bold text-indigo-800">
              <Moon className="h-3.5 w-3.5" />
              Late-Night Entries: {hasCreatedAtAudit ? lateNightTotal : "N/A"}
            </span>
          </div>
        </div>

        {!hasCreatedAtAudit && (
          <div className="mx-5 mt-3 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-700" />
            <span>
              <code className="font-mono">activities.created_at</code> column not detected;
              showing GPS compliance only.
            </span>
          </div>
        )}

        <div className="overflow-x-auto pt-2">
          <table className="w-full min-w-[640px] text-left text-xs">
            <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-2.5">Employee</th>
                <th className="px-3 py-2.5">Role</th>
                <th className="px-3 py-2.5 text-right">Total</th>
                <th className="px-3 py-2.5 text-right">GPS Verified</th>
                <th className="px-3 py-2.5 text-right">Flagged</th>
                <th className="px-3 py-2.5 text-right">Trust Bar</th>
                <th className="px-4 py-2.5 text-right">Late-Night (8PM–6AM)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {auditRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-4 py-8 text-center text-xs text-slate-500"
                  >
                    No field activity records match the selected filters.
                  </td>
                </tr>
              ) : (
                auditRows.map((row) => (
                  <tr key={row.empId} className="hover:bg-slate-50/80">
                    <td className="px-4 py-2.5 font-bold text-slate-900">
                      {row.name}
                    </td>
                    <td className="px-3 py-2.5 font-medium text-slate-600">
                      {row.designation}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-slate-700">
                      {row.totalEntries}
                    </td>
                    <td className="px-3 py-2.5 text-right font-semibold tabular-nums text-emerald-700">
                      {row.gpsVerified}
                    </td>
                    <td className="px-3 py-2.5 text-right font-semibold tabular-nums text-red-600">
                      {row.locationFlagged}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <div className="inline-flex h-2.5 w-24 overflow-hidden rounded-full bg-red-100">
                        <div
                          className="h-full bg-emerald-600"
                          style={{ width: `${row.gpsVerifiedPct}%` }}
                        />
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums">
                      {!hasCreatedAtAudit ? (
                        <span className="text-slate-400">—</span>
                      ) : row.lateNightBatch > 0 ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100 px-2 py-0.5 font-bold text-indigo-900">
                          <Moon className="h-3 w-3" />
                          {row.lateNightBatch}
                        </span>
                      ) : (
                        <span className="text-slate-400">0</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
