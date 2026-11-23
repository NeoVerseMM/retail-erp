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
      className={`flex min-h-screen flex-col items-center justify-center bg-[var(--bg-canvas)] px-4 py-10 ${
        loginLocale === "MY" ? "font-myanmar" : ""
      }`}
    >
      <div className="mb-6 flex w-full max-w-lg flex-col items-center gap-3 text-center">
        {/* Pre-login tactile Language Toggle (React state + URL param only, zero localStorage) */}
        <div
          role="group"
          aria-label={dict.shell.localeLabel}
          className="inline-flex items-center rounded-lg border border-slate-200 bg-white p-1 shadow-xs dark:border-slate-700 dark:bg-slate-900"
        >
          <button
            type="button"
            data-testid="login-locale-EN"
            aria-pressed={loginLocale === "EN"}
            onClick={() => setLoginLocale("EN")}
            className={`inline-flex min-h-8 items-center gap-1 rounded-md px-3 py-1 text-xs leading-snug font-semibold transition-colors ${
              loginLocale === "EN"
                ? "bg-slate-900 text-white dark:bg-sky-400 dark:text-slate-950"
                : "text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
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
            className={`font-myanmar inline-flex min-h-8 items-center gap-1 rounded-md px-3 py-1 text-xs leading-relaxed font-semibold transition-colors ${
              loginLocale === "MY"
                ? "bg-slate-900 text-white dark:bg-sky-400 dark:text-slate-950"
                : "text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
            }`}
          >
            {loginLocale === "MY" ? <Check className="size-3" aria-hidden="true" /> : null}
            <span>မြန်မာ</span>
          </button>
        </div>

        <div>
          <p className="text-xs font-semibold tracking-wider text-sky-700 uppercase dark:text-sky-400">
            {a.brandSubtitle}
          </p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900 dark:text-slate-50">
            {a.brandTitle}
          </h1>
        </div>
      </div>

      {session?.requiresTenantSelection ? (
        <Card className="w-full max-w-lg">
          <CardHeader>
            <CardTitle>{a.selectWorkspaceTitle}</CardTitle>
            <CardDescription>
              {session.user.email ? `${session.user.email} — ` : ""}
              {a.selectWorkspaceDesc}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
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
                  className="flex h-auto w-full items-center justify-between px-4 py-3 text-left"
                  disabled={switchingTenantId !== null || membership.tenantStatus === "SUSPENDED"}
                  onClick={() => void handleSelectTenant(membership.tenantId)}
                >
                  <span className="flex items-center gap-3">
                    <Store className="h-4 w-4 text-slate-500 dark:text-slate-400" />
                    <span>
                      <span className="block font-medium text-slate-900 dark:text-slate-100">
                        {membership.tenantName}
                      </span>
                      {membership.tenantNameSecondary ? (
                        <span className="font-myanmar block text-xs text-slate-600 dark:text-slate-300">
                          {membership.tenantNameSecondary}
                        </span>
                      ) : null}
                      <span className="block text-xs text-slate-500 dark:text-slate-400">
                        {membership.tenantSlug} · {membership.workspaceMode} ·{" "}
                        {membership.defaultCurrency}
                      </span>
                    </span>
                  </span>
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                    {membership.tenantStatus === "SUSPENDED" ? a.suspendedStatus : a.openWorkspace}
                  </span>
                </Button>
              ))}
            </div>
          </CardContent>
        </Card>
      ) : (
        <Card className="w-full max-w-lg shadow-sm">
          {/* Interactive Role Mode Switcher (Admin/Owner vs Staff/Cashier) */}
          <div className="border-b border-slate-200 p-3 dark:border-slate-800">
            <div
              role="group"
              aria-label={a.modeGroupLabel}
              className="grid grid-cols-1 gap-2.5 sm:grid-cols-2"
            >
              <button
                type="button"
                data-testid="login-mode-admin"
                aria-pressed={mode === "admin"}
                onClick={() => handleSelectMode("admin")}
                className={`relative flex min-h-[60px] flex-col items-start rounded-lg border px-3.5 py-2.5 text-left transition-colors ${
                  mode === "admin"
                    ? "border-slate-900 border-b-4 bg-slate-900 text-white dark:border-sky-400 dark:bg-sky-400/15 dark:text-slate-50"
                    : "border-slate-200 bg-slate-50/70 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/50 dark:text-slate-200 dark:hover:bg-slate-800"
                }`}
              >
                <span className="flex w-full items-center justify-between gap-1.5 text-xs leading-snug font-bold">
                  <span className="flex items-center gap-1.5">
                    <ShieldCheck className="size-3.5 shrink-0" aria-hidden="true" />
                    <span>{a.adminModeTitle}</span>
                  </span>
                  {mode === "admin" ? (
                    <Check className="size-3.5 shrink-0" aria-hidden="true" />
                  ) : null}
                </span>
                <span
                  className={`mt-1.5 text-xs leading-relaxed ${
                    mode === "admin"
                      ? "text-slate-200 dark:text-slate-300"
                      : "text-slate-600 dark:text-slate-300"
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
                className={`relative flex min-h-[60px] flex-col items-start rounded-lg border px-3.5 py-2.5 text-left transition-colors ${
                  mode === "staff"
                    ? "border-sky-700 border-b-4 bg-sky-700 text-white dark:border-sky-400 dark:bg-sky-400/15 dark:text-slate-50"
                    : "border-slate-200 bg-slate-50/70 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/50 dark:text-slate-200 dark:hover:bg-slate-800"
                }`}
              >
                <span className="flex w-full items-center justify-between gap-1.5 text-xs leading-snug font-bold">
                  <span className="flex items-center gap-1.5">
                    <ShoppingCart className="size-3.5 shrink-0" aria-hidden="true" />
                    <span>{a.staffModeTitle}</span>
                  </span>
                  {mode === "staff" ? (
                    <Check className="size-3.5 shrink-0" aria-hidden="true" />
                  ) : null}
                </span>
                <span
                  className={`mt-1.5 text-xs leading-relaxed ${
                    mode === "staff"
                      ? "text-sky-100 dark:text-slate-300"
                      : "text-slate-600 dark:text-slate-300"
                  }`}
                >
                  {a.staffModeDesc}
                </span>
              </button>
            </div>
          </div>

          <CardHeader>
            <CardTitle>{mode === "admin" ? a.adminCardTitle : a.staffCardTitle}</CardTitle>
            <CardDescription>
              {mode === "admin" ? a.adminCardDesc : a.staffCardDesc}
            </CardDescription>
          </CardHeader>

          <CardContent>
            <div aria-live="polite" className="sr-only">
              {liveErrorMessage}
            </div>

            {cashierNoticeEmail !== null ? (
              <Alert
                variant="destructive"
                role="alert"
                data-testid="cashier-on-admin-alert"
                className="mb-4 space-y-2.5"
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
              <Alert variant="destructive" role="alert" className="mb-4">
                <AlertTitle>{a.signInFailedTitle}</AlertTitle>
                <AlertDescription>{serverError}</AlertDescription>
              </Alert>
            ) : null}

            <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5">
              <div className="space-y-1.5">
                <Label htmlFor="staff-email">{a.workEmailLabel}</Label>
                <p id="staff-email-hint" className="text-xs text-slate-500 dark:text-slate-400">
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
                    className="text-xs font-medium text-red-600 dark:text-red-400"
                  >
                    {errors.email.message}
                  </p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="staff-password">{a.passwordLabel}</Label>
                <p id="staff-password-hint" className="text-xs text-slate-500 dark:text-slate-400">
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
                    className="pr-16"
                    {...register("password")}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="absolute top-1 right-1 h-8 px-2 text-xs text-slate-600 dark:text-slate-300"
                    aria-pressed={showPassword}
                    aria-label={showPassword ? a.hidePassword : a.showPassword}
                    aria-describedby="staff-password-toggle-warning"
                    onClick={() => setShowPassword((prev) => !prev)}
                  >
                    {showPassword ? (
                      <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>{showPassword ? a.hidePassword : a.showPassword}</span>
                  </Button>
                  <span id="staff-password-toggle-warning" className="sr-only">
                    {a.passwordRevealWarning}
                  </span>
                </div>
                {errors.password?.message ? (
                  <p
                    id="staff-password-error"
                    className="text-xs font-medium text-red-600 dark:text-red-400"
                  >
                    {errors.password.message}
                  </p>
                ) : null}
              </div>

              <Button
                type="submit"
                data-testid="login-submit-button"
                className="min-h-[44px] w-full"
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
    </main>
  );
}
