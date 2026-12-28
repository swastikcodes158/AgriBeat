"use client";

import { useCallback, useEffect, useRef } from "react";

// Session-only in-memory store (cleared automatically on page reload / reopen)
const memoryStore = new Map<string, number>();

export function saveScrollPosition(key: string, offset?: number): void {
  if (typeof window === "undefined") return;
  const value = Math.max(0, Math.round(offset ?? window.scrollY ?? 0));
  memoryStore.set(key, value);
}

export function readScrollPosition(key: string): number {
  return memoryStore.get(key) ?? 0;
}

export function resetScrollPosition(key: string): void {
  memoryStore.set(key, 0);
}

/**
 * Restores and saves `window.scrollY` strictly within the current session
 * while switching tabs. Always starts at `0` on a fresh page load/reopen.
 */
export function useScrollPreservation(key: string, ready = true) {
  const prevKeyRef = useRef<string | null>(null);

  useEffect(() => {
    const onScroll = () => {
      saveScrollPosition(key, window.scrollY);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
    };
  }, [key]);

  useEffect(() => {
    if (!ready) return;
    if (prevKeyRef.current === key) return;
    prevKeyRef.current = key;

    const target = readScrollPosition(key);
    const raf1 = window.requestAnimationFrame(() => {
      const raf2 = window.requestAnimationFrame(() => {
        window.scrollTo({ top: target, behavior: "auto" });
      });
      return () => window.cancelAnimationFrame(raf2);
    });
    return () => window.cancelAnimationFrame(raf1);
  }, [key, ready]);

  const saveNow = useCallback(() => {
    saveScrollPosition(key, window.scrollY);
  }, [key]);

  const resetNow = useCallback(() => {
    resetScrollPosition(key);
    window.scrollTo({ top: 0, behavior: "auto" });
  }, [key]);

  return { saveNow, resetNow };
}
