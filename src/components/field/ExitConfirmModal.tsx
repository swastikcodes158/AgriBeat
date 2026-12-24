"use client";

import { useEffect } from "react";
import { LogOut, ShieldAlert } from "lucide-react";
import { t, type Lang } from "@/lib/i18n";

interface ExitConfirmModalProps {
  lang: Lang;
  onStay: () => void;
  onLogout: () => void;
}

export function ExitConfirmModal({
  lang,
  onStay,
  onLogout,
}: ExitConfirmModalProps) {
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]"
      onClick={onStay}
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="exit-confirm-title"
    >
      <div
        className="w-full max-w-[360px] overflow-hidden rounded-3xl border border-slate-200 bg-white p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-100 text-amber-700">
          <ShieldAlert className="h-6 w-6" />
        </div>

        <h2
          id="exit-confirm-title"
          className="mt-3 text-center text-base font-extrabold text-slate-900"
        >
          {t(lang, "exitTitle")}
        </h2>

        <p className="mt-1.5 text-center text-xs leading-relaxed text-slate-600">
          {t(lang, "exitMessage")}
        </p>

        <div className="mt-5 flex flex-col gap-2">
          <button
            type="button"
            onClick={onStay}
            className="w-full rounded-xl bg-emerald-700 px-4 py-3 text-xs font-extrabold text-white shadow-sm transition hover:bg-emerald-800 active:scale-[0.98]"
          >
            {t(lang, "exitStayBtn")}
          </button>

          <button
            type="button"
            onClick={onLogout}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-extrabold text-red-700 transition hover:bg-red-100 active:scale-[0.98]"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>{t(lang, "exitLogoutBtn")}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
