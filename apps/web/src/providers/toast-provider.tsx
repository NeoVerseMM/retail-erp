"use client";

import { motion } from "@retail-erp/design-tokens";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { X } from "lucide-react";
import {
  AppleSemanticFillGlyph,
  type AppleSemanticFillKind,
} from "@/components/ui/apple-fill-icons";
import { useI18n } from "@/i18n/i18n-provider";

export type ToastVariant = "success" | "info" | "warning" | "error";

export interface ToastInput {
  readonly title: string;
  readonly description?: string;
  readonly variant?: ToastVariant;
  /** Set `0` to keep persistent until manually dismissed. */
  readonly durationMs?: number;
}

interface ToastItem extends Required<Pick<ToastInput, "title" | "variant">> {
  readonly id: string;
  readonly description?: string;
  readonly durationMs: number;
  readonly closing?: boolean;
}

interface ToastContextValue {
  readonly pushToast: (toast: ToastInput) => string;
  readonly dismissToast: (id: string) => void;
  readonly clearToasts: () => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const TOAST_FILL_KIND: Record<ToastVariant, AppleSemanticFillKind> = {
  success: "success",
  info: "info",
  warning: "warning",
  error: "danger",
};

export function ToastProvider({ children }: { readonly children: ReactNode }) {
  const { t } = useI18n();
  const [toasts, setToasts] = useState<readonly ToastItem[]>([]);
  const [paused, setPaused] = useState(false);
  const regionRef = useRef<HTMLDivElement>(null);
  const seqRef = useRef(0);
  const exitTimersRef = useRef<Map<string, number>>(new Map());

  useEffect(() => {
    const timers = exitTimersRef.current;
    return () => {
      for (const timerId of timers.values()) {
        window.clearTimeout(timerId);
      }
      timers.clear();
    };
  }, []);

  const dismissToast = useCallback((id: string) => {
    const reducedMotion =
      typeof document !== "undefined" &&
      (document.documentElement.dataset.reducedMotion === "true" ||
        Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches));
    if (reducedMotion) {
      setToasts((prev) => prev.filter((item) => item.id !== id));
      return;
    }

    setToasts((prev) =>
      prev.map((item) => (item.id === id && !item.closing ? { ...item, closing: true } : item)),
    );

    if (!exitTimersRef.current.has(id)) {
      const timerId = window.setTimeout(() => {
        exitTimersRef.current.delete(id);
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, motion.fastMs);
      exitTimersRef.current.set(id, timerId);
    }
  }, []);

  const clearToasts = useCallback(() => {
    for (const timerId of exitTimersRef.current.values()) {
      window.clearTimeout(timerId);
    }
    exitTimersRef.current.clear();
    setToasts([]);
  }, []);

  const pushToast = useCallback((toast: ToastInput): string => {
    seqRef.current += 1;
    const id = `erp-toast-${seqRef.current}`;
    const variant: ToastVariant = toast.variant ?? "info";
    const defaultDuration = variant === "error" ? 0 : 4500;
    const durationMs = toast.durationMs ?? defaultDuration;
    setToasts((prev) => [
      ...prev.slice(-3),
      {
        id,
        title: toast.title,
        description: toast.description,
        variant,
        durationMs,
      },
    ]);
    return id;
  }, []);

  // Synchronize top-layer manual popover state while suppressing behind open modal dialogs.
  useEffect(() => {
    const region = regionRef.current;
    if (!region || typeof region.showPopover !== "function") {
      return;
    }

    const syncPopover = () => {
      const hasModal = Boolean(document.querySelector("dialog:modal"));
      try {
        if (toasts.length > 0 && !hasModal) {
          if (!region.matches(":popover-open")) {
            region.showPopover();
          }
        } else if (region.matches(":popover-open")) {
          region.hidePopover();
        }
      } catch {
        // Ignore browsers without full top-layer popover toggle support.
      }
    };

    syncPopover();

    const observer = new MutationObserver(syncPopover);
    observer.observe(document.body, {
      attributes: true,
      attributeFilter: ["open"],
      subtree: true,
    });

    return () => {
      observer.disconnect();
    };
  }, [toasts.length]);

  // Auto-dismiss transient toasts while paused when focus/pointer stays inside.
  useEffect(() => {
    if (paused || toasts.length === 0) {
      return;
    }
    const timers: number[] = [];
    for (const item of toasts) {
      if (item.durationMs > 0 && !item.closing) {
        const timerId = window.setTimeout(() => {
          dismissToast(item.id);
        }, item.durationMs);
        timers.push(timerId);
      }
    }
    return () => {
      for (const timerId of timers) {
        window.clearTimeout(timerId);
      }
    };
  }, [dismissToast, paused, toasts]);

  const value = useMemo<ToastContextValue>(
    () => ({
      pushToast,
      dismissToast,
      clearToasts,
    }),
    [clearToasts, dismissToast, pushToast],
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        ref={regionRef}
        popover="manual"
        role="region"
        aria-label={t("settings.toastNotificationsRegion")}
        aria-live="polite"
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        onFocusCapture={() => setPaused(true)}
        onBlurCapture={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
            setPaused(false);
          }
        }}
        className="erp-toast-region space-y-2 print-hidden"
        data-testid="erp-toast-region"
      >
        {toasts.map((item) => (
          <div
            key={item.id}
            data-toast-variant={item.variant}
            data-closing={item.closing ? "true" : undefined}
            className="erp-toast-card erp-mist-overlay rounded-[var(--radius-card)] border p-3 text-[var(--text-primary)]"
            data-testid={
              item.closing ? `erp-toast-${item.variant}-closing` : `erp-toast-${item.variant}`
            }
          >
            <span aria-hidden="true" className="erp-toast-glow" />
            <div className="relative flex items-start justify-between gap-2.5">
              <div className="flex min-w-0 items-start gap-3">
                <span
                  aria-hidden="true"
                  className="erp-toast-icon-well inline-flex size-[34px] shrink-0 items-center justify-center rounded-full"
                >
                  <AppleSemanticFillGlyph kind={TOAST_FILL_KIND[item.variant]} />
                </span>
                <div className="min-w-0 pt-0.5">
                  <p className="erp-type-body-strong text-[var(--text-primary)]">{item.title}</p>
                  {item.description ? (
                    <p className="erp-type-helper-text mt-0.5 text-[var(--text-secondary)]">
                      {item.description}
                    </p>
                  ) : null}
                </div>
              </div>
              <button
                type="button"
                disabled={item.closing}
                onClick={() => dismissToast(item.id)}
                aria-label={t("settings.toastDismissNotification", { title: item.title })}
                className="inline-flex size-7 shrink-0 items-center justify-center rounded-[var(--radius-circle)] text-[var(--text-muted)] transition-[background-color,color,transform,scale] duration-[var(--motion-fast)] ease-[var(--ease-standard)] active:scale-90 motion-reduce:transition-none motion-reduce:active:scale-100 hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error("useToast must be used within ToastProvider");
  }
  return ctx;
}
