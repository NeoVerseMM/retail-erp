import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const alertVariants = cva("relative w-full rounded-lg border px-3 py-2.5 text-xs sm:text-[13px]", {
  variants: {
    variant: {
      default:
        "border-blue-200/80 bg-blue-50/75 text-slate-800 backdrop-blur-sm dark:border-blue-500/35 dark:bg-blue-950/40 dark:text-slate-100",
      destructive:
        "border-rose-300/80 bg-rose-50/80 text-rose-950 backdrop-blur-sm dark:border-rose-500/45 dark:bg-rose-950/55 dark:text-rose-100",
    },
  },
  defaultVariants: {
    variant: "default",
  },
});

export interface AlertProps
  extends React.HTMLAttributes<HTMLDivElement>, VariantProps<typeof alertVariants> {}

export function Alert({ className, variant, ...props }: AlertProps) {
  return <div role="alert" className={cn(alertVariants({ variant }), className)} {...props} />;
}

export function AlertTitle({ className, ...props }: React.HTMLAttributes<HTMLHeadingElement>) {
  return <h3 className={cn("mb-0.5 font-semibold leading-snug", className)} {...props} />;
}

export function AlertDescription({
  className,
  ...props
}: React.HTMLAttributes<HTMLParagraphElement>) {
  return <div className={cn("text-xs leading-relaxed sm:text-[13px]", className)} {...props} />;
}
