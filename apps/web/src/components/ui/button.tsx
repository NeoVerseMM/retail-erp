import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md text-xs sm:text-[13px] font-medium transition-[background-color,border-color,color,box-shadow,transform] duration-150 ease-out active:scale-[0.98] motion-reduce:transition-none motion-reduce:active:scale-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:outline-blue-400 dark:focus-visible:ring-blue-400 dark:focus-visible:ring-offset-slate-950 disabled:pointer-events-none disabled:opacity-50",
  {
    variants: {
      variant: {
        default:
          "bg-blue-600 text-white shadow-[0_1px_2px_rgba(37,99,235,0.28),inset_0_1px_0_rgba(255,255,255,0.22)] hover:bg-blue-700 dark:bg-blue-600 dark:text-white dark:shadow-[0_0_16px_-4px_rgba(59,130,246,0.55),inset_0_1px_0_rgba(255,255,255,0.2)] dark:hover:bg-blue-500",
        outline:
          "border border-[var(--border-default)] bg-white/75 text-slate-900 backdrop-blur-xs shadow-[0_1px_2px_rgba(15,23,42,0.04)] hover:border-blue-500/60 hover:bg-white/95 dark:bg-slate-900/65 dark:text-slate-100 dark:shadow-none dark:hover:border-blue-400/60 dark:hover:bg-slate-800/80",
        secondary:
          "bg-slate-200/75 text-slate-900 hover:bg-slate-200 dark:bg-slate-800/75 dark:text-slate-100 dark:hover:bg-slate-700/85",
        ghost:
          "text-slate-700 hover:bg-blue-500/10 hover:text-slate-900 dark:text-slate-200 dark:hover:bg-blue-400/15 dark:hover:text-white",
        destructive:
          "bg-red-600 text-white shadow-[0_1px_2px_rgba(220,38,38,0.24),inset_0_1px_0_rgba(255,255,255,0.2)] hover:bg-red-700 dark:bg-red-600 dark:text-white dark:hover:bg-red-500",
      },
      size: {
        default: "min-h-8 px-3 py-1.5",
        sm: "min-h-7 rounded-md px-2.5 py-1 text-xs",
        lg: "min-h-9 rounded-md px-5 py-2 text-sm",
        icon: "size-8",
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
