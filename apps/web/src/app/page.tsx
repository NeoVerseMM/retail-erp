"use client";

import { ArrowRight, KeyRound, Layers } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { translate } from "@/i18n/helpers";
import type { TranslationKey, TranslationParams } from "@/i18n/types";
import type { AppLocale } from "@/providers/preferences-helpers";

export default function HomePage() {
  const [homeLocale, setHomeLocale] = useState<AppLocale>("EN");
  const t = (key: TranslationKey, params?: TranslationParams): string =>
    translate(homeLocale, key, params);

  const langSuffix = homeLocale === "MY" ? "?lang=my" : "";

  return (
    <main
      lang={homeLocale === "MY" ? "my" : "en"}
      data-locale={homeLocale}
      className={`erp-mist-canvas flex min-h-screen flex-col justify-center px-4 py-8 sm:px-6 ${
        homeLocale === "MY" ? "font-myanmar" : ""
      }`}
    >
      <div className="mx-auto flex w-full max-w-xl flex-col gap-6">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span
              aria-hidden="true"
              className="inline-flex size-8 items-center justify-center rounded-[var(--radius-control-web)] bg-[var(--accent-primary)] text-[var(--accent-primary-ink)]"
            >
              <Layers className="size-4" />
            </span>
            <span className="erp-type-subsection-title text-[var(--text-primary)]">
              {t("auth.brandTitle")}
            </span>
          </div>

          <SegmentedControl<AppLocale>
            size="sm"
            ariaLabel={t("shell.localeLabel")}
            value={homeLocale}
            onChange={setHomeLocale}
            options={[
              { value: "EN", label: t("auth.localeOptionEn"), testId: "home-locale-EN" },
              { value: "MY", label: t("auth.localeOptionMy"), testId: "home-locale-MY" },
            ]}
          />
        </header>

        <section className="space-y-2">
          <p className="erp-type-label text-[var(--accent-interactive)]">{t("auth.homeKicker")}</p>
          <h1 className="erp-type-display-hero">{t("auth.homeHeadline")}</h1>
          <p className="erp-type-body-large text-[var(--text-secondary)]">
            {t("auth.homeDescription")}
          </p>
        </section>

        <section aria-label={t("auth.homePortalTitle")}>
          <Link
            href={`/login${langSuffix}`}
            data-testid="home-workspace-login-card"
            className="group block rounded-[var(--radius-card)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
          >
            <Card className="border-[var(--border-default)] [box-shadow:var(--elevation-card)] transition-colors motion-reduce:transition-none group-hover:border-[var(--accent-soft-border)]">
              <CardHeader className="flex flex-row items-center justify-between gap-4 p-4 sm:p-5">
                <div className="flex min-w-0 items-center gap-3.5">
                  <span
                    aria-hidden="true"
                    className="inline-flex size-10 shrink-0 items-center justify-center rounded-[var(--radius-control-web)] bg-[var(--accent-soft-bg)] text-[var(--accent-interactive)]"
                  >
                    <KeyRound className="size-4.5" />
                  </span>
                  <div className="min-w-0 space-y-0.5">
                    <CardTitle>{t("auth.homePortalTitle")}</CardTitle>
                    <CardDescription>{t("auth.homePortalDesc")}</CardDescription>
                  </div>
                </div>
                <ArrowRight
                  aria-hidden="true"
                  className="size-4.5 shrink-0 text-[var(--text-muted)] transition-transform motion-reduce:transition-none group-hover:translate-x-0.5 motion-reduce:group-hover:translate-x-0 group-hover:text-[var(--accent-interactive)]"
                />
              </CardHeader>
            </Card>
          </Link>
        </section>

        <div className="flex justify-end">
          <Link
            href="/admin"
            className="erp-type-navigation-label inline-flex shrink-0 items-center gap-1 rounded-[var(--radius-xs)] font-semibold text-[var(--accent-interactive)] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
          >
            <span>{t("auth.homeOpenWorkspace")}</span>
            <ArrowRight className="size-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </main>
  );
}
