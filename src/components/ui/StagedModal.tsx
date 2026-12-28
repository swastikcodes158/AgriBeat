"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

interface StagedModalProps {
  open: boolean;
  onClose: () => void;
  ariaLabel: string;
  variant?: "center" | "drawer-right" | "bottom-sheet";
  maxWidthClass?: string;
  closeOnBackdrop?: boolean;
  panelClassName?: string;
  children: ReactNode;
}

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "[tabindex]:not([tabindex='-1'])",
].join(",");

/**
 * Shared "Stage the Focus" modal wrapper:
 * - Beat 1: Backdrop fades in (~120ms)
 * - Beat 2: Panel enters subtly (scale/translateY) over ~200ms
 * - Marks background `[data-app-shell]` as `inert` + `aria-hidden` while open
 * - Traps Tab focus inside the modal and restores focus to the trigger on close
 * - Honors `prefers-reduced-motion: reduce`
 */
export function StagedModal({
  open,
  onClose,
  ariaLabel,
  variant = "center",
  maxWidthClass = "max-w-lg",
  closeOnBackdrop = true,
  panelClassName = "",
  children,
}: StagedModalProps) {
  const [mounted, setMounted] = useState(false);
  const [backdropShown, setBackdropShown] = useState(false);
  const [panelShown, setPanelShown] = useState(false);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) {
      const t = window.setTimeout(() => {
        setBackdropShown(false);
        setPanelShown(false);
        setMounted(false);
      }, 0);
      return () => window.clearTimeout(t);
    }

    returnFocusRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    const mountTimer = window.setTimeout(() => {
      setMounted(true);
    }, 0);

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (prefersReduced) {
      const immediate = window.setTimeout(() => {
        setBackdropShown(true);
        setPanelShown(true);
      }, 0);
      return () => {
        window.clearTimeout(mountTimer);
        window.clearTimeout(immediate);
      };
    }

    // Two-beat entry: backdrop fades first, then dialog panel enters
    const raf = window.requestAnimationFrame(() => {
      setBackdropShown(true);
    });
    const beat2 = window.setTimeout(() => {
      setPanelShown(true);
    }, 90);

    return () => {
      window.clearTimeout(mountTimer);
      window.cancelAnimationFrame(raf);
      window.clearTimeout(beat2);
    };
  }, [open]);

  // Apply `inert` + `aria-hidden` to background app shell while open & trap focus
  useEffect(() => {
    if (!open || !mounted) return;

    const shells = Array.from(
      document.querySelectorAll<HTMLElement>("[data-app-shell]")
    );
    const prevInert = shells.map((el) => el.inert);
    const prevAriaHidden = shells.map((el) => el.getAttribute("aria-hidden"));

    shells.forEach((el) => {
      el.inert = true;
      el.setAttribute("aria-hidden", "true");
    });

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    // Move initial focus inside panel
    const focusTimer = window.setTimeout(() => {
      const panel = panelRef.current;
      if (!panel) return;
      const focusable = panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR);
      if (focusable.length > 0) {
        focusable[0].focus({ preventScroll: true });
      } else {
        panel.focus({ preventScroll: true });
      }
    }, 40);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (e.key !== "Tab") return;
      const panel = panelRef.current;
      if (!panel) return;
      const focusable = Array.from(
        panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
      ).filter((el) => el.offsetParent !== null);
      if (focusable.length === 0) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey) {
        if (
          document.activeElement === first ||
          !panel.contains(document.activeElement)
        ) {
          e.preventDefault();
          last.focus();
        }
      } else if (
        document.activeElement === last ||
        !panel.contains(document.activeElement)
      ) {
        e.preventDefault();
        first.focus();
      }
    };

    window.addEventListener("keydown", onKeyDown, true);

    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener("keydown", onKeyDown, true);
      document.body.style.overflow = prevOverflow;
      shells.forEach((el, idx) => {
        el.inert = prevInert[idx];
        const prevAttr = prevAriaHidden[idx];
        if (prevAttr === null) el.removeAttribute("aria-hidden");
        else el.setAttribute("aria-hidden", prevAttr);
      });
      if (returnFocusRef.current && document.contains(returnFocusRef.current)) {
        returnFocusRef.current.focus({ preventScroll: true });
      }
    };
  }, [mounted, open]);

  if (!open || !mounted || typeof document === "undefined") return null;

  const wrapperLayout =
    variant === "drawer-right"
      ? "fixed inset-0 z-50 flex justify-end"
      : variant === "bottom-sheet"
        ? "fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
        : "fixed inset-0 z-50 flex items-center justify-center p-4";

  const panelBase =
    variant === "drawer-right"
      ? `flex h-full w-full ${maxWidthClass} flex-col bg-white shadow-2xl transition-all duration-[210ms] ease-out`
      : variant === "bottom-sheet"
        ? `flex max-h-[88vh] w-full ${maxWidthClass} flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl transition-all duration-[210ms] ease-out`
        : `flex max-h-[90vh] w-full ${maxWidthClass} flex-col overflow-hidden rounded-3xl bg-white shadow-2xl transition-all duration-[200ms] ease-out`;

  const panelMotion =
    variant === "drawer-right"
      ? panelShown
        ? "opacity-100 translate-x-0"
        : "opacity-0 translate-x-6"
      : panelShown
        ? "opacity-100 translate-y-0 scale-100"
        : "opacity-0 translate-y-2.5 scale-[0.96]";

  return createPortal(
    <div
      className={wrapperLayout}
      onClick={() => {
        if (closeOnBackdrop) onClose();
      }}
    >
      {/* Beat 1: Backdrop */}
      <div
        aria-hidden="true"
        className={`fixed inset-0 bg-slate-950/50 backdrop-blur-[2px] transition-opacity duration-[120ms] ease-out ${
          backdropShown ? "opacity-100" : "opacity-0"
        }`}
      />

      {/* Beat 2: Modal Panel */}
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel}
        tabIndex={-1}
        className={`relative z-10 outline-none ${panelBase} ${panelMotion} ${panelClassName}`}
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>,
    document.body
  );
}
