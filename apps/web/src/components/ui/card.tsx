import * as React from "react";
import { GlassSurface } from "@/components/liquid-glass";
import { cn } from "@/lib/utils";

type CardVariant = "surface" | "metric" | "worklist" | "form" | "inspector" | "warning" | "glass";

interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  readonly variant?: CardVariant;
  /** Enables calm hover surface/border transition for clickable cards; static cards stay un-animated. */
  readonly interactive?: boolean;
}

const cardVariantClasses: Record<CardVariant, string> = {
  surface: "erp-surface-card rounded-[var(--radius-card)] text-[var(--text-primary)]",
  metric: "erp-surface-card rounded-[var(--radius-card)] text-[var(--text-primary)]",
  worklist:
    "erp-surface-card overflow-hidden rounded-[var(--radius-card)] text-[var(--text-primary)]",
  form: "erp-surface-card rounded-[var(--radius-card)] text-[var(--text-primary)]",
  inspector: "erp-surface-subtle rounded-[var(--radius-card)] text-[var(--text-primary)]",
  warning:
    "rounded-[var(--radius-card)] border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--text-primary)]",
  glass:
    "erp-lg-host erp-glass-card relative overflow-hidden rounded-[var(--radius-card-lg,1.5rem)] text-[var(--text-primary)]",
};

/** Semantic ERP surfaces distinguish worklists, KPI summaries, forms, warnings, and optical glass spotlights cleanly. */
export function Card({
  className,
  variant = "surface",
  interactive = false,
  children,
  ...props
}: CardProps) {
  return (
    <div
      className={cn(
        "max-w-full min-w-0",
        cardVariantClasses[variant],
        interactive &&
          variant !== "glass" &&
          "erp-card-interactive hover:border-[var(--border-default)]/80 hover:bg-[var(--bg-surface-elevated)]",
        className,
      )}
      data-variant={variant}
      data-interactive={interactive && variant !== "glass" ? "true" : undefined}
      {...props}
    >
      {variant === "glass" ? <GlassSurface kind="card" radius={24} /> : null}
      {children}
    </div>
  );
}

export function CardHeader({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      data-card-header="true"
      className={cn("flex min-w-0 flex-col space-y-0.5 px-4 py-2.5 sm:py-3", className)}
      {...props}
    />
  );
}

export function CardTitle({ className, ...props }: React.HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h2 className={cn("erp-type-section-title text-[var(--text-primary)]", className)} {...props} />
  );
}

export function CardDescription({
  className,
  ...props
}: React.HTMLAttributes<HTMLParagraphElement>) {
  return (
    <p className={cn("erp-type-helper-text text-[var(--text-secondary)]", className)} {...props} />
  );
}

export function CardContent({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("min-w-0 px-4 py-4 [[data-card-header]+&]:pt-0", className)}
      {...props}
    />
  );
}
