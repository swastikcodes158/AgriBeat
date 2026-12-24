"use client";

import { useEffect, useMemo, useState } from "react";
import {
  FlaskConical,
  Loader2,
  MapPin,
  Phone,
  Search,
  Sprout,
  Store,
  Users,
  X,
} from "lucide-react";
import {
  fetchActivityDrilldownData,
  type ActivityDrilldownData,
  type DrilldownCategory,
} from "@/lib/fieldApi";
import { t, type Lang } from "@/lib/i18n";
import type { VillageBeat } from "@/types/database";

interface KpiDrilldownModalProps {
  category: DrilldownCategory;
  companyId: string;
  empId: string;
  villages: VillageBeat[];
  isOnline: boolean;
  lang: Lang;
  onClose: () => void;
}

const PAGE_SIZE = 50;

function formatDateShort(iso: string): string {
  if (!iso) return "—";
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function formatNum(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

export function KpiDrilldownModal({
  category,
  companyId,
  empId,
  villages,
  isOnline,
  lang,
  onClose,
}: KpiDrilldownModalProps) {
  const [data, setData] = useState<ActivityDrilldownData | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [presaFilter, setPresaFilter] = useState<"ALL" | "PRESA" | "POSA">("ALL");
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      if (!active) return;
      setLoading(true);
      fetchActivityDrilldownData(companyId, empId, villages, isOnline)
        .then((result) => {
          if (active) setData(result);
        })
        .catch(() => {
          // graceful empty state
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 0);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [companyId, empId, isOnline, villages]);

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  const query = search.trim().toLowerCase();

  const filteredFarmers = useMemo(() => {
    const list = data?.farmers ?? [];
    if (!query) return list;
    return list.filter(
      (f) =>
        f.name.toLowerCase().includes(query) ||
        f.mobile.toLowerCase().includes(query) ||
        f.villageName.toLowerCase().includes(query) ||
        f.district.toLowerCase().includes(query)
    );
  }, [data?.farmers, query]);

  const filteredRetailers = useMemo(() => {
    const list = data?.retailers ?? [];
    if (!query) return list;
    return list.filter(
      (r) =>
        r.firmName.toLowerCase().includes(query) ||
        r.mobile.toLowerCase().includes(query) ||
        r.place.toLowerCase().includes(query) ||
        r.taluka.toLowerCase().includes(query) ||
        r.distributor.toLowerCase().includes(query)
    );
  }, [data?.retailers, query]);

  const filteredDemo = useMemo(() => {
    const list = data?.demo ?? [];
    if (!query) return list;
    return list.filter(
      (d) =>
        d.title.toLowerCase().includes(query) ||
        d.villageName.toLowerCase().includes(query) ||
        d.hybridName.toLowerCase().includes(query) ||
        d.remarks.toLowerCase().includes(query)
    );
  }, [data?.demo, query]);

  const filteredPresaPosa = useMemo(() => {
    const list = data?.presaPosa ?? [];
    return list.filter((p) => {
      if (presaFilter !== "ALL" && p.campaign !== presaFilter) return false;
      if (!query) return true;
      return (
        p.title.toLowerCase().includes(query) ||
        p.mobile.toLowerCase().includes(query) ||
        p.villageName.toLowerCase().includes(query) ||
        p.campaign.toLowerCase().includes(query)
      );
    });
  }, [data?.presaPosa, presaFilter, query]);

  const totalCount =
    category === "farmers"
      ? filteredFarmers.length
      : category === "retailers"
        ? filteredRetailers.length
        : category === "demo"
          ? filteredDemo.length
          : filteredPresaPosa.length;

  const meta =
    category === "farmers"
      ? {
          title: t(lang, "dashFarmerVisits"),
          icon: <Users className="h-4 w-4 text-teal-700" />,
          badgeBg: "bg-teal-100 text-teal-900",
        }
      : category === "retailers"
        ? {
            title: t(lang, "dashRetailerVisits"),
            icon: <Store className="h-4 w-4 text-sky-700" />,
            badgeBg: "bg-sky-100 text-sky-900",
          }
        : category === "demo"
          ? {
              title: t(lang, "dashDemoVisits"),
              icon: <FlaskConical className="h-4 w-4 text-indigo-700" />,
              badgeBg: "bg-indigo-100 text-indigo-900",
            }
          : {
              title: t(lang, "dashPresaPosa"),
              icon: <Sprout className="h-4 w-4 text-amber-700" />,
              badgeBg: "bg-amber-100 text-amber-900",
            };

  const presaCount = useMemo(
    () => (data?.presaPosa ?? []).filter((p) => p.campaign === "PRESA").length,
    [data?.presaPosa]
  );
  const posaCount = useMemo(
    () => (data?.presaPosa ?? []).filter((p) => p.campaign === "POSA").length,
    [data?.presaPosa]
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/55 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={meta.title}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-[430px] flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drag handle for mobile bottom sheet feel */}
        <div className="flex justify-center pt-2 sm:hidden">
          <div className="h-1 w-10 rounded-full bg-slate-200" />
        </div>

        {/* Header */}
        <div className="border-b border-slate-100 bg-gradient-to-r from-emerald-50 to-white px-4 pb-3 pt-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white shadow-2xs ring-1 ring-slate-200/80">
                {meta.icon}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <h2 className="truncate text-sm font-extrabold text-slate-900">
                    {meta.title}
                  </h2>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-extrabold tabular-nums ${meta.badgeBg}`}
                  >
                    {loading && !data ? "…" : totalCount}
                  </span>
                </div>
                {data?.fromCache && (
                  <p className="text-[10px] font-semibold text-amber-700">
                    {t(lang, "cachedScanBadge")}
                  </p>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600 transition hover:bg-slate-200 hover:text-slate-900"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Search Input */}
          <div className="relative mt-2.5">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setVisibleCount(PAGE_SIZE);
              }}
              placeholder={t(lang, "dashSearchDrilldown")}
              className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-8 pr-3 text-xs font-medium text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15"
            />
          </div>

          {/* PRESA / POSA Filter Pills */}
          {category === "presa_posa" && (
            <div className="mt-2.5 flex items-center gap-1.5">
              {(
                [
                  { id: "ALL", label: `${t(lang, "filterAll")} (${data?.presaPosa.length ?? 0})` },
                  { id: "PRESA", label: `PRESA (${presaCount})` },
                  { id: "POSA", label: `POSA (${posaCount})` },
                ] as const
              ).map((pill) => (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => {
                    setPresaFilter(pill.id);
                    setVisibleCount(PAGE_SIZE);
                  }}
                  className={`rounded-full px-3 py-1 text-[11px] font-bold transition ${
                    presaFilter === pill.id
                      ? "bg-emerald-700 text-white shadow-xs"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Body List */}
        <div className="flex-1 overflow-y-auto px-3.5 py-3">
          {loading && !data ? (
            <div className="flex flex-col items-center justify-center gap-2 py-12 text-slate-500">
              <Loader2 className="h-6 w-6 animate-spin text-emerald-700" />
              <p className="text-xs font-semibold">
                {lang === "hi" ? "डेटा लोड हो रहा है..." : "Loading details..."}
              </p>
            </div>
          ) : totalCount === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-12 text-center">
              <p className="text-xs font-semibold text-slate-600">
                {t(lang, "dashNoDrilldownRecords")}
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {/* FARMERS LIST */}
              {category === "farmers" &&
                filteredFarmers.slice(0, visibleCount).map((f) => (
                  <article
                    key={f.id}
                    className="rounded-2xl border border-slate-200/90 bg-white p-3 shadow-2xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-slate-900">
                          {f.name}
                        </p>
                        <p className="mt-0.5 flex items-center gap-1 truncate text-[11px] text-slate-500">
                          <MapPin className="h-3 w-3 shrink-0 text-emerald-600" />
                          <span>
                            {f.villageName}
                            {f.district ? ` • ${f.district}` : ""}
                          </span>
                        </p>
                      </div>

                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          f.isLgUser
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-blue-100 text-blue-800"
                        }`}
                      >
                        {f.isLgUser ? t(lang, "lgUserYes") : t(lang, "newFarmerBadge")}
                      </span>
                    </div>

                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2">
                      <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold">
                        <span className="rounded-lg bg-slate-100 px-2 py-1 text-slate-700">
                          KH26: {f.kh26Pkts}
                        </span>
                        <span className="rounded-lg bg-emerald-50 px-2 py-1 text-emerald-800">
                          KH27: {f.kh27PlannedPkts}
                        </span>
                        <span className="rounded-lg bg-amber-50 px-2 py-1 text-amber-800">
                          {lang === "hi" ? "विज़िट" : "Visits"}: {f.visits}
                        </span>
                      </div>

                      {f.mobile && (
                        <a
                          href={`tel:${f.mobile}`}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1 text-[11px] font-bold text-white transition hover:bg-emerald-800 active:scale-95"
                        >
                          <Phone className="h-3 w-3" />
                          <span className="tabular-nums">{f.mobile}</span>
                        </a>
                      )}
                    </div>
                  </article>
                ))}

              {/* RETAILERS LIST */}
              {category === "retailers" &&
                filteredRetailers.slice(0, visibleCount).map((r) => (
                  <article
                    key={r.id}
                    className="rounded-2xl border border-slate-200/90 bg-white p-3 shadow-2xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-slate-900">
                          {r.firmName}
                        </p>
                        <p className="mt-0.5 truncate text-[11px] text-slate-500">
                          {[r.place, r.taluka, r.distributor]
                            .filter(Boolean)
                            .join(" • ") || "—"}
                        </p>
                      </div>

                      {r.kh27SalesPlan && (
                        <span className="shrink-0 rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-bold text-sky-900">
                          {r.kh27SalesPlan}
                        </span>
                      )}
                    </div>

                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2">
                      <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold">
                        <span className="rounded-lg bg-slate-100 px-2 py-1 text-slate-700">
                          Pot: {formatNum(r.counterPotentialKg)} kg
                        </span>
                        <span className="rounded-lg bg-emerald-50 px-2 py-1 text-emerald-800">
                          KH26: {formatNum(r.kh26SalesKg)} kg
                        </span>
                        <span className="rounded-lg bg-amber-50 px-2 py-1 text-amber-800">
                          {lang === "hi" ? "विज़िट" : "Visits"}: {r.visits}
                        </span>
                      </div>

                      {r.mobile && (
                        <a
                          href={`tel:${r.mobile}`}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1 text-[11px] font-bold text-white transition hover:bg-emerald-800 active:scale-95"
                        >
                          <Phone className="h-3 w-3" />
                          <span className="tabular-nums">{r.mobile}</span>
                        </a>
                      )}
                    </div>
                  </article>
                ))}

              {/* DEMO / HYBRID LIST */}
              {category === "demo" &&
                filteredDemo.slice(0, visibleCount).map((d) => (
                  <article
                    key={d.id}
                    className="rounded-2xl border border-slate-200/90 bg-white p-3 shadow-2xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-slate-900">
                          {d.title}
                        </p>
                        <p className="mt-0.5 flex items-center gap-1 truncate text-[11px] text-slate-500">
                          <MapPin className="h-3 w-3 shrink-0 text-emerald-600" />
                          <span>{d.villageName}</span>
                        </p>
                      </div>
                      <span className="shrink-0 rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-bold text-indigo-900">
                        {d.hybridName}
                      </span>
                    </div>

                    <div className="mt-2 flex items-center justify-between gap-2 border-t border-slate-100 pt-2 text-[11px]">
                      <span className="truncate text-slate-600">
                        {d.remarks || (lang === "hi" ? "कोई टिप्पणी नहीं" : "Logged")}
                      </span>
                      <span className="shrink-0 font-semibold text-slate-500">
                        {formatDateShort(d.activityDate)}
                      </span>
                    </div>
                  </article>
                ))}

              {/* PRESA & POSA LIST */}
              {category === "presa_posa" &&
                filteredPresaPosa.slice(0, visibleCount).map((p) => (
                  <article
                    key={p.id}
                    className="rounded-2xl border border-slate-200/90 bg-white p-3 shadow-2xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`shrink-0 rounded-full px-2 py-0.5 text-[9px] font-extrabold ${
                              p.campaign === "PRESA"
                                ? "bg-amber-100 text-amber-900"
                                : "bg-emerald-100 text-emerald-900"
                            }`}
                          >
                            {p.campaign}
                          </span>
                          <p className="truncate text-sm font-bold text-slate-900">
                            {p.title}
                          </p>
                        </div>
                        <p className="mt-0.5 flex items-center gap-1 truncate text-[11px] text-slate-500">
                          <MapPin className="h-3 w-3 shrink-0 text-emerald-600" />
                          <span>{p.villageName}</span>
                        </p>
                      </div>
                      <span className="shrink-0 text-[10px] font-semibold text-slate-500">
                        {formatDateShort(p.activityDate)}
                      </span>
                    </div>

                    {p.mobile && (
                      <div className="mt-2 flex justify-end border-t border-slate-100 pt-2">
                        <a
                          href={`tel:${p.mobile}`}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1 text-[11px] font-bold text-white transition hover:bg-emerald-800 active:scale-95"
                        >
                          <Phone className="h-3 w-3" />
                          <span className="tabular-nums">{p.mobile}</span>
                        </a>
                      </div>
                    )}
                  </article>
                ))}

              {/* Incremental Show More Pagination */}
              {totalCount > visibleCount && (
                <button
                  type="button"
                  onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
                  className="w-full rounded-xl border border-emerald-200 bg-emerald-50 py-2.5 text-xs font-extrabold text-emerald-800 transition hover:bg-emerald-100 active:scale-[0.99]"
                >
                  {t(lang, "dashLoadMore")} ({totalCount - visibleCount}{" "}
                  {lang === "hi" ? "बाकी" : "remaining"})
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
