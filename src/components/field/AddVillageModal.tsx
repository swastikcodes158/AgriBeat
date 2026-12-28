"use client";

import { useMemo, useState, type FormEvent } from "react";
import { AlertCircle, Loader2, LocateFixed, MapPinPlus, X } from "lucide-react";
import { MPSR_DISTRICTS } from "@/lib/adminConstants";
import { addFieldVillage } from "@/lib/fieldApi";
import { captureAndVerifyGps } from "@/lib/geo";
import { t, type Lang } from "@/lib/i18n";
import { StagedModal } from "@/components/ui/StagedModal";
import {
  blockNegativeKeyDown,
  clampNonNegativeString,
} from "@/lib/numberInput";
import type { VillageBeat } from "@/types/database";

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
    potentials: { rabiPotentialKg: number; kharifPotentialKg: number; scope: "farmer" | "retailer" }
  ) => void;
}

export function AddVillageModal({
  companyId,
  empId,
  existingVillages,
  scope = "farmer",
  lang,
  onClose,
  onAdded,
}: AddVillageModalProps) {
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
  const [rabiPotential, setRabiPotential] = useState("");
  const [kharifPotential, setKharifPotential] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    const finalDistrict =
      selectedDistrict === CUSTOM_DISTRICT_SENTINEL
        ? customDistrict.trim()
        : selectedDistrict.trim();
    const finalTehsil = tehsil.trim();
    const finalVillage = villageName.trim();
    const parsedRabi = Number(rabiPotential);
    const parsedKharif = Number(kharifPotential);

    if (finalDistrict.length < 2) {
      setError(
        lang === "hi"
          ? "कृपया जिला चुनें या नया जिला नाम लिखें।"
          : "Please select a district or enter a new district name."
      );
      return;
    }
    if (finalTehsil.length < 2) {
      setError(
        lang === "hi"
          ? "कृपया तहसील का सही नाम लिखें।"
          : "Please enter a valid tehsil name."
      );
      return;
    }
    if (finalVillage.length < 2) {
      setError(
        lang === "hi"
          ? "कृपया गाँव का सही नाम लिखें।"
          : "Please enter a valid village name."
      );
      return;
    }
    if (rabiPotential.trim() === "" || Number.isNaN(parsedRabi) || parsedRabi < 0) {
      setError(
        lang === "hi"
          ? isRetailerScope
            ? "कृपया रिटेलर क्षमता (रबी) (किलो में) सही संख्या में दर्ज करें।"
            : "कृपया रबी फसल क्षमता (किलो में) सही संख्या में दर्ज करें।"
          : isRetailerScope
            ? "Please enter a valid Retailer Potential (Rabi) (in KG, 0 or more)."
            : "Please enter a valid Rabi Crop Potential (in KG, 0 or more)."
      );
      return;
    }
    if (
      kharifPotential.trim() === "" ||
      Number.isNaN(parsedKharif) ||
      parsedKharif < 0
    ) {
      setError(
        lang === "hi"
          ? isRetailerScope
            ? "कृपया रिटेलर क्षमता (खरीफ) (किलो में) सही संख्या में दर्ज करें।"
            : "कृपया खरीफ फसल क्षमता (किलो में) सही संख्या में दर्ज करें।"
          : isRetailerScope
            ? "Please enter a valid Retailer Potential (Kharif) (in KG, 0 or more)."
            : "Please enter a valid Kharif Crop Potential (in KG, 0 or more)."
      );
      return;
    }

    setSaving(true);
    try {
      // Capture current GPS coordinates if available (never blocks save if denied)
      const gps = await captureAndVerifyGps(null, null);
      const created = await addFieldVillage({
        companyId,
        empId,
        district: finalDistrict,
        tehsil: finalTehsil,
        villageName: finalVillage,
        rabiCornPotentialKg: parsedRabi,
        kharifCornPotentialKg: parsedKharif,
        lat: gps.lat,
        lng: gps.lng,
        scope,
      });
      onAdded(created, {
        rabiPotentialKg: parsedRabi,
        kharifPotentialKg: parsedKharif,
        scope,
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : lang === "hi"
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

        <form onSubmit={handleSubmit} className="max-h-[80vh] space-y-3.5 overflow-y-auto p-4">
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

          {/* 2. Tehsil / तहसील */}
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

          {/* 3. Village Name / गाँव का नाम */}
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

          {/* 4. Rabi Corn Potential / Retailer Potential (Rabi) (in KG) */}
          <div>
            <label
              htmlFor="add-village-rabi-potential"
              className="mb-1 block text-xs font-bold text-slate-700"
            >
              {isRetailerScope
                ? t(lang, "retailerRabiPotentialLabel")
                : t(lang, "rabiPotentialLabel")}{" "}
              *
            </label>
            <input
              id="add-village-rabi-potential"
              type="number"
              inputMode="decimal"
              min={0}
              step="any"
              value={rabiPotential}
              onKeyDown={blockNegativeKeyDown}
              onChange={(e) => {
                setRabiPotential(clampNonNegativeString(e.target.value));
                setError(null);
              }}
              onBlur={() =>
                setRabiPotential(clampNonNegativeString(rabiPotential))
              }
              placeholder="e.g. 1200"
              required
              className="min-h-[46px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
            />
          </div>

          {/* 5. Kharif Corn Potential / Retailer Potential (Kharif) (in KG) */}
          <div>
            <label
              htmlFor="add-village-kharif-potential"
              className="mb-1 block text-xs font-bold text-slate-700"
            >
              {isRetailerScope
                ? t(lang, "retailerKharifPotentialLabel")
                : t(lang, "kharifPotentialLabel")}{" "}
              *
            </label>
            <input
              id="add-village-kharif-potential"
              type="number"
              inputMode="decimal"
              min={0}
              step="any"
              value={kharifPotential}
              onKeyDown={blockNegativeKeyDown}
              onChange={(e) => {
                setKharifPotential(clampNonNegativeString(e.target.value));
                setError(null);
              }}
              onBlur={() =>
                setKharifPotential(clampNonNegativeString(kharifPotential))
              }
              placeholder="e.g. 2500"
              required
              className="min-h-[46px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
            />
          </div>

          <p className="inline-flex items-center gap-1.5 text-[11px] text-slate-500">
            <LocateFixed className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
            <span>
              {lang === "hi"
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
              {lang === "hi" ? "रद्द करें" : "Cancel"}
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
