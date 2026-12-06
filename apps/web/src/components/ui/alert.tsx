import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { StatusMicroIcon, type StatusIconKind } from "@/components/erp-ui/status-badge";
import { cn } from "@/lib/utils";

const alertVariants = cva(
  "erp-type-body relative w-full overflow-hidden rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-2.5 pe-3.5 text-[var(--text-primary)] before:absolute before:inset-y-0 before:start-0 before:w-[3px] before:content-['']",
  {
    variants: {
      variant: {
        default: "before:bg-[var(--status-info-fg)]",
        success: "before:bg-[var(--status-success-fg)]",
        warning: "before:bg-[var(--status-warning-fg)]",
        destructive: "before:bg-[var(--status-danger-fg)]",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

type AlertVariantKey = NonNullable<VariantProps<typeof alertVariants>["variant"]>;

const ALERT_ICON_META: Record<
  AlertVariantKey,
  { readonly kind: StatusIconKind; readonly colorClass: string }
> = {
  default: { kind: "info", colorClass: "text-[var(--status-info-fg)]" },
  success: { kind: "check", colorClass: "text-[var(--status-success-fg)]" },
  warning: { kind: "alert", colorClass: "text-[var(--status-warning-fg)]" },
  destructive: { kind: "x", colorClass: "text-[var(--status-danger-fg)]" },
};

export interface AlertProps
  extends React.HTMLAttributes<HTMLDivElement>, VariantProps<typeof alertVariants> {
  readonly hideIcon?: boolean;
}

export function Alert({ className, variant, hideIcon = false, children, ...props }: AlertProps) {
  const resolvedVariant: AlertVariantKey = variant ?? "default";
  const iconMeta = ALERT_ICON_META[resolvedVariant];

  return (
    <div
      role="alert"
      data-alert-variant={resolvedVariant}
      className={cn(
        alertVariants({ variant: resolvedVariant }),
        hideIcon ? "ps-4" : "ps-10",
        className,
      )}
      {...props}
    >
      {!hideIcon ? (
        <span
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute start-3.5 top-3 inline-flex",
            iconMeta.colorClass,
          )}
        >
          <StatusMicroIcon kind={iconMeta.kind} className="size-4 shrink-0" />
        </span>
      ) : null}
      {children}
    </div>
  );
}

export function AlertTitle({ className, ...props }: React.HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h3
      className={cn("erp-type-body-strong mb-0.5 text-[var(--text-primary)]", className)}
      {...props}
    />
  );
}

export function AlertDescription({
  className,
  ...props
}: React.HTMLAttributes<HTMLParagraphElement>) {
  return <div className={cn("erp-type-body text-[var(--text-secondary)]", className)} {...props} />;
}
