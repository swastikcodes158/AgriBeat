"use client";

import {
  ClipboardPlus,
  LayoutDashboard,
  MapPin,
  ShoppingCart,
  Trophy,
} from "lucide-react";
import { t, type Lang } from "@/lib/i18n";

export type FieldTab =
  | "dashboard"
  | "survey"
  | "orders"
  | "beat"
  | "leaderboard";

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
    { id: "orders", label: t(lang, "tabSalesOrders"), icon: ShoppingCart },
    { id: "beat", label: t(lang, "tabMyBeat"), icon: MapPin },
    { id: "leaderboard", label: t(lang, "tabLeaderboard"), icon: Trophy },
  ];

  const activeIndex = Math.max(
    0,
    tabs.findIndex((tab) => tab.id === activeTab)
  );

  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_16px_rgba(15,23,42,0.06)] backdrop-blur">
      <div className="relative mx-auto grid max-w-[430px] grid-cols-5">
        {/* Tap Pill Glide sliding indicator */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 w-1/5 px-1 py-1.5 transition-transform duration-[250ms] ease-out will-change-transform"
          style={{
            transform: `translate3d(${activeIndex * 100}%, 0, 0)`,
          }}
        >
          <div className="h-full w-full rounded-2xl bg-emerald-100/85 ring-1 ring-emerald-200/70" />
          <span className="absolute -top-0.5 left-1/2 h-0.5 w-7 -translate-x-1/2 rounded-full bg-emerald-700" />
        </div>

        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChangeTab(tab.id)}
              className={`relative z-10 flex min-h-[58px] min-w-0 flex-col items-center justify-center gap-0.5 px-0.5 py-2 transition-colors duration-200 ${
                active
                  ? "text-emerald-900"
                  : "text-slate-500 hover:text-slate-700"
              }`}
            >
              <Icon className="h-[18px] w-[18px]" strokeWidth={active ? 2.4 : 2} />
              <span
                className={`max-w-full truncate text-[9px] leading-tight ${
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
