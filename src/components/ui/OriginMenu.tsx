"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";

const OriginMenuCloseContext = createContext<() => void>(() => {});

export function useOriginMenuClose(): () => void {
  return useContext(OriginMenuCloseContext);
}

export interface OriginMenuItem {
  id: string;
  label: string;
  icon?: ReactNode;
  active?: boolean;
  danger?: boolean;
  dividerBefore?: boolean;
  href?: string;
  onSelect?: () => void;
}

interface OriginMenuProps {
  triggerContent: ReactNode;
  triggerClassName?: string;
  onTriggerNode?: (el: HTMLButtonElement | null) => void;
  align?: "left" | "right";
  menuWidthPx?: number;
  menuWidthClass?: string;
  ariaLabel: string;
  header?: ReactNode;
  items: OriginMenuItem[];
  onNavigate?: (href: string) => void;
}

/**
 * Origin-aware portal popover/dropdown menu:
 * - Renders in `document.body` with `position: fixed`, high `z-index`, and
 *   viewport-clamped coordinates so it NEVER overlaps or clips against header buttons.
 * - Captures trigger's `getBoundingClientRect()` on open and sets exact CSS
 *   `transform-origin` so the menu expands from and collapses back into its trigger.
 * - Supports Escape, outside click, resize/scroll close, and focus return.
 */
export function OriginMenu({
  triggerContent,
  triggerClassName = "",
  onTriggerNode,
  align = "right",
  menuWidthPx = 248,
  menuWidthClass = "w-60",
  ariaLabel,
  header,
  items,
  onNavigate,
}: OriginMenuProps) {
  const [open, setOpen] = useState(false);
  const [visible, setVisible] = useState(false);
  const [rendered, setRendered] = useState(false);
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    origin: string;
  }>({
    top: 64,
    left: 16,
    origin: align === "right" ? "top right" : "top left",
  });
  const triggerRectRef = useRef<DOMRect | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const closeTimerRef = useRef<number | null>(null);

  const closeMenu = useCallback((returnFocus = false) => {
    setOpen(false);
    setVisible(false);
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    closeTimerRef.current = window.setTimeout(
      () => {
        setRendered(false);
        if (returnFocus) {
          triggerRef.current?.focus({ preventScroll: true });
        }
      },
      reduced ? 0 : 140
    );
  }, []);

  const closeAndReturn = useCallback(() => {
    closeMenu(true);
  }, [closeMenu]);

  const computePortalPosition = useCallback(
    (tRect: DOMRect, panelWidth: number) => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const edgePad = 12;
      const rawLeft = align === "right" ? tRect.right - panelWidth : tRect.left;
      const clampedLeft = Math.max(
        edgePad,
        Math.min(vw - panelWidth - edgePad, rawLeft)
      );
      const rawTop = tRect.bottom + 8;
      const clampedTop = Math.max(edgePad, Math.min(vh - 160, rawTop));
      const originX = tRect.left + tRect.width / 2 - clampedLeft;
      const originY = Math.min(0, tRect.top + tRect.height / 2 - clampedTop);
      return {
        top: Math.round(clampedTop),
        left: Math.round(clampedLeft),
        origin: `${Math.round(originX)}px ${Math.round(originY)}px`,
      };
    },
    [align]
  );

  const handleToggle = useCallback(
    (e: React.MouseEvent<HTMLButtonElement>) => {
      if (open) {
        closeMenu(true);
        return;
      }
      if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
      const rect = e.currentTarget.getBoundingClientRect();
      triggerRectRef.current = rect;
      setCoords(computePortalPosition(rect, menuWidthPx));
      setRendered(true);
      setOpen(true);
    },
    [closeMenu, computePortalPosition, menuWidthPx, open]
  );

  useLayoutEffect(() => {
    if (!open || !rendered) return;
    const menuEl = menuRef.current;
    const tRect = triggerRectRef.current;
    if (menuEl && tRect) {
      const mRect = menuEl.getBoundingClientRect();
      setCoords(computePortalPosition(tRect, mRect.width || menuWidthPx));
    }
    const raf = window.requestAnimationFrame(() => setVisible(true));
    return () => window.cancelAnimationFrame(raf);
  }, [computePortalPosition, menuWidthPx, open, rendered]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (
        menuRef.current?.contains(target) ||
        triggerRef.current?.contains(target)
      ) {
        return;
      }
      closeMenu(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closeMenu(true);
      }
    };
    const onViewportChange = () => closeMenu(false);

    document.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", onViewportChange);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", onViewportChange);
    };
  }, [closeMenu, open]);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    };
  }, []);

  return (
    <div className="relative inline-flex shrink-0">
      <button
        ref={(el) => {
          triggerRef.current = el;
          onTriggerNode?.(el);
        }}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={handleToggle}
        className={triggerClassName}
      >
        {triggerContent}
      </button>

      {rendered &&
        typeof document !== "undefined" &&
        createPortal(
          <OriginMenuCloseContext.Provider value={closeAndReturn}>
            <div
              ref={menuRef}
              role="menu"
              aria-label={ariaLabel}
              style={{
                position: "fixed",
                top: `${coords.top}px`,
                left: `${coords.left}px`,
                transformOrigin: coords.origin,
              }}
              className={`z-[80] ${menuWidthClass} max-w-[calc(100vw-24px)] overflow-hidden rounded-2xl border border-slate-200 bg-white p-1.5 text-slate-900 shadow-2xl shadow-slate-950/25 transition-all duration-[160ms] ease-out ${
                visible
                  ? "opacity-100 scale-100 translate-y-0"
                  : "pointer-events-none opacity-0 scale-[0.92] -translate-y-1"
              }`}
            >
              {header}
              <div className={header ? "space-y-0.5 pt-1" : "space-y-0.5"}>
                {items.map((item) => (
                  <div key={item.id}>
                    {item.dividerBefore && (
                      <div className="my-1 border-t border-slate-100" />
                    )}
                    <button
                      role="menuitem"
                      type="button"
                      onClick={() => {
                        closeMenu(true);
                        if (item.href && onNavigate) {
                          onNavigate(item.href);
                        } else {
                          item.onSelect?.();
                        }
                      }}
                      className={`flex w-full items-center gap-2.5 whitespace-nowrap rounded-xl px-3 py-2 text-left text-xs font-bold transition ${
                        item.danger
                          ? "text-rose-700 hover:bg-rose-50"
                          : item.active
                            ? "bg-emerald-50 text-emerald-900"
                            : "text-slate-700 hover:bg-slate-100"
                      }`}
                    >
                      {item.icon}
                      <span>{item.label}</span>
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </OriginMenuCloseContext.Provider>,
          document.body
        )}
    </div>
  );
}
