"use client";

import { Sprout, AlertTriangle, CheckCircle2 } from "lucide-react";

interface BrandHeaderProps {
  supabaseReady: boolean;
  subtitle?: string;
}

export function BrandHeader({
  supabaseReady,
  subtitle = "Field Activity & Sales Order Platform",
}: BrandHeaderProps) {
  return (
    <div className="flex flex-col items-center text-center">
      <div className="mb-3 inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-700 to-emerald-900 text-white shadow-lg shadow-emerald-900/20 ring-4 ring-white">
        <Sprout className="h-7 w-7" strokeWidth={2.2} />
      </div>
      <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
        Agri<span className="text-emerald-700">Beat</span>
      </h1>
      <p className="mt-1 text-sm font-medium text-slate-600">{subtitle}</p>
      <div
        className={`mt-3 inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${
          supabaseReady
            ? "border-emerald-200 bg-emerald-50 text-emerald-800"
            : "border-amber-200 bg-amber-50 text-amber-800"
        }`}
      >
        {supabaseReady ? (
          <>
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>Supabase configured</span>
          </>
        ) : (
          <>
            <AlertTriangle className="h-3.5 w-3.5" />
            <span>Setup required: .env.local</span>
          </>
        )}
      </div>
    </div>
  );
}
