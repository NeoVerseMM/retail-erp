import * as React from "react";
import { cn } from "@/lib/utils";

type CardVariant = "surface" | "metric" | "worklist" | "form" | "inspector" | "warning";

interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  readonly variant?: CardVariant;
}

const cardVariantClasses: Record<CardVariant, string> = {
  surface: "erp-glass-card rounded-xl text-[var(--text-primary)]",
  metric:
    "erp-glass-card rounded-xl border-t-2 border-t-blue-600 text-[var(--text-primary)] dark:border-t-blue-400",
  worklist: "erp-glass-card rounded-xl text-[var(--text-primary)]",
  form: "erp-glass-card rounded-xl border-[var(--border-default)] text-[var(--text-primary)]",
  inspector: "erp-glass-subtle rounded-xl text-[var(--text-primary)]",
  warning:
    "rounded-xl border border-amber-300/80 bg-amber-50/80 text-[var(--text-primary)] shadow-[inset_0_1px_0_rgba(255,255,255,0.65)] backdrop-blur-md dark:border-amber-500/40 dark:bg-amber-950/40 dark:shadow-none",
};

/** Semantic ERP surfaces prevent visually identical generic card grids. */
export function Card({ className, variant = "surface", ...props }: CardProps) {
  return (
    <div className={cn(cardVariantClasses[variant], className)} data-variant={variant} {...props} />
  );
}

export function CardHeader({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("flex flex-col space-y-1 px-4 py-3", className)} {...props} />;
}

export function CardTitle({ className, ...props }: React.HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h2
      className={cn(
        "text-sm font-semibold leading-snug tracking-tight text-slate-900 sm:text-base dark:text-slate-100",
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
  return <p className={cn("text-xs text-slate-600 dark:text-slate-300", className)} {...props} />;
}

export function CardContent({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("px-4 pb-3.5 pt-0", className)} {...props} />;
}
