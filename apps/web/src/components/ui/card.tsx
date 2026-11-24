import * as React from "react";
import { cn } from "@/lib/utils";

type CardVariant = "surface" | "metric" | "worklist" | "form" | "inspector" | "warning";

interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  readonly variant?: CardVariant;
}

const cardVariantClasses: Record<CardVariant, string> = {
  surface: "erp-surface-card rounded-[var(--radius-card)] text-[var(--text-primary)]",
  metric:
    "erp-surface-card rounded-[var(--radius-card)] text-[var(--text-primary)] transition-colors",
  worklist:
    "erp-surface-card overflow-hidden rounded-[var(--radius-card)] text-[var(--text-primary)]",
  form: "erp-surface-card rounded-[var(--radius-card)] border-[var(--border-default)] text-[var(--text-primary)]",
  inspector: "erp-surface-subtle rounded-[var(--radius-card)] text-[var(--text-primary)]",
  warning:
    "rounded-[var(--radius-card)] border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--text-primary)]",
};

/** Semantic ERP surfaces distinguish worklists, KPI summaries, forms, and warnings cleanly. */
export function Card({ className, variant = "surface", ...props }: CardProps) {
  return (
    <div
      className={cn("min-w-0", cardVariantClasses[variant], className)}
      data-variant={variant}
      {...props}
    />
  );
}

export function CardHeader({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("flex flex-col space-y-1 px-4 py-3", className)} {...props} />;
}

export function CardTitle({ className, ...props }: React.HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h2
      className={cn(
        "text-sm font-semibold leading-snug tracking-tight text-[var(--text-primary)] sm:text-base",
        className,
      )}
      {...props}
    />
  );
}

export function CardDescription({
  className,
  ...props
}: React.HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cn("text-xs text-[var(--text-secondary)]", className)} {...props} />;
}

export function CardContent({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("px-4 pb-3.5 pt-0", className)} {...props} />;
}
