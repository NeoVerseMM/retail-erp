import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import {
  AppleSemanticFillGlyph,
  type AppleSemanticFillKind,
} from "@/components/ui/apple-fill-icons";
import { cn } from "@/lib/utils";

const alertVariants = cva(
  "erp-alert relative w-full rounded-[var(--radius-card)] border px-3.5 py-3 text-[var(--text-primary)]",
  {
    variants: {
      variant: {
        default: "",
        success: "",
        warning: "",
        destructive: "",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

type AlertVariantKey = NonNullable<VariantProps<typeof alertVariants>["variant"]>;

const ALERT_FILL_KIND: Record<AlertVariantKey, AppleSemanticFillKind> = {
  default: "info",
  success: "success",
  warning: "warning",
  destructive: "danger",
};

export interface AlertProps
  extends React.HTMLAttributes<HTMLDivElement>, VariantProps<typeof alertVariants> {
  readonly hideIcon?: boolean;
  /** Optional tappable recovery action pill rendered on the trailing side of the alert. */
  readonly action?: React.ReactNode;
}

export function Alert({
  className,
  variant,
  hideIcon = false,
  action,
  children,
  ...props
}: AlertProps) {
  const resolvedVariant: AlertVariantKey = variant ?? "default";

  return (
    <div
      role="alert"
      data-alert-variant={resolvedVariant}
      className={cn(alertVariants({ variant: resolvedVariant }), className)}
      {...props}
    >
      {!hideIcon ? (
        <span
          aria-hidden="true"
          className="erp-alert-icon-well pointer-events-none inline-flex size-8 shrink-0 items-center justify-center rounded-full"
        >
          <AppleSemanticFillGlyph kind={ALERT_FILL_KIND[resolvedVariant]} className="size-[18px]" />
        </span>
      ) : null}
      {action ? (
        <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-3 gap-y-2.5">
          <div className="min-w-[min(100%,15rem)] basis-60 flex-1">{children}</div>
          <div className="max-w-full shrink-0">{action}</div>
        </div>
      ) : (
        <div className="min-w-0 flex-1">{children}</div>
      )}
    </div>
  );
}

export function AlertTitle({ className, ...props }: React.HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h3
      className={cn("erp-type-body-strong mb-0.5 last:mb-0 text-[var(--text-primary)]", className)}
      {...props}
    />
  );
}

export function AlertDescription({
  className,
  ...props
}: React.HTMLAttributes<HTMLParagraphElement>) {
  return (
    <div
      data-alert-description=""
      className={cn("erp-type-body text-[var(--text-secondary)]", className)}
      {...props}
    />
  );
}
