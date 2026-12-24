"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  ShieldCheck,
  Smartphone,
  Sparkles,
  UserPlus,
} from "lucide-react";
import {
  MIN_PASSWORD_LENGTH,
  clearServerSessionCookie,
  clearSession,
  createServerSessionCookie,
  fetchMpsrEmployees,
  isDemoModeEnabled,
  loginWithMobilePassword,
  readSession,
  sortDemoEmployees,
  verifyActiveDeviceLock,
  verifyStoredSession,
} from "@/lib/auth";
import { consumeDeviceResetNotice } from "@/lib/deviceLock";
import { isValidMobile, normalizeMobileInput } from "@/lib/routing";
import { isSupabaseConfigured } from "@/lib/supabase";
import { AccessStatusGate } from "@/components/AccessStatusGate";
import { ActivateProfileForm } from "@/components/ActivateProfileForm";
import { BrandHeader } from "@/components/BrandHeader";
import { DemoLoginSwitcher } from "@/components/DemoLoginSwitcher";
import { EnvConfigBanner } from "@/components/EnvConfigBanner";
import { SelfRegisterForm } from "@/components/SelfRegisterForm";
import type { Employee } from "@/types/database";

type TabMode = "login" | "activate" | "register";

interface GateViewState {
  employee: Employee;
  rpcWarning?: string;
  justRegistered: boolean;
}

