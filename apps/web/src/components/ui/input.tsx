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
        "flex min-h-8 h-8 w-full rounded-md border border-[var(--border-default)] bg-[var(--bg-input)] px-2.5 py-1 text-xs text-slate-900 backdrop-blur-xs placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50 sm:text-[13px] dark:text-slate-100 dark:placeholder:text-slate-400 dark:focus-visible:ring-blue-400",
        className,
      )}
      ref={ref}
      {...props}
    />
  );
});
Input.displayName = "Input";
