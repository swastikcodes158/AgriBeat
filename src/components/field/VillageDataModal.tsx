"use client";

import { useEffect, useMemo, useState } from "react";
import { Loader2, MapPin, Plus, Sprout, Store, Users, X } from "lucide-react";
import {
  fetchFarmersForVillage,
  fetchRetailersForVillage,
  getVillageTehsil,
} from "@/lib/fieldApi";
import { t, type Lang } from "@/lib/i18n";
import { normalizeVillageMatchKey } from "@/lib/rowNormalizers";
import { loadCachedDirectory } from "@/lib/offlineCache";
import { formatDate } from "@/lib/routing";
import { getVillagePotentialSummary } from "@/lib/villagePotentials";
import { StagedModal } from "@/components/ui/StagedModal";
import type { Farmer, Retailer, VillageBeat } from "@/types/database";

interface VillageDataModalProps {
  companyId: string;
  empId: string;
  village: VillageBeat;
  lang: Lang;
  onClose: () => void;
  onLogVisit: (villageId: string) => void;
}

function isFarmerLgUser(f: Farmer): boolean {
  return (
    String(f.user_status ?? "").toLowerCase().includes("user farmer") ||
    Number(f.kh26_pkts ?? 0) > 0
  );
}

export function VillageDataModal({
  companyId,
  empId,
  village,
  lang,
  onClose,
  onLogVisit,
}: VillageDataModalProps) {
  const [farmers, setFarmers] = useState<Farmer[]>([]);
  const [retailers, setRetailers] = useState<Retailer[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const vNameKey = normalizeVillageMatchKey(village.village_name);

    const loadOffline = () => {
      const dir = loadCachedDirectory(companyId, empId);
      const localFarmers = (dir?.farmers ?? []).filter(
        (f) =>
          f.village_id === village.id ||
          (vNameKey && normalizeVillageMatchKey(f.village_name) === vNameKey)
      );
      const localRetailers = (dir?.retailers ?? []).filter(
        (r) =>
          r.village_id === village.id ||
          (vNameKey && normalizeVillageMatchKey(r.place) === vNameKey)
      );
      return { localFarmers, localRetailers };
    };

    const timer = window.setTimeout(() => {
      if (!active) return;

      if (typeof navigator !== "undefined" && !navigator.onLine) {
        const { localFarmers, localRetailers } = loadOffline();
        setFarmers(localFarmers);
        setRetailers(localRetailers);
        setLoading(false);
        return;
      }

      Promise.all([
        fetchFarmersForVillage(companyId, village.id, village.village_name, empId),
        fetchRetailersForVillage(companyId, village.id, village.village_name, empId),
      ])
        .then(([fRows, rRows]) => {
          if (active) {
            setFarmers(fRows);
            setRetailers(rRows);
          }
        })
        .catch(() => {
          const { localFarmers, localRetailers } = loadOffline();
          if (active) {
            setFarmers(localFarmers);
            setRetailers(localRetailers);
          }
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 0);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [companyId, empId, village.id, village.village_name]);

  const stats = useMemo(() => {
    let lgUsers = 0;
    let nonLg = 0;
    let totalAgriLand = 0;
    let kh26Total = 0;
    let kh27Total = 0;

    for (const f of farmers) {
      const land = Math.max(0, Number(f.total_acres ?? 0));
      const p26 = Math.max(0, Number(f.kh26_pkts ?? 0));
      const p27 = Math.max(0, Number(f.kh27_planned_pkts ?? 0));
      totalAgriLand += land;
      kh26Total += p26;
      kh27Total += p27;

      if (isFarmerLgUser(f)) {
        lgUsers += 1;
      } else {
        nonLg += 1;
      }
    }

    const total = farmers.length;
    const lgPct = total > 0 ? Math.round((lgUsers / total) * 100) : 0;
    const nonLgPct = total > 0 ? 100 - lgPct : 0;

    return {
      total,
      lgUsers,
      nonLg,
      lgPct,
      nonLgPct,
      totalAgriLand: Number(totalAgriLand.toFixed(1)),
      kh26Total,
      kh27Total,
    };
  }, [farmers]);

  // SVG donut math
  const radius = 38;
  const circumference = 2 * Math.PI * radius;
  const lgStroke = (stats.lgPct / 100) * circumference;

  return (
    <StagedModal
      open
      onClose={onClose}
      ariaLabel={village.village_name}
      variant="bottom-sheet"
      maxWidthClass="max-w-[430px]"
    >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 bg-gradient-to-r from-emerald-900 to-emerald-700 px-4 py-4 text-white">
          <div className="min-w-0">
            <p className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-emerald-200">
              <Sprout className="h-3 w-3" />
              <span>{t(lang, "villageDataTitle")}</span>
            </p>
            <h2 className="mt-0.5 truncate text-lg font-extrabold leading-tight">
              {village.village_name}
            </h2>
            <p className="mt-0.5 flex items-center gap-1.5 text-xs text-emerald-100">
              <MapPin className="h-3 w-3 shrink-0" />
              <span className="truncate">
                {village.district}
                {getVillageTehsil(village)
                  ? ` • ${getVillageTehsil(village)}`
                  : ""}
              </span>
              <span className="shrink-0 rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-bold">
                {stats.total} {t(lang, "farmersCount")}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-xl p-1.5 text-white/80 transition hover:bg-white/15 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-12 text-xs text-slate-500">
              <Loader2 className="mb-2 h-6 w-6 animate-spin text-emerald-700" />
              <span>Loading village analytics...</span>
            </div>
          ) : (
            <>
              {/* SVG Pie / Donut Chart: Users vs Non-Users */}
              <section className="flex items-center gap-4 rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5">
                <div className="relative h-24 w-24 shrink-0">
                  <svg viewBox="0 0 100 100" className="h-24 w-24 -rotate-90">
                    {/* Base ring: Non-LG Prospects */}
                    <circle
                      cx="50"
                      cy="50"
                      r={radius}
                      fill="transparent"
                      stroke={stats.total > 0 ? "#f59e0b" : "#e2e8f0"}
                      strokeWidth="16"
                    />
                    {/* Foreground arc: LG Users */}
                    {stats.lgPct > 0 && (
                      <circle
                        cx="50"
                        cy="50"
                        r={radius}
                        fill="transparent"
                        stroke="#047857"
                        strokeWidth="16"
                        strokeDasharray={`${lgStroke} ${circumference}`}
                      />
                    )}
                  </svg>
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                    <span className="text-base font-extrabold leading-none text-slate-900">
                      {stats.lgPct}%
                    </span>
                    <span className="mt-0.5 text-[9px] font-bold uppercase text-emerald-700">
                      User
                    </span>
                  </div>
                </div>

                <div className="min-w-0 flex-1 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
                      <span className="h-2.5 w-2.5 rounded-full bg-emerald-700" />
                      {t(lang, "lgUsersLabel")}
                    </span>
                    <span className="font-extrabold tabular-nums text-emerald-800">
                      {stats.lgUsers} ({stats.lgPct}%)
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
                      <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
                      {t(lang, "nonLgProspectsLabel")}
                    </span>
                    <span className="font-extrabold tabular-nums text-amber-700">
                      {stats.nonLg} ({stats.nonLgPct}%)
                    </span>
                  </div>
                </div>
              </section>

              {/* Village Crop Potentials (Corn, Bajra & Custom), Coordinates, Last Visit */}
              {(() => {
                const pot = getVillagePotentialSummary(village);
                const latestVisit = farmers
                  .map((f) => f.last_visited_at)
                  .filter((d): d is string => Boolean(d))
                  .sort((a, b) => b.localeCompare(a))[0];
                const hasCoords =
                  typeof village.lat === "number" &&
                  typeof village.lng === "number";
                return (
                  <section className="space-y-2">
                    <div className="grid grid-cols-2 gap-2">
                      <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-center">
                        <p className="truncate text-[10px] font-bold text-emerald-800">
                          {lang === "hi" ? "मक्का क्षमता" : "Corn Potential"}
                        </p>
                        <p className="mt-0.5 text-sm font-extrabold tabular-nums text-emerald-950">
                          {pot.cornKg.toLocaleString("en-IN")}{" "}
                          <span className="text-[10px] font-semibold">kg</span>
                        </p>
                      </div>
                      <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-center">
                        <p className="truncate text-[10px] font-bold text-amber-800">
                          {lang === "hi" ? "बाजरा क्षमता" : "Bajra Potential"}
                        </p>
                        <p className="mt-0.5 text-sm font-extrabold tabular-nums text-amber-950">
                          {pot.bajraKg.toLocaleString("en-IN")}{" "}
                          <span className="text-[10px] font-semibold">kg</span>
                        </p>
                      </div>
                    </div>

                    {pot.custom.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {pot.custom.map((c) => (
                          <span
                            key={c.key}
                            className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-bold text-slate-700"
                          >
                            {c.label}: {c.kg.toLocaleString("en-IN")} kg
                          </span>
                        ))}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-700">
                      <span className="font-mono">
                        GPS:{" "}
                        {hasCoords
                          ? `${Number(village.lat).toFixed(4)}, ${Number(village.lng).toFixed(4)}`
                          : "—"}
                      </span>
                      <span>
                        {lang === "hi" ? "आख़िरी विज़िट:" : "Last Visit:"}{" "}
                        <strong>
                          {latestVisit ? formatDate(latestVisit) : "—"}
                        </strong>
                      </span>
                    </div>
                  </section>
                );
              })()}

              {/* Key Village Metrics */}
              <section className="grid grid-cols-2 gap-2">
                <div className="rounded-xl border border-slate-200 bg-white p-2.5 text-center">
                  <p className="truncate text-[10px] font-semibold text-slate-500">
                    {t(lang, "totalAgriLand")}
                  </p>
                  <p className="mt-0.5 text-base font-extrabold text-slate-900">
                    {stats.totalAgriLand}
                    <span className="ml-0.5 text-[10px] font-semibold text-slate-400">
                      ac
                    </span>
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-2.5 text-center">
                  <p className="truncate text-[10px] font-semibold text-slate-500">
                    {t(lang, "kh26Sown")}
                  </p>
                  <p className="mt-0.5 text-base font-extrabold text-slate-900">
                    {stats.kh26Total}
                  </p>
                </div>
              </section>

              {/* Farmer List */}
              <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
                <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-3.5 py-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700">
                    <Users className="h-3.5 w-3.5 text-emerald-700" />
                    {t(lang, "farmersInVillage")}
                  </span>
                  <span className="text-[11px] font-bold text-slate-500">
                    {farmers.length}
                  </span>
                </div>

                {farmers.length === 0 ? (
                  <p className="p-5 text-center text-xs text-slate-500">
                    {t(lang, "noFarmersInVillage")}
                  </p>
                ) : (
                  <ul className="divide-y divide-slate-100">
                    {farmers.map((f) => {
                      const lg = isFarmerLgUser(f);
                      const count = Number(f.survey_count ?? 0);
                      return (
                        <li
                          key={f.id}
                          className="flex items-center justify-between gap-2 px-3.5 py-2.5"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <p className="truncate text-sm font-bold text-slate-900">
                                {f.name}
                              </p>
                              <span
                                className={`shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-bold ${
                                  lg
                                    ? "bg-emerald-100 text-emerald-800"
                                    : "bg-amber-100 text-amber-800"
                                }`}
                              >
                                {lg ? "User" : "Non-User"}
                              </span>
                              <span className="shrink-0 rounded-full bg-indigo-50 px-1.5 py-0.5 text-[9px] font-bold text-indigo-800 ring-1 ring-indigo-200/70">
                                {count}{" "}
                                {count === 1
                                  ? t(lang, "surveySingularPill")
                                  : t(lang, "surveysPill")}
                              </span>
                            </div>
                            <p className="font-mono text-[11px] text-slate-500">
                              {f.mobile}
                            </p>
                          </div>

                          <div className="shrink-0 text-right text-[11px]">
                            <p className="font-bold text-slate-800">
                              {f.total_acres ?? 0} ac
                            </p>
                            <p className="text-slate-500">
                              K26: <strong>{f.kh26_pkts ?? 0}</strong>
                            </p>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
              {/* Retailer List */}
              <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
                <div className="flex items-center justify-between border-b border-slate-100 bg-sky-50/70 px-3.5 py-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-sky-950">
                    <Store className="h-3.5 w-3.5 text-sky-700" />
                    {t(lang, "retailersInVillage")}
                  </span>
                  <span className="text-[11px] font-bold text-sky-800">
                    {retailers.length}
                  </span>
                </div>

                {retailers.length === 0 ? (
                  <p className="p-4 text-center text-xs text-slate-500">
                    {t(lang, "noRetailersInVillage")}
                  </p>
                ) : (
                  <ul className="divide-y divide-slate-100">
                    {retailers.map((r) => {
                      const count = Number(r.survey_count ?? 0);
                      return (
                        <li
                          key={r.id}
                          className="flex items-center justify-between gap-2 px-3.5 py-2.5"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <p className="truncate text-sm font-bold text-slate-900">
                                {r.firm_name}
                              </p>
                              <span className="shrink-0 rounded-full bg-indigo-50 px-1.5 py-0.5 text-[9px] font-bold text-indigo-800 ring-1 ring-indigo-200/70">
                                {count}{" "}
                                {count === 1
                                  ? t(lang, "surveySingularPill")
                                  : t(lang, "surveysPill")}
                              </span>
                            </div>
                            <p className="font-mono text-[11px] text-slate-500">
                              {r.mobile}
                              {r.place ? ` • ${r.place}` : ""}
                            </p>
                          </div>

                          <div className="shrink-0 text-right text-[11px]">
                            {Number(r.counter_potential_kg ?? 0) > 0 && (
                              <p className="font-bold text-emerald-800">
                                {Number(r.counter_potential_kg).toLocaleString(
                                  "en-IN"
                                )}{" "}
                                kg
                              </p>
                            )}
                            {r.kh27_sales_plan && (
                              <p className="text-[10px] font-semibold text-slate-500">
                                {r.kh27_sales_plan}
                              </p>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            </>
          )}
        </div>

        {/* Sticky Bottom CTA */}
        <div className="border-t border-slate-200 bg-white p-3.5">
          <button
            type="button"
            onClick={() => onLogVisit(village.id)}
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-1.5 rounded-2xl bg-gradient-to-r from-emerald-800 to-emerald-600 px-4 py-2.5 text-sm font-extrabold text-white shadow-md transition hover:from-emerald-900 hover:to-emerald-700 active:scale-[0.99]"
          >
            <Plus className="h-4 w-4" strokeWidth={2.8} />
            <span>{t(lang, "logVisitInVillageBtn")}</span>
          </button>
        </div>
    </StagedModal>
  );
}
