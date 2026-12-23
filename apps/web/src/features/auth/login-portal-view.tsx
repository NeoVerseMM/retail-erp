"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Eye, EyeOff, KeyRound, Layers, Shield, Tablet } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useForm } from "react-hook-form";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { translate } from "@/i18n/helpers";
import type { TranslateFn, TranslationKey, TranslationParams } from "@/i18n/types";
import { formatLocalizedApiError } from "@/lib/api";
import {
  getBoundTerminalServerSnapshot,
  readBoundTerminal,
  subscribeBoundTerminal,
} from "@/lib/pos-terminal-storage";
import { ApiRequestError, useAuth } from "@/providers/auth-provider";
import {
  consumeSessionExpiredNotice,
  resolvePostLoginDestination,
  resolveSafeAdminRedirect,
} from "@/providers/auth-session-helpers";
import type { AppLocale } from "@/providers/preferences-helpers";
import { createStaffLoginSchema, type StaffLoginFormValues } from "./staff-login.schema";

export function LoginPortalView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { session, isLoading, login } = useAuth();

  const initialLangParam = searchParams.get("lang")?.toLowerCase();
  const initialDomainParam = (searchParams.get("domain")?.trim() ?? "").toUpperCase();
  const initialEmailParam = searchParams.get("email")?.trim() ?? "";
  const explicitRedirect = resolveSafeAdminRedirect(searchParams.get("redirect"));

  const [loginLocale, setLoginLocale] = useState<AppLocale>(
    initialLangParam === "my" ? "MY" : "EN",
  );
  const [showPassword, setShowPassword] = useState(false);
  const [mfaRequired, setMfaRequired] = useState(false);
  const [mfaCode, setMfaCode] = useState("");
  const [serverError, setServerError] = useState<unknown>(null);
  const [sessionExpiredNotice, setSessionExpiredNotice] = useState(false);
  const mfaInputRef = useRef<HTMLInputElement>(null);

  const boundTerminal = useSyncExternalStore(
    subscribeBoundTerminal,
    readBoundTerminal,
    getBoundTerminalServerSnapshot,
  );

  const t: TranslateFn = useCallback(
    (key: TranslationKey, params?: TranslationParams) => translate(loginLocale, key, params),
    [loginLocale],
  );

  const localizedSchema = useMemo(
    () =>
      createStaffLoginSchema({
        domainCodeRequiredError: t("auth.domainCodeRequiredError"),
        domainCodeInvalidError: t("auth.domainCodeInvalidError"),
        emailRequiredError: t("auth.emailRequiredError"),
        emailInvalidError: t("auth.emailInvalidError"),
        passwordMinError: t("auth.passwordMinError"),
        passwordMaxError: t("auth.passwordMaxError"),
      }),
    [t],
  );

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<StaffLoginFormValues>({
    resolver: zodResolver(localizedSchema),
    mode: "onTouched",
    reValidateMode: "onChange",
    defaultValues: {
      domainCode: initialDomainParam,
      email: initialEmailParam,
      password: "",
    },
  });

  useEffect(() => {
    if (!isLoading && session) {
      if (session.actorType === "PLATFORM") {
        router.replace("/platform");
      } else if (session.actorType === "STAFF") {
        router.replace(resolvePostLoginDestination(session, explicitRedirect));
      }
    }
  }, [explicitRedirect, isLoading, router, session]);

  useEffect(() => {
    if (!consumeSessionExpiredNotice()) {
      return;
    }
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) {
        setSessionExpiredNotice(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (mfaRequired) {
      mfaInputRef.current?.focus();
    }
  }, [mfaRequired, serverError]);

  const liveErrorMessage = [
    errors.domainCode?.message,
    errors.email?.message,
    errors.password?.message,
  ]
    .filter((msg): msg is string => typeof msg === "string" && msg.length > 0)
    .join(" ");

  function handleCancelMfa(): void {
    setMfaRequired(false);
    setMfaCode("");
    setServerError(null);
  }

  async function onSubmit(values: StaffLoginFormValues): Promise<void> {
    setServerError(null);
    setSessionExpiredNotice(false);
    const trimmedMfaCode = mfaCode.replace(/\D/g, "");
    if (mfaRequired && trimmedMfaCode.length !== 6) {
      setServerError(new Error(t("auth.mfaCodeInvalidError")));
      return;
    }

    const normalizedDomainCode = values.domainCode.trim().toUpperCase();
    const trimmedEmail = values.email.trim();
    setValue("domainCode", normalizedDomainCode);

    try {
      const nextSession = await login(
        normalizedDomainCode,
        trimmedEmail,
        values.password,
        mfaRequired ? trimmedMfaCode : undefined,
      );
      if (nextSession.actorType === "STAFF") {
        router.replace(resolvePostLoginDestination(nextSession, explicitRedirect));
      }
    } catch (error) {
      const errorCode = error instanceof ApiRequestError ? error.code : undefined;
      if (errorCode === "MFA_CODE_REQUIRED") {
        setMfaRequired(true);
        setMfaCode("");
        setServerError(null);
        return;
      }
      if (errorCode === "INVALID_MFA_CODE") {
        setMfaRequired(true);
        setMfaCode("");
        setServerError(error);
        return;
      }
      setServerError(error);
    }
  }

  const localeWrapperProps = {
    lang: loginLocale === "MY" ? "my" : "en",
    "data-locale": loginLocale,
  };

  return (
    <main
      {...localeWrapperProps}
      className={`erp-mist-canvas flex min-h-screen items-center justify-center px-4 py-8 sm:px-6 ${
        loginLocale === "MY" ? "font-myanmar" : ""
      }`}
    >
      <div className="w-full max-w-[400px] space-y-4">
        <header className="flex items-center justify-between gap-3 px-0.5">
          <Link
            href="/"
            className="flex min-w-0 items-center gap-2.5 rounded-[var(--radius-control-web)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
          >
            <span
              aria-hidden="true"
              className="inline-flex size-9 shrink-0 items-center justify-center rounded-[var(--radius-control-web)] bg-[var(--accent-primary)] text-[var(--accent-primary-ink)]"
            >
              <Layers className="size-4.5" />
            </span>
            <h1 className="erp-type-workspace-title py-1">{t("auth.brandTitle")}</h1>
          </Link>

          <SegmentedControl<AppLocale>
            size="sm"
            ariaLabel={t("shell.localeLabel")}
            value={loginLocale}
            onChange={setLoginLocale}
            options={[
              { value: "EN", label: t("auth.localeOptionEn"), testId: "login-locale-EN" },
              { value: "MY", label: t("auth.localeOptionMy"), testId: "login-locale-MY" },
            ]}
          />
        </header>

        <Card className="w-full rounded-[var(--radius-2xl)] border-[var(--border-default)] [box-shadow:var(--elevation-card)]">
          <CardContent className="p-5 sm:p-6">
            <div aria-live="polite" className="sr-only">
              {liveErrorMessage}
            </div>

            {sessionExpiredNotice ? (
              <Alert
                variant="warning"
                role="status"
                data-testid="session-expired-banner"
                className="mb-4"
              >
                <AlertTitle>{t("auth.sessionExpiredTitle")}</AlertTitle>
                <AlertDescription>{t("auth.sessionExpiredDesc")}</AlertDescription>
              </Alert>
            ) : null}

            {serverError ? (
              <Alert variant="destructive" role="alert" className="mb-4">
                <AlertTitle>{t("auth.signInFailedTitle")}</AlertTitle>
                <AlertDescription>
                  {formatLocalizedApiError(serverError, t, t("auth.signInFailedTitle"))}
                </AlertDescription>
              </Alert>
            ) : null}

            <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="staff-domain-code">{t("auth.domainCodeLabel")}</Label>
                <Input
                  id="staff-domain-code"
                  type="text"
                  autoComplete="organization"
                  spellCheck={false}
                  autoCapitalize="characters"
                  autoCorrect="off"
                  enterKeyHint="next"
                  placeholder={t("auth.domainCodePlaceholder")}
                  className="min-h-[42px] font-mono tracking-[0.02em]"
                  required
                  invalid={Boolean(errors.domainCode)}
                  errorText={errors.domainCode?.message}
                  {...register("domainCode")}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="staff-email">{t("common.workEmail")}</Label>
                <Input
                  id="staff-email"
                  type="email"
                  autoComplete="username"
                  spellCheck={false}
                  autoCapitalize="none"
                  autoCorrect="off"
                  enterKeyHint="next"
                  placeholder={t("auth.workEmailPlaceholder")}
                  className="min-h-[42px]"
                  required
                  invalid={Boolean(errors.email)}
                  errorText={errors.email?.message}
                  {...register("email")}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="staff-password">{t("status.PASSWORD")}</Label>
                <div className="relative">
                  <Input
                    id="staff-password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    enterKeyHint="done"
                    placeholder={t("auth.passwordPlaceholder")}
                    required
                    aria-invalid={Boolean(errors.password)}
                    aria-describedby={errors.password ? "staff-password-error" : undefined}
                    className="min-h-[42px] pr-11"
                    {...register("password")}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="absolute top-1/2 right-1 size-8 -translate-y-1/2 rounded-[var(--radius-circle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    aria-pressed={showPassword}
                    aria-label={showPassword ? t("auth.hidePassword") : t("auth.showPassword")}
                    aria-describedby="staff-password-toggle-warning"
                    onClick={() => setShowPassword((prev) => !prev)}
                  >
                    {showPassword ? (
                      <EyeOff className="size-4" aria-hidden="true" />
                    ) : (
                      <Eye className="size-4" aria-hidden="true" />
                    )}
                    <span className="sr-only">
                      {showPassword ? t("auth.hidePassword") : t("auth.showPassword")}
                    </span>
                  </Button>
                  <span id="staff-password-toggle-warning" className="sr-only">
                    {t("auth.passwordRevealWarning")}
                  </span>
                </div>
                {errors.password?.message ? (
                  <p
                    id="staff-password-error"
                    className="erp-type-helper-text text-[var(--status-danger-fg)]"
                  >
                    {errors.password.message}
                  </p>
                ) : null}
              </div>

              {mfaRequired ? (
                <div
                  data-testid="login-mfa-stepup"
                  className="space-y-2.5 rounded-[var(--radius-control)] border border-[var(--border-default)] bg-[var(--bg-surface-muted)] p-3.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2">
                      <KeyRound
                        className="mt-0.5 size-4 shrink-0 text-[var(--accent-interactive)]"
                        aria-hidden="true"
                      />
                      <div>
                        <p className="erp-type-label text-[var(--text-primary)]">
                          {t("auth.mfaStepUpTitle")}
                        </p>
                        <p className="erp-type-helper-text text-[var(--text-secondary)]">
                          {t("auth.mfaStepUpDesc")}
                        </p>
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      data-testid="login-mfa-cancel-button"
                      onClick={handleCancelMfa}
                      className="min-h-[max(1.75rem,var(--target-size))] px-2"
                    >
                      {t("common.cancel")}
                    </Button>
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="staff-mfa-code">{t("auth.mfaCodeLabel")}</Label>
                    <Input
                      ref={mfaInputRef}
                      id="staff-mfa-code"
                      data-testid="login-mfa-code-input"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      pattern="[0-9]{6}"
                      maxLength={6}
                      enterKeyHint="done"
                      placeholder={t("auth.mfaCodePlaceholder")}
                      className="erp-type-body-large text-center font-mono tracking-[0.28em]"
                      value={mfaCode}
                      onChange={(event) => {
                        setServerError(null);
                        setMfaCode(event.target.value.replace(/\D/g, "").slice(0, 6));
                      }}
                      required
                    />
                  </div>
                </div>
              ) : null}

              <Button
                type="submit"
                data-testid="login-submit-button"
                className="erp-touch-primary mt-1 min-h-[44px] w-full rounded-[var(--radius-pill)]"
                disabled={isSubmitting}
              >
                {isSubmitting
                  ? t("auth.signingIn")
                  : mfaRequired
                    ? t("auth.verifyMfaSignInButton")
                    : t("auth.signInButton")}
              </Button>

              {boundTerminal ? (
                <Link
                  href="/counter"
                  data-testid="login-counter-lock-link"
                  className="erp-type-button-label erp-touch-primary inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[var(--radius-pill)] border border-[var(--border-default)] bg-[var(--bg-surface-muted)] px-4 py-2 text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
                >
                  <Tablet
                    className="size-3.5 shrink-0 text-[var(--accent-interactive)]"
                    aria-hidden="true"
                  />
                  <span>
                    {t("auth.counterLockLinkLabel", {
                      link: t("counter.lockScreenLink"),
                      terminalName: boundTerminal.terminalName,
                    })}
                  </span>
                </Link>
              ) : null}

              <div className="border-t border-[var(--border-subtle)] pt-3 text-center">
                <Link
                  href="/login/platform"
                  data-testid="login-platform-admin-link"
                  className="erp-type-caption inline-flex items-center gap-1.5 text-[var(--text-secondary)] transition-colors hover:text-[var(--accent-interactive)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
                >
                  <Shield className="size-3.5 shrink-0" aria-hidden="true" />
                  <span>{t("platform.masterAdminSignInLink")}</span>
                </Link>
              </div>
            </form>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
