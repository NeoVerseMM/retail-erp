import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const alertVariants = cva(
  "erp-type-body relative w-full rounded-[var(--radius-control)] border border-transparent px-3 py-2.5",
  {
    variants: {
      variant: {
        default: "bg-[var(--status-info-bg)] text-[var(--text-primary)]",
        success: "bg-[var(--status-success-bg)] text-[var(--status-success-fg)]",
        warning: "bg-[var(--status-warning-bg)] text-[var(--status-warning-fg)]",
        destructive: "bg-[var(--status-danger-bg)] text-[var(--status-danger-fg)]",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

export interface AlertProps
  extends React.HTMLAttributes<HTMLDivElement>, VariantProps<typeof alertVariants> {}

export function Alert({ className, variant, ...props }: AlertProps) {
  return <div role="alert" className={cn(alertVariants({ variant }), className)} {...props} />;
}

export function AlertTitle({ className, ...props }: React.HTMLAttributes<HTMLHeadingElement>) {
  return <h3 className={cn("erp-type-body-strong mb-0.5 text-inherit", className)} {...props} />;
}

export function AlertDescription({
  className,
  ...props
}: React.HTMLAttributes<HTMLParagraphElement>) {
  return <div className={cn("erp-type-body text-inherit", className)} {...props} />;
}
