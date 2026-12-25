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
 * Liquid Mist v3.5.1 single-pill async action button (`idle` -> `pending` -> `done`).
 *
 * Uses one unified optical glass pill aligned with the canonical button contract
 * (`min-h-[max(var(--button-height-md),var(--target-size))]`, symmetric `px-4 py-2`,
 * `--button-icon-gap`, and a fixed `16x16` `shrink-0` leading icon rail) so the icon
 * and label stay optically centered across English and Myanmar text.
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
      data-btn-size="default"
      onClick={() => void handleClick()}
      className={cn(
        "erp-btn erp-lg-host erp-type-button-label group relative inline-flex min-h-[max(var(--button-height-md),var(--target-size))] max-w-full cursor-pointer items-center justify-center gap-[var(--button-icon-gap)] overflow-hidden rounded-[var(--radius-pill)] border px-4 py-2 text-center whitespace-normal text-[var(--accent-primary-ink)] transition-[transform,scale,opacity] duration-[var(--motion-micro)] ease-[var(--ease-standard)] active:scale-[var(--motion-scale-press)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] disabled:pointer-events-none disabled:opacity-55",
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
        data-btn-icon="true"
        className="relative z-10 inline-flex size-4 shrink-0 items-center justify-center [&>svg]:block [&>svg]:size-4 [&>svg]:shrink-0"
      >
        {activeState === "pending" ? (
          <Loader2 className="animate-spin" />
        ) : activeState === "done" ? (
          <Check className="erp-lg-check-draw" strokeWidth={2.25} />
        ) : (
          (icon ?? (
            <ArrowRight className="transition-transform duration-[var(--motion-fast)] ease-[var(--ease-standard)] group-hover:translate-x-0.5" />
          ))
        )}
      </span>
      <span className="relative z-10 min-w-0">{currentLabel}</span>
      <span className="sr-only" role="status" aria-live="polite">
        {activeState === "pending" ? pendingLabel : activeState === "done" ? doneLabel : ""}
      </span>
    </button>
  );
}
