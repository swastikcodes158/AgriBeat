"use client";

interface CheckmarkDrawProps {
  size?: number;
  strokeColor?: string;
  bgColor?: string;
  className?: string;
}

/**
 * Lightweight animated SVG checkmark ring (`stroke-dashoffset` draw ~350-450ms).
 * Automatically renders statically when `prefers-reduced-motion: reduce` is active.
 */
export function CheckmarkDraw({
  size = 76,
  strokeColor = "#059669",
  bgColor = "#ecfdf5",
  className = "",
}: CheckmarkDrawProps) {
  return (
    <div
      className={`flex items-center justify-center ${className}`}
      style={{ width: size, height: size }}
    >
      <svg
        viewBox="0 0 60 60"
        width={size}
        height={size}
        aria-hidden="true"
      >
        <circle
          cx="30"
          cy="30"
          r="26"
          fill={bgColor}
          stroke={strokeColor}
          strokeWidth="4"
          strokeLinecap="round"
          className="ab-circle-anim"
        />
        <path
          d="M18 31 L26 39 L43 22"
          fill="none"
          stroke={strokeColor}
          strokeWidth="4.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="ab-check-anim"
        />
      </svg>
    </div>
  );
}
