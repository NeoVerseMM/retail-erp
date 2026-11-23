import * as React from "react";
import { cn } from "@/lib/utils";

type CardVariant = "surface" | "metric" | "worklist" | "form" | "inspector" | "warning";

interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  readonly variant?: CardVariant;
}

const cardVariantClasses: Record<CardVariant, string> = {
  surface:
    "rounded-xl border border-slate-200 bg-white text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:shadow-none",
  metric:
    "rounded-xl border border-slate-200 border-t-2 border-t-slate-900 bg-white text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-slate-700 dark:border-t-sky-400 dark:bg-slate-900 dark:text-slate-100 dark:shadow-none",
  worklist:
    "rounded-xl border border-slate-200 bg-white text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:shadow-none",
  form: "rounded-xl border border-slate-300 bg-white text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100 dark:shadow-none",
  inspector:
    "rounded-xl border border-slate-200 bg-slate-50 text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100",
  warning:
    "rounded-xl border border-amber-300 bg-amber-50 text-slate-900 dark:border-amber-700 dark:bg-amber-950/30 dark:text-slate-100",
};

/** Semantic ERP surfaces prevent visually identical generic card grids. */
export function Card({ className, variant = "surface", ...props }: CardProps) {
  return (
    <div className={cn(cardVariantClasses[variant], className)} data-variant={variant} {...props} />
  );
}

export function CardHeader({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("flex flex-col space-y-1.5 p-6", className)} {...props} />;
}

export function CardTitle({ className, ...props }: React.HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h2
      className={cn(
        "text-xl font-semibold leading-snug tracking-tight text-slate-900 dark:text-slate-100",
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
  return <p className={cn("text-sm text-slate-600 dark:text-slate-300", className)} {...props} />;
}

export function CardContent({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("p-6 pt-0", className)} {...props} />;
}
