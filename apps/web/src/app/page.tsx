"use client";

import { ArrowRight, Layers, ShieldCheck, ShoppingCart } from "lucide-react";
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
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
        {/* Minimal SaaS Top Bar */}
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

        {/* Neutral Multi-Tenant Hero */}
        <section className="space-y-2">
          <p className="erp-type-label text-[var(--accent-interactive)]">{t("auth.homeKicker")}</p>
          <h1 className="erp-type-display-hero">{t("auth.homeHeadline")}</h1>
          <p className="erp-type-body-large text-[var(--text-secondary)]">
            {t("auth.homeDescription")}
          </p>
        </section>

        {/* Two-Column Portal Selector */}
        <section aria-label={t("auth.homePortalTitle")} className="space-y-3">
          <div className="space-y-0.5">
            <h2 className="erp-type-section-title">{t("auth.homePortalTitle")}</h2>
            <p className="erp-type-helper-text text-[var(--text-secondary)]">
              {t("auth.homePortalDesc")}
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Link
              href={`/login/admin${langSuffix}`}
              data-testid="home-admin-login-card"
              className="group block rounded-[var(--radius-card)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
            >
              <Card className="h-full transition-colors motion-reduce:transition-none group-hover:border-[var(--accent-soft-border)]">
                <CardHeader className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      aria-hidden="true"
                      className="inline-flex size-8 items-center justify-center rounded-[var(--radius-control-web)] bg-[var(--accent-soft-bg)] text-[var(--accent-interactive)]"
                    >
                      <ShieldCheck className="size-4" />
                    </span>
                    <ArrowRight
                      aria-hidden="true"
                      className="size-4 text-[var(--text-muted)] transition-transform motion-reduce:transition-none group-hover:translate-x-0.5 motion-reduce:group-hover:translate-x-0 group-hover:text-[var(--accent-interactive)]"
                    />
                  </div>
                  <CardTitle>{t("auth.adminModeTitle")}</CardTitle>
                  <CardDescription>{t("auth.adminModeDesc")}</CardDescription>
                </CardHeader>
              </Card>
            </Link>

            <Link
              href={`/login/staff${langSuffix}`}
              data-testid="home-staff-login-card"
              className="group block rounded-[var(--radius-card)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
            >
              <Card className="h-full transition-colors motion-reduce:transition-none group-hover:border-[var(--status-success-border)]">
                <CardHeader className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      aria-hidden="true"
                      className="inline-flex size-8 items-center justify-center rounded-[var(--radius-control-web)] bg-[var(--status-success-bg)] text-[var(--status-success-fg)]"
                    >
                      <ShoppingCart className="size-4" />
                    </span>
                    <ArrowRight
                      aria-hidden="true"
                      className="size-4 text-[var(--text-muted)] transition-transform motion-reduce:transition-none group-hover:translate-x-0.5 motion-reduce:group-hover:translate-x-0 group-hover:text-[var(--status-success-fg)]"
                    />
                  </div>
                  <CardTitle>{t("auth.staffModeTitle")}</CardTitle>
                  <CardDescription>{t("auth.staffModeDesc")}</CardDescription>
                </CardHeader>
              </Card>
            </Link>
          </div>
        </section>

        {/* Quiet Workspace Link */}
        <div className="erp-type-caption flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3">
          <span>{t("auth.loginBrandingHint")}</span>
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
