"use client";

import { RefreshCw, Users, ChevronDown } from "lucide-react";
import type { Employee } from "@/types/database";
import { getDemoRoleHint, getStatusBadgeClasses } from "@/lib/routing";

interface DemoLoginSwitcherProps {
  employees: Employee[];
  loading: boolean;
  error: string | null;
  selectedMobile: string;
  supabaseReady: boolean;
  onSelect: (employee: Employee) => void;
  onReload: () => void;
}

export function DemoLoginSwitcher({
  employees,
  loading,
  error,
  selectedMobile,
  supabaseReady,
  onSelect,
  onReload,
}: DemoLoginSwitcherProps) {
  return (
    <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/60 p-3.5">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-900">
          <Users className="h-3.5 w-3.5 text-emerald-700" />
          <span>Demo Login Switcher (Live MPSR Users)</span>
        </div>
        <button
          type="button"
          onClick={onReload}
          disabled={loading || !supabaseReady}
          title="Refresh seeded employees from Supabase"
          className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-emerald-800 transition hover:bg-emerald-100 disabled:opacity-40"
        >
          <RefreshCw className={`h-3 w-3 ${loading ? "animate-spin" : ""}`} />
          <span>Refresh</span>
        </button>
      </div>

      {!supabaseReady ? (
        <p className="text-xs text-slate-500">
          Connect Supabase in <code className="font-mono">.env.local</code> to populate
          real seeded MPSR employees here.
        </p>
      ) : loading ? (
        <div className="h-10 animate-pulse rounded-lg bg-emerald-100/80" />
      ) : error ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
          <span className="min-w-0 flex-1 break-words font-medium">{error}</span>
          <button
            type="button"
            onClick={onReload}
            className="inline-flex shrink-0 items-center gap-1 rounded-md border border-red-300 bg-white px-2 py-1 text-[11px] font-bold text-red-800 hover:bg-red-100"
          >
            <RefreshCw className="h-3 w-3" />
            <span>Retry</span>
          </button>
        </div>
      ) : employees.length === 0 ? (
        <p className="text-xs text-slate-600">
          No MPSR employees found in the <code className="font-mono">employees</code>{" "}
          table yet.
        </p>
      ) : (
        <div className="space-y-2">
          <div className="relative">
            <select
              aria-label="Select a demo MPSR employee"
              value={selectedMobile}
              onChange={(e) => {
                const match = employees.find((emp) => emp.mobile === e.target.value);
                if (match) onSelect(match);
              }}
              className="w-full appearance-none rounded-lg border border-emerald-200 bg-white py-2.5 pl-3 pr-9 text-sm font-medium text-slate-800 shadow-xs outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
            >
              <option value="">Choose a seeded MPSR user...</option>
              {employees.map((emp) => (
                <option key={emp.id} value={emp.mobile}>
                  {emp.name} ({emp.designation}) — {getDemoRoleHint(emp)}
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          </div>

          <div className="flex flex-wrap gap-1.5">
            {employees.slice(0, 3).map((emp) => {
              const active = selectedMobile === emp.mobile;
              return (
                <button
                  key={emp.id}
                  type="button"
                  onClick={() => onSelect(emp)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                    active
                      ? "border-emerald-700 bg-emerald-700 text-white"
                      : "border-emerald-200 bg-white text-slate-700 hover:border-emerald-400 hover:bg-emerald-50"
                  }`}
                >
                  <span className="truncate max-w-[140px]">{emp.name}</span>
                  <span
                    className={`rounded-full border px-1.5 py-0 text-[10px] uppercase ${
                      active
                        ? "border-white/30 bg-white/15 text-white"
                        : getStatusBadgeClasses(emp.access_status)
                    }`}
                  >
                    {emp.access_status}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
