"use client";

import { ArrowRight, Check, Loader2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { GlassSurface } from "./glass-surface";

export type GlassActionState = "idle" | "pending" | "done";

export interface GlassActionButtonProps {
  readonly label: string;
  readonly pendingLabel?: string;
  readonly doneLabel?: string;
  readonly onAction: () => void | Promise<void>;
  /** Optional custom leading icon (defaults to crisp `ArrowRight`, optically aligned on a fixed 16px rail). */
  readonly icon?: ReactNode;
  readonly variant?: "primary" | "destructive";
  /** Milliseconds after success before returning to idle (`0` stays done). */
  readonly resetAfter?: number;
  readonly disabled?: boolean;
  readonly state?: GlassActionState;
  readonly className?: string;
  readonly testId?: string;
}

/**
 * Liquid Glass v3.4 single-pill async action button (`idle` -> `pending` -> `done`).
 *
 * Uses one unified optical glass pill with a fixed `16x16` leading icon rail, `8px` optical
 * gap, and asymmetric pill padding (`ps-3.5 pe-4.5`) so the icon and label stay optically
 * centered on the midline across English and Myanmar text.
 */
export function GlassActionButton({
  label,
  pendingLabel = "Processing…",
  doneLabel = "Done",
  onAction,
  icon,
  variant = "primary",
  resetAfter = 0,
  disabled = false,
  state: controlledState,
  className,
  testId,
}: GlassActionButtonProps) {
  const [internalState, setInternalState] = useState<GlassActionState>("idle");
  const activeState = controlledState ?? internalState;
  const resetTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (resetTimerRef.current !== null) {
        window.clearTimeout(resetTimerRef.current);
      }
    };
  }, []);

  const handleClick = useCallback(async () => {
    if (disabled || activeState === "pending" || activeState === "done") {
      return;
    }
    if (resetTimerRef.current !== null) {
      window.clearTimeout(resetTimerRef.current);
      resetTimerRef.current = null;
    }
    if (controlledState === undefined) {
      setInternalState("pending");
    }
    try {
      await onAction();
      if (controlledState === undefined) {
        setInternalState("done");
        if (resetAfter > 0) {
          resetTimerRef.current = window.setTimeout(() => {
            setInternalState("idle");
            resetTimerRef.current = null;
          }, resetAfter);
        }
      }
    } catch {
      if (controlledState === undefined) {
        setInternalState("idle");
      }
    }
  }, [activeState, controlledState, disabled, onAction, resetAfter]);

  const visualKind =
    activeState === "done" ? "success" : variant === "destructive" ? "destructive" : "primary";
  const currentLabel =
    activeState === "pending" ? pendingLabel : activeState === "done" ? doneLabel : label;

  return (
    <button
      type="button"
      disabled={disabled}
      aria-disabled={disabled || activeState === "pending" || activeState === "done" || undefined}
      aria-busy={activeState === "pending" || undefined}
      data-testid={testId}
      data-action-state={activeState}
      onClick={() => void handleClick()}
      className={cn(
        "erp-lg-host erp-type-button-label group relative inline-flex min-h-[max(2.25rem,var(--target-size))] max-w-full cursor-pointer items-center justify-center gap-2 overflow-hidden rounded-[var(--radius-pill)] border ps-3.5 pe-4.5 py-1.5 leading-none whitespace-nowrap text-[var(--accent-primary-ink)] transition-[transform,scale,opacity] duration-[var(--motion-micro)] ease-[var(--ease-standard)] active:scale-[var(--motion-scale-press)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] disabled:pointer-events-none disabled:opacity-55",
        activeState === "done"
          ? "erp-btn-success"
          : variant === "destructive"
            ? "erp-btn-destructive"
            : "erp-btn-primary",
        className,
      )}
    >
      <GlassSurface kind={visualKind} disabled={disabled} />
      <span
        aria-hidden="true"
        className="relative z-10 inline-flex size-4 shrink-0 items-center justify-center [&>svg]:block [&>svg]:size-4"
      >
        {activeState === "pending" ? (
          <Loader2 className="animate-spin" />
        ) : activeState === "done" ? (
          <Check className="erp-lg-check-draw" strokeWidth={2.5} />
        ) : (
          (icon ?? (
            <ArrowRight className="transition-transform duration-[var(--motion-fast)] ease-[var(--ease-standard)] group-hover:translate-x-0.5" />
          ))
        )}
      </span>
      <span className="relative z-10 leading-none">{currentLabel}</span>
      <span className="sr-only" role="status" aria-live="polite">
        {activeState === "pending" ? pendingLabel : activeState === "done" ? doneLabel : ""}
      </span>
    </button>
  );
}
