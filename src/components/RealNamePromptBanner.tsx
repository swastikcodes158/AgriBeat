"use client";

import { Pencil, UserCheck, X } from "lucide-react";
import type { Lang } from "@/lib/i18n";

interface RealNamePromptBannerProps {
  currentName: string;
  positionLabel: string;
  lang?: Lang;
  onEditName: () => void;
  onDismiss: () => void;
}

export function RealNamePromptBanner({
  currentName,
  positionLabel,
  lang = "en",
  onEditName,
  onDismiss,
}: RealNamePromptBannerProps) {
  const isHi = lang === "hi";
  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950 shadow-2xs">
      <div className="flex min-w-0 flex-1 items-start gap-2">
        <UserCheck className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
        <p className="leading-snug">
          {isHi ? (
            <>
              आपका नाम अभी पद (<strong>{currentName || positionLabel}</strong>) के
              रूप में दिख रहा है। कृपया अपना <strong>वास्तविक पूरा नाम</strong> जोड़ें।
            </>
          ) : (
            <>
              Your profile name is currently set to your position title (
              <strong>{currentName || positionLabel}</strong>). Please enter your{" "}
              <strong>real full name</strong> so reports show both your name and role.
            </>
          )}
        </p>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          onClick={onEditName}
          className="inline-flex items-center gap-1 rounded-xl bg-amber-500 px-3 py-1.5 text-[11px] font-extrabold text-emerald-950 shadow-2xs transition hover:bg-amber-400"
        >
          <Pencil className="h-3 w-3" />
          <span>{isHi ? "नाम जोड़ें" : "Update Name"}</span>
        </button>
        <button
          type="button"
          onClick={onDismiss}
          aria-label={isHi ? "बंद करें" : "Dismiss"}
          className="rounded-lg p-1 text-amber-700 hover:bg-amber-100"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
