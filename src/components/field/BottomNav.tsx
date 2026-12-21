"use client";

import { ClipboardPlus, LayoutDashboard, MapPin, Trophy } from "lucide-react";
import { t, type Lang } from "@/lib/i18n";

export type FieldTab = "dashboard" | "survey" | "beat" | "leaderboard";

interface BottomNavProps {
  activeTab: FieldTab;
  lang: Lang;
  onChangeTab: (tab: FieldTab) => void;
}

export function BottomNav({ activeTab, lang, onChangeTab }: BottomNavProps) {
  const tabs: Array<{
    id: FieldTab;
    label: string;
    icon: typeof ClipboardPlus;
  }> = [
    { id: "dashboard", label: t(lang, "tabDashboard"), icon: LayoutDashboard },
    { id: "survey", label: t(lang, "tabNewSurvey"), icon: ClipboardPlus },
    { id: "beat", label: t(lang, "tabMyBeat"), icon: MapPin },
    { id: "leaderboard", label: t(lang, "tabLeaderboard"), icon: Trophy },
  ];

  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_16px_rgba(15,23,42,0.06)] backdrop-blur">
      <div className="mx-auto grid max-w-[430px] grid-cols-4">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChangeTab(tab.id)}
              className={`relative flex min-h-[58px] min-w-0 flex-col items-center justify-center gap-0.5 px-0.5 py-2 transition ${
                active
                  ? "text-emerald-800"
                  : "text-slate-500 hover:text-slate-700"
              }`}
            >
              {active && (
                <span className="absolute top-0 h-0.5 w-8 rounded-full bg-emerald-700" />
              )}
              <div
                className={`flex h-7 w-10 items-center justify-center rounded-full transition ${
                  active ? "bg-emerald-100" : "bg-transparent"
                }`}
              >
                <Icon className="h-[17px] w-[17px]" strokeWidth={active ? 2.4 : 2} />
              </div>
              <span
                className={`max-w-full truncate text-[10px] leading-tight ${
                  active ? "font-bold" : "font-medium"
                }`}
              >
                {tab.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
