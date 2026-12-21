"use client";

import { useEffect, useRef, useState } from "react";

interface OdometerNumberProps {
  value: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  durationMs?: number;
  formatIndian?: boolean;
  className?: string;
}

/**
 * Lightweight GPU-friendly number counter using requestAnimationFrame (~600ms ease-out).
 * Immediately displays the final value when prefers-reduced-motion is enabled.
 */
export function OdometerNumber({
  value,
  decimals = 0,
  prefix = "",
  suffix = "",
  durationMs = 600,
  formatIndian = true,
  className,
}: OdometerNumberProps) {
  const safeTarget = Number.isFinite(value) ? value : 0;
  const [displayValue, setDisplayValue] = useState<number>(safeTarget);
  const prevValueRef = useRef<number>(0);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const prefersReduced = window.matchMedia?.(
      "(prefers-reduced-motion: reduce)"
    ).matches;

    if (prefersReduced || durationMs <= 0) {
      prevValueRef.current = safeTarget;
      const timer = window.setTimeout(() => setDisplayValue(safeTarget), 0);
      return () => window.clearTimeout(timer);
    }

    const from = prevValueRef.current;
    const to = safeTarget;
    if (from === to) {
      return;
    }

    let rafId = 0;
    const startTime = performance.now();

    const step = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / durationMs);
      // Cubic ease-out
      const eased = 1 - Math.pow(1 - progress, 3);
      const current = from + (to - from) * eased;

      if (progress < 1) {
        setDisplayValue(current);
        rafId = window.requestAnimationFrame(step);
      } else {
        setDisplayValue(to);
        prevValueRef.current = to;
      }
    };

    rafId = window.requestAnimationFrame(step);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [durationMs, safeTarget]);

  const rounded =
    decimals > 0
      ? Number(displayValue.toFixed(decimals))
      : Math.round(displayValue);

  const formatted = formatIndian
    ? rounded.toLocaleString("en-IN", {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      })
    : rounded.toFixed(decimals);

  return (
    <span className={className}>
      {prefix}
      {formatted}
      {suffix}
    </span>
  );
}
