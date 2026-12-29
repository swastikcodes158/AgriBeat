"use client";

import { useState, type FormEvent } from "react";
import {
  AlertCircle,
  Loader2,
  LocateFixed,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { fetchWithTimeout } from "@/lib/fetchWithTimeout";
import { captureAndVerifyGps } from "@/lib/geo";
import type { Lang } from "@/lib/i18n";
import {
  blockNegativeKeyDown,
  clampNonNegativeString,
} from "@/lib/numberInput";
import {
  normalizeCustomPotentials,
  slugifyPotentialKey,
} from "@/lib/villagePotentials";
import { StagedModal } from "@/components/ui/StagedModal";
import type { CustomPotentialEntry, VillageBeat } from "@/types/database";

interface CustomDraftRow {
  id: string;
  label: string;
  kg: string;
}

interface EditVillageModalProps {
  village: VillageBeat;
  lang?: Lang;
  onClose: () => void;
  onSaved: (updated: VillageBeat) => void;
}

export function EditVillageModal({
  village,
  lang = "en",
  onClose,
  onSaved,
}: EditVillageModalProps) {
  const isHi = lang === "hi";
  const [district, setDistrict] = useState(village.district ?? "");
  const [tehsil, setTehsil] = useState(
    String(village.tehsil ?? village.taluka ?? "")
  );
  const [villageName, setVillageName] = useState(village.village_name ?? "");
  const [cornPotential, setCornPotential] = useState(
    String(village.corn_potential_kg ?? 0)
  );
  const [bajraPotential, setBajraPotential] = useState(
    String(village.bajra_potential_kg ?? 0)
  );
  const [othersPotential, setOthersPotential] = useState(
    String(village.others_potential_kg ?? 0)
  );
  const [customRows, setCustomRows] = useState<CustomDraftRow[]>(() =>
    normalizeCustomPotentials(village.custom_potentials).map((c, idx) => ({
      id: `${c.key}-${idx}`,
      label: c.label,
      kg: String(c.kg),
    }))
  );
  const [lat, setLat] = useState(
    village.lat !== null && village.lat !== undefined ? String(village.lat) : ""
  );
  const [lng, setLng] = useState(
    village.lng !== null && village.lng !== undefined ? String(village.lng) : ""
  );
  const [capturingGps, setCapturingGps] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function handleAddCustomRow() {
    setCustomRows((prev) => [
      ...prev,
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        label: "",
        kg: "",
      },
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

  async function handleCaptureGps() {
    setCapturingGps(true);
    setError(null);
    try {
      const gps = await captureAndVerifyGps(null, null);
      if (gps.lat === null || gps.lng === null) {
        setError(
          isHi
            ? "GPS लोकेशन प्राप्त नहीं हो सकी। कृपया लोकेशन अनुमति जांचें।"
            : "Could not capture GPS coordinates. Please check location permission."
        );
      } else {
        setLat(String(gps.lat));
        setLng(String(gps.lng));
      }
    } finally {
      setCapturingGps(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (district.trim().length < 2 || villageName.trim().length < 2) {
      setError(
        isHi
          ? "जिला और गाँव का नाम अनिवार्य है।"
          : "District and village name are required."
      );
      return;
    }

    const parsedLat = lat.trim() === "" ? null : Number(lat);
    const parsedLng = lng.trim() === "" ? null : Number(lng);
    if (
      parsedLat !== null &&
      (!Number.isFinite(parsedLat) || parsedLat < -90 || parsedLat > 90)
    ) {
      setError(
        isHi
          ? "अक्षांश (Latitude) -90 से 90 के बीच होना चाहिए।"
          : "Latitude must be between -90 and 90."
      );
      return;
    }
    if (
      parsedLng !== null &&
      (!Number.isFinite(parsedLng) || parsedLng < -180 || parsedLng > 180)
    ) {
      setError(
        isHi
          ? "देशांतर (Longitude) -180 से 180 के बीच होना चाहिए।"
          : "Longitude must be between -180 and 180."
      );
      return;
    }

    const customPotentials: CustomPotentialEntry[] = [];
    for (const row of customRows) {
      const label = row.label.trim();
      if (!label) continue;
      const kgVal = Number(row.kg);
      if (row.kg.trim() === "" || Number.isNaN(kgVal) || kgVal < 0) {
        setError(`Please enter a valid kg value for "${label}".`);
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
      const res = await fetchWithTimeout(`/api/villages/${village.id}`, {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          district: district.trim(),
          tehsil: tehsil.trim(),
          village_name: villageName.trim(),
          corn_potential_kg: Number(cornPotential || 0),
          bajra_potential_kg: Number(bajraPotential || 0),
          others_potential_kg: Number(othersPotential || 0),
          custom_potentials: customPotentials,
          lat: parsedLat,
          lng: parsedLng,
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        village?: VillageBeat;
        error?: string;
      } | null;
      if (!res.ok || !data?.village) {
        throw new Error(data?.error || "Failed to update village.");
      }
      onSaved(data.village);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to update village."
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <StagedModal
      open
      onClose={onClose}
      ariaLabel={isHi ? "गाँव विवरण संपादित करें" : "Edit Village Details"}
      maxWidthClass="max-w-lg"
    >
      <div className="flex items-center justify-between gap-2 bg-gradient-to-r from-emerald-900 to-emerald-700 px-5 py-3.5 text-white">
        <div className="flex items-center gap-2">
          <Pencil className="h-4 w-4 text-emerald-200" />
          <h2 className="text-sm font-extrabold">
            {isHi ? "गाँव विवरण संपादित करें" : "Edit Village Details & GPS"}
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="rounded-lg p-1 text-white/80 hover:bg-white/15"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="max-h-[82vh] space-y-3.5 overflow-y-auto p-5"
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700">
              {isHi ? "जिला *" : "District *"}
            </label>
            <input
              type="text"
              required
              value={district}
              onChange={(e) => setDistrict(e.target.value)}
              className="min-h-[42px] w-full rounded-xl border border-slate-300 px-3 text-xs font-semibold outline-none focus:border-emerald-600"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700">
              {isHi ? "तहसील" : "Tehsil"}
            </label>
            <input
              type="text"
              value={tehsil}
              onChange={(e) => setTehsil(e.target.value)}
              className="min-h-[42px] w-full rounded-xl border border-slate-300 px-3 text-xs font-semibold outline-none focus:border-emerald-600"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700">
              {isHi ? "गाँव *" : "Village Name *"}
            </label>
            <input
              type="text"
              required
              value={villageName}
              onChange={(e) => setVillageName(e.target.value)}
              className="min-h-[42px] w-full rounded-xl border border-slate-300 px-3 text-xs font-semibold outline-none focus:border-emerald-600"
            />
          </div>
        </div>

        {/* Crop Potentials */}
        <div className="space-y-2.5 rounded-2xl border border-emerald-200/80 bg-emerald-50/40 p-3.5">
          <p className="text-[11px] font-extrabold uppercase tracking-wide text-emerald-900">
            {isHi ? "फसल क्षमता (किलो में)" : "Crop Potential (in kg)"}
          </p>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-700">
                {isHi ? "मक्का (kg) *" : "Corn (kg) *"}
              </label>
              <input
                type="number"
                inputMode="decimal"
                min={0}
                step="any"
                required
                value={cornPotential}
                onKeyDown={blockNegativeKeyDown}
                onChange={(e) =>
                  setCornPotential(clampNonNegativeString(e.target.value))
                }
                className="min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold outline-none focus:border-emerald-600"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-700">
                {isHi ? "बाजरा (kg) *" : "Bajra (kg) *"}
              </label>
              <input
                type="number"
                inputMode="decimal"
                min={0}
                step="any"
                required
                value={bajraPotential}
                onKeyDown={blockNegativeKeyDown}
                onChange={(e) =>
                  setBajraPotential(clampNonNegativeString(e.target.value))
                }
                className="min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold outline-none focus:border-emerald-600"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-700">
                {isHi ? "अन्य (kg) *" : "Others (kg) *"}
              </label>
              <input
                type="number"
                inputMode="decimal"
                min={0}
                step="any"
                required
                value={othersPotential}
                onKeyDown={blockNegativeKeyDown}
                onChange={(e) =>
                  setOthersPotential(clampNonNegativeString(e.target.value))
                }
                className="min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold outline-none focus:border-emerald-600"
              />
            </div>
          </div>

          <div className="space-y-2 border-t border-emerald-200/70 pt-2.5">
            {customRows.map((row) => (
              <div key={row.id} className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={row.label}
                  onChange={(e) =>
                    handleUpdateCustomRow(row.id, { label: e.target.value })
                  }
                  placeholder="Label (e.g. Soybean)"
                  className="min-h-[38px] min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-2.5 text-xs outline-none focus:border-emerald-600"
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
                  className="min-h-[38px] w-24 rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-semibold outline-none focus:border-emerald-600"
                />
                <button
                  type="button"
                  onClick={() => handleRemoveCustomRow(row.id)}
                  aria-label="Remove custom potential field"
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
            <button
              type="button"
              onClick={handleAddCustomRow}
              className="inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-emerald-400 bg-white px-3 text-xs font-bold text-emerald-800 hover:bg-emerald-50"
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

        {/* Direct Coordinates Editor + Capture Current GPS */}
        <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] font-extrabold uppercase tracking-wide text-slate-700">
              {isHi ? "GPS निर्देशांक" : "Coordinates (Latitude / Longitude)"}
            </p>
            <button
              type="button"
              onClick={() => void handleCaptureGps()}
              disabled={capturingGps}
              className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
            >
              {capturingGps ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <LocateFixed className="h-3 w-3" />
              )}
              <span>
                {isHi ? "वर्तमान GPS लें" : "Capture Current GPS"}
              </span>
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                Latitude (-90 to 90)
              </label>
              <input
                type="number"
                step="any"
                min={-90}
                max={90}
                value={lat}
                onChange={(e) => setLat(e.target.value)}
                placeholder="e.g. 22.035123"
                className="min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-xs outline-none focus:border-emerald-600"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                Longitude (-180 to 180)
              </label>
              <input
                type="number"
                step="any"
                min={-180}
                max={180}
                value={lng}
                onChange={(e) => setLng(e.target.value)}
                placeholder="e.g. 74.901234"
                className="min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-xs outline-none focus:border-emerald-600"
              />
            </div>
          </div>
        </div>

        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-800">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="min-h-[42px] rounded-xl border border-slate-300 bg-white px-4 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            {isHi ? "रद्द करें" : "Cancel"}
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-5 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
          >
            {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            <span>{isHi ? "परिवर्तन सहेजें" : "Save Changes"}</span>
          </button>
        </div>
      </form>
    </StagedModal>
  );
}
