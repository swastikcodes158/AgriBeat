"use client";

import { useState } from "react";
import { AlertCircle, Plus, Sprout, Sun, Users, X } from "lucide-react";
import {
  GROUP_MEETING_HYBRIDS,
  POSA_MEETING_TYPES,
  PRESA_MEETING_TYPES,
  type GroupCampaign,
} from "@/lib/fieldConstants";
import { t, type Lang } from "@/lib/i18n";
import {
  sanitizeDigits10,
  validateFieldMobile,
} from "@/lib/mobileValidation";

interface GroupMeetingCardProps {
  campaign: GroupCampaign;
  meetingType: string;
  hybridDemonstrated: string;
  hostFarmerName: string;
  hostFarmerMobile: string;
  farmerMobiles: string[];
  lang: Lang;
  onChangeCampaign: (campaign: GroupCampaign) => void;
  onChangeMeetingType: (value: string) => void;
  onChangeHybrid: (value: string) => void;
  onChangeHostName: (value: string) => void;
  onChangeHostMobile: (value: string) => void;
  onChangeMobiles: (mobiles: string[]) => void;
}

export function GroupMeetingCard({
  campaign,
  meetingType,
  hybridDemonstrated,
  hostFarmerName,
  hostFarmerMobile,
  farmerMobiles,
  lang,
  onChangeCampaign,
  onChangeMeetingType,
  onChangeHybrid,
  onChangeHostName,
  onChangeHostMobile,
  onChangeMobiles,
}: GroupMeetingCardProps) {
  const [draftMobile, setDraftMobile] = useState("");
  const [mobileError, setMobileError] = useState<string | null>(null);

  const subTypes =
    campaign === "PRESA" ? PRESA_MEETING_TYPES : POSA_MEETING_TYPES;

  function handleAddMobile() {
    setMobileError(null);
    const check = validateFieldMobile(draftMobile);
    if (!check.valid) {
      setMobileError(t(lang, check.errorKey));
      return;
    }
    if (farmerMobiles.includes(check.normalized)) {
      setMobileError(t(lang, "duplicateInListErr"));
      return;
    }
    onChangeMobiles([...farmerMobiles, check.normalized]);
    setDraftMobile("");
  }

  function handleRemoveMobile(num: string) {
    onChangeMobiles(farmerMobiles.filter((m) => m !== num));
  }

  return (
    <div className="space-y-4">
      {/* PRESA vs POSA Segmented Toggle with Tap Pill Glide */}
      <div>
        <span className="mb-2 block text-xs font-bold uppercase tracking-wide text-slate-700">
          {t(lang, "groupCampaignLabel")} *
        </span>
        <div className="relative grid grid-cols-2 rounded-xl bg-slate-100 p-1">
          {/* Gliding active background pill */}
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute inset-y-1 left-1 w-[calc(50%-4px)] rounded-lg shadow-xs transition-all duration-[250ms] ease-out will-change-transform ${
              campaign === "PRESA" ? "bg-emerald-700" : "bg-amber-500"
            }`}
            style={{
              transform: `translate3d(${campaign === "PRESA" ? "0%" : "100%"}, 0, 0)`,
            }}
          />
          <button
            type="button"
            onClick={() => onChangeCampaign("PRESA")}
            className={`relative z-10 inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-extrabold transition-colors duration-200 ${
              campaign === "PRESA"
                ? "text-white"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Sprout className="h-4 w-4 shrink-0" />
            <span className="truncate">{t(lang, "presaLabel")}</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeCampaign("POSA")}
            className={`relative z-10 inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-extrabold transition-colors duration-200 ${
              campaign === "POSA"
                ? "text-emerald-950"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Sun className="h-4 w-4 shrink-0" />
            <span className="truncate">{t(lang, "posaLabel")}</span>
          </button>
        </div>
      </div>

      {/* Meeting Sub-Type */}
      <div>
        <span className="mb-2 block text-xs font-bold uppercase tracking-wide text-slate-700">
          {t(lang, "meetingTypeLabel")} *
        </span>
        <div className="grid grid-cols-1 gap-2">
          {subTypes.map((opt) => {
            const selected = meetingType === opt;
            return (
              <button
                key={opt}
                type="button"
                onClick={() => onChangeMeetingType(opt)}
                className={`min-h-[44px] rounded-xl border px-3 py-2 text-left text-xs font-bold transition active:scale-[0.98] ${
                  selected
                    ? campaign === "PRESA"
                      ? "border-emerald-700 bg-emerald-700 text-white shadow-xs"
                      : "border-amber-600 bg-amber-500 text-emerald-950 shadow-xs"
                    : "border-slate-300 bg-white text-slate-800 hover:border-emerald-400"
                }`}
              >
                {opt}
              </button>
            );
          })}
        </div>
      </div>

      {/* POSA-specific Host Farmer Name & Mobile */}
      {campaign === "POSA" && (
        <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50/70 p-3">
          <div>
            <label
              htmlFor="posa-host-name"
              className="mb-1 block text-xs font-bold text-amber-950"
            >
              {t(lang, "hostFarmerName")} *
            </label>
            <input
              id="posa-host-name"
              type="text"
              value={hostFarmerName}
              onChange={(e) => onChangeHostName(e.target.value)}
              placeholder={t(lang, "hostFarmerNamePlaceholder")}
              className="min-h-[44px] w-full rounded-xl border border-amber-300 bg-white px-3 text-sm font-medium text-slate-900 outline-none focus:border-amber-600 focus:ring-2 focus:ring-amber-500/20"
            />
          </div>
          <div>
            <label
              htmlFor="posa-host-mobile"
              className="mb-1 block text-xs font-bold text-amber-950"
            >
              {t(lang, "hostFarmerMobile")} *
            </label>
            <div className="flex overflow-hidden rounded-xl border border-amber-300 bg-white focus-within:border-amber-600 focus-within:ring-2 focus-within:ring-amber-500/20">
              <span className="inline-flex shrink-0 items-center border-r border-amber-200 bg-amber-50 px-2.5 text-sm font-semibold text-amber-900">
                +91
              </span>
              <input
                id="posa-host-mobile"
                type="tel"
                inputMode="numeric"
                maxLength={10}
                value={hostFarmerMobile}
                onChange={(e) =>
                  onChangeHostMobile(sanitizeDigits10(e.target.value))
                }
                placeholder={t(lang, "mobilePlaceholder")}
                className="min-h-[44px] w-full px-3 font-mono text-base font-semibold tracking-wider text-slate-900 placeholder:font-sans placeholder:text-xs placeholder:font-normal placeholder:tracking-normal placeholder:text-slate-400 outline-none"
              />
            </div>
          </div>
        </div>
      )}

      {/* Hybrid Demonstrated */}
      <div>
        <span className="mb-2 block text-xs font-bold uppercase tracking-wide text-slate-700">
          {t(lang, "hybridDemonstratedLabel")} *
        </span>
        <div className="grid grid-cols-2 gap-2">
          {GROUP_MEETING_HYBRIDS.map((hybrid) => {
            const selected = hybridDemonstrated === hybrid;
            return (
              <button
                key={hybrid}
                type="button"
                onClick={() => onChangeHybrid(hybrid)}
                className={`min-h-[42px] rounded-xl border px-3 py-2 text-center text-xs font-extrabold tracking-wide transition active:scale-[0.98] ${
                  selected
                    ? "border-amber-500 bg-amber-400 text-emerald-950 shadow-xs"
                    : "border-slate-300 bg-white text-slate-800 hover:border-emerald-400"
                }`}
              >
                {hybrid}
              </button>
            );
          })}
        </div>
      </div>

      {/* Quick-add multiple farmer mobile numbers */}
      <div className="space-y-2 border-t border-slate-100 pt-3">
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor="group-mobile-input"
            className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-700"
          >
            <Users className="h-3.5 w-3.5 text-emerald-700" />
            <span>{t(lang, "groupMobilesLabel")} *</span>
          </label>
          <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
            {farmerMobiles.length} {t(lang, "farmersAddedBadge")}
          </span>
        </div>

        <div className="flex gap-2">
          <div className="flex min-w-0 flex-1 overflow-hidden rounded-xl border border-slate-300 bg-white transition focus-within:border-emerald-600 focus-within:ring-2 focus-within:ring-emerald-600/20">
            <span className="inline-flex shrink-0 items-center border-r border-slate-200 bg-slate-50 px-2.5 text-sm font-semibold text-slate-600">
              +91
            </span>
            <input
              id="group-mobile-input"
              type="tel"
              inputMode="numeric"
              maxLength={10}
              value={draftMobile}
              onChange={(e) => {
                setDraftMobile(sanitizeDigits10(e.target.value));
                setMobileError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleAddMobile();
                }
              }}
              placeholder={t(lang, "mobilePlaceholder")}
              className="min-h-[46px] w-full min-w-0 px-3 font-mono text-base font-semibold tracking-wider text-slate-900 placeholder:font-sans placeholder:text-xs placeholder:font-normal placeholder:tracking-normal placeholder:text-slate-400 outline-none"
            />
          </div>

          <button
            type="button"
            onClick={handleAddMobile}
            className="inline-flex min-h-[46px] shrink-0 items-center justify-center gap-1 rounded-xl bg-emerald-700 px-4 text-sm font-bold text-white shadow-xs transition hover:bg-emerald-800 active:scale-[0.98]"
          >
            <Plus className="h-4 w-4" />
            <span>{t(lang, "addMobileBtn")}</span>
          </button>
        </div>

        {mobileError ? (
          <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-600" />
            <span>{mobileError}</span>
          </div>
        ) : (
          <p className="text-[11px] text-slate-500">
            {t(lang, "groupMobilesHint")}
          </p>
        )}

        {farmerMobiles.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {farmerMobiles.map((num, idx) => (
              <span
                key={num}
                className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 py-1 pl-2.5 pr-1.5 font-mono text-xs font-bold text-emerald-900"
              >
                <span className="font-sans text-[10px] font-semibold text-emerald-600">
                  #{idx + 1}
                </span>
                <span>{num}</span>
                <button
                  type="button"
                  onClick={() => handleRemoveMobile(num)}
                  aria-label={`Remove ${num}`}
                  className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-white text-slate-500 transition hover:bg-red-100 hover:text-red-700"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
