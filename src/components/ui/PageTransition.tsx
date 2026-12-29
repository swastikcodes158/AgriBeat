"use client";

import type { ReactNode } from "react";

interface PageTransitionProps {
  transitionKey: string;
  className?: string;
  children: ReactNode;
}

/**
 * Lightweight, compositor-only route/tab transition wrapper.
 * Animates ONLY `transform` and `opacity` (180ms ease-out), never layout properties.
 * Automatically disabled under `prefers-reduced-motion: reduce`.
 */
export function PageTransition({
  transitionKey,
  className = "",
  children,
}: PageTransitionProps) {
  return (
    <div key={transitionKey} className={`ab-page-enter ${className}`}>
      {children}
    </div>
  );
}
