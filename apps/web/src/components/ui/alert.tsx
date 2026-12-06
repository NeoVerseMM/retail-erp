import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { StatusMicroIcon, type StatusIconKind } from "@/components/erp-ui/status-badge";
import { cn } from "@/lib/utils";

const alertVariants = cva(
  "erp-alert relative w-full rounded-[var(--radius-md)] border py-3 pe-3.5 text-[var(--text-primary)]",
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

const ALERT_ICON_KIND: Record<AlertVariantKey, StatusIconKind> = {
  default: "info",
  success: "check",
  warning: "alert",
  destructive: "x",
};

export interface AlertProps
  extends React.HTMLAttributes<HTMLDivElement>, VariantProps<typeof alertVariants> {
  readonly hideIcon?: boolean;
}

export function Alert({ className, variant, hideIcon = false, children, ...props }: AlertProps) {
  const resolvedVariant: AlertVariantKey = variant ?? "default";

  return (
    <div
      role="alert"
      data-alert-variant={resolvedVariant}
      className={cn(
        alertVariants({ variant: resolvedVariant }),
        hideIcon ? "ps-3.5" : "ps-[3.25rem]",
        className,
      )}
      {...props}
    >
      {!hideIcon ? (
        <span
          aria-hidden="true"
          className="erp-alert-icon-well pointer-events-none absolute start-3 top-2.5 inline-flex size-7 items-center justify-center rounded-[9px]"
        >
          <StatusMicroIcon kind={ALERT_ICON_KIND[resolvedVariant]} className="size-4 shrink-0" />
        </span>
      ) : null}
      {children}
    </div>
  );
}

export function AlertTitle({ className, ...props }: React.HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h3
      className={cn(
        "erp-type-body-strong mb-0.5 tracking-[-0.01em] text-[var(--text-primary)]",
        className,
      )}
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
      className={cn("erp-type-table-cell text-[var(--text-secondary)]", className)}
      {...props}
    />
  );
}
