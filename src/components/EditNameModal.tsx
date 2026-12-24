"use client";

import { useState, type FormEvent } from "react";
import { AlertCircle, CheckCircle2, Loader2, Pencil, User, X } from "lucide-react";
import { saveSession } from "@/lib/auth";
import { saveAuthSnapshot } from "@/lib/offlineCache";
import { validateRealName } from "@/lib/profileName";
import type { Lang } from "@/lib/i18n";
import type { Company, Employee } from "@/types/database";

interface EditNameModalProps {
  employee: Employee;
  company: Company;
  positionLabel?: string;
  lang?: Lang;
  onClose: () => void;
  onSaved: (updatedEmployee: Employee) => void;
}

export function EditNameModal({
  employee,
  company,
  positionLabel,
  lang = "en",
  onClose,
  onSaved,
}: EditNameModalProps) {
  const isHi = lang === "hi";
  const [fullName, setFullName] = useState(employee.name ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const displayRole = positionLabel || employee.designation;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    const validation = validateRealName(fullName);
    if (!validation.ok) {
      setError(isHi ? validation.errorHi : validation.errorEn);
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/auth/profile", {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: validation.cleanName }),
      });

      const payload = (await res.json().catch(() => null)) as {
        employee?: Employee;
        error?: string;
      } | null;

      if (!res.ok || !payload?.employee) {
        throw new Error(
          payload?.error ||
            (isHi ? "नाम अपडेट नहीं हो सका।" : "Failed to update your name.")
        );
      }

      const mergedEmployee: Employee = {
        ...employee,
        ...payload.employee,
        name: payload.employee.name || validation.cleanName,
        profile_name_confirmed: true,
      };

      // Update localStorage session (`agribeat_field_session`) & offline snapshot immediately
      saveSession(mergedEmployee);
      saveAuthSnapshot(mergedEmployee, company);
      onSaved(mergedEmployee);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : isHi
            ? "नाम अपडेट करने में त्रुटि।"
            : "Failed to update name."
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[2px]"
      onClick={() => !saving && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={isHi ? "नाम बदलें" : "Edit My Name"}
        className="w-full max-w-md overflow-hidden rounded-3xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 bg-gradient-to-r from-emerald-900 to-emerald-700 px-5 py-3.5 text-white">
          <div className="flex items-center gap-2">
            <Pencil className="h-4 w-4 text-emerald-200" />
            <h2 className="text-sm font-extrabold">
              {isHi ? "अपना पूरा नाम बदलें / Edit Name" : "Edit My Real Name"}
            </h2>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-1 text-white/80 hover:bg-white/15 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-100 bg-emerald-50/70 px-3 py-2.5 text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-900">
              <User className="h-3.5 w-3.5 text-emerald-700" />
              {isHi ? "आपका पद (अपरिवर्तित)" : "Your Position (Unchanged)"}
            </span>
            <span className="rounded-full bg-emerald-800 px-2.5 py-0.5 text-[10px] font-bold text-white">
              {displayRole}
            </span>
          </div>

          <div>
            <label
              htmlFor="edit-real-name"
              className="mb-1.5 block text-xs font-bold text-slate-700"
            >
              {isHi ? "पूरा नाम / Full Name *" : "Full Name / पूरा नाम *"}
            </label>
            <input
              id="edit-real-name"
              type="text"
              autoFocus
              required
              maxLength={80}
              value={fullName}
              onChange={(e) => {
                setFullName(e.target.value);
                setError(null);
              }}
              placeholder={isHi ? "जैसे: राजेश शर्मा" : "e.g. Rajesh Sharma"}
              className="min-h-[46px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm font-semibold text-slate-900 outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
            />
            <p className="mt-1 text-[11px] text-slate-500">
              {isHi
                ? "यह नाम आपके पद के साथ सभी रिपोर्ट्स और गतिविधियों में दिखाई देगा।"
                : "Shown alongside your position title across dashboards, hierarchy, and activity logs."}
            </p>
          </div>

          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex gap-2.5 pt-1">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="min-h-[44px] flex-1 rounded-xl border border-slate-300 bg-white px-4 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              {isHi ? "रद्द करें" : "Cancel"}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-4 text-xs font-bold text-white shadow-sm hover:bg-emerald-800 disabled:opacity-60"
            >
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <CheckCircle2 className="h-4 w-4" />
              )}
              <span>
                {saving
                  ? isHi
                    ? "सेव हो रहा है..."
                    : "Saving..."
                  : isHi
                    ? "नाम सेव करें"
                    : "Save Name"}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
