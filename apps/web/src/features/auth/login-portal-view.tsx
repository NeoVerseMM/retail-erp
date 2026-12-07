"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  ArrowRight,
  Check,
  Eye,
  EyeOff,
  KeyRound,
  Layers,
  ShieldCheck,
  ShoppingCart,
  Tablet,
} from "lucide-react";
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
  hasAdminManagementAccess,
  resolvePostLoginDestination,
  resolveSafeAdminRedirect,
  type LoginPortalMode,
} from "@/providers/auth-session-helpers";
import type { AppLocale } from "@/providers/preferences-helpers";
import { createStaffLoginSchema, type StaffLoginFormValues } from "./staff-login.schema";

interface LoginPortalViewProps {
  readonly initialMode: LoginPortalMode;
  readonly routeSyncMode?: boolean;
}

export function LoginPortalView({ initialMode, routeSyncMode = false }: LoginPortalViewProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { session, isLoading, login, logout } = useAuth();

  const initialLangParam = searchParams.get("lang")?.toLowerCase();
  const initialModeParam = searchParams.get("mode")?.toLowerCase();
  const initialDomainParam = (searchParams.get("domain")?.trim() ?? "").toUpperCase();
  const initialEmailParam = searchParams.get("email")?.trim() ?? "";
  const explicitRedirect = resolveSafeAdminRedirect(searchParams.get("redirect"));

  const [loginLocale, setLoginLocale] = useState<AppLocale>(
    initialLangParam === "my" ? "MY" : "EN",
  );
  const [mode, setMode] = useState<LoginPortalMode>(
    !routeSyncMode && initialModeParam === "staff" ? "staff" : initialMode,
  );
  const [showPassword, setShowPassword] = useState(false);
  const [mfaRequired, setMfaRequired] = useState(false);
  const [mfaCode, setMfaCode] = useState("");
  const [serverError, setServerError] = useState<unknown>(null);
  const [sessionExpiredNotice, setSessionExpiredNotice] = useState(false);
  const [cashierNotice, setCashierNotice] = useState<{
    readonly domainCode: string;
    readonly email: string;
  } | null>(null);
  const [isEnforcingRole, setIsEnforcingRole] = useState(false);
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
    getValues,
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
    if (!isLoading && session && session.actorType === "STAFF" && !isEnforcingRole) {
      const targetMode =
        mode === "admin" && !hasAdminManagementAccess(session.permissions) ? "staff" : mode;
      router.replace(resolvePostLoginDestination(session, targetMode, explicitRedirect));
    }
  }, [explicitRedirect, isEnforcingRole, isLoading, mode, router, session]);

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

  function buildLoginUrl(
    targetPath: "/login/admin" | "/login/staff",
    overrides?: { readonly domainCode?: string; readonly email?: string },
  ): string {
    const params = new URLSearchParams();
    const cleanedDomain = (overrides?.domainCode ?? getValues("domainCode")).trim().toUpperCase();
    const cleanedEmail = (overrides?.email ?? getValues("email")).trim();
    if (cleanedDomain) {
      params.set("domain", cleanedDomain);
    }
    if (cleanedEmail) {
      params.set("email", cleanedEmail);
    }
    if (loginLocale === "MY") {
      params.set("lang", "my");
    }
    if (explicitRedirect) {
      params.set("redirect", explicitRedirect);
    }
    const qs = params.toString();
    return qs ? `${targetPath}?${qs}` : targetPath;
  }

  function handleSelectMode(nextMode: LoginPortalMode): void {
    setServerError(null);
    setCashierNotice(null);
    setMfaRequired(false);
    setMfaCode("");
    setMode(nextMode);
    if (routeSyncMode) {
      router.replace(buildLoginUrl(nextMode === "staff" ? "/login/staff" : "/login/admin"));
    }
  }

  function handleCancelMfa(): void {
    setMfaRequired(false);
    setMfaCode("");
    setServerError(null);
  }

  async function enforceRoleAndNavigate(
    nextSession: NonNullable<typeof session>,
    effectiveMode: LoginPortalMode,
    enteredDomainCode: string,
    enteredEmail: string,
  ): Promise<void> {
    if (nextSession.actorType !== "STAFF") {
      setIsEnforcingRole(false);
      return;
    }

    if (effectiveMode === "admin" && !hasAdminManagementAccess(nextSession.permissions)) {
      try {
        setValue("domainCode", enteredDomainCode);
        setValue("email", enteredEmail);
        setValue("password", "");
        setCashierNotice({ domainCode: enteredDomainCode, email: enteredEmail });
        setServerError(null);
        await logout();
      } finally {
        setIsEnforcingRole(false);
      }
      return;
    }

    setIsEnforcingRole(false);
    router.replace(resolvePostLoginDestination(nextSession, effectiveMode, explicitRedirect));
  }

  async function onSubmit(values: StaffLoginFormValues): Promise<void> {
    setServerError(null);
    setSessionExpiredNotice(false);
    setCashierNotice(null);
    const trimmedMfaCode = mfaCode.replace(/\D/g, "");
    if (mfaRequired && trimmedMfaCode.length !== 6) {
      setServerError(new Error(t("auth.mfaCodeInvalidError")));
      return;
    }

    const normalizedDomainCode = values.domainCode.trim().toUpperCase();
    const trimmedEmail = values.email.trim();
    setValue("domainCode", normalizedDomainCode);
    setIsEnforcingRole(mode === "admin");

    try {
      const nextSession = await login(
        normalizedDomainCode,
        trimmedEmail,
        values.password,
        mfaRequired ? trimmedMfaCode : undefined,
      );
      await enforceRoleAndNavigate(nextSession, mode, normalizedDomainCode, trimmedEmail);
    } catch (error) {
      setIsEnforcingRole(false);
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
      className={`erp-mist-canvas flex min-h-screen items-center justify-center px-4 py-6 sm:px-6 ${
        loginLocale === "MY" ? "font-myanmar" : ""
      }`}
    >
      <div className="w-full max-w-[440px] space-y-4">
        {/* Neutral Multi-Tenant Product Header */}
        <header className="flex items-center justify-between gap-3">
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
            <div className="min-w-0">
              <h1 className="erp-type-page-title truncate">{t("auth.brandTitle")}</h1>
              <p className="erp-type-caption truncate text-[var(--text-secondary)]">
                {t("auth.brandSubtitle")}
              </p>
            </div>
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

        {/* Centered Single Auth Card */}
        <Card className="w-full rounded-[var(--radius-2xl)]">
          <div className="space-y-2.5 border-b border-[var(--border-subtle)] px-4 py-3.5">
            <div
              role="group"
              aria-label={t("auth.modeGroupLabel")}
              className="grid grid-cols-2 gap-2"
            >
              <button
                type="button"
                data-testid="login-mode-admin"
                aria-pressed={mode === "admin"}
                onClick={() => handleSelectMode("admin")}
                className={`erp-type-label flex min-h-[44px] items-center justify-between gap-1.5 rounded-[var(--radius-control)] border px-2.5 py-2 text-left transition-colors motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] ${
                  mode === "admin"
                    ? "border-[var(--accent-soft-border)] bg-[var(--accent-soft-bg)] text-[var(--accent-interactive)]"
                    : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
                }`}
              >
                <span className="flex min-w-0 items-center gap-1.5">
                  <ShieldCheck className="size-3.5 shrink-0" aria-hidden="true" />
                  <span className="min-w-0 leading-snug">{t("auth.adminModeTitle")}</span>
                </span>
                {mode === "admin" ? (
                  <Check className="size-3.5 shrink-0" aria-hidden="true" />
                ) : null}
              </button>

              <button
                type="button"
                data-testid="login-mode-staff"
                aria-pressed={mode === "staff"}
                onClick={() => handleSelectMode("staff")}
                className={`erp-type-label flex min-h-[44px] items-center justify-between gap-1.5 rounded-[var(--radius-control)] border px-2.5 py-2 text-left transition-colors motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] ${
                  mode === "staff"
                    ? "border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success-fg)]"
                    : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
                }`}
              >
                <span className="flex min-w-0 items-center gap-1.5">
                  <ShoppingCart className="size-3.5 shrink-0" aria-hidden="true" />
                  <span className="min-w-0 leading-snug">{t("auth.staffModeTitle")}</span>
                </span>
                {mode === "staff" ? (
                  <Check className="size-3.5 shrink-0" aria-hidden="true" />
                ) : null}
              </button>
            </div>

            <p className="erp-type-helper-text text-[var(--text-secondary)]">
              {mode === "admin" ? t("auth.adminModeDesc") : t("auth.staffModeDesc")}
            </p>
          </div>

          <CardContent className="pt-4">
            <div aria-live="polite" className="sr-only">
              {liveErrorMessage}
            </div>

            {cashierNotice !== null ? (
              <Alert
                variant="destructive"
                role="alert"
                data-testid="cashier-on-admin-alert"
                className="mb-3 space-y-2"
              >
                <div>
                  <AlertTitle>{t("auth.cashierOnAdminTitle")}</AlertTitle>
                  <AlertDescription>{t("auth.cashierOnAdminBody")}</AlertDescription>
                </div>
                <Button
                  type="button"
                  size="sm"
                  data-testid="switch-to-staff-login"
                  className="min-h-[max(1.75rem,var(--target-size))] gap-1.5"
                  onClick={() =>
                    router.push(
                      buildLoginUrl("/login/staff", {
                        domainCode: cashierNotice.domainCode || getValues("domainCode"),
                        email: cashierNotice.email || getValues("email"),
                      }),
                    )
                  }
                >
                  <span>{t("auth.switchToStaffButton")}</span>
                  <ArrowRight className="size-3.5" aria-hidden="true" />
                </Button>
              </Alert>
            ) : null}

            {sessionExpiredNotice ? (
              <Alert
                variant="warning"
                role="status"
                data-testid="session-expired-banner"
                className="mb-3"
              >
                <AlertTitle>{t("auth.sessionExpiredTitle")}</AlertTitle>
                <AlertDescription>{t("auth.sessionExpiredDesc")}</AlertDescription>
              </Alert>
            ) : null}

            {serverError ? (
              <Alert variant="destructive" role="alert" className="mb-3">
                <AlertTitle>{t("auth.signInFailedTitle")}</AlertTitle>
                <AlertDescription>
                  {formatLocalizedApiError(serverError, t, t("auth.signInFailedTitle"))}
                </AlertDescription>
              </Alert>
            ) : null}

            <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-3.5">
              <div className="space-y-1">
                <Label htmlFor="staff-domain-code">{t("auth.domainCodeLabel")}</Label>
                <p id="staff-domain-code-hint" className="erp-type-helper-text">
                  {t("auth.domainCodeHint")}
                </p>
                <Input
                  id="staff-domain-code"
                  type="text"
                  autoComplete="organization"
                  spellCheck={false}
                  autoCapitalize="characters"
                  autoCorrect="off"
                  enterKeyHint="next"
                  placeholder={t("auth.domainCodePlaceholder")}
                  className="font-mono"
                  required
                  aria-invalid={Boolean(errors.domainCode)}
                  aria-describedby={
                    errors.domainCode ? "staff-domain-code-error" : "staff-domain-code-hint"
                  }
                  {...register("domainCode")}
                />
                {errors.domainCode?.message ? (
                  <p
                    id="staff-domain-code-error"
                    className="erp-type-helper-text font-medium text-[var(--status-danger-fg)]"
                  >
                    {errors.domainCode.message}
                  </p>
                ) : null}
              </div>

              <div className="space-y-1">
                <Label htmlFor="staff-email">{t("common.workEmail")}</Label>
                <p id="staff-email-hint" className="erp-type-helper-text">
                  {t("auth.workEmailHint")}
                </p>
                <Input
                  id="staff-email"
                  type="email"
                  autoComplete="username"
                  spellCheck={false}
                  autoCapitalize="none"
                  autoCorrect="off"
                  enterKeyHint="next"
                  required
                  aria-invalid={Boolean(errors.email)}
                  aria-describedby={errors.email ? "staff-email-error" : "staff-email-hint"}
                  {...register("email")}
                />
                {errors.email?.message ? (
                  <p
                    id="staff-email-error"
                    className="erp-type-helper-text font-medium text-[var(--status-danger-fg)]"
                  >
                    {errors.email.message}
                  </p>
                ) : null}
              </div>

              <div className="space-y-1">
                <Label htmlFor="staff-password">{t("status.PASSWORD")}</Label>
                <p id="staff-password-hint" className="erp-type-helper-text">
                  {t("auth.passwordHint")}
                </p>
                <div className="relative">
                  <Input
                    id="staff-password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    enterKeyHint="done"
                    required
                    aria-invalid={Boolean(errors.password)}
                    aria-describedby={
                      errors.password ? "staff-password-error" : "staff-password-hint"
                    }
                    className="pr-11"
                    {...register("password")}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="absolute top-1/2 right-0.5 size-7 -translate-y-1/2 rounded-[var(--radius-circle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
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
                    className="erp-type-helper-text font-medium text-[var(--status-danger-fg)]"
                  >
                    {errors.password.message}
                  </p>
                ) : null}
              </div>

              {mfaRequired ? (
                <div
                  data-testid="login-mfa-stepup"
                  className="erp-surface-subtle space-y-2.5 rounded-[var(--radius-md)] border border-[var(--accent-soft-border)] p-3"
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
                className="erp-touch-primary min-h-[44px] w-full rounded-[var(--radius-pill)]"
                disabled={isSubmitting}
              >
                {isSubmitting
                  ? t("auth.signingIn")
                  : mfaRequired
                    ? t("auth.verifyMfaSignInButton")
                    : mode === "admin"
                      ? t("auth.signInAdminButton")
                      : t("auth.signInStaffButton")}
              </Button>

              {boundTerminal ? (
                <div className="border-t border-[var(--border-subtle)] pt-3">
                  <Link
                    href="/counter"
                    data-testid="login-counter-lock-link"
                    className="erp-type-button-label erp-touch-primary inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[var(--radius-pill)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-4 py-2 text-[var(--text-primary)] transition-colors motion-reduce:transition-none hover:bg-[var(--bg-surface)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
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
                </div>
              ) : null}
            </form>
          </CardContent>
        </Card>

        <p className="erp-type-caption text-center">{t("auth.loginBrandingHint")}</p>
      </div>
    </main>
  );
}
