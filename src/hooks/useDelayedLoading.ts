"use client";

import { useEffect, useState } from "react";

/**
 * Returns `true` only after `active` stays true for `delayMs` (default 150ms)
 * so fast cached reads never flicker spinners or sync indicators.
 */
export function useDelayedLoading(active: boolean, delayMs = 150): boolean {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!active) {
      const reset = window.setTimeout(() => setVisible(false), 0);
      return () => window.clearTimeout(reset);
    }
    const timer = window.setTimeout(() => setVisible(true), delayMs);
    return () => window.clearTimeout(timer);
  }, [active, delayMs]);

  return visible;
}
