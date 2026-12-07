"use client";

import { ArrowLeft, Compass } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { translate } from "@/i18n/helpers";
import { useOptionalLocale } from "@/i18n/i18n-provider";
import type { TranslationKey, TranslationParams } from "@/i18n/types";

export default function NotFound() {
  const locale = useOptionalLocale();
  const t = (key: TranslationKey, params?: TranslationParams): string =>
    translate(locale, key, params);

  return (
    <main
      data-testid="not-found-page"
      className="flex min-h-dvh items-center justify-center bg-[var(--bg-canvas)] px-4 py-8 text-[var(--text-primary)]"
    >
      <div className="erp-surface-card w-full max-w-md space-y-4 rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--elevation-card)]">
        <div className="space-y-1.5">
          <p className="erp-type-caption inline-flex items-center gap-1.5 rounded-[var(--radius-pill)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-2.5 py-0.5 font-mono text-[var(--text-secondary)]">
            <Compass
              className="size-3.5 shrink-0 text-[var(--accent-interactive)]"
              aria-hidden="true"
            />
            <span>{t("errorBoundary.notFoundCode")}</span>
          </p>
          <h1 className="erp-type-page-title text-[var(--text-primary)]">
            {t("errorBoundary.notFoundTitle")}
          </h1>
          <p className="erp-type-body text-[var(--text-secondary)]">
            {t("errorBoundary.notFoundDesc")}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <Button size="sm" asChild data-testid="not-found-admin-link">
            <Link href="/admin">
              <ArrowLeft className="size-3.5" aria-hidden="true" />
              <span>{t("errorBoundary.adminBackLink")}</span>
            </Link>
          </Button>
          <Button variant="outline" size="sm" asChild data-testid="not-found-counter-link">
            <Link href="/counter">{t("errorBoundary.counterBackLink")}</Link>
          </Button>
        </div>
      </div>
    </main>
  );
}
