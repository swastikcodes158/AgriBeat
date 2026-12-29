"use client";

import { useState, type FormEvent } from "react";
import { AlertCircle, Eye, EyeOff, Loader2, Lock, UserPlus } from "lucide-react";
import {
  EMPLOYMENT_TYPE_OPTIONS,
  SELF_REGISTER_DESIGNATIONS,
} from "@/lib/constants";
import {
  MIN_PASSWORD_LENGTH,
  registerEmployeeWithPassword,
} from "@/lib/auth";
import { isValidMobile, normalizeMobileInput } from "@/lib/routing";
import type { Employee } from "@/types/database";

interface SelfRegisterFormProps {
  supabaseReady: boolean;
  onRegistered: (employee: Employee) => void;
}

export function SelfRegisterForm({
  supabaseReady,
  onRegistered,
}: SelfRegisterFormProps) {
  const [name, setName] = useState("");
  const [mobile, setMobile] = useState("");
  const [designation, setDesignation] = useState<string>(
    SELF_REGISTER_DESIGNATIONS[0].value
  );
  const [employmentType, setEmploymentType] = useState<string>(
    EMPLOYMENT_TYPE_OPTIONS[1].value
  );
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (!supabaseReady) {
      setError("Please configure Supabase credentials in .env.local first.");
      return;
    }

    if (name.trim().length < 2) {
      setError("Enter your full name (at least 2 characters).");
      return;
    }
    if (!isValidMobile(mobile)) {
      setError("Enter a valid 10-digit mobile number.");
      return;
    }
    if (password.length < MIN_PASSWORD_LENGTH) {
      setError(
        `Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`
      );
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match. Please re-enter carefully.");
      return;
    }

    setSubmitting(true);
    const result = await registerEmployeeWithPassword({
      name,
      mobile,
      designation,
      employment_type: employmentType,
      password,
    });
    setSubmitting(false);

    if (result.kind === "error") {
      setError(result.message);
      return;
    }

    onRegistered(result.employee);
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label
          htmlFor="reg-name"
          className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600"
        >
          Full Name
        </label>
        <input
          id="reg-name"
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Rajesh Patel"
          required
          className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
        />
      </div>

      <div>
        <label
          htmlFor="reg-mobile"
          className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600"
        >
          10-Digit Mobile Number
        </label>
        <div className="flex overflow-hidden rounded-xl border border-slate-300 bg-white transition focus-within:border-emerald-600 focus-within:ring-2 focus-within:ring-emerald-600/20">
          <span className="inline-flex items-center border-r border-slate-200 bg-slate-50 px-3 text-sm font-medium text-slate-600">
            +91
          </span>
          <input
            id="reg-mobile"
            type="tel"
            inputMode="numeric"
            maxLength={10}
            value={mobile}
            onChange={(e) => setMobile(normalizeMobileInput(e.target.value))}
            placeholder="9876543210"
            required
            className="w-full px-3.5 py-2.5 font-mono text-sm tracking-wider text-slate-900 placeholder:font-sans placeholder:tracking-normal placeholder:text-slate-400 outline-none"
          />
        </div>
      </div>

      <div>
        <label
          htmlFor="reg-designation"
          className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600"
        >
          Designation
        </label>
        <select
          id="reg-designation"
          value={designation}
          onChange={(e) => setDesignation(e.target.value)}
          className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
        >
          {SELF_REGISTER_DESIGNATIONS.map((item) => (
            <option key={item.value} value={item.value}>
              {item.shortLabel} — {item.label}
            </option>
          ))}
        </select>
      </div>

      <div>
        <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600">
          Employment Type
        </span>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {EMPLOYMENT_TYPE_OPTIONS.map((opt) => {
            const selected = employmentType === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => setEmploymentType(opt.value)}
                className={`rounded-xl border p-3 text-left transition ${
                  selected
                    ? "border-emerald-600 bg-emerald-50 ring-1 ring-emerald-600"
                    : "border-slate-200 bg-white hover:border-slate-300"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-slate-900">
                    {opt.label}
                  </span>
                  <span
                    className={`h-3.5 w-3.5 rounded-full border-2 ${
                      selected
                        ? "border-emerald-700 bg-emerald-700"
                        : "border-slate-300"
                    }`}
                  />
                </div>
                <p className="mt-1 text-[11px] leading-snug text-slate-500">
                  {opt.description}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Password + Confirm Password */}
      <div className="space-y-3 rounded-xl border border-emerald-200/80 bg-emerald-50/40 p-3.5">
        <div>
          <label
            htmlFor="reg-password"
            className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-slate-700"
          >
            <Lock className="h-3.5 w-3.5 text-emerald-700" />
            <span>Create Password (min. 8 chars) / पासवर्ड बनाएं</span>
          </label>
          <div className="relative flex items-center">
            <input
              id="reg-password"
              type={showPassword ? "text" : "password"}
              minLength={MIN_PASSWORD_LENGTH}
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                setError(null);
              }}
              placeholder="At least 8 characters"
              autoComplete="new-password"
              required
              className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-3.5 pr-10 text-sm text-slate-900 placeholder:text-slate-400 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              className="absolute right-2 rounded-lg p-1 text-slate-500 hover:bg-slate-100"
            >
              {showPassword ? (
                <EyeOff className="h-4 w-4" />
              ) : (
                <Eye className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>

        <div>
          <label
            htmlFor="reg-confirm-password"
            className="mb-1 block text-xs font-semibold text-slate-700"
          >
            Confirm Password / पासवर्ड दोबारा लिखें
          </label>
          <input
            id="reg-confirm-password"
            type={showPassword ? "text" : "password"}
            minLength={MIN_PASSWORD_LENGTH}
            value={confirmPassword}
            onChange={(e) => {
              setConfirmPassword(e.target.value);
              setError(null);
            }}
            placeholder="Re-enter your password"
            autoComplete="new-password"
            required
            className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
          />
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
        New registrations are created in your <strong>regional workspace</strong> with{" "}
        <code className="rounded bg-amber-100 px-1 py-0.5 font-mono text-[11px] text-amber-900">
          access_status = &apos;pending&apos;
        </code>{" "}
        until approved by the Zonal Head.
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
          <span>{error}</span>
        </div>
      )}

      <button
        type="submit"
        disabled={submitting || !supabaseReady}
        className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {submitting ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Submitting Request...</span>
          </>
        ) : (
          <>
            <UserPlus className="h-4 w-4" />
            <span>Request Field Access</span>
          </>
        )}
      </button>
    </form>
  );
}
