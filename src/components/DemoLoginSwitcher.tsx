"use client";

import { ShieldCheck, Smartphone, Sparkles } from "lucide-react";
import { DEMO_ACCOUNTS } from "@/lib/constants";

interface DemoLoginSwitcherProps {
  selectedMobile: string;
  supabaseReady: boolean;
  onSelectAccount: (mobile: string, password: string) => void;
}

export function DemoLoginSwitcher({
  selectedMobile,
  supabaseReady,
  onSelectAccount,
}: DemoLoginSwitcherProps) {
  return (
    <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/60 p-3.5">
      <div className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold text-emerald-900">
        <Sparkles className="h-3.5 w-3.5 text-emerald-700" />
        <span>Quick Demo Accounts (1 Admin + 1 Field)</span>
      </div>

      {!supabaseReady ? (
        <p className="text-xs text-slate-500">
          Connect Supabase in <code className="font-mono">.env.local</code> to sign in
          with the demo accounts.
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-2">
          {DEMO_ACCOUNTS.map((acct) => {
            const active = selectedMobile === acct.mobile;
            const isAdmin = acct.route === "/admin";
            return (
              <button
                key={acct.id}
                type="button"
                onClick={() => onSelectAccount(acct.mobile, acct.password)}
                className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left transition ${
                  active
                    ? "border-emerald-700 bg-emerald-700 text-white shadow-sm"
                    : "border-emerald-200 bg-white text-slate-800 hover:border-emerald-400 hover:bg-emerald-50/60"
                }`}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <div
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                      active
                        ? "bg-white/20 text-white"
                        : isAdmin
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-sky-100 text-sky-800"
                    }`}
                  >
                    {isAdmin ? (
                      <ShieldCheck className="h-4 w-4" />
                    ) : (
                      <Smartphone className="h-4 w-4" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-extrabold">{acct.name}</p>
                    <p
                      className={`truncate font-mono text-[10px] ${
                        active ? "text-emerald-100" : "text-slate-500"
                      }`}
                    >
                      {acct.mobile} • {acct.password}
                    </p>
                  </div>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    active
                      ? "bg-amber-300 text-emerald-950"
                      : isAdmin
                        ? "bg-emerald-100 text-emerald-900"
                        : "bg-sky-100 text-sky-900"
                  }`}
                >
                  {acct.route}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
