"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { GlassSurface } from "./glass-surface";

export interface GlassCardProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Corner radius in CSS px (`24` default, matching Liquid Mist v3.4 card geometry). */
  readonly radius?: number;
  /** Optional tinted accent surface instead of frosted neutral clear glass. */
  readonly material?: "clear" | "tinted";
}

/**
 * Liquid Glass v3.4 `GlassCard` — optical frosted glass card with radial inward rim pull,
 * crisp 3.2px frost, 1.5x backdrop vibrancy, and static hover posture (a card holds content;
 * it does not swell like a button).
 *
 * Reserve for visual KPI/summary spotlights over atmospheric or colored backdrops; operational
 * ERP ledgers, tables, POS tiles, and forms must continue using opaque Layer A `<Card variant="surface">`.
 */
export const GlassCard = React.forwardRef<HTMLDivElement, GlassCardProps>(
  ({ radius = 24, material = "clear", className, children, ...props }, ref) => {
    return (
      <div
        ref={ref}
        data-glass-card="true"
        data-glass-material={material}
        className={cn(
          "erp-lg-host erp-glass-card relative max-w-full min-w-0 overflow-hidden rounded-[var(--radius-card-lg,1.5rem)] p-5 text-[var(--text-primary)]",
          material === "tinted" && "erp-glass-card-tinted",
          className,
        )}
        {...props}
      >
        <GlassSurface kind={material === "tinted" ? "primary" : "card"} radius={radius} />
        <div className="relative z-10">{children}</div>
      </div>
    );
  },
);
GlassCard.displayName = "GlassCard";
