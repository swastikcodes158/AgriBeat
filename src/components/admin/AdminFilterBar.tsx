"use client";

import { Calendar, MapPin, RefreshCw } from "lucide-react";
import type { DateFilter, DatePreset } from "@/lib/adminConstants";

interface AdminFilterBarProps {
  dateFilter: DateFilter;
  selectedDistrict: string;
  districts: string[];
  refreshing: boolean;
  onChangeDate: (next: DateFilter) => void;
  onChangeDistrict: (district: string) => void;
  onRefresh: () => void;
}

const PRESETS: Array<{ value: DatePreset; label: string }> = [
  { value: "all", label: "All Time" },
  { value: "today", label: "Today" },
  { value: "7d", label: "7 Days" },
  { value: "30d", label: "30 Days" },
  { value: "custom", label: "Custom" },
];

export function AdminFilterBar({
  dateFilter,
  selectedDistrict,
  districts,
  refreshing,
  onChangeDate,
  onChangeDistrict,
  onRefresh,
}: AdminFilterBarProps) {
  return (
    <section className="rounded-2xl border border-slate-200/85 bg-white p-3.5 shadow-sm sm:p-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        {/* Date Range Presets */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-500">
            <Calendar className="h-3.5 w-3.5 text-emerald-700" />
            <span>Date Range</span>
          </div>
          <div className="flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1">
            {PRESETS.map((p) => {
              const active = dateFilter.preset === p.value;
              return (
                <button
                  key={p.value}
                  type="button"
                  onClick={() => onChangeDate({ ...dateFilter, preset: p.value })}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                    active
                      ? "bg-emerald-700 text-white shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>

          {dateFilter.preset === "custom" && (
            <div className="flex flex-wrap items-center gap-1.5">
              <input
                type="date"
                aria-label="From date"
                value={dateFilter.from}
                onChange={(e) =>
                  onChangeDate({ ...dateFilter, from: e.target.value })
                }
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 outline-none focus:border-emerald-600"
              />
              <span className="text-xs text-slate-400">to</span>
              <input
                type="date"
                aria-label="To date"
                value={dateFilter.to}
                onChange={(e) =>
                  onChangeDate({ ...dateFilter, to: e.target.value })
                }
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 outline-none focus:border-emerald-600"
              />
            </div>
          )}
        </div>

        {/* District Selector + Refresh */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex items-center">
            <MapPin className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-emerald-700" />
            <select
              aria-label="Filter by MPSR district"
              value={selectedDistrict}
              onChange={(e) => onChangeDistrict(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white py-2 pl-8 pr-8 text-xs font-semibold text-slate-800 outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
            >
              <option value="ALL">All MPSR Districts</option>
              {districts.map((dist) => (
                <option key={dist} value={dist}>
                  {dist}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={onRefresh}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100 disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>
    </section>
  );
}
