"use client";

import { AlertTriangle, RotateCw } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { translate } from "@/i18n/helpers";
import type { TranslationKey, TranslationParams } from "@/i18n/types";
import { extractApiErrorRequestId } from "@/lib/api";
import { recordClientErrorEvent } from "@/lib/client-telemetry";
import { webFontVariablesClassName } from "@/lib/fonts";
import type { AppLocale } from "@/providers/preferences-helpers";
import "./globals.css";

interface GlobalErrorProps {
  readonly error: Error & { readonly digest?: string };
  readonly reset: () => void;
}

export default function GlobalError({ error, reset }: GlobalErrorProps) {
  const [locale, setLocale] = useState<AppLocale>("EN");
  const t = (key: TranslationKey, params?: TranslationParams): string =>
    translate(locale, key, params);

  const referenceId = extractApiErrorRequestId(error) ?? error.digest;

  useEffect(() => {
    recordClientErrorEvent({
      kind: "RENDER_ERROR",
      error,
      requestId: referenceId,
    });
  }, [error, referenceId]);

  return (
    <html
      lang={locale === "MY" ? "my" : "en"}
      data-locale={locale}
      className={webFontVariablesClassName}
    >
      <body
        className={`min-h-dvh bg-[var(--bg-canvas)] text-[var(--text-primary)] antialiased ${
          locale === "MY" ? "font-myanmar" : ""
        }`}
      >
        <main
          data-testid="global-error-boundary"
          className="flex min-h-dvh items-center justify-center px-4 py-8"
        >
          <div className="erp-surface-card w-full max-w-md space-y-4 rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--elevation-card)]">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span
                  aria-hidden="true"
                  className="inline-flex size-9 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger-fg)]"
                >
                  <AlertTriangle className="size-4.5" />
                </span>
                <h1 className="erp-type-page-title text-[var(--text-primary)]">
                  {t("errorBoundary.globalTitle")}
                </h1>
              </div>

              <div
                role="group"
                aria-label={t("shell.localeLabel")}
                className="erp-popover-segmented inline-flex shrink-0 items-center gap-0.5"
              >
                <button
                  type="button"
                  lang="en"
                  aria-pressed={locale === "EN"}
                  onClick={() => setLocale("EN")}
                  className="erp-popover-seg-btn erp-type-label inline-flex cursor-pointer items-center justify-center px-2.5 py-0.5 font-medium"
                >
                  EN
                </button>
                <button
                  type="button"
                  aria-pressed={locale === "MY"}
                  onClick={() => setLocale("MY")}
                  className="erp-popover-seg-btn erp-type-label font-myanmar inline-flex cursor-pointer items-center justify-center px-2.5 py-0.5 font-medium"
                >
                  မြန်မာ
                </button>
              </div>
            </div>

            <p className="erp-type-body text-[var(--text-secondary)]">
              {t("errorBoundary.globalDesc")}
            </p>

            {referenceId ? (
              <p
                data-testid="error-boundary-reference-id"
                className="erp-type-caption inline-flex max-w-full items-center gap-1 rounded-[var(--radius-pill)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-2.5 py-0.5 font-mono text-[var(--text-muted)]"
              >
                <span className="shrink-0">{t("errorState.requestIdLabel")}:</span>
                <span className="truncate">{referenceId}</span>
              </p>
            ) : null}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Button
                type="button"
                size="sm"
                onClick={() => reset()}
                data-testid="global-error-retry"
              >
                <RotateCw className="size-3.5" aria-hidden="true" />
                <span>{t("actions.retry")}</span>
              </Button>
              <Button variant="outline" size="sm" asChild>
                <a href="/admin">{t("errorBoundary.adminBackLink")}</a>
              </Button>
              <Button variant="ghost" size="sm" asChild>
                <a href="/counter">{t("errorBoundary.counterBackLink")}</a>
              </Button>
            </div>
          </div>
        </main>
      </body>
    </html>
  );
}
