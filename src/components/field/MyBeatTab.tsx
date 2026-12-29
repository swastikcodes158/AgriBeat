"use client";

import { useEffect, useMemo, useState } from "react";
import { BarChart3, MapPin, MapPinOff, MapPinPlus, Pencil, Search, Store, Users } from "lucide-react";
import { fetchVillageEntityCounts, getVillageTehsil } from "@/lib/fieldApi";
import { t, type Lang } from "@/lib/i18n";
import { normalizeVillageMatchKey } from "@/lib/rowNormalizers";
import { loadCachedDirectory } from "@/lib/offlineCache";
import { getVillagePotentialSummary } from "@/lib/villagePotentials";
import {
  formatDistrictVillageLabel,
  sortVillagesByDistrictAndName,
} from "@/lib/villageSort";
import { EditVillageModal } from "@/components/EditVillageModal";
import { VillageDataModal } from "@/components/field/VillageDataModal";
import { EmptyState } from "@/components/ui/EmptyState";
import { VillageListSkeleton } from "@/components/ui/Skeleton";
import type { VillageBeat } from "@/types/database";

interface MyBeatTabProps {
  companyId: string;
  empId: string;
  assignedVillages: VillageBeat[];
  loading: boolean;
  lang: Lang;
  onStartSurveyInVillage: (villageId: string) => void;
  onOpenAddVillage?: () => void;
  onVillageUpdated?: (updated: VillageBeat) => void;
}

