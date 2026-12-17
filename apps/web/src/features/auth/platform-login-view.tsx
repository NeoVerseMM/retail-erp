"use client";

import { ArrowLeft, Eye, EyeOff, KeyRound, Shield } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { translate } from "@/i18n/helpers";
import type { TranslateFn, TranslationKey, TranslationParams } from "@/i18n/types";
import { formatLocalizedApiError } from "@/lib/api";
import { useAuth } from "@/providers/auth-provider";
import { resolveSafePlatformRedirect } from "@/providers/auth-session-helpers";
import type { AppLocale } from "@/providers/preferences-helpers";

export function PlatformLoginView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { session, isLoading, loginPlatform } = useAuth();

  const initialLangParam = searchParams.get("lang")?.toLowerCase();
  const explicitRedirect = resolveSafePlatformRedirect(searchParams.get("redirect"));

  const [loginLocale, setLoginLocale] = useState<AppLocale>(
    initialLangParam === "my" ? "MY" : "EN",
  );
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mfaCode, setMfaCode] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [serverError, setServerError] = useState<unknown>(null);

  const t: TranslateFn = useCallback(
    (key: TranslationKey, params?: TranslationParams) => translate(loginLocale, key, params),
    [loginLocale],
  );

  useEffect(() => {
    if (!isLoading && session) {
      if (session.actorType === "PLATFORM") {
        router.replace(explicitRedirect ?? "/platform");
      } else if (session.actorType === "STAFF") {
        router.replace("/admin");
      }
    }
  }, [explicitRedirect, isLoading, router, session]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setServerError(null);

    const trimmedEmail = email.trim();
    const cleanedMfa = mfaCode.replace(/\D/g, "");
    if (!trimmedEmail || password.length < 8) {
      setServerError(new Error(t("platform.loginCredentialsRequired")));
      return;
    }
    if (cleanedMfa.length !== 6) {
      setServerError(new Error(t("auth.mfaCodeInvalidError")));
      return;
    }

    setIsSubmitting(true);
    try {
      const nextSession = await loginPlatform(trimmedEmail, password, cleanedMfa);
      if (nextSession.actorType === "PLATFORM") {
        router.replace(explicitRedirect ?? "/platform");
      }
    } catch (error) {
      setServerError(error);
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main
      lang={loginLocale === "MY" ? "my" : "en"}
      data-locale={loginLocale}
      className={`erp-mist-canvas flex min-h-screen items-center justify-center px-4 py-8 sm:px-6 ${
        loginLocale === "MY" ? "font-myanmar" : ""
      }`}
    >
      <div className="w-full max-w-[420px] space-y-4">
        <header className="flex items-center justify-between gap-3 px-0.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              aria-hidden="true"
              className="inline-flex size-9 shrink-0 items-center justify-center rounded-[var(--radius-control-web)] bg-[var(--accent-primary)] text-[var(--accent-primary-ink)]"
            >
              <Shield className="size-4.5" />
            </span>
            <div className="min-w-0">
              <h1 className="erp-type-page-title truncate">{t("platform.consoleTitle")}</h1>
              <p className="erp-type-caption truncate text-[var(--text-secondary)]">
                {t("platform.consoleSubtitle")}
              </p>
            </div>
          </div>

          <SegmentedControl<AppLocale>
            size="sm"
            ariaLabel={t("shell.localeLabel")}
            value={loginLocale}
            onChange={setLoginLocale}
            options={[
              { value: "EN", label: t("auth.localeOptionEn"), testId: "platform-login-locale-EN" },
              { value: "MY", label: t("auth.localeOptionMy"), testId: "platform-login-locale-MY" },
            ]}
          />
        </header>

        <Card className="w-full rounded-[var(--radius-2xl)] border-[var(--border-default)] [box-shadow:var(--elevation-card)]">
          <CardContent className="p-5 sm:p-6">
            {serverError ? (
              <Alert variant="destructive" role="alert" className="mb-4">
                <AlertTitle>{t("auth.signInFailedTitle")}</AlertTitle>
                <AlertDescription>
                  {formatLocalizedApiError(serverError, t, t("auth.signInFailedTitle"))}
                </AlertDescription>
              </Alert>
            ) : null}

            <form
              onSubmit={handleSubmit}
              noValidate
              className="space-y-4"
              data-testid="platform-login-form"
            >
              <div className="space-y-1.5">
                <Label htmlFor="platform-email">{t("platform.adminEmailLabel")}</Label>
                <Input
                  id="platform-email"
                  data-testid="platform-email-input"
                  type="email"
                  autoComplete="username"
                  spellCheck={false}
                  autoCapitalize="none"
                  autoCorrect="off"
                  placeholder={t("platform.adminEmailPlaceholder")}
                  className="min-h-[42px]"
                  required
                  value={email}
                  onChange={(event) => {
                    setServerError(null);
                    setEmail(event.target.value);
                  }}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="platform-password">{t("status.PASSWORD")}</Label>
                <div className="relative">
                  <Input
                    id="platform-password"
                    data-testid="platform-password-input"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    placeholder={t("auth.passwordPlaceholder")}
                    required
                    className="min-h-[42px] pr-11"
                    value={password}
                    onChange={(event) => {
                      setServerError(null);
                      setPassword(event.target.value);
                    }}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="absolute top-1/2 right-1 size-8 -translate-y-1/2 rounded-[var(--radius-circle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    aria-pressed={showPassword}
                    aria-label={showPassword ? t("auth.hidePassword") : t("auth.showPassword")}
                    onClick={() => setShowPassword((prev) => !prev)}
                  >
                    {showPassword ? (
                      <EyeOff className="size-4" aria-hidden="true" />
                    ) : (
                      <Eye className="size-4" aria-hidden="true" />
                    )}
                  </Button>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="platform-mfa-code" className="flex items-center gap-1.5">
                  <KeyRound
                    className="size-3.5 text-[var(--accent-interactive)]"
                    aria-hidden="true"
                  />
                  <span>{t("auth.mfaCodeLabel")}</span>
                </Label>
                <Input
                  id="platform-mfa-code"
                  data-testid="platform-mfa-input"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  placeholder={t("auth.mfaCodePlaceholder")}
                  className="erp-type-body-large min-h-[42px] text-center font-mono tracking-[0.28em]"
                  value={mfaCode}
                  onChange={(event) => {
                    setServerError(null);
                    setMfaCode(event.target.value.replace(/\D/g, "").slice(0, 6));
                  }}
                  required
                />
                <p className="erp-type-helper-text">{t("platform.mfaRequiredHint")}</p>
              </div>

              <Button
                type="submit"
                data-testid="platform-login-submit"
                className="erp-touch-primary mt-1 min-h-[44px] w-full rounded-[var(--radius-pill)]"
                disabled={isSubmitting}
              >
                {isSubmitting ? t("auth.signingIn") : t("platform.signInButton")}
              </Button>

              <div className="border-t border-[var(--border-subtle)] pt-3 text-center">
                <Link
                  href="/login"
                  className="erp-type-caption inline-flex items-center gap-1.5 text-[var(--text-secondary)] transition-colors hover:text-[var(--accent-interactive)]"
                >
                  <ArrowLeft className="size-3.5 shrink-0" aria-hidden="true" />
                  <span>{t("platform.backToShopLoginLink")}</span>
                </Link>
              </div>
            </form>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
