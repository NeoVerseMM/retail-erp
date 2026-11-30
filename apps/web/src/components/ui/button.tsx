import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { Loader2 } from "lucide-react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-[var(--radius-button)] text-xs leading-tight font-medium transition-[background-color,border-color,color,transform] duration-[var(--motion-fast)] ease-out active:scale-[0.98] motion-reduce:transition-none motion-reduce:active:scale-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] disabled:pointer-events-none disabled:opacity-50",
  {
    variants: {
      variant: {
        default:
          "border border-transparent bg-[var(--accent-primary)] text-[var(--accent-primary-ink)] shadow-2xs enabled:hover:bg-[var(--accent-primary-hover)]",
        outline:
          "border border-[var(--border-subtle)] bg-[var(--bg-input)] text-[var(--text-primary)] enabled:hover:bg-[var(--bg-surface-muted)]",
        secondary:
          "border border-transparent bg-[var(--bg-surface-muted)] text-[var(--text-primary)] enabled:hover:bg-[var(--bg-surface-elevated)]",
        tertiary: "text-[var(--accent-interactive)] enabled:hover:bg-[var(--accent-soft-bg)]",
        ghost:
          "text-[var(--text-secondary)] enabled:hover:bg-[var(--bg-surface-muted)] enabled:hover:text-[var(--text-primary)]",
        destructive:
          "border border-transparent bg-[var(--status-danger-solid)] text-[var(--status-danger-on-solid)] shadow-2xs enabled:hover:bg-[var(--status-danger-solid-hover)]",
      },
      size: {
        xs: "min-h-6 rounded-[var(--radius-button)] px-2 py-0.5 text-[11px]",
        sm: "min-h-7 rounded-[var(--radius-button)] px-2.5 py-0.5 text-xs",
        default: "min-h-8 rounded-[var(--radius-button)] px-3 py-1 text-xs sm:text-[13px]",
        lg: "min-h-9 rounded-[var(--radius-button)] px-4 py-1.5 text-[13px]",
        icon: "size-7 rounded-[var(--radius-circle)] p-0",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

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
    return (
      <button
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        aria-busy={loading || undefined}
        {...props}
        disabled={isDisabled}
      >
        {loading ? (
          <Loader2
            className="size-3.5 animate-spin motion-reduce:animate-none"
            aria-hidden="true"
          />
        ) : null}
        {children}
      </button>
    );
  },
);
Button.displayName = "Button";
