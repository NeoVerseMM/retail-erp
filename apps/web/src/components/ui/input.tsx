import * as React from "react";
import { cn } from "@/lib/utils";

export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(({ className, type = "text", ...props }, ref) => {
  return (
    <input
      type={type}
      className={cn(
        "flex min-h-8 h-8 w-full border border-[var(--border-default)] bg-[var(--bg-input)] py-1 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] disabled:cursor-not-allowed disabled:opacity-50 sm:text-[13px]",
        type === "search"
          ? "erp-search-input rounded-[var(--radius-search)] px-3.5"
          : "rounded-[var(--radius-control-web)] px-3",
        className,
      )}
      ref={ref}
      {...props}
    />
  );
});
Input.displayName = "Input";
