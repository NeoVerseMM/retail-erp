import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-[var(--radius-button)] text-xs sm:text-[13px] font-medium transition-[background-color,border-color,color] duration-[var(--motion-fast)] ease-out motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] disabled:pointer-events-none disabled:opacity-50",
  {
    variants: {
      variant: {
        default:
          "border border-transparent bg-[var(--accent-primary)] text-[var(--accent-primary-ink)] shadow-2xs enabled:hover:bg-[var(--accent-primary-hover)]",
        outline:
          "border border-[var(--border-default)] bg-[var(--bg-input)] text-[var(--text-primary)] shadow-2xs enabled:hover:border-[var(--text-secondary)] enabled:hover:bg-[var(--bg-surface-muted)]",
        secondary:
          "border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] text-[var(--text-primary)] enabled:hover:border-[var(--border-default)] enabled:hover:bg-[var(--accent-soft-bg)]",
        tertiary: "text-[var(--accent-interactive)] enabled:hover:bg-[var(--accent-soft-bg)]",
        ghost:
          "text-[var(--text-secondary)] enabled:hover:bg-[var(--bg-surface-muted)] enabled:hover:text-[var(--text-primary)]",
        destructive:
          "border border-transparent bg-[var(--status-danger-solid)] text-[var(--status-danger-on-solid)] shadow-2xs enabled:hover:bg-[var(--status-danger-solid-hover)]",
      },
      size: {
        default: "min-h-8 rounded-[var(--radius-button)] px-3.5 py-1.5",
        sm: "min-h-7 rounded-[var(--radius-button)] px-3 py-1 text-xs",
        lg: "min-h-9 rounded-[var(--radius-button)] px-5 py-2 text-sm",
        icon: "size-8 rounded-[var(--radius-circle)] p-0",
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
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return (
      <Comp className={cn(buttonVariants({ variant, size, className }))} ref={ref} {...props} />
    );
  },
);
Button.displayName = "Button";
