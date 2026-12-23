import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { Loader2 } from "lucide-react";
import { cva, type VariantProps } from "class-variance-authority";
import { GlassSurface, type GlassMaterialKind } from "@/components/liquid-glass";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex max-w-full items-center justify-center whitespace-nowrap rounded-[var(--radius-button)] [&>svg]:block [&_svg]:shrink-0 transition-[background-color,border-color,color,box-shadow,transform,scale] duration-[var(--motion-micro)] ease-[var(--ease-standard)] active:scale-[var(--motion-scale-press)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] disabled:pointer-events-none disabled:opacity-50",
  {
    variants: {
      variant: {
        default: "erp-btn-primary relative overflow-hidden border text-[var(--accent-primary-ink)]",
        glass:
          "erp-lg-host erp-btn-glass relative overflow-hidden border text-[var(--text-primary)]",
        outline: "erp-btn-outline border text-[var(--text-primary)]",
        secondary:
          "erp-btn-secondary border border-transparent bg-[var(--bg-surface-muted)] text-[var(--text-primary)] enabled:hover:bg-[var(--bg-surface-elevated)]",
        tertiary: "text-[var(--accent-interactive)] enabled:hover:bg-[var(--accent-soft-bg)]",
        ghost:
          "text-[var(--text-secondary)] enabled:hover:bg-[var(--bg-surface-muted)] enabled:hover:text-[var(--text-primary)]",
        destructive:
          "erp-btn-destructive relative overflow-hidden border text-[var(--status-danger-on-solid)]",
        floating:
          "erp-lg-host erp-btn-floating relative overflow-hidden border text-[var(--text-primary)]",
        floatingGlass:
          "erp-lg-host erp-btn-floating-glass relative overflow-hidden border text-white",
        floatingDanger:
          "erp-lg-host erp-btn-floating-danger relative overflow-hidden border text-white",
      },
      size: {
        xs: "erp-type-label min-h-[max(1.5rem,var(--target-size))] gap-1.5 rounded-[var(--radius-button)] px-2.5 py-0.5 [&>svg]:size-3",
        sm: "erp-type-button-label min-h-[max(1.75rem,var(--target-size))] gap-1.5 rounded-[var(--radius-button)] px-3 py-0.5 [&>svg]:size-3.5",
        default:
          "erp-type-button-label min-h-[max(2rem,var(--target-size))] gap-2 rounded-[var(--radius-button)] px-3.5 py-1 [&>svg]:size-4",
        lg: "erp-type-button-label min-h-[max(2.25rem,var(--target-size))] gap-2 rounded-[var(--radius-button)] px-4.5 py-1.5 [&>svg]:size-4",
        icon: "erp-type-button-label size-7 min-h-[max(1.75rem,var(--target-size))] min-w-[max(1.75rem,var(--target-size))] rounded-[var(--radius-circle)] p-0 [&>svg]:size-4",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

const BUTTON_GLASS_KIND: Partial<
  Record<NonNullable<VariantProps<typeof buttonVariants>["variant"]>, GlassMaterialKind>
> = {
  glass: "clear",
  floating: "floating",
  floatingGlass: "floatingGlass",
  floatingDanger: "destructive",
};

const BUTTON_SPINNER_SIZE: Record<
  NonNullable<VariantProps<typeof buttonVariants>["size"]>,
  string
> = {
  xs: "size-3",
  sm: "size-3.5",
  default: "size-4",
  lg: "size-4",
  icon: "size-4",
};

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  readonly asChild?: boolean;
  readonly loading?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, loading = false, children, ...props }, ref) => {
    if (asChild) {
      return (
        <Slot
          className={cn(buttonVariants({ variant, size, className }))}
          ref={ref}
          aria-busy={loading || undefined}
          {...props}
        >
          {children}
        </Slot>
      );
    }

    const isDisabled = Boolean(props.disabled || loading);
    const resolvedVariant = variant ?? "default";
    const resolvedSize = size ?? "default";
    const glassKind = BUTTON_GLASS_KIND[resolvedVariant];

    return (
      <button
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        aria-busy={loading || undefined}
        {...props}
        disabled={isDisabled}
      >
        {glassKind ? <GlassSurface kind={glassKind} disabled={isDisabled} /> : null}
        {loading ? (
          <Loader2
            className={cn(BUTTON_SPINNER_SIZE[resolvedSize], "animate-spin")}
            aria-hidden="true"
          />
        ) : null}
        {children}
      </button>
    );
  },
);
Button.displayName = "Button";
