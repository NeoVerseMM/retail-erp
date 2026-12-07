"use client";

import { AlertTriangle, ArrowLeft, RotateCw } from "lucide-react";
import Link from "next/link";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { translate } from "@/i18n/helpers";
import { useOptionalLocale } from "@/i18n/i18n-provider";
import type { TranslateFn, TranslationKey, TranslationParams } from "@/i18n/types";
import { ApiClientError, extractApiErrorRequestId, formatLocalizedApiError } from "@/lib/api";
import { recordClientErrorEvent } from "@/lib/client-telemetry";

interface CounterErrorBoundaryProps {
  readonly error: Error & { readonly digest?: string };
  readonly reset: () => void;
}

export default function CounterErrorBoundary({ error, reset }: CounterErrorBoundaryProps) {
  const locale = useOptionalLocale();
  const t: TranslateFn = (key: TranslationKey, params?: TranslationParams): string =>
    translate(locale, key, params);

  const description =
    error instanceof ApiClientError
      ? formatLocalizedApiError(error, t, t("errorBoundary.counterDesc"))
      : t("errorBoundary.counterDesc");
  const referenceId = extractApiErrorRequestId(error) ?? error.digest;

  useEffect(() => {
    recordClientErrorEvent({
      kind: "RENDER_ERROR",
      error,
      requestId: referenceId,
    });
  }, [error, referenceId]);

  return (
    <main
      role="alert"
      data-testid="counter-error-boundary"
      className="flex min-h-dvh items-center justify-center bg-[var(--bg-canvas)] px-4 py-8 text-[var(--text-primary)]"
    >
      <div className="erp-surface-card w-full max-w-md space-y-4 rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--elevation-card)]">
        <div className="flex items-center gap-2.5">
          <span
            aria-hidden="true"
            className="inline-flex size-9 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger-fg)]"
          >
            <AlertTriangle className="size-4.5" />
          </span>
          <h1 className="erp-type-page-title text-[var(--text-primary)]">
            {t("errorBoundary.counterTitle")}
          </h1>
        </div>

        <p className="erp-type-body text-[var(--text-secondary)]">{description}</p>

        {referenceId ? (
          <p
            data-testid="counter-error-reference-id"
            className="erp-type-caption inline-flex max-w-full items-center gap-1 rounded-[var(--radius-pill)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-2.5 py-0.5 font-mono text-[var(--text-muted)]"
          >
            <span className="shrink-0">{t("errorState.requestIdLabel")}:</span>
            <span className="truncate">{referenceId}</span>
          </p>
        ) : null}

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <Button type="button" size="sm" onClick={() => reset()} data-testid="counter-error-retry">
            <RotateCw className="size-3.5" aria-hidden="true" />
            <span>{t("actions.retry")}</span>
          </Button>
          <Button variant="outline" size="sm" asChild data-testid="counter-error-home-link">
            <Link href="/counter">
              <ArrowLeft className="size-3.5" aria-hidden="true" />
              <span>{t("errorBoundary.counterBackLink")}</span>
            </Link>
          </Button>
        </div>
      </div>
    </main>
  );
}
