"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Search,
  Sparkles,
} from "lucide-react";
import {
  MIN_PASSWORD_LENGTH,
  claimEmployeeProfile,
  fetchUnclaimedEmployees,
  type LoginResult,
  type UnclaimedEmployeeOption,
} from "@/lib/auth";
import { REGION_NAME } from "@/lib/constants";
import { normalizeMobileInput } from "@/lib/routing";

interface ActivateProfileFormProps {
  supabaseReady: boolean;
  onResult: (result: Exclude<LoginResult, { kind: "error" }>) => void;
}

export function ActivateProfileForm({
  supabaseReady,
  onResult,
}: ActivateProfileFormProps) {
  const [options, setOptions] = useState<UnclaimedEmployeeOption[]>([]);
  const [loadingList, setLoadingList] = useState(supabaseReady);
  const [listError, setListError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");

  const [selectedEmpId, setSelectedEmpId] = useState("");
  const [activationCode, setActivationCode] = useState("");
  const [realMobile, setRealMobile] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!supabaseReady) return;

    let active = true;
    const timer = window.setTimeout(() => {
      if (!active) return;
      setLoadingList(true);
      setListError(null);
      fetchUnclaimedEmployees(REGION_NAME)
        .then((res) => {
          if (!active) return;
          if (res.ok) {
            setOptions(res.employees);
          } else {
            setListError(res.message);
          }
        })
        .finally(() => {
          if (active) setLoadingList(false);
        });
    }, 0);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [supabaseReady]);

  const filteredOptions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (emp) =>
        emp.name.toLowerCase().includes(q) ||
        emp.designation.toLowerCase().includes(q) ||
        (emp.territory_name ?? "").toLowerCase().includes(q)
    );
  }, [options, searchQuery]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (!supabaseReady) {
      setError("Please configure Supabase credentials in .env.local first.");
      return;
    }
    if (!selectedEmpId) {
      setError("Please select your name from the dropdown.");
      return;
    }
    if (!activationCode.trim()) {
      setError("Please enter the Zone Activation Code.");
      return;
    }
    const cleanMobile = normalizeMobileInput(realMobile);
    if (!/^[6-9]\d{9}$/.test(cleanMobile)) {
      setError(
        "Enter a valid 10-digit mobile number starting with 6, 7, 8, or 9."
      );
      return;
    }
    if (newPassword.trim().length < MIN_PASSWORD_LENGTH) {
      setError(
        `Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`
      );
      return;
    }
    if (newPassword.trim() !== confirmPassword.trim()) {
      setError("Passwords do not match. Please re-enter carefully.");
      return;
    }

    setSubmitting(true);
    const result = await claimEmployeeProfile({
      empId: selectedEmpId,
      activationCode,
      realMobile: cleanMobile,
      newPassword,
    });
    setSubmitting(false);

    if (result.kind === "error") {
      setError(result.message);
      return;
    }

    onResult(result);
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs text-emerald-950">
        <p className="inline-flex items-center gap-1.5 font-bold">
          <Sparkles className="h-3.5 w-3.5 text-emerald-700" />
          <span>First-Time Profile Activation / पहली बार सक्रिय करें</span>
        </p>
        <p className="mt-1 text-[11px] leading-relaxed text-emerald-900/80">
          Pre-loaded field staff: claim your profile to link your real mobile number
          and set a password while keeping all your villages, points, and team intact.
        </p>
      </div>

      {/* Searchable Name Dropdown */}
      <div className="space-y-2">
        <label
          htmlFor="claim-emp-select"
          className="block text-xs font-semibold text-slate-700"
        >
          Select Your Name / अपना नाम चुनें *
        </label>

        {loadingList ? (
          <div className="h-11 animate-pulse rounded-xl bg-slate-100" />
        ) : listError ? (
          <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
            <span>{listError}</span>
          </div>
        ) : options.length === 0 ? (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-medium text-emerald-900">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
            <span>
              All pre-loaded staff profiles are already claimed. Use Sign In or New Staff.
            </span>
          </div>
        ) : (
          <>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search name or designation..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-8 pr-3 text-xs text-slate-800 placeholder:text-slate-400 outline-none focus:border-emerald-600 focus:bg-white"
              />
            </div>

            <div className="relative">
              <select
                id="claim-emp-select"
                value={selectedEmpId}
                onChange={(e) => {
                  setSelectedEmpId(e.target.value);
                  setError(null);
                }}
                required
                className="w-full appearance-none rounded-xl border border-slate-300 bg-white py-2.5 pl-3.5 pr-9 text-sm font-semibold text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
              >
                <option value="">Choose your name ({filteredOptions.length})...</option>
                {filteredOptions.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.name} ({emp.designation})
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
            </div>
          </>
        )}
      </div>

      {/* 1. Zone Activation Code */}
      <div>
        <label
          htmlFor="claim-code"
          className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-slate-700"
        >
          <KeyRound className="h-3.5 w-3.5 text-emerald-700" />
          <span>Zone Activation Code *</span>
        </label>
        <input
          id="claim-code"
          type="text"
          value={activationCode}
          onChange={(e) => {
            setActivationCode(e.target.value);
            setError(null);
          }}
          placeholder="Enter zone activation code"
          required
          className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm font-bold tracking-wider text-slate-900 placeholder:font-sans placeholder:font-normal placeholder:tracking-normal placeholder:text-slate-400 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
        />
      </div>

      {/* 2. Real 10-Digit Mobile Number */}
      <div>
        <label
          htmlFor="claim-mobile"
          className="mb-1 block text-xs font-semibold text-slate-700"
        >
          Your Real 10-Digit Mobile Number *
        </label>
        <div className="flex overflow-hidden rounded-xl border border-slate-300 bg-white focus-within:border-emerald-600 focus-within:ring-2 focus-within:ring-emerald-600/20">
          <span className="inline-flex items-center border-r border-slate-200 bg-slate-50 px-3 text-sm font-medium text-slate-600">
            +91
          </span>
          <input
            id="claim-mobile"
            type="tel"
            inputMode="numeric"
            maxLength={16}
            value={realMobile}
            onChange={(e) => {
              setRealMobile(normalizeMobileInput(e.target.value));
              setError(null);
            }}
            placeholder="Starts with 6, 7, 8 or 9"
            required
            className="w-full px-3.5 py-2.5 font-mono text-sm tracking-wider text-slate-900 placeholder:font-sans placeholder:tracking-normal placeholder:text-slate-400 outline-none"
          />
        </div>
      </div>

      {/* 3 & 4. Password + Confirm Password */}
      <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
        <div>
          <label
            htmlFor="claim-password"
            className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-slate-700"
          >
            <Lock className="h-3.5 w-3.5 text-emerald-700" />
            <span>Create Password (min. 8 characters) *</span>
          </label>
          <div className="relative flex items-center">
            <input
              id="claim-password"
              type={showPassword ? "text" : "password"}
              minLength={MIN_PASSWORD_LENGTH}
              value={newPassword}
              onChange={(e) => {
                setNewPassword(e.target.value);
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
            htmlFor="claim-confirm"
            className="mb-1 block text-xs font-semibold text-slate-700"
          >
            Confirm Password *
          </label>
          <input
            id="claim-confirm"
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

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
          <span>{error}</span>
        </div>
      )}

      <button
        type="submit"
        disabled={submitting || !supabaseReady || options.length === 0}
        className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {submitting ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Activating Profile...</span>
          </>
        ) : (
          <>
            <Sparkles className="h-4 w-4" />
            <span>Activate Profile &amp; Sign In</span>
          </>
        )}
      </button>
    </form>
  );
}
