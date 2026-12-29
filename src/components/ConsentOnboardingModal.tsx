"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Loader2, ShieldCheck } from "lucide-react";
import { fetchWithTimeout } from "@/lib/fetchWithTimeout";
import { StagedModal } from "@/components/ui/StagedModal";
import type { Lang } from "@/lib/i18n";

const CONSENT_VERSION = "2026.1";

interface ConsentOnboardingModalProps {
  open: boolean;
  lang?: Lang;
  onAccepted: (acceptedAt: string, version: string) => void;
}

export function ConsentOnboardingModal({
  open,
  lang = "en",
  onAccepted,
}: ConsentOnboardingModalProps) {
  const isHi = lang === "hi";
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!checked) {
      setError(
        isHi
          ? "आगे बढ़ने के लिए कृपया सहमति बॉक्स चुनें।"
          : "Please check the consent box to continue."
      );
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await fetchWithTimeout("/api/auth/consent", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accepted: true,
          consent_version: CONSENT_VERSION,
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        consent_accepted_at?: string;
        consent_version?: string;
        error?: string;
      } | null;
      if (!res.ok) {
        throw new Error(data?.error || "Could not save consent.");
      }
      onAccepted(
        data?.consent_accepted_at ?? new Date().toISOString(),
        data?.consent_version ?? CONSENT_VERSION
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not record consent."
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <StagedModal
      open={open}
      onClose={() => {}}
      ariaLabel="Privacy Notice and Consent"
      maxWidthClass="max-w-md"
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="overflow-hidden">
        <div className="bg-gradient-to-r from-emerald-900 to-emerald-700 px-5 py-4 text-white">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/20">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-extrabold">
                {isHi ? "गोपनीयता एवं डेटा सहमति (DPDP)" : "Privacy & Data Consent (DPDP)"}
              </h2>
              <p className="text-[11px] text-emerald-100">
                Version {CONSENT_VERSION}
              </p>
            </div>
          </div>
        </div>

        <div className="space-y-4 p-5 text-xs leading-relaxed text-slate-700">
          <p>
            {isHi
              ? "AgriBeat आपकी विज़िट सत्यापित करने के लिए वन-शॉट GPS, यात्रा लॉग के लिए ओडोमीटर रीडिंग और शिकायतों हेतु फोटो प्रमाण सुरक्षित रूप से संग्रहीत करता है।"
              : "AgriBeat securely collects farmer/retailer contacts, one-shot GPS coordinates during activity submissions, odometer readings, and optional proof photos strictly for field verification, order processing, and QA resolution."}
          </p>

          <p>
            <Link
              href="/privacy"
              target="_blank"
              rel="noopener noreferrer"
              className="font-bold text-emerald-800 underline hover:text-emerald-950"
            >
              {isHi
                ? "पूरा गोपनीयता नोटिस पढ़ें (/privacy) →"
                : "Read the full Privacy Notice (/privacy) →"}
            </Link>
          </p>

          <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3">
            <input
              type="checkbox"
              checked={checked}
              onChange={(e) => {
                setChecked(e.target.checked);
                setError(null);
              }}
              className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
            />
            <span className="font-semibold text-emerald-950">
              {isHi
                ? "मैंने गोपनीयता नोटिस पढ़ लिया है और मैं इन डेटा उपयोग शर्तों से सहमत हूँ।"
                : "I have read the Privacy Notice and consent to the collection and use of my work data as described."}
            </span>
          </label>

          {error && (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={saving || !checked}
            className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 text-sm font-bold text-white transition hover:bg-emerald-800 disabled:opacity-60"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>
              {saving
                ? isHi
                  ? "सहेज रहे हैं..."
                  : "Saving..."
                : isHi
                  ? "सहमति दें और आगे बढ़ें"
                  : "Accept & Continue"}
            </span>
          </button>
        </div>
      </form>
    </StagedModal>
  );
}
