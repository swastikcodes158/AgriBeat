"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Loader2, LogIn } from "lucide-react";
import {
  clearServerSessionCookie,
  clearSession,
  readSession,
  releaseCurrentDeviceLock,
  verifyActiveDeviceLock,
  verifyStoredSession,
} from "@/lib/auth";
import {
  isSingleDeviceLockEnabled,
  setDeviceResetNotice,
} from "@/lib/deviceLock";
import {
  clearAuthSnapshot,
  isLikelyNetworkError,
  loadAuthSnapshot,
  saveAuthSnapshot,
} from "@/lib/offlineCache";
import { canAccessAdminDashboard } from "@/lib/routing";
import { isSupabaseConfigured } from "@/lib/supabase";
import { AccessStatusGate } from "@/components/AccessStatusGate";
import { BrandHeader } from "@/components/BrandHeader";
import { EnvConfigBanner } from "@/components/EnvConfigBanner";
import type { Company, Employee } from "@/types/database";

interface AuthGuardProps {
  requireAdmin?: boolean;
  children: (ctx: {
    employee: Employee;
    company: Company;
    rpcWarning?: string;
    onLogout: () => void;
    onRecheck: () => void;
  }) => ReactNode;
}

type GuardState =
  | { status: "loading" }
  | { status: "unconfigured" }
  | { status: "unauthenticated" }
  | { status: "error"; message: string }
  | { status: "gate"; employee: Employee; rpcWarning?: string }
  | { status: "ready"; employee: Employee; company: Company; rpcWarning?: string };

export function AuthGuard({ requireAdmin = false, children }: AuthGuardProps) {
  const router = useRouter();
  const [state, setState] = useState<GuardState>({ status: "loading" });
  const [rechecking, setRechecking] = useState(false);

  const runCheck = useCallback(
    async (isManualRecheck = false) => {
      if (!isSupabaseConfigured()) {
        setState({ status: "unconfigured" });
        return;
      }

      if (isManualRecheck) setRechecking(true);

      const stored = readSession();
      const offline =
        typeof navigator !== "undefined" && !navigator.onLine;

      if (offline && stored) {
        const snapshot = loadAuthSnapshot(stored.emp_id);
        if (snapshot) {
          if (isManualRecheck) setRechecking(false);
          const canAdmin = canAccessAdminDashboard(snapshot.employee.designation);
          if (requireAdmin && !canAdmin) {
            router.replace("/field");
            return;
          }
          setState({
            status: "ready",
            employee: snapshot.employee,
            company: snapshot.company,
          });
          return;
        }
      }

      const result = await verifyStoredSession();

      if (isManualRecheck) setRechecking(false);

      if (result.kind === "none") {
        clearSession();
        clearAuthSnapshot();
        await clearServerSessionCookie();
        setState({ status: "unauthenticated" });
        router.replace("/");
        return;
      }

      if (result.kind === "error") {
        // Fallback to cached active employee when 4G drops during session verification
        if (stored && isLikelyNetworkError(result.message)) {
          const snapshot = loadAuthSnapshot(stored.emp_id);
          if (snapshot) {
            const canAdmin = canAccessAdminDashboard(snapshot.employee.designation);
            if (requireAdmin && !canAdmin) {
              router.replace("/field");
              return;
            }
            setState({
              status: "ready",
              employee: snapshot.employee,
              company: snapshot.company,
            });
            return;
          }
        }
        setState({ status: "error", message: result.message });
        return;
      }

      if (result.kind === "gate" || result.kind === "device_locked") {
        // Immediately sign out revoked/terminated/blocked/expired/locked users and redirect to /
        if (result.kind === "device_locked") {
          setDeviceResetNotice(result.message);
        }
        clearSession();
        clearAuthSnapshot();
        await clearServerSessionCookie();
        setState({ status: "unauthenticated" });
        router.replace("/");
        return;
      }

      // Single-Device Lock Verification (skipped when feature flag is off)
      if (isSingleDeviceLockEnabled()) {
        const deviceCheck = await verifyActiveDeviceLock();
        if (!deviceCheck.valid) {
          setDeviceResetNotice("Session ended because device lock was reset.");
          clearSession();
          clearAuthSnapshot();
          await clearServerSessionCookie();
          setState({ status: "unauthenticated" });
          router.replace("/");
          return;
        }
      }

      saveAuthSnapshot(result.employee, result.company);

      const canAdmin = canAccessAdminDashboard(result.employee.designation);
      if (requireAdmin && !canAdmin) {
        router.replace("/field");
        return;
      }

      setState({
        status: "ready",
        employee: result.employee,
        company: result.company,
        rpcWarning: result.rpcWarning,
      });
    },
    [requireAdmin, router]
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void runCheck(false);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [runCheck]);

  function handleLogout() {
    // Release single-device lock BEFORE clearing localStorage & cookie
    void releaseCurrentDeviceLock()
      .catch(() => {
        // best effort
      })
      .finally(() => {
        clearSession();
        clearAuthSnapshot();
        void clearServerSessionCookie().finally(() => {
          router.replace("/");
        });
      });
  }

  if (state.status === "loading" || state.status === "unauthenticated") {
    return (
      <main className="agri-grid-bg flex min-h-screen flex-col items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-emerald-100 bg-white/90 px-8 py-7 shadow-lg shadow-emerald-950/5">
          <Loader2 className="h-7 w-7 animate-spin text-emerald-700" />
          <p className="text-sm font-medium text-slate-700">
            Verifying AgriBeat access &amp; Supabase session...
          </p>
        </div>
      </main>
    );
  }

  if (state.status === "unconfigured") {
    return (
      <main className="agri-grid-bg flex min-h-screen items-center justify-center p-4">
        <div className="w-full max-w-md space-y-5">
          <BrandHeader supabaseReady={false} />
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xl shadow-emerald-950/5">
            <EnvConfigBanner />
            <button
              type="button"
              onClick={() => router.replace("/")}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-3 text-sm font-semibold text-white transition hover:bg-emerald-800"
            >
              <LogIn className="h-4 w-4" />
              <span>Return to Login Screen</span>
            </button>
          </div>
        </div>
      </main>
    );
  }

  if (state.status === "error") {
    return (
      <main className="agri-grid-bg flex min-h-screen items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl border border-red-200 bg-white p-6 text-center shadow-lg">
          <h2 className="text-lg font-bold text-slate-900">Session Check Failed</h2>
          <p className="mt-2 text-sm text-red-700">{state.message}</p>
          <div className="mt-5 flex gap-2.5">
            <button
              type="button"
              onClick={() => void runCheck(true)}
              className="flex-1 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800"
            >
              Retry
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="flex-1 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Back to Login
            </button>
          </div>
        </div>
      </main>
    );
  }

  if (state.status === "gate") {
    return (
      <main className="agri-grid-bg flex min-h-screen items-center justify-center p-4">
        <div className="w-full max-w-md space-y-5">
          <BrandHeader supabaseReady />
          <AccessStatusGate
            employee={state.employee}
            rpcWarning={state.rpcWarning}
            refreshing={rechecking}
            onRefresh={() => void runCheck(true)}
            onBack={handleLogout}
          />
        </div>
      </main>
    );
  }

  return (
    <>
      {children({
        employee: state.employee,
        company: state.company,
        rpcWarning: state.rpcWarning,
        onLogout: handleLogout,
        onRecheck: () => void runCheck(true),
      })}
    </>
  );
}
