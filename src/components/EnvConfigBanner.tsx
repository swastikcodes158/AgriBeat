"use client";

import { Settings2 } from "lucide-react";

export function EnvConfigBanner() {
  return (
    <div className="mb-5 rounded-xl border border-amber-200 bg-amber-50/90 p-3.5 text-left text-xs text-amber-950 shadow-sm">
      <div className="flex items-start gap-2.5">
        <Settings2 className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
        <div className="space-y-1">
          <p className="font-semibold text-amber-900">
            Supabase credentials not configured yet
          </p>
          <p className="leading-relaxed text-amber-800">
            Update <code className="rounded bg-amber-100 px-1 py-0.5 font-mono text-[11px]">.env.local</code>{" "}
            with your real <code className="rounded bg-amber-100 px-1 py-0.5 font-mono text-[11px]">NEXT_PUBLIC_SUPABASE_URL</code>{" "}
            and <code className="rounded bg-amber-100 px-1 py-0.5 font-mono text-[11px]">NEXT_PUBLIC_SUPABASE_ANON_KEY</code>,
            then restart the dev server to load live MPSR employees.
          </p>
        </div>
      </div>
    </div>
  );
}
