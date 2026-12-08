"use client";

import { Delete, Eraser, KeyRound, Unlock } from "lucide-react";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";

interface CounterPinPadProps {
  readonly selectedStaffName: string | null;
  readonly pin: string;
  readonly onChangePin: (next: string) => void;
  readonly onSubmit: () => void;
  readonly isSubmitting: boolean;
  readonly disabled?: boolean;
  readonly selectedStaffLabel: string;
  readonly selectStaffHint: string;
  readonly clearLabel: string;
  readonly backspaceLabel: string;
  readonly unlockLabel: string;
  readonly unlockingLabel: string;
  readonly pinPlaceholder: string;
  readonly pinEnteredAriaLabel: string;
}

const KEYPAD_DIGITS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"] as const;
const MAX_PIN_LENGTH = 8;
const MIN_PIN_LENGTH = 6;

export function CounterPinPad({
  selectedStaffName,
  pin,
  onChangePin,
  onSubmit,
  isSubmitting,
  disabled = false,
  selectedStaffLabel,
  selectStaffHint,
  clearLabel,
  backspaceLabel,
  unlockLabel,
  unlockingLabel,
  pinPlaceholder,
  pinEnteredAriaLabel,
}: CounterPinPadProps) {
  const canInteract = Boolean(selectedStaffName) && !disabled && !isSubmitting;
  const canSubmit = canInteract && pin.length >= MIN_PIN_LENGTH && pin.length <= MAX_PIN_LENGTH;

  useEffect(() => {
    if (!canInteract) {
      return;
    }

    function handleKeyDown(event: KeyboardEvent): void {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) {
        return;
      }

      if (/^\d$/.test(event.key)) {
        event.preventDefault();
        if (pin.length < MAX_PIN_LENGTH) {
          onChangePin(`${pin}${event.key}`);
        }
        return;
      }

      if (event.key === "Backspace") {
        event.preventDefault();
        onChangePin(pin.slice(0, -1));
        return;
      }

      if (event.key === "Escape") {
        event.preventDefault();
        onChangePin("");
        return;
      }

      if (event.key === "Enter" && canSubmit) {
        event.preventDefault();
        onSubmit();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [canInteract, canSubmit, onChangePin, onSubmit, pin]);

  function handleDigitPress(digit: string): void {
    if (!canInteract || pin.length >= MAX_PIN_LENGTH) {
      return;
    }
    onChangePin(`${pin}${digit}`);
  }

  return (
    <div className="space-y-4">
      <div className="erp-surface-subtle rounded-[var(--radius-lg)] px-4 py-3">
        {selectedStaffName ? (
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="erp-type-label text-[var(--text-muted)]">{selectedStaffLabel}</p>
              <p className="erp-type-subsection-title font-myanmar">{selectedStaffName}</p>
            </div>
            <KeyRound className="size-5 text-[var(--accent-interactive)]" aria-hidden="true" />
          </div>
        ) : (
          <p className="erp-type-helper-text">{selectStaffHint}</p>
        )}
      </div>

      {/* Masked PIN dots indicator */}
      <div
        data-testid="counter-pin-display"
        aria-label={pinEnteredAriaLabel}
        className="flex min-h-[56px] items-center justify-center gap-2.5 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4"
      >
        {pin.length === 0 ? (
          <span className="erp-type-caption">{pinPlaceholder}</span>
        ) : (
          Array.from({ length: pin.length }, (_, idx) => (
            <span
              key={idx}
              className="erp-pin-dot size-3.5 rounded-[var(--radius-circle)] bg-[var(--accent-primary)] motion-reduce:transition-none"
            />
          ))
        )}
      </div>

      {/* 3x4 Tactile Tablet Keypad */}
      <div className="grid grid-cols-3 gap-2">
        {KEYPAD_DIGITS.map((digit) => (
          <button
            key={digit}
            type="button"
            disabled={!canInteract}
            data-testid={`counter-pin-key-${digit}`}
            onClick={() => handleDigitPress(digit)}
            className="erp-type-display-hero flex min-h-[56px] cursor-pointer items-center justify-center rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] font-mono transition-[background-color,color,transform,scale] duration-[var(--motion-micro)] ease-[var(--ease-standard)] motion-reduce:transition-none hover:bg-[var(--bg-surface-muted)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] active:scale-[var(--motion-scale-press)] motion-reduce:active:scale-100 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {digit}
          </button>
        ))}

        <button
          type="button"
          disabled={!canInteract || pin.length === 0}
          data-testid="counter-pin-clear"
          aria-label={clearLabel}
          onClick={() => onChangePin("")}
          className="erp-type-button-label flex min-h-[56px] cursor-pointer items-center justify-center gap-1.5 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] transition-[background-color,color,transform,scale] duration-[var(--motion-micro)] ease-[var(--ease-standard)] motion-reduce:transition-none hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] active:scale-[var(--motion-scale-press)] motion-reduce:active:scale-100 disabled:cursor-not-allowed disabled:opacity-45"
        >
          <Eraser className="size-4 shrink-0" aria-hidden="true" />
          <span>{clearLabel}</span>
        </button>

        <button
          type="button"
          disabled={!canInteract}
          data-testid="counter-pin-key-0"
          onClick={() => handleDigitPress("0")}
          className="erp-type-display-hero flex min-h-[56px] cursor-pointer items-center justify-center rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] font-mono transition-[background-color,color,transform,scale] duration-[var(--motion-micro)] ease-[var(--ease-standard)] motion-reduce:transition-none hover:bg-[var(--bg-surface-muted)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] active:scale-[var(--motion-scale-press)] motion-reduce:active:scale-100 disabled:cursor-not-allowed disabled:opacity-50"
        >
          0
        </button>

        <button
          type="button"
          disabled={!canInteract || pin.length === 0}
          data-testid="counter-pin-backspace"
          aria-label={backspaceLabel}
          onClick={() => onChangePin(pin.slice(0, -1))}
          className="erp-type-button-label flex min-h-[56px] cursor-pointer items-center justify-center gap-1.5 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] transition-[background-color,color,transform,scale] duration-[var(--motion-micro)] ease-[var(--ease-standard)] motion-reduce:transition-none hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] active:scale-[var(--motion-scale-press)] motion-reduce:active:scale-100 disabled:cursor-not-allowed disabled:opacity-45"
        >
          <Delete className="size-4 shrink-0" aria-hidden="true" />
          <span>{backspaceLabel}</span>
        </button>
      </div>

      <Button
        type="button"
        data-testid="counter-unlock-button"
        disabled={!canSubmit}
        onClick={onSubmit}
        className="erp-touch-primary min-h-[48px] w-full gap-2 rounded-[var(--radius-pill)]"
      >
        <Unlock className="size-4 shrink-0" aria-hidden="true" />
        <span>{isSubmitting ? unlockingLabel : unlockLabel}</span>
      </Button>
    </div>
  );
}
