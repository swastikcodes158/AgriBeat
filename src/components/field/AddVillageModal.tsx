"use client";

import { useMemo, useState, type FormEvent } from "react";
import {
  AlertCircle,
  Loader2,
  LocateFixed,
  MapPinPlus,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { MPSR_DISTRICTS } from "@/lib/adminConstants";
import { fetchWithTimeout } from "@/lib/fetchWithTimeout";
import { captureAndVerifyGps } from "@/lib/geo";
import { t, type Lang } from "@/lib/i18n";
import {
  blockNegativeKeyDown,
  clampNonNegativeString,
} from "@/lib/numberInput";
import { slugifyPotentialKey } from "@/lib/villagePotentials";
import { StagedModal } from "@/components/ui/StagedModal";
import type { CustomPotentialEntry, VillageBeat } from "@/types/database";

const CUSTOM_DISTRICT_SENTINEL = "__CUSTOM__";

interface AddVillageModalProps {
  companyId: string;
  empId: string;
  existingVillages: VillageBeat[];
  scope?: "farmer" | "retailer";
  lang: Lang;
  onClose: () => void;
  onAdded: (
    village: VillageBeat,
    potentials: {
      rabiPotentialKg: number;
      kharifPotentialKg: number;
      scope: "farmer" | "retailer";
    }
  ) => void;
}

interface CustomDraftRow {
  id: string;
  label: string;
  kg: string;
}

export function AddVillageModal({
  existingVillages,
  scope = "farmer",
  lang,
  onClose,
  onAdded,
}: AddVillageModalProps) {
  const isHi = lang === "hi";
  const isRetailerScope = scope === "retailer";

  const districtOptions = useMemo(() => {
    const set = new Set<string>(MPSR_DISTRICTS);
    for (const v of existingVillages) {
      const d = v.district?.trim();
      if (d) set.add(d);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [existingVillages]);

  const [selectedDistrict, setSelectedDistrict] = useState<string>(
    districtOptions[0] ?? CUSTOM_DISTRICT_SENTINEL
  );
  const [customDistrict, setCustomDistrict] = useState("");
  const [tehsil, setTehsil] = useState("");
  const [villageName, setVillageName] = useState("");
  const [cornPotential, setCornPotential] = useState("");
  const [bajraPotential, setBajraPotential] = useState("");
  const [othersPotential, setOthersPotential] = useState("");
  const [customRows, setCustomRows] = useState<CustomDraftRow[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function handleAddCustomField() {
    setCustomRows((prev) => [
      ...prev,
      { id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, label: "", kg: "" },
    ]);
  }

  function handleUpdateCustomRow(id: string, patch: Partial<CustomDraftRow>) {
    setCustomRows((prev) =>
      prev.map((row) => (row.id === id ? { ...row, ...patch } : row))
    );
  }

  function handleRemoveCustomRow(id: string) {
    setCustomRows((prev) => prev.filter((row) => row.id !== id));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    const finalDistrict =
      selectedDistrict === CUSTOM_DISTRICT_SENTINEL
        ? customDistrict.trim()
        : selectedDistrict.trim();
    const finalTehsil = tehsil.trim();
    const finalVillage = villageName.trim();
    const parsedCorn = Number(cornPotential);
    const parsedBajra = Number(bajraPotential);
    const parsedOthers = Number(othersPotential);

    if (finalDistrict.length < 2) {
      setError(
        isHi
          ? "कृपया जिला चुनें या नया जिला नाम लिखें।"
          : "Please select a district or enter a new district name."
      );
      return;
    }
    if (finalTehsil.length < 2) {
      setError(
        isHi
          ? "कृपया तहसील का सही नाम लिखें।"
          : "Please enter a valid tehsil name."
      );
      return;
    }
    if (finalVillage.length < 2) {
      setError(
        isHi
          ? "कृपया गाँव का सही नाम लिखें।"
          : "Please enter a valid village name."
      );
      return;
    }
    if (
      cornPotential.trim() === "" ||
      Number.isNaN(parsedCorn) ||
      parsedCorn < 0 ||
      bajraPotential.trim() === "" ||
      Number.isNaN(parsedBajra) ||
      parsedBajra < 0 ||
      othersPotential.trim() === "" ||
      Number.isNaN(parsedOthers) ||
      parsedOthers < 0
    ) {
      setError(
        isHi
          ? "कृपया मक्का, बाजरा और अन्य क्षमता (किलो में, 0 या अधिक) दर्ज करें।"
          : "Please enter valid Corn, Bajra, and Others Potential values (in kg, 0 or more)."
      );
      return;
    }

    const customPotentials: CustomPotentialEntry[] = [];
    for (const row of customRows) {
      const label = row.label.trim();
      if (!label) continue;
      const kgVal = Number(row.kg);
      if (row.kg.trim() === "" || Number.isNaN(kgVal) || kgVal < 0) {
        setError(
          isHi
            ? `"${label}" के लिए सही किलो मान दर्ज करें।`
            : `Please enter a valid kg value for "${label}".`
        );
        return;
      }
      customPotentials.push({
        key: slugifyPotentialKey(label),
        label,
        kg: Math.round(kgVal * 100) / 100,
      });
    }

    setSaving(true);
    try {
      const gps = await captureAndVerifyGps(null, null);
      const res = await fetchWithTimeout("/api/villages", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          district: finalDistrict,
          tehsil: finalTehsil,
          village_name: finalVillage,
          corn_potential_kg: parsedCorn,
          bajra_potential_kg: parsedBajra,
          others_potential_kg: parsedOthers,
          custom_potentials: customPotentials,
          lat: gps.lat,
          lng: gps.lng,
          scope,
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        village?: VillageBeat;
        error?: string;
      } | null;
      if (!res.ok || !data?.village) {
        throw new Error(data?.error || "Failed to save new village.");
      }

      onAdded(data.village, {
        rabiPotentialKg: 0,
        kharifPotentialKg: 0,
        scope,
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : isHi
            ? "नया गाँव सेव करने में त्रुटि।"
            : "Failed to save new village."
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <StagedModal
      open
      onClose={onClose}
      ariaLabel={t(lang, "addVillageTitle")}
      variant="bottom-sheet"
      maxWidthClass="max-w-[430px]"
    >
      <div className="flex items-center justify-between gap-2 bg-gradient-to-r from-emerald-900 to-emerald-700 px-4 py-3.5 text-white">
        <div className="flex items-center gap-2">
          <MapPinPlus className="h-5 w-5 text-emerald-200" />
          <div>
            <h2 className="text-base font-bold leading-tight">
              {isRetailerScope
                ? t(lang, "retailerVillageTitle")
                : t(lang, "addVillageTitle")}
            </h2>
            {isRetailerScope && (
              <p className="text-[10px] font-medium text-emerald-100/90">
                {t(lang, "retailerVillageScopeHint")}
              </p>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="rounded-lg p-1 text-white/80 hover:bg-white/15 hover:text-white"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="max-h-[80vh] space-y-3.5 overflow-y-auto p-4"
      >
        <div>
          <label
            htmlFor="add-village-district"
            className="mb-1 block text-xs font-bold text-slate-700"
          >
            {t(lang, "districtLabel")} *
          </label>
          <select
            id="add-village-district"
            value={selectedDistrict}
            onChange={(e) => {
              setSelectedDistrict(e.target.value);
              setError(null);
            }}
            className="min-h-[46px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
          >
            {districtOptions.map((dist) => (
              <option key={dist} value={dist}>
                {dist}
              </option>
            ))}
            <option value={CUSTOM_DISTRICT_SENTINEL}>
              {t(lang, "customDistrictOption")}
            </option>
          </select>
        </div>

        {selectedDistrict === CUSTOM_DISTRICT_SENTINEL && (
          <div>
            <label
              htmlFor="add-village-custom-dist"
              className="mb-1 block text-xs font-bold text-slate-700"
            >
              {t(lang, "customDistrictPlaceholder")} *
            </label>
            <input
              id="add-village-custom-dist"
              type="text"
              value={customDistrict}
              onChange={(e) => {
                setCustomDistrict(e.target.value);
                setError(null);
              }}
              placeholder={t(lang, "customDistrictPlaceholder")}
              className="min-h-[46px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
            />
          </div>
        )}

        <div>
          <label
            htmlFor="add-village-tehsil"
            className="mb-1 block text-xs font-bold text-slate-700"
          >
            {t(lang, "tehsilLabel")} *
          </label>
          <input
            id="add-village-tehsil"
            type="text"
            value={tehsil}
            onChange={(e) => {
              setTehsil(e.target.value);
              setError(null);
            }}
            placeholder={t(lang, "tehsilPlaceholder")}
            required
            className="min-h-[46px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
          />
        </div>

        <div>
          <label
            htmlFor="add-village-name"
            className="mb-1 block text-xs font-bold text-slate-700"
          >
            {t(lang, "villageNameLabel")} *
          </label>
          <input
            id="add-village-name"
            type="text"
            value={villageName}
            onChange={(e) => {
              setVillageName(e.target.value);
              setError(null);
            }}
            placeholder={t(lang, "villageNamePlaceholder")}
            required
            className="min-h-[46px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
          />
        </div>

        {/* Corn, Bajra & Others Potential (kg) */}
        <div className="space-y-2.5 rounded-2xl border border-emerald-200/80 bg-emerald-50/40 p-3">
          <p className="text-[11px] font-extrabold uppercase tracking-wide text-emerald-900">
            {isHi ? "फसल क्षमता (किलो में)" : "Crop Potential (in kg)"}
          </p>

          <div>
            <label
              htmlFor="add-village-corn"
              className="mb-1 block text-xs font-bold text-slate-700"
            >
              {isHi ? "मक्का क्षमता (किलो) *" : "Corn Potential (kg) *"}
            </label>
            <input
              id="add-village-corn"
              type="number"
              inputMode="decimal"
              min={0}
              step="any"
              value={cornPotential}
              onKeyDown={blockNegativeKeyDown}
              onChange={(e) =>
                setCornPotential(clampNonNegativeString(e.target.value))
              }
              onBlur={() =>
                setCornPotential(clampNonNegativeString(cornPotential))
              }
              placeholder="e.g. 2500"
              required
              className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
            />
          </div>

          <div>
            <label
              htmlFor="add-village-bajra"
              className="mb-1 block text-xs font-bold text-slate-700"
            >
              {isHi ? "बाजरा क्षमता (किलो) *" : "Bajra Potential (kg) *"}
            </label>
            <input
              id="add-village-bajra"
              type="number"
              inputMode="decimal"
              min={0}
              step="any"
              value={bajraPotential}
              onKeyDown={blockNegativeKeyDown}
              onChange={(e) =>
                setBajraPotential(clampNonNegativeString(e.target.value))
              }
              onBlur={() =>
                setBajraPotential(clampNonNegativeString(bajraPotential))
              }
              placeholder="e.g. 800"
              required
              className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
            />
          </div>

          <div>
            <label
              htmlFor="add-village-others"
              className="mb-1 block text-xs font-bold text-slate-700"
            >
              {isHi ? "अन्य क्षमता (किलो) *" : "Others Potential (kg) *"}
            </label>
            <input
              id="add-village-others"
              type="number"
              inputMode="decimal"
              min={0}
              step="any"
              value={othersPotential}
              onKeyDown={blockNegativeKeyDown}
              onChange={(e) =>
                setOthersPotential(clampNonNegativeString(e.target.value))
              }
              onBlur={() =>
                setOthersPotential(clampNonNegativeString(othersPotential))
              }
              placeholder="e.g. 500"
              required
              className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
            />
          </div>

          {/* Custom Potential Fields Repeater */}
          <div className="space-y-2 border-t border-emerald-200/70 pt-2.5">
            {customRows.map((row) => (
              <div key={row.id} className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={row.label}
                  onChange={(e) =>
                    handleUpdateCustomRow(row.id, { label: e.target.value })
                  }
                  placeholder={isHi ? "फसल नाम (उदा. सोयाबीन)" : "Label (e.g. Soybean)"}
                  className="min-h-[40px] min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-900 outline-none focus:border-emerald-600"
                />
                <input
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step="any"
                  value={row.kg}
                  onKeyDown={blockNegativeKeyDown}
                  onChange={(e) =>
                    handleUpdateCustomRow(row.id, {
                      kg: clampNonNegativeString(e.target.value),
                    })
                  }
                  placeholder="kg"
                  className="min-h-[40px] w-24 rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-900 outline-none focus:border-emerald-600"
                />
                <button
                  type="button"
                  onClick={() => handleRemoveCustomRow(row.id)}
                  aria-label="Remove custom potential field"
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}

            <button
              type="button"
              onClick={handleAddCustomField}
              className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-emerald-400 bg-white px-3 text-xs font-bold text-emerald-800 hover:bg-emerald-50"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>
                {isHi
                  ? "कस्टम क्षमता फ़ील्ड जोड़ें"
                  : "Add Custom Potential Field"}
              </span>
            </button>
          </div>
        </div>

        <p className="inline-flex items-center gap-1.5 text-[11px] text-slate-500">
          <LocateFixed className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
          <span>
            {isHi
              ? "उपलब्ध होने पर वर्तमान GPS निर्देशांक सहेजे जाएंगे।"
              : "Current GPS coordinates are saved if permission is available."}
          </span>
        </p>

        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-800">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex gap-2.5 pt-1">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="min-h-[46px] flex-1 rounded-xl border border-slate-300 bg-white px-4 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            {isHi ? "रद्द करें" : "Cancel"}
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-4 text-xs font-bold text-white shadow-sm hover:bg-emerald-800 disabled:opacity-60"
          >
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <MapPinPlus className="h-4 w-4" />
            )}
            <span>
              {saving ? t(lang, "savingVillageBtn") : t(lang, "saveVillageBtn")}
            </span>
          </button>
        </div>
      </form>
    </StagedModal>
  );
}
