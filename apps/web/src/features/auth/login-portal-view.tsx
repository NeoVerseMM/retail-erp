"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowRight, Check, Eye, EyeOff, ShieldCheck, ShoppingCart, Store } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getDictionary } from "@/i18n/helpers";
import { useAuth } from "@/providers/auth-provider";
import {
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
  const { session, isLoading, login, switchTenant, logout } = useAuth();

  const initialLangParam = searchParams.get("lang")?.toLowerCase();
  const initialModeParam = searchParams.get("mode")?.toLowerCase();
  const initialEmailParam = searchParams.get("email")?.trim() ?? "";
  const explicitRedirect = resolveSafeAdminRedirect(searchParams.get("redirect"));

  const [loginLocale, setLoginLocale] = useState<AppLocale>(
    initialLangParam === "my" ? "MY" : "EN",
  );
  const [mode, setMode] = useState<LoginPortalMode>(
    !routeSyncMode && initialModeParam === "staff" ? "staff" : initialMode,
  );
  const [showPassword, setShowPassword] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [cashierNoticeEmail, setCashierNoticeEmail] = useState<string | null>(null);
  const [switchingTenantId, setSwitchingTenantId] = useState<string | null>(null);
  const [pendingModeOnWorkspacePick, setPendingModeOnWorkspacePick] =
    useState<LoginPortalMode>(mode);
  const [isEnforcingRole, setIsEnforcingRole] = useState(false);

  const dict = useMemo(() => getDictionary(loginLocale), [loginLocale]);
  const a = dict.auth;

  const localizedSchema = useMemo(
    () =>
      createStaffLoginSchema({
        emailRequiredError: a.emailRequiredError,
        emailInvalidError: a.emailInvalidError,
        passwordMinError: a.passwordMinError,
        passwordMaxError: a.passwordMaxError,
      }),
    [a.emailInvalidError, a.emailRequiredError, a.passwordMaxError, a.passwordMinError],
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
      email: initialEmailParam,
      password: "",
    },
  });

  useEffect(() => {
    if (
      !isLoading &&
      session &&
      session.actorType === "STAFF" &&
      !session.requiresTenantSelection &&
      !isEnforcingRole
    ) {
      const targetMode =
        mode === "admin" && !hasAdminManagementAccess(session.permissions) ? "staff" : mode;
      router.replace(resolvePostLoginDestination(session, targetMode, explicitRedirect));
    }
  }, [explicitRedirect, isEnforcingRole, isLoading, mode, router, session]);

  const liveErrorMessage = [errors.email?.message, errors.password?.message]
    .filter((msg): msg is string => typeof msg === "string" && msg.length > 0)
    .join(" ");

  function buildLoginUrl(
    targetPath: "/login/admin" | "/login/staff",
    emailToKeep?: string,
  ): string {
    const params = new URLSearchParams();
    const cleanedEmail = (emailToKeep ?? getValues("email")).trim();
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
    setCashierNoticeEmail(null);
    setMode(nextMode);
    setPendingModeOnWorkspacePick(nextMode);
    if (routeSyncMode) {
      router.replace(buildLoginUrl(nextMode === "staff" ? "/login/staff" : "/login/admin"));
    }
  }

  async function enforceRoleAndNavigate(
    nextSession: NonNullable<typeof session>,
    effectiveMode: LoginPortalMode,
    enteredEmail: string,
  ): Promise<void> {
    if (nextSession.actorType !== "STAFF" || nextSession.requiresTenantSelection) {
      setIsEnforcingRole(false);
      return;
    }

    if (effectiveMode === "admin" && !hasAdminManagementAccess(nextSession.permissions)) {
      try {
        setValue("email", enteredEmail);
        setValue("password", "");
        setCashierNoticeEmail(enteredEmail);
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
    setCashierNoticeEmail(null);
    const trimmedEmail = values.email.trim();
    setPendingModeOnWorkspacePick(mode);
    setIsEnforcingRole(mode === "admin");

    try {
      const nextSession = await login(trimmedEmail, values.password);
      if (nextSession.requiresTenantSelection) {
        setIsEnforcingRole(false);
        return;
      }
      await enforceRoleAndNavigate(nextSession, mode, trimmedEmail);
    } catch (error) {
      setIsEnforcingRole(false);
      setServerError(error instanceof Error ? error.message : a.signInFailedTitle);
    }
  }

  async function handleSelectTenant(tenantId: string): Promise<void> {
    setServerError(null);
    setCashierNoticeEmail(null);
    setSwitchingTenantId(tenantId);
    const activeMode = pendingModeOnWorkspacePick;
    const currentEmail = session?.user.email ?? getValues("email").trim();
    setIsEnforcingRole(activeMode === "admin");

    try {
      const switched = await switchTenant(tenantId);
      await enforceRoleAndNavigate(switched, activeMode, currentEmail);
    } catch (error) {
      setIsEnforcingRole(false);
      setServerError(error instanceof Error ? error.message : a.workspaceErrorTitle);
    } finally {
      setSwitchingTenantId(null);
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
      <div className="grid w-full max-w-4xl items-center gap-5 lg:grid-cols-12 lg:gap-8">
        {/* Left Identity & Mode Context Panel (desktop side-by-side, compact stacked header on mobile) */}
        <div className="space-y-3 text-center lg:col-span-5 lg:space-y-4 lg:text-left">
          <div className="inline-flex items-center gap-2 rounded-[var(--radius-pill)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1 text-xs font-semibold text-[var(--text-primary)]">
            <span
              aria-hidden="true"
              className={`inline-flex size-5 items-center justify-center rounded-[var(--radius-circle)] text-[10px] font-bold ${
                mode === "staff"
                  ? "bg-[var(--status-success-bg)] text-[var(--status-success-fg)]"
                  : "bg-[var(--accent-primary)] text-[var(--accent-primary-ink)]"
              }`}
            >
              DU
            </span>
            <span>Duwun Star</span>
          </div>

          <div className="space-y-1">
            <p className="text-xs font-medium text-[var(--text-secondary)]">{a.brandSubtitle}</p>
            <h1 className="text-xl font-bold tracking-tight text-[var(--text-primary)] sm:text-2xl lg:text-[1.65rem]">
              {a.brandTitle}
            </h1>
          </div>

          <div
            className={`erp-surface-card hidden rounded-[var(--radius-xl)] border-s-2 p-4 lg:block ${
              mode === "staff"
                ? "border-s-[var(--status-success-fg)]"
                : "border-s-[var(--accent-primary)]"
            }`}
          >
            <p className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
              {mode === "staff" ? (
                <ShoppingCart
                  className="size-4 shrink-0 text-[var(--status-success-fg)]"
                  aria-hidden="true"
                />
              ) : (
                <ShieldCheck
                  className="size-4 shrink-0 text-[var(--accent-interactive)]"
                  aria-hidden="true"
                />
              )}
              <span>{mode === "admin" ? a.adminCardTitle : a.staffCardTitle}</span>
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
              {mode === "admin" ? a.adminCardDesc : a.staffCardDesc}
            </p>
          </div>
        </div>

        {/* Right Interactive Auth / Workspace Card */}
        <div className="lg:col-span-7">
          {session?.requiresTenantSelection ? (
            <Card className="w-full rounded-[var(--radius-2xl)]">
              <CardHeader className="flex flex-row items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <CardTitle>{a.selectWorkspaceTitle}</CardTitle>
                  <CardDescription>
                    {session.user.email ? `${session.user.email} — ` : ""}
                    {a.selectWorkspaceDesc}
                  </CardDescription>
                </div>
                <div
                  role="group"
                  aria-label={dict.shell.localeLabel}
                  className="erp-segmented shrink-0"
                >
                  <button
                    type="button"
                    data-testid="login-locale-EN"
                    aria-pressed={loginLocale === "EN"}
                    onClick={() => setLoginLocale("EN")}
                    className={`inline-flex min-h-7 items-center gap-1 rounded-[var(--radius-pill)] px-2.5 py-1 text-xs leading-snug font-semibold transition-colors ${
                      loginLocale === "EN"
                        ? "bg-[var(--accent-primary)] text-[var(--accent-primary-ink)]"
                        : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    {loginLocale === "EN" ? <Check className="size-3" aria-hidden="true" /> : null}
                    <span>EN</span>
                  </button>
                  <button
                    type="button"
                    data-testid="login-locale-MY"
                    aria-pressed={loginLocale === "MY"}
                    onClick={() => setLoginLocale("MY")}
                    className={`font-myanmar inline-flex min-h-7 items-center gap-1 rounded-[var(--radius-pill)] px-2.5 py-1 text-xs leading-relaxed font-semibold transition-colors ${
                      loginLocale === "MY"
                        ? "bg-[var(--accent-primary)] text-[var(--accent-primary-ink)]"
                        : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    {loginLocale === "MY" ? <Check className="size-3" aria-hidden="true" /> : null}
                    <span>မြန်မာ</span>
                  </button>
                </div>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {serverError ? (
                  <Alert variant="destructive" role="alert">
                    <AlertTitle>{a.workspaceErrorTitle}</AlertTitle>
                    <AlertDescription>{serverError}</AlertDescription>
                  </Alert>
                ) : null}

                <div className="space-y-2">
                  {session.memberships.map((membership) => (
                    <Button
                      key={membership.membershipId}
                      type="button"
                      variant="outline"
                      className="flex h-auto w-full items-center justify-between rounded-[var(--radius-md)] px-3 py-2.5 text-left"
                      disabled={
                        switchingTenantId !== null || membership.tenantStatus === "SUSPENDED"
                      }
                      onClick={() => void handleSelectTenant(membership.tenantId)}
                    >
                      <span className="flex items-center gap-2.5">
                        <Store className="h-4 w-4 text-[var(--accent-interactive)]" />
                        <span>
                          <span className="block font-medium text-[var(--text-primary)]">
                            {membership.tenantName}
                          </span>
                          {membership.tenantNameSecondary ? (
                            <span className="font-myanmar block text-xs text-[var(--text-secondary)]">
                              {membership.tenantNameSecondary}
                            </span>
                          ) : null}
                          <span className="block text-[11px] text-[var(--text-muted)]">
                            {membership.tenantSlug} · {membership.workspaceMode} ·{" "}
                            {membership.defaultCurrency}
                          </span>
                        </span>
                      </span>
                      <span className="text-xs font-medium text-[var(--accent-interactive)]">
                        {membership.tenantStatus === "SUSPENDED"
                          ? a.suspendedStatus
                          : a.openWorkspace}
                      </span>
                    </Button>
                  ))}
                </div>
              </CardContent>
            </Card>
          ) : (
            <Card className="w-full rounded-[var(--radius-2xl)]">
              {/* Top utility header: active role label + EN/MY segmented switcher + Role Switcher */}
              <div className="space-y-2.5 border-b border-[var(--border-subtle)] px-4 py-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-[var(--text-primary)] sm:text-base">
                    {mode === "admin" ? a.adminCardTitle : a.staffCardTitle}
                  </h2>

                  <div
                    role="group"
                    aria-label={dict.shell.localeLabel}
                    className="erp-segmented shrink-0"
                  >
                    <button
                      type="button"
                      data-testid="login-locale-EN"
                      aria-pressed={loginLocale === "EN"}
                      onClick={() => setLoginLocale("EN")}
                      className={`inline-flex min-h-7 items-center gap-1 rounded-[var(--radius-pill)] px-2.5 py-1 text-xs leading-snug font-semibold transition-colors ${
                        loginLocale === "EN"
                          ? "bg-[var(--accent-primary)] text-[var(--accent-primary-ink)]"
                          : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      {loginLocale === "EN" ? (
                        <Check className="size-3" aria-hidden="true" />
                      ) : null}
                      <span>EN</span>
                    </button>
                    <button
                      type="button"
                      data-testid="login-locale-MY"
                      aria-pressed={loginLocale === "MY"}
                      onClick={() => setLoginLocale("MY")}
                      className={`font-myanmar inline-flex min-h-7 items-center gap-1 rounded-[var(--radius-pill)] px-2.5 py-1 text-xs leading-relaxed font-semibold transition-colors ${
                        loginLocale === "MY"
                          ? "bg-[var(--accent-primary)] text-[var(--accent-primary-ink)]"
                          : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      {loginLocale === "MY" ? (
                        <Check className="size-3" aria-hidden="true" />
                      ) : null}
                      <span>မြန်မာ</span>
                    </button>
                  </div>
                </div>

                <div
                  role="group"
                  aria-label={a.modeGroupLabel}
                  className="grid grid-cols-1 gap-2 sm:grid-cols-2"
                >
                  <button
                    type="button"
                    data-testid="login-mode-admin"
                    aria-pressed={mode === "admin"}
                    onClick={() => handleSelectMode("admin")}
                    className={`relative flex min-h-[52px] flex-col items-start rounded-[var(--radius-control)] border px-3 py-2 text-left transition-colors ${
                      mode === "admin"
                        ? "border-[var(--accent-soft-border)] bg-[var(--accent-soft-bg)] text-[var(--accent-interactive)]"
                        : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    <span className="flex w-full items-center justify-between gap-1.5 text-xs leading-snug font-semibold">
                      <span className="flex items-center gap-1.5">
                        <ShieldCheck className="size-3.5 shrink-0" aria-hidden="true" />
                        <span>{a.adminModeTitle}</span>
                      </span>
                      {mode === "admin" ? (
                        <Check className="size-3.5 shrink-0" aria-hidden="true" />
                      ) : null}
                    </span>
                    <span
                      className={`mt-1 text-[11px] leading-snug ${
                        mode === "admin" ? "text-[var(--text-primary)]" : "text-[var(--text-muted)]"
                      }`}
                    >
                      {a.adminModeDesc}
                    </span>
                  </button>

                  <button
                    type="button"
                    data-testid="login-mode-staff"
                    aria-pressed={mode === "staff"}
                    onClick={() => handleSelectMode("staff")}
                    className={`relative flex min-h-[52px] flex-col items-start rounded-[var(--radius-control)] border px-3 py-2 text-left transition-colors ${
                      mode === "staff"
                        ? "border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success-fg)]"
                        : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    <span className="flex w-full items-center justify-between gap-1.5 text-xs leading-snug font-semibold">
                      <span className="flex items-center gap-1.5">
                        <ShoppingCart className="size-3.5 shrink-0" aria-hidden="true" />
                        <span>{a.staffModeTitle}</span>
                      </span>
                      {mode === "staff" ? (
                        <Check className="size-3.5 shrink-0" aria-hidden="true" />
                      ) : null}
                    </span>
                    <span
                      className={`mt-1 text-[11px] leading-snug ${
                        mode === "staff" ? "text-[var(--text-primary)]" : "text-[var(--text-muted)]"
                      }`}
                    >
                      {a.staffModeDesc}
                    </span>
                  </button>
                </div>
              </div>

              <CardContent className="pt-4">
                <div aria-live="polite" className="sr-only">
                  {liveErrorMessage}
                </div>

                {cashierNoticeEmail !== null ? (
                  <Alert
                    variant="destructive"
                    role="alert"
                    data-testid="cashier-on-admin-alert"
                    className="mb-3 space-y-2"
                  >
                    <div>
                      <AlertTitle>{a.cashierOnAdminTitle}</AlertTitle>
                      <AlertDescription>{a.cashierOnAdminBody}</AlertDescription>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      data-testid="switch-to-staff-login"
                      className="gap-1.5"
                      onClick={() =>
                        router.push(
                          buildLoginUrl("/login/staff", cashierNoticeEmail || getValues("email")),
                        )
                      }
                    >
                      <span>{a.switchToStaffButton}</span>
                      <ArrowRight className="size-3.5" aria-hidden="true" />
                    </Button>
                  </Alert>
                ) : null}

                {serverError ? (
                  <Alert variant="destructive" role="alert" className="mb-3">
                    <AlertTitle>{a.signInFailedTitle}</AlertTitle>
                    <AlertDescription>{serverError}</AlertDescription>
                  </Alert>
                ) : null}

                <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-3.5">
                  <div className="space-y-1">
                    <Label htmlFor="staff-email">{a.workEmailLabel}</Label>
                    <p id="staff-email-hint" className="text-[11px] text-[var(--text-muted)]">
                      {a.workEmailHint}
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
                        className="text-xs font-medium text-[var(--status-danger-fg)]"
                      >
                        {errors.email.message}
                      </p>
                    ) : null}
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="staff-password">{a.passwordLabel}</Label>
                    <p id="staff-password-hint" className="text-[11px] text-[var(--text-muted)]">
                      {a.passwordHint}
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
                        className="absolute top-1 right-1 size-7 rounded-[var(--radius-circle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                        aria-pressed={showPassword}
                        aria-label={showPassword ? a.hidePassword : a.showPassword}
                        aria-describedby="staff-password-toggle-warning"
                        onClick={() => setShowPassword((prev) => !prev)}
                      >
                        {showPassword ? (
                          <EyeOff className="size-4" aria-hidden="true" />
                        ) : (
                          <Eye className="size-4" aria-hidden="true" />
                        )}
                        <span className="sr-only">
                          {showPassword ? a.hidePassword : a.showPassword}
                        </span>
                      </Button>
                      <span id="staff-password-toggle-warning" className="sr-only">
                        {a.passwordRevealWarning}
                      </span>
                    </div>
                    {errors.password?.message ? (
                      <p
                        id="staff-password-error"
                        className="text-xs font-medium text-[var(--status-danger-fg)]"
                      >
                        {errors.password.message}
                      </p>
                    ) : null}
                  </div>

                  <Button
                    type="submit"
                    data-testid="login-submit-button"
                    className="min-h-[42px] w-full rounded-[var(--radius-pill)]"
                    disabled={isSubmitting}
                  >
                    {isSubmitting
                      ? a.signingIn
                      : mode === "admin"
                        ? a.signInAdminButton
                        : a.signInStaffButton}
                  </Button>
                </form>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </main>
  );
}
