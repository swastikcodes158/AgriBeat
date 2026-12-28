"use client";

import { LogOut, ShieldAlert } from "lucide-react";
import { StagedModal } from "@/components/ui/StagedModal";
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
  return (
    <StagedModal
      open
      onClose={onStay}
      ariaLabel={t(lang, "exitTitle")}
      maxWidthClass="max-w-[360px]"
      panelClassName="border border-slate-200 p-5"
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
    </StagedModal>
  );
}