export function MyBeatTab({
  companyId,
  empId,
  assignedVillages,
  loading,
  lang,
  onStartSurveyInVillage,
  onOpenAddVillage,
  onVillageUpdated,
}: MyBeatTabProps) {
  const [farmerCounts, setFarmerCounts] = useState<Record<string, number>>({});
  const [retailerCounts, setRetailerCounts] = useState<Record<string, number>>({});
  const [countsLoading, setCountsLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedVillage, setSelectedVillage] = useState<VillageBeat | null>(
    null
  );
  const [editingVillage, setEditingVillage] = useState<VillageBeat | null>(
    null
  );

  useEffect(() => {
    let active = true;
    if (assignedVillages.length === 0) return;

    const timer = window.setTimeout(() => {
      if (!active) return;

      const computeOfflineCounts = () => {
        const dir = loadCachedDirectory(companyId, empId);
        const fMap: Record<string, number> = {};
        const rMap: Record<string, number> = {};
        const byName = new Map<string, string>();
        for (const v of assignedVillages) {
          byName.set(normalizeVillageMatchKey(v.village_name), v.id);
        }
        const ids = new Set(assignedVillages.map((v) => v.id));
        for (const f of dir?.farmers ?? []) {
          const vid =
            f.village_id && ids.has(f.village_id)
              ? f.village_id
              : f.village_name
                ? byName.get(normalizeVillageMatchKey(f.village_name))
                : undefined;
          if (vid) fMap[vid] = (fMap[vid] ?? 0) + 1;
        }
        for (const r of dir?.retailers ?? []) {
          const vid =
            r.village_id && ids.has(r.village_id)
              ? r.village_id
              : r.place
                ? byName.get(normalizeVillageMatchKey(r.place))
                : undefined;
          if (vid) rMap[vid] = (rMap[vid] ?? 0) + 1;
        }
        return { fMap, rMap };
      };

      if (typeof navigator !== "undefined" && !navigator.onLine) {
        const { fMap, rMap } = computeOfflineCounts();
        setFarmerCounts(fMap);
        setRetailerCounts(rMap);
        setCountsLoading(false);
        return;
      }

      setCountsLoading(true);
      fetchVillageEntityCounts(companyId, assignedVillages, empId)
        .then(({ farmerCounts: fMap, retailerCounts: rMap }) => {
          if (active) {
            setFarmerCounts(fMap);
            setRetailerCounts(rMap);
          }
        })
        .catch(() => {
          const { fMap, rMap } = computeOfflineCounts();
          if (active) {
            setFarmerCounts(fMap);
            setRetailerCounts(rMap);
          }
        })
        .finally(() => {
          if (active) setCountsLoading(false);
        });
    }, 0);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [companyId, empId, assignedVillages]);

  const sortedAndFiltered = useMemo(() => {
    const sorted = sortVillagesByDistrictAndName(assignedVillages);
    const q = searchQuery.trim().toLowerCase();
    if (!q) return sorted;
    return sorted.filter(
      (v) =>
        formatDistrictVillageLabel(v).toLowerCase().includes(q) ||
        getVillageTehsil(v).toLowerCase().includes(q)
    );
  }, [assignedVillages, searchQuery]);

  const totalFarmers = Object.values(farmerCounts).reduce(
    (sum, n) => sum + n,
    0
  );

  return (
    <div className="space-y-3.5 pb-6">
      {/* Header Summary Card + Search */}
      <section className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              {t(lang, "myBeatTitle")}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {t(lang, "myBeatSubtitle")}
            </p>
          </div>
          {onOpenAddVillage && (
            <button
              type="button"
              onClick={onOpenAddVillage}
              className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-emerald-700 px-2.5 py-2 text-[11px] font-bold text-white shadow-xs transition hover:bg-emerald-800"
            >
              <MapPinPlus className="h-3.5 w-3.5" />
              <span>{t(lang, "addNewVillageBtn")}</span>
            </button>
          )}
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2.5">
          <div className="rounded-xl bg-emerald-50 px-3 py-2.5">
            <p className="text-[11px] font-medium text-emerald-800">
              {t(lang, "totalAssigned")}
            </p>
            <p className="mt-0.5 text-xl font-extrabold text-emerald-950">
              {loading ? "…" : assignedVillages.length}
            </p>
          </div>
          <div className="rounded-xl bg-sky-50 px-3 py-2.5">
            <p className="text-[11px] font-medium text-sky-800">
              {t(lang, "totalFarmersInBeat")}
            </p>
            <p className="mt-0.5 text-xl font-extrabold text-sky-950">
              {loading || countsLoading ? "…" : totalFarmers}
            </p>
          </div>
        </div>

        {/* Search Input */}
        <div className="relative mt-3">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t(lang, "searchVillagePlaceholder")}
            className="min-h-[42px] w-full rounded-xl border border-slate-300 bg-slate-50 py-2 pl-9 pr-3 text-xs font-medium text-slate-900 placeholder:text-slate-400 outline-none transition focus:border-emerald-600 focus:bg-white"
          />
        </div>
      </section>

      {loading ? (
        <VillageListSkeleton count={4} />
      ) : sortedAndFiltered.length === 0 ? (
        <EmptyState
          icon={<MapPin className="h-5 w-5" />}
          title={
            searchQuery.trim()
              ? lang === "hi"
                ? "खोज के अनुसार कोई गाँव नहीं मिला"
                : "No villages match your search"
              : t(lang, "noBeatVillages")
          }
          description={
            searchQuery.trim()
              ? lang === "hi"
                ? "खोज साफ़ करके सभी आवंटित गाँव देखें।"
                : "Clear your search filter to see all assigned villages."
              : lang === "hi"
                ? "नया गाँव जोड़ें या अपने एडमिन से संपर्क करें।"
                : "Add a new village or ask your Admin to assign your beat villages."
          }
          action={
            searchQuery.trim() ? (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-4 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                {lang === "hi" ? "खोज साफ़ करें" : "Clear Search"}
              </button>
            ) : onOpenAddVillage ? (
              <button
                type="button"
                onClick={onOpenAddVillage}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-700 px-4 text-xs font-bold text-white hover:bg-emerald-800"
              >
                <MapPinPlus className="h-4 w-4" />
                <span>{t(lang, "addNewVillageBtn")}</span>
              </button>
            ) : null
          }
        />
      ) : (
        <section className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs">
          <ul className="divide-y divide-slate-100">
            {sortedAndFiltered.map((village) => {
              const count = farmerCounts[village.id] ?? 0;
              const tehsil = getVillageTehsil(village);
              const potential = getVillagePotentialSummary(village);
              const hasCoords =
                typeof village.lat === "number" &&
                typeof village.lng === "number" &&
                (village.lat !== 0 || village.lng !== 0);

              return (
                <li
                  key={village.id}
                  className="flex min-h-[76px] items-center justify-between gap-2.5 px-3.5 py-3"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-slate-900">
                      {formatDistrictVillageLabel(village)}
                    </p>
                    {tehsil && (
                      <p className="truncate text-[11px] text-slate-500">
                        {tehsil}
                      </p>
                    )}
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-bold text-sky-800">
                        <Users className="h-3 w-3" />
                        {countsLoading ? "…" : count} {t(lang, "farmersCount")}
                      </span>
                      {(retailerCounts[village.id] ?? 0) > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-800">
                          <Store className="h-3 w-3" />
                          {retailerCounts[village.id]} {t(lang, "retailersCount")}
                        </span>
                      )}
                      {!potential.isLegacyOnly ? (
                        <>
                          {potential.cornKg > 0 && (
                            <span className="inline-flex items-center rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-800 ring-1 ring-emerald-200/70">
                              {lang === "hi" ? "मक्का" : "Corn"}:{" "}
                              {potential.cornKg.toLocaleString("en-IN")} kg
                            </span>
                          )}
                          {potential.bajraKg > 0 && (
                            <span className="inline-flex items-center rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800 ring-1 ring-amber-200/70">
                              {lang === "hi" ? "बाजरा" : "Bajra"}:{" "}
                              {potential.bajraKg.toLocaleString("en-IN")} kg
                            </span>
                          )}
                          {potential.othersKg > 0 && (
                            <span className="inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                              {lang === "hi" ? "अन्य" : "Others"}:{" "}
                              {potential.othersKg.toLocaleString("en-IN")} kg
                            </span>
                          )}
                        </>
                      ) : (
                        <>
                          <span className="inline-flex items-center rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800 ring-1 ring-amber-200/70">
                            {t(lang, "rabiPotentialShort")}:{" "}
                            {potential.legacyRabiKg.toLocaleString("en-IN")} kg
                          </span>
                          <span className="inline-flex items-center rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-800 ring-1 ring-emerald-200/70">
                            {t(lang, "kharifPotentialShort")}:{" "}
                            {potential.legacyKharifKg.toLocaleString("en-IN")} kg
                          </span>
                        </>
                      )}
                      <span
                        className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          hasCoords
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-slate-100 text-slate-500"
                        }`}
                      >
                        {hasCoords ? (
                          <MapPin className="h-2.5 w-2.5" />
                        ) : (
                          <MapPinOff className="h-2.5 w-2.5" />
                        )}
                        {hasCoords
                          ? t(lang, "gpsReady")
                          : t(lang, "noGpsCoords")}
                      </span>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setEditingVillage(village)}
                      aria-label={lang === "hi" ? "गाँव संपादित करें" : "Edit village"}
                      className="inline-flex min-h-[44px] min-w-[40px] items-center justify-center rounded-xl border border-slate-200 bg-white px-2 text-slate-600 transition hover:bg-emerald-50 hover:text-emerald-800"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedVillage(village)}
                      className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] font-bold text-emerald-800 transition hover:bg-emerald-100 active:scale-95"
                    >
                      <BarChart3 className="h-3.5 w-3.5" />
                      <span>{t(lang, "dataBtn")}</span>
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {selectedVillage && (
        <VillageDataModal
          companyId={companyId}
          empId={empId}
          village={selectedVillage}
          lang={lang}
          onClose={() => setSelectedVillage(null)}
          onLogVisit={(villageId) => {
            setSelectedVillage(null);
            onStartSurveyInVillage(villageId);
          }}
        />
      )}

      {editingVillage && (
        <EditVillageModal
          village={editingVillage}
          lang={lang}
          onClose={() => setEditingVillage(null)}
          onSaved={(updated) => {
            setEditingVillage(null);
            onVillageUpdated?.(updated);
          }}
        />
      )}
    </div>
  );
}
