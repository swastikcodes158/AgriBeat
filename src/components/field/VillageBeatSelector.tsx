"use client";

import { useMemo, useState } from "react";
import { ChevronDown, Globe2, MapPin, Search } from "lucide-react";
import { t, type Lang } from "@/lib/i18n";
import type { VillageBeat } from "@/types/database";

interface VillageBeatSelectorProps {
  villages: VillageBeat[];
  selectedVillageId: string;
  showAllMpsr: boolean;
  loading: boolean;
  lang: Lang;
  autoFilledHint?: boolean;
  onSelectVillage: (villageId: string) => void;
  onToggleAllMpsr: (showAll: boolean) => void;
}

export function sortVillagesAlphabetically(
  villages: VillageBeat[]
): VillageBeat[] {
  return [...villages].sort((a, b) => {
    const nameCmp = (a.village_name ?? "").localeCompare(b.village_name ?? "");
    if (nameCmp !== 0) return nameCmp;
    return (a.district ?? "").localeCompare(b.district ?? "");
  });
}

export function VillageBeatSelector({
  villages,
  selectedVillageId,
  showAllMpsr,
  loading,
  lang,
  autoFilledHint = false,
  onSelectVillage,
  onToggleAllMpsr,
}: VillageBeatSelectorProps) {
  const [searchQuery, setSearchQuery] = useState("");

  const sortedVillages = useMemo(
    () => sortVillagesAlphabetically(villages),
    [villages]
  );

  const filteredVillages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return sortedVillages;
    return sortedVillages.filter(
      (v) =>
        (v.village_name ?? "").toLowerCase().includes(q) ||
        (v.district ?? "").toLowerCase().includes(q) ||
        (v.taluka ?? "").toLowerCase().includes(q)
    );
  }, [searchQuery, sortedVillages]);

  return (
    <section className="space-y-2.5 rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-xs">
      <div className="flex items-center justify-between gap-2">
        <label
          htmlFor="field-village-select"
          className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-700"
        >
          <MapPin className="h-3.5 w-3.5 text-emerald-700" />
          <span>{t(lang, "selectVillage")}</span>
          <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold normal-case text-slate-600">
            {villages.length} {t(lang, "villagesLoaded")}
          </span>
        </label>

        {/* All MPSR Villages toggle */}
        <button
          type="button"
          role="switch"
          aria-checked={showAllMpsr}
          onClick={() => onToggleAllMpsr(!showAllMpsr)}
          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
            showAllMpsr
              ? "border-emerald-700 bg-emerald-700 text-white"
              : "border-slate-200 bg-slate-50 text-slate-700 hover:border-emerald-400"
          }`}
        >
          <Globe2 className="h-3 w-3" />
          <span className="whitespace-nowrap">{t(lang, "allMpsrVillages")}</span>
        </button>
      </div>

      {loading ? (
        <div className="h-11 animate-pulse rounded-xl bg-slate-100" />
      ) : villages.length === 0 ? (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-900">
          {t(lang, "noVillagesAssigned")}
        </p>
      ) : (
        <div className="space-y-2">
          {/* Quick search filter */}
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t(lang, "searchVillagePlaceholder")}
              className="min-h-[38px] w-full rounded-xl border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs font-medium text-slate-800 placeholder:text-slate-400 outline-none transition focus:border-emerald-600 focus:bg-white"
            />
          </div>

          <div className="relative">
            <select
              id="field-village-select"
              value={selectedVillageId}
              onChange={(e) => onSelectVillage(e.target.value)}
              className="min-h-[46px] w-full appearance-none rounded-xl border border-slate-300 bg-white py-2.5 pl-3 pr-9 text-sm font-semibold text-slate-900 outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
            >
              <option value="">{t(lang, "chooseVillage")}</option>
              {filteredVillages.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.village_name} — {v.district}
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          </div>
        </div>
      )}

      {autoFilledHint && selectedVillageId && (
        <p className="text-[11px] font-medium text-emerald-700">
          ✓ {t(lang, "existingVillageAuto")}
        </p>
      )}
    </section>
  );
}
