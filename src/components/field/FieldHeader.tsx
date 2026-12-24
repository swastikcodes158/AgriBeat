"use client";

import Link from "next/link";
import {
  Award,
  Clock,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Pencil,
  Sprout,
} from "lucide-react";
import { getTempDaysLeft } from "@/lib/adminConstants";
import { t, type Lang } from "@/lib/i18n";
import { canAccessAdminDashboard } from "@/lib/routing";
import type { Employee } from "@/types/database";

interface FieldHeaderProps {
  employee: Employee;
  totalPoints: number;
  pointsPulse: boolean;
  lang: Lang;
  onChangeLang: (lang: Lang) => void;
  onEditName: () => void;
  onChangePassword: () => void;
  onLogout: () => void;
}

export function FieldHeader({
  employee,
  totalPoints,
  pointsPulse,
  lang,
  onChangeLang,
  onEditName,
  onChangePassword,
  onLogout,
}: FieldHeaderProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-emerald-950/15 bg-gradient-to-r from-emerald-900 via-emerald-800 to-emerald-700 text-white shadow-md">
      <div className="mx-auto max-w-[430px] px-3.5 py-2.5">
        {/* Top Row: Brand + EN|HI Toggle + Logout */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/25">
              <Sprout className="h-4 w-4" />
            </div>
            <span className="truncate text-sm font-bold tracking-tight">
              {t(lang, "appName")}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {canAccessAdminDashboard(employee.designation) && (
              <Link
                href="/admin"
                title="Open Team Console (/admin)"
                className="hidden items-center gap-1 rounded-lg bg-amber-400 px-2 py-1 text-[11px] font-extrabold text-emerald-950 shadow-xs transition hover:bg-amber-300 lg:inline-flex"
              >
                <LayoutDashboard className="h-3.5 w-3.5" />
                <span>Team Console</span>
              </Link>
            )}

            {/* Instant EN | हिंदी toggle */}
            <div
              role="group"
              aria-label="Language switcher"
              className="inline-flex rounded-lg bg-emerald-950/45 p-0.5 ring-1 ring-white/20"
            >
              <button
                type="button"
                onClick={() => onChangeLang("en")}
                className={`rounded-md px-2 py-1 text-[11px] font-bold leading-none transition ${
                  lang === "en"
                    ? "bg-white text-emerald-900 shadow-xs"
                    : "text-emerald-100 hover:text-white"
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => onChangeLang("hi")}
                className={`rounded-md px-2 py-1 text-[11px] font-bold leading-none transition ${
                  lang === "hi"
                    ? "bg-white text-emerald-900 shadow-xs"
                    : "text-emerald-100 hover:text-white"
                }`}
              >
                हिंदी
              </button>
            </div>

            <button
              type="button"
              onClick={onChangePassword}
              title={lang === "hi" ? "पासवर्ड बदलें" : "Change Password"}
              aria-label={lang === "hi" ? "पासवर्ड बदलें" : "Change Password"}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-white/15 text-white ring-1 ring-white/20 transition hover:bg-white/25"
            >
              <KeyRound className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={onLogout}
              title={t(lang, "logout")}
              aria-label={t(lang, "logout")}
              className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-white/15 px-2 text-[11px] font-bold text-white ring-1 ring-white/25 transition hover:bg-red-500/80 active:scale-95"
            >
              <LogOut className="h-3.5 w-3.5 shrink-0" />
              <span>{t(lang, "logout")}</span>
            </button>
          </div>
        </div>

        {/* Locked Employee Strip */}
        <div className="mt-2 flex items-center justify-between gap-2 rounded-xl bg-emerald-950/35 px-3 py-2 ring-1 ring-white/15">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <p className="truncate text-[13px] font-bold leading-tight text-white">
                {employee.name}
              </p>
              <button
                type="button"
                onClick={onEditName}
                title={lang === "hi" ? "नाम बदलें" : "Edit Name"}
                aria-label={lang === "hi" ? "नाम बदलें" : "Edit Name"}
                className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-white/15 px-1.5 py-0.5 text-[9px] font-bold text-emerald-50 ring-1 ring-white/25 transition hover:bg-white/25 active:scale-95"
              >
                <Pencil className="h-2.5 w-2.5" />
                <span>{lang === "hi" ? "नाम बदलें" : "Edit Name"}</span>
              </button>
              {(() => {
                const isTemp = String(employee.employment_type ?? "")
                  .toLowerCase()
                  .includes("temp");
                const daysLeft = isTemp
                  ? getTempDaysLeft(employee.access_expires_at)
                  : null;
                if (!isTemp || daysLeft === null) return null;
                return (
                  <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-amber-300/95 px-1.5 py-0.5 text-[9px] font-extrabold text-emerald-950">
                    <Clock className="h-2.5 w-2.5" />
                    {daysLeft >= 0 ? `Temp • ${daysLeft}d` : "Expired"}
                  </span>
                );
              })()}
            </div>
            <p className="mt-0.5 flex flex-wrap items-center gap-1 truncate text-[11px] font-medium text-emerald-100/95">
              <span className="rounded bg-white/15 px-1.5 py-0 text-[10px] font-bold text-white">
                {employee.designation}
              </span>
              <span>• {employee.region_name}</span>
              {employee.territory_name ? <span>• {employee.territory_name}</span> : null}
            </p>
          </div>

          <div
            className={`inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-400 px-2.5 py-1 text-emerald-950 shadow-xs transition-transform ${
              pointsPulse ? "scale-110 ring-2 ring-white" : "scale-100"
            }`}
          >
            <Award className="h-3.5 w-3.5 shrink-0" strokeWidth={2.5} />
            <span className="text-xs font-extrabold tabular-nums">
              {totalPoints}
            </span>
            <span className="text-[10px] font-bold uppercase opacity-90">
              {t(lang, "pts")}
            </span>
          </div>
        </div>
      </div>
    </header>
  );
}