export default function LoginPage() {
  const router = useRouter();
  const supabaseReady = isSupabaseConfigured();
  const demoEnabled = isDemoModeEnabled();

  const [tab, setTab] = useState<TabMode>("login");
  const [mobile, setMobile] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [demoEmployees, setDemoEmployees] = useState<Employee[]>([]);
  const [demoLoading, setDemoLoading] = useState(false);
  const [demoError, setDemoError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [refreshingGate, setRefreshingGate] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [deviceLockedInfo, setDeviceLockedInfo] = useState<string | null>(null);
  const [resetNotice, setResetNotice] = useState<string | null>(null);
  const [gateState, setGateState] = useState<GateViewState | null>(null);
  const [restoringSession, setRestoringSession] = useState(true);

  // Remember Device: auto-restore saved session from localStorage and verify device lock in background
  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      if (!active) return;

      const notice = consumeDeviceResetNotice();
      if (notice) {
        setResetNotice(notice);
      }

      if (!supabaseReady) {
        setRestoringSession(false);
        return;
      }
      const saved = readSession();
      if (!saved) {
        setRestoringSession(false);
        return;
      }
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        router.replace("/field");
        return;
      }
      Promise.all([
        verifyStoredSession(),
        createServerSessionCookie(),
        verifyActiveDeviceLock(),
      ])
        .then(([result, cookieRes, deviceCheck]) => {
          if (!active) return;
          if (!deviceCheck.valid) {
            clearSession();
            void clearServerSessionCookie();
            setResetNotice("Session ended because device lock was reset.");
            setRestoringSession(false);
            return;
          }
          if (result.kind === "active" && cookieRes.ok) {
            router.replace(result.redirectTo);
            return;
          }
          if (result.kind === "gate") {
            clearSession();
            void clearServerSessionCookie();
          }
          setRestoringSession(false);
        })
        .catch(() => {
          if (active) setRestoringSession(false);
        });
    }, 0);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [router, supabaseReady]);

  const loadDemoUsers = useCallback(async () => {
    if (!supabaseReady || !demoEnabled) return;
    setDemoLoading(true);
    setDemoError(null);
    try {
      const { employees } = await fetchMpsrEmployees();
      setDemoEmployees(sortDemoEmployees(employees));
    } catch (err) {
      setDemoError(
        err instanceof Error ? err.message : "Failed to load seeded employees."
      );
    } finally {
      setDemoLoading(false);
    }
  }, [demoEnabled, supabaseReady]);

  useEffect(() => {
    if (!supabaseReady || !demoEnabled) return;
    const timer = window.setTimeout(() => {
      void loadDemoUsers();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [demoEnabled, loadDemoUsers, supabaseReady]);

  async function executeLogin(
    targetMobile: string,
    targetPassword: string,
    fromGateRefresh = false
  ) {
    setLoginError(null);
    setDeviceLockedInfo(null);
    setResetNotice(null);
    if (!supabaseReady) {
      setLoginError("Please configure Supabase credentials in .env.local first.");
      return;
    }

    const normalized = normalizeMobileInput(targetMobile);
    const cleanPassword = targetPassword.trim();
    if (!isValidMobile(normalized)) {
      setLoginError("Enter a valid 10-digit mobile number.");
      return;
    }

    if (cleanPassword.length < MIN_PASSWORD_LENGTH) {
      setLoginError(
        `Enter your password (minimum ${MIN_PASSWORD_LENGTH} characters).`
      );
      return;
    }

    if (fromGateRefresh) {
      setRefreshingGate(true);
    } else {
      setSubmitting(true);
    }

    const result = await loginWithMobilePassword(normalized, cleanPassword);

    if (fromGateRefresh) {
      setRefreshingGate(false);
    } else {
      setSubmitting(false);
    }

    if (result.kind === "device_locked") {
      setDeviceLockedInfo(result.deviceInfo);
      if (fromGateRefresh) setGateState(null);
      return;
    }

    if (result.kind === "error") {
      setLoginError(result.message);
      if (fromGateRefresh) setGateState(null);
      return;
    }

    if (result.kind === "gate") {
      setGateState({
        employee: result.employee,
        rpcWarning: result.rpcWarning,
        justRegistered: false,
      });
      return;
    }

    router.push(result.redirectTo);
  }

  function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    void executeLogin(mobile, password);
  }

  function handleSelectDemo(employee: Employee) {
    setMobile(normalizeMobileInput(employee.mobile));
    setLoginError(null);
  }

  function handleRegistered(employee: Employee) {
    setMobile(normalizeMobileInput(employee.mobile));
    setPassword("");
    setGateState({
      employee,
      justRegistered: true,
    });
    void loadDemoUsers();
  }

  if (restoringSession) {
    return (
      <main className="agri-grid-bg flex min-h-screen flex-col items-center justify-center px-4 py-8">
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-emerald-100 bg-white/95 px-8 py-7 shadow-lg shadow-emerald-950/5">
          <Loader2 className="h-7 w-7 animate-spin text-emerald-700" />
          <p className="text-sm font-medium text-slate-700">
            Restoring saved device session...
          </p>
        </div>
      </main>
    );
  }

  return (
    <main className="agri-grid-bg flex min-h-screen flex-col items-center justify-center px-4 py-8 sm:py-12">
      <div className="w-full max-w-md space-y-6">
        <BrandHeader supabaseReady={supabaseReady} />

        {gateState ? (
          <AccessStatusGate
            employee={gateState.employee}
            rpcWarning={gateState.rpcWarning}
            justRegistered={gateState.justRegistered}
            refreshing={refreshingGate}
            onRefresh={
              password.length >= MIN_PASSWORD_LENGTH
                ? () => void executeLogin(gateState.employee.mobile, password, true)
                : undefined
            }
            onBack={() => {
              setGateState(null);
              setTab("login");
              setLoginError(null);
            }}
          />
        ) : (
          <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xl shadow-emerald-950/5">
            {/* 3 Mode Tabs */}
            <div className="grid grid-cols-3 gap-1 border-b border-slate-100 bg-slate-50/80 p-1.5">
              <button
                type="button"
                onClick={() => {
                  setTab("login");
                  setLoginError(null);
                }}
                className={`inline-flex items-center justify-center gap-1 rounded-xl px-2 py-2.5 text-[11px] font-semibold transition sm:text-xs ${
                  tab === "login"
                    ? "bg-white text-emerald-800 shadow-xs ring-1 ring-slate-200/80"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Smartphone className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">Sign In</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab("activate");
                  setLoginError(null);
                }}
                className={`inline-flex items-center justify-center gap-1 rounded-xl px-2 py-2.5 text-[11px] font-semibold transition sm:text-xs ${
                  tab === "activate"
                    ? "bg-white text-emerald-800 shadow-xs ring-1 ring-slate-200/80"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Sparkles className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">Activate</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab("register");
                  setLoginError(null);
                }}
                className={`inline-flex items-center justify-center gap-1 rounded-xl px-2 py-2.5 text-[11px] font-semibold transition sm:text-xs ${
                  tab === "register"
                    ? "bg-white text-emerald-800 shadow-xs ring-1 ring-slate-200/80"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <UserPlus className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">New Staff</span>
              </button>
            </div>

            <div className="p-5 sm:p-6">
              {!supabaseReady && <EnvConfigBanner />}

              {tab === "login" ? (
                <div className="space-y-5">
                  {demoEnabled && (
                    <>
                      <DemoLoginSwitcher
                        employees={demoEmployees}
                        loading={demoLoading}
                        error={demoError}
                        selectedMobile={mobile}
                        supabaseReady={supabaseReady}
                        onSelect={handleSelectDemo}
                        onReload={() => void loadDemoUsers()}
                      />

                      <div className="relative">
                        <div className="absolute inset-0 flex items-center">
                          <span className="w-full border-t border-slate-200" />
                        </div>
                        <div className="relative flex justify-center text-[11px] font-medium uppercase tracking-wider text-slate-400">
                          <span className="bg-white px-2.5">
                            or enter credentials
                          </span>
                        </div>
                      </div>
                    </>
                  )}

                  <form onSubmit={handleFormSubmit} className="space-y-4">
                    <div>
                      <label
                        htmlFor="login-mobile"
                        className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600"
                      >
                        10-Digit Mobile Number
                      </label>
                      <div className="flex overflow-hidden rounded-xl border border-slate-300 bg-white transition focus-within:border-emerald-600 focus-within:ring-2 focus-within:ring-emerald-600/20">
                        <span className="inline-flex items-center border-r border-slate-200 bg-slate-50 px-3 text-sm font-medium text-slate-600">
                          +91
                        </span>
                        <input
                          id="login-mobile"
                          type="tel"
                          inputMode="numeric"
                          maxLength={16}
                          value={mobile}
                          onChange={(e) => {
                            setMobile(normalizeMobileInput(e.target.value));
                            setLoginError(null);
                          }}
                          placeholder="Enter registered mobile"
                          autoComplete="tel-national"
                          required
                          className="w-full px-3.5 py-3 font-mono text-base tracking-wider text-slate-900 placeholder:font-sans placeholder:text-sm placeholder:tracking-normal placeholder:text-slate-400 outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="login-password"
                        className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-700"
                      >
                        <Lock className="h-3.5 w-3.5 text-emerald-700" />
                        <span>
                          Password (min. 8 characters) / पासवर्ड (कम से कम 8 अक्षर)
                        </span>
                      </label>
                      <div className="relative flex items-center">
                        <input
                          id="login-password"
                          type={showPassword ? "text" : "password"}
                          minLength={MIN_PASSWORD_LENGTH}
                          value={password}
                          onChange={(e) => {
                            setPassword(e.target.value);
                            setLoginError(null);
                          }}
                          placeholder="Enter your password"
                          autoComplete="current-password"
                          required
                          className="w-full rounded-xl border border-slate-300 bg-white py-3 pl-3.5 pr-11 text-sm text-slate-900 placeholder:text-slate-400 outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((prev) => !prev)}
                          aria-label={
                            showPassword ? "Hide password" : "Show password"
                          }
                          className="absolute right-2.5 rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
                        >
                          {showPassword ? (
                            <EyeOff className="h-4 w-4" />
                          ) : (
                            <Eye className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    {resetNotice && (
                      <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs font-semibold text-amber-950">
                        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                        <span>{resetNotice}</span>
                      </div>
                    )}

                    {deviceLockedInfo && (
                      <div className="space-y-1.5 rounded-xl border-2 border-red-300 bg-red-50 p-3.5 text-xs text-red-950">
                        <div className="flex items-start gap-2">
                          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-red-700" />
                          <p className="font-extrabold leading-snug text-red-900">
                            Account Already Active on Another Device / यह खाता किसी अन्य डिवाइस पर लॉग-इन है
                          </p>
                        </div>
                        <p className="pl-6 leading-relaxed text-red-800">
                          This account is currently logged in on another phone (
                          <strong>{deviceLockedInfo}</strong>). To log in here,
                          please log out from the previous device first (or contact
                          your Admin to reset your device lock).
                        </p>
                      </div>
                    )}

                    {loginError && (
                      <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-800">
                        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                        <span>{loginError}</span>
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
                          <span>Verifying credentials...</span>
                        </>
                      ) : (
                        <>
                          <span>Sign In to AgriBeat</span>
                          <ArrowRight className="h-4 w-4" />
                        </>
                      )}
                    </button>
                  </form>

                  <div className="flex items-center justify-center gap-1.5 text-[11px] text-slate-500">
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                    <span>
                      Protected by mobile + password verification &amp; access gate
                    </span>
                  </div>
                </div>
              ) : tab === "activate" ? (
                <ActivateProfileForm
                  supabaseReady={supabaseReady}
                  onResult={(result) => {
                    if (result.kind === "device_locked") {
                      setDeviceLockedInfo(result.deviceInfo);
                      setTab("login");
                    } else if (result.kind === "gate") {
                      setGateState({
                        employee: result.employee,
                        rpcWarning: result.rpcWarning,
                        justRegistered: false,
                      });
                    } else {
                      router.push(result.redirectTo);
                    }
                  }}
                />
              ) : (
                <SelfRegisterForm
                  supabaseReady={supabaseReady}
                  onRegistered={handleRegistered}
                />
              )}
            </div>
          </div>
        )}

        <p className="text-center text-xs text-slate-500">
          AgriBeat • Limagrain India (MPSR) • Field &amp; Admin Portal
        </p>
      </div>
    </main>
  );
}
