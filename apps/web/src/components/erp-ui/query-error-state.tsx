"use client";

import { RotateCw } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/i18n-provider";
import { extractApiErrorRequestId, formatLocalizedApiError } from "@/lib/api";
import { cn } from "@/lib/utils";

export interface QueryErrorStateProps {
  readonly error: unknown;
  readonly onRetry?: () => unknown;
  readonly isRetrying?: boolean;
  readonly title?: string;
  readonly fallbackMessage?: string;
  readonly className?: string;
  readonly testId?: string;
}

export function QueryErrorState({
  error,
  onRetry,
  isRetrying = false,
  title,
  fallbackMessage,
  className,
  testId = "query-error-state",
}: QueryErrorStateProps) {
  const { t } = useI18n();
  const message = formatLocalizedApiError(error, t, fallbackMessage);
  const requestId = extractApiErrorRequestId(error);

  return (
    <Alert
      variant="destructive"
      data-testid={testId}
      className={cn(
        "flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center",
        className,
      )}
    >
      <div className="min-w-0 flex-1 space-y-1">
        <AlertTitle>{title ?? t("errorState.defaultTitle")}</AlertTitle>
        <AlertDescription className="space-y-1.5">
          <p className="break-words">{message}</p>
          {requestId ? (
            <p
              data-testid="query-error-request-id"
              className="erp-type-caption inline-flex max-w-full items-center gap-1 rounded-[var(--radius-pill)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono text-[var(--text-muted)]"
            >
              <span className="shrink-0">{t("errorState.requestIdLabel")}:</span>
              <span className="truncate">{requestId}</span>
            </p>
          ) : null}
        </AlertDescription>
      </div>
      {onRetry ? (
        <Button
          type="button"
          variant="floating"
          size="sm"
          loading={isRetrying}
          onClick={() => {
            void onRetry();
          }}
          data-testid="query-error-retry-button"
          className="shrink-0"
        >
          {!isRetrying ? (
            <RotateCw className="size-3.5 text-[var(--icon-signal-danger)]" aria-hidden="true" />
          ) : null}
          <span>{t("actions.retry")}</span>
        </Button>
      ) : null}
    </Alert>
  );
}
