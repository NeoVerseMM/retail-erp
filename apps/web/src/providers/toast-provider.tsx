"use client";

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
import { CheckCircle2, Info, TriangleAlert, X, XCircle } from "lucide-react";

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
}

interface ToastContextValue {
  readonly pushToast: (toast: ToastInput) => string;
  readonly dismissToast: (id: string) => void;
  readonly clearToasts: () => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const VARIANT_STYLES: Record<ToastVariant, string> = {
  success:
    "border-emerald-300 bg-white text-slate-900 dark:border-emerald-700 dark:bg-slate-900 dark:text-slate-100",
  info: "border-sky-300 bg-white text-slate-900 dark:border-sky-700 dark:bg-slate-900 dark:text-slate-100",
  warning:
    "border-amber-300 bg-white text-slate-900 dark:border-amber-700 dark:bg-slate-900 dark:text-slate-100",
  error:
    "border-rose-300 bg-white text-slate-900 dark:border-rose-700 dark:bg-slate-900 dark:text-slate-100",
};

function ToastIcon({ variant }: { readonly variant: ToastVariant }) {
  switch (variant) {
    case "success":
      return (
        <CheckCircle2
          className="mt-0.5 size-4 shrink-0 text-emerald-700 dark:text-emerald-400"
          aria-hidden="true"
        />
      );
    case "warning":
      return (
        <TriangleAlert
          className="mt-0.5 size-4 shrink-0 text-amber-700 dark:text-amber-400"
          aria-hidden="true"
        />
      );
    case "error":
      return (
        <XCircle
          className="mt-0.5 size-4 shrink-0 text-rose-700 dark:text-rose-400"
          aria-hidden="true"
        />
      );
    default:
      return (
        <Info
          className="mt-0.5 size-4 shrink-0 text-sky-700 dark:text-sky-400"
          aria-hidden="true"
        />
      );
  }
}

export function ToastProvider({ children }: { readonly children: ReactNode }) {
  const [toasts, setToasts] = useState<readonly ToastItem[]>([]);
  const [paused, setPaused] = useState(false);
  const regionRef = useRef<HTMLDivElement>(null);
  const seqRef = useRef(0);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const clearToasts = useCallback(() => {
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
      if (item.durationMs > 0) {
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
        aria-label="Notifications"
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
            className={`erp-toast-card flex items-start justify-between gap-3 rounded-xl border p-3.5 shadow-lg ${VARIANT_STYLES[item.variant]}`}
            data-testid={`erp-toast-${item.variant}`}
          >
            <div className="flex min-w-0 items-start gap-2.5">
              <ToastIcon variant={item.variant} />
              <div className="min-w-0">
                <p className="text-sm font-semibold">{item.title}</p>
                {item.description ? (
                  <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                    {item.description}
                  </p>
                ) : null}
              </div>
            </div>
            <button
              type="button"
              onClick={() => dismissToast(item.id)}
              aria-label={`Dismiss notification: ${item.title}`}
              className="inline-flex size-7 shrink-0 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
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
