"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  Columns2,
  Eye,
  EyeOff,
  KeyRound,
  Monitor,
  Moon,
  PanelLeft,
  ShieldCheck,
  Store,
  Sun,
  UserCircle,
} from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { getUserInitials } from "@/components/erp-shell/user-initials";
import { PageHeader } from "@/components/erp-ui";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { validatePosPinInput } from "@/features/cash/cash-helpers";
import { formatMessage } from "@/i18n/helpers";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { formatDisplayDateTime } from "@/lib/date-format";
import { useAuth } from "@/providers/auth-provider";
import { isPosPinSession } from "@/providers/auth-session-helpers";
import type { NavigationLayout, ThemePreference } from "@/providers/preferences-helpers";
import { usePreferences } from "@/providers/preferences-provider";
import { useToast } from "@/providers/toast-provider";

export default function MyProfilePage() {
  const queryClient = useQueryClient();
  const { session, applyUserProfile } = useAuth();
  const { preferences, isSaving: isSavingPreferences, updatePreferences } = usePreferences();
  const { t, locale } = useI18n();
  const { pushToast } = useToast();

  const p = t.profile;
  const pm = t.modules.profile;
  const authMod = t.modules.auth;

  const [profileDraft, setProfileDraft] = useState<{
    fullName?: string;
    phone?: string;
  }>({});
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileSuccess, setProfileSuccess] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null);

  const [pinCurrentPassword, setPinCurrentPassword] = useState("");
  const [posPin, setPosPin] = useState("");
  const [confirmPosPin, setConfirmPosPin] = useState("");
  const [showPosPin, setShowPosPin] = useState(false);
  const [posPinError, setPosPinError] = useState<string | null>(null);
  const [posPinSuccess, setPosPinSuccess] = useState<string | null>(null);

  const fullNameRef = useRef<HTMLInputElement>(null);
  const currentPwdRef = useRef<HTMLInputElement>(null);
  const newPwdRef = useRef<HTMLInputElement>(null);
  const confirmPwdRef = useRef<HTMLInputElement>(null);

  const userProfileQuery = useQuery({
    queryKey: ["my-user-profile"],
    enabled: Boolean(session),
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/users/me/profile");
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, pm.loadProfileError));
      }
      return data;
    },
  });

  const serverProfile = userProfileQuery.data;
  const fullNameValue =
    profileDraft.fullName ?? serverProfile?.fullName ?? session?.user.fullName ?? "";
  const phoneValue = profileDraft.phone ?? serverProfile?.phone ?? session?.user.phone ?? "";

  const updateProfileMutation = useMutation({
    mutationFn: async (input: { readonly fullName: string; readonly phone: string | null }) => {
      const { data, error } = await apiClient.PATCH("/api/v1/users/me/profile", {
        body: input,
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, pm.updateProfileError));
      }
      return data;
    },
    onSuccess: (updated) => {
      setProfileError(null);
      setProfileSuccess(p.profileSavedNotice);
      setProfileDraft({});
      queryClient.setQueryData(["my-user-profile"], updated);
      applyUserProfile({
        fullName: updated.fullName,
        phone: updated.phone ?? null,
      });
      pushToast({ title: p.profileSavedNotice, variant: "success" });
    },
    onError: (err) => {
      setProfileSuccess(null);
      setProfileError(err instanceof Error ? err.message : pm.updateProfileError);
    },
  });

  const changePasswordMutation = useMutation({
    mutationFn: async (input: {
      readonly currentPassword: string;
      readonly newPassword: string;
    }) => {
      const { data, error } = await apiClient.POST("/api/v1/users/me/change-password", {
        body: input,
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, pm.changePasswordError));
      }
      return data;
    },
    onSuccess: (res) => {
      setCurrentPassword("");
      setNewPassword("");
      setConfirmNewPassword("");
      setPasswordError(null);
      const revokedCount = res.revokedOtherSessionsCount;
      const revokedSummary =
        revokedCount === 0
          ? pm.revokedSessionsNone
          : revokedCount === 1
            ? pm.revokedSessionsSingular
            : formatMessage(pm.revokedSessionsPlural, { count: revokedCount });
      const summary = `${p.passwordChangedBase} ${revokedSummary}`;
      setPasswordSuccess(summary);
      pushToast({ title: p.passwordChangedTitle, description: summary, variant: "success" });
    },
    onError: (err) => {
      setPasswordSuccess(null);
      setPasswordError(err instanceof Error ? err.message : pm.unableUpdatePasswordError);
    },
  });

  const savePosPinMutation = useMutation({
    mutationFn: async (input: { readonly currentPassword: string; readonly pin: string }) => {
      const { data, error } = await apiClient.PUT("/api/v1/users/me/pos-pin", {
        body: input,
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, pm.updatePosPinError));
      }
      return data;
    },
    onSuccess: (res) => {
      setPinCurrentPassword("");
      setPosPin("");
      setConfirmPosPin("");
      setPosPinError(null);
      const msg = `${p.posPinSavedNotice} (${formatDisplayDateTime(res.pinSetAt, locale)})`;
      setPosPinSuccess(msg);
      pushToast({ title: p.posPinSavedNotice, variant: "success" });
    },
    onError: (err) => {
      setPosPinSuccess(null);
      setPosPinError(err instanceof Error ? err.message : pm.unableUpdatePosPinError);
    },
  });

  function handlePosPinSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setPosPinError(null);
    setPosPinSuccess(null);
    if (!pinCurrentPassword) {
      setPosPinError(p.currentPasswordRequiredError);
      return;
    }
    if (!validatePosPinInput(posPin)) {
      setPosPinError(p.posPinInvalidError);
      return;
    }
    if (posPin !== confirmPosPin) {
      setPosPinError(p.posPinMismatchError);
      return;
    }
    savePosPinMutation.mutate({ currentPassword: pinCurrentPassword, pin: posPin });
  }

  function handleProfileSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setProfileError(null);
    setProfileSuccess(null);
    const trimmedName = fullNameValue.trim();
    if (!trimmedName) {
      setProfileError(p.fullNameRequiredError);
      fullNameRef.current?.focus();
      return;
    }
    updateProfileMutation.mutate({
      fullName: trimmedName,
      phone: phoneValue.trim() ? phoneValue.trim() : null,
    });
  }

  function handlePasswordSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setPasswordError(null);
    setPasswordSuccess(null);

    if (!currentPassword) {
      setPasswordError(p.currentPasswordRequiredError);
      currentPwdRef.current?.focus();
      return;
    }
    if (newPassword.length < 10) {
      setPasswordError(p.passwordTooShortError);
      newPwdRef.current?.focus();
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setPasswordError(p.passwordMismatchError);
      confirmPwdRef.current?.focus();
      return;
    }

    changePasswordMutation.mutate({
      currentPassword,
      newPassword,
    });
  }

  const activeTenant = session?.tenant;
  const activeMembership = session?.memberships.find((m) => m.tenantId === activeTenant?.id);
  const roleDisplay = activeMembership?.isOwner ? p.ownerRoleLabel : p.staffRoleLabel;
  const { initials: userInitials, isMyanmar: isMyanmarInitials } = getUserInitials(
    fullNameValue,
    serverProfile?.email ?? session?.user.email,
  );
  const passwordChecks = [
    { key: "length", met: newPassword.length >= 10, label: pm.checkMinLength },
    {
      key: "mixed",
      met: /[a-z]/.test(newPassword) && /[A-Z]/.test(newPassword),
      label: pm.checkMixedCase,
    },
    {
      key: "special",
      met: /[\d\W_]/.test(newPassword),
      label: pm.checkSpecialOrDigit,
    },
  ] as const;

  const layoutOptions: ReadonlyArray<{
    readonly value: NavigationLayout;
    readonly label: string;
    readonly icon: typeof PanelLeft;
  }> = [
    { value: "DRAWER", label: t.shell.layoutOptions.DRAWER, icon: PanelLeft },
    { value: "TOP_MENU", label: t.shell.layoutOptions.TOP_MENU, icon: Columns2 },
  ];

  const themeOptions: ReadonlyArray<{
    readonly value: ThemePreference;
    readonly label: string;
    readonly icon: typeof Sun;
  }> = [
    { value: "LIGHT", label: t.shell.themeOptions.LIGHT, icon: Sun },
    { value: "DARK", label: t.shell.themeOptions.DARK, icon: Moon },
    { value: "SYSTEM", label: t.shell.themeOptions.SYSTEM, icon: Monitor },
  ];

  return (
    <div className="space-y-2.5">
      <PageHeader
        compact
        eyebrow={t.domains.admin}
        title={t.pages.profile.title}
        subtitle={t.pages.profile.subtitle}
      />

      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-4 py-4">
          <div className="flex min-w-0 items-center gap-3.5">
            <div
              aria-hidden="true"
              className={`flex size-12 shrink-0 items-center justify-center rounded-[var(--radius-circle)] bg-[var(--accent-primary)] text-[var(--accent-primary-ink)] ${
                isMyanmarInitials
                  ? "font-myanmar text-xs font-semibold"
                  : "text-sm font-bold tracking-tight"
              }`}
            >
              {userInitials}
            </div>
            <div className="min-w-0">
              <p className="truncate text-base font-semibold text-[var(--text-primary)]">
                {fullNameValue || session?.user.email || "-"}
              </p>
              <p className="truncate font-mono text-xs text-[var(--text-muted)]">
                <span className="sr-only">{p.emailLabel}: </span>
                {serverProfile?.email ?? session?.user.email ?? "-"}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1 rounded-[var(--radius-pill)] border border-transparent bg-[var(--bg-surface-muted)] px-2.5 py-1 font-semibold whitespace-nowrap text-[var(--text-secondary)]">
              <ShieldCheck className="size-3.5 shrink-0" aria-hidden="true" />
              <span className="sr-only">{p.roleLabel}: </span>
              <span>{roleDisplay}</span>
            </span>
            <span className="erp-surface-subtle inline-flex max-w-full items-center gap-1.5 rounded-[var(--radius-pill)] px-2.5 py-1 font-medium text-[var(--text-primary)]">
              <Store className="size-3.5 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
              <span className="sr-only">{p.workspaceLabel}: </span>
              <span className="truncate">{activeTenant?.name ?? "-"}</span>
            </span>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-12 lg:items-start">
        {/* Card 1: Personal Information */}
        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <UserCircle className="size-4 text-[var(--text-muted)]" aria-hidden="true" />
              <span>{p.personalCardTitle}</span>
            </CardTitle>
            <CardDescription>{p.personalCardDesc}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {userProfileQuery.isError ? (
              <Alert variant="destructive" role="alert">
                <AlertTitle>{pm.profileErrorTitle}</AlertTitle>
                <AlertDescription>{userProfileQuery.error.message}</AlertDescription>
              </Alert>
            ) : null}

            {profileError ? (
              <Alert variant="destructive" role="alert">
                <AlertTitle>{pm.errorTitle}</AlertTitle>
                <AlertDescription>{profileError}</AlertDescription>
              </Alert>
            ) : null}

            {profileSuccess ? (
              <Alert role="status" aria-live="polite">
                <AlertTitle>{t.common.active}</AlertTitle>
                <AlertDescription>{profileSuccess}</AlertDescription>
              </Alert>
            ) : null}

            <form
              data-testid="user-profile-form"
              onSubmit={handleProfileSubmit}
              noValidate
              className="space-y-4"
            >
              <div className="space-y-1.5">
                <Label htmlFor="profile-full-name">{p.fullNameLabel}</Label>
                <Input
                  ref={fullNameRef}
                  id="profile-full-name"
                  name="fullName"
                  autoComplete="name"
                  required
                  maxLength={120}
                  aria-invalid={Boolean(profileError && !fullNameValue.trim())}
                  value={fullNameValue}
                  onChange={(e) => {
                    setProfileError(null);
                    setProfileDraft((prev) => ({ ...prev, fullName: e.target.value }));
                  }}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="profile-phone">{p.phoneLabel}</Label>
                <Input
                  id="profile-phone"
                  name="phone"
                  type="tel"
                  autoComplete="tel"
                  maxLength={40}
                  placeholder={pm.phonePlaceholder}
                  value={phoneValue}
                  onChange={(e) => {
                    setProfileError(null);
                    setProfileDraft((prev) => ({ ...prev, phone: e.target.value }));
                  }}
                />
              </div>

              <Button
                type="submit"
                data-testid="save-user-profile-button"
                className="erp-touch-primary"
                disabled={updateProfileMutation.isPending}
              >
                {updateProfileMutation.isPending ? p.savingProfile : p.saveProfileButton}
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Card 2: Security & Password */}
        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <KeyRound className="size-4 text-[var(--text-muted)]" aria-hidden="true" />
              <span>{p.securityCardTitle}</span>
            </CardTitle>
            <CardDescription>{p.securityCardDesc}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {passwordError ? (
              <Alert variant="destructive" role="alert">
                <AlertTitle>{pm.errorTitle}</AlertTitle>
                <AlertDescription>{passwordError}</AlertDescription>
              </Alert>
            ) : null}

            {passwordSuccess ? (
              <Alert role="status" aria-live="polite" data-testid="password-changed-status">
                <AlertTitle>{p.passwordChangedTitle}</AlertTitle>
                <AlertDescription>{passwordSuccess}</AlertDescription>
              </Alert>
            ) : null}

            <form
              data-testid="change-password-form"
              onSubmit={handlePasswordSubmit}
              noValidate
              className="space-y-4"
            >
              <div className="space-y-1.5">
                <Label htmlFor="current-password">{p.currentPasswordLabel}</Label>
                <div className="relative">
                  <Input
                    ref={currentPwdRef}
                    id="current-password"
                    name="currentPassword"
                    type={showCurrentPassword ? "text" : "password"}
                    autoComplete="current-password"
                    required
                    aria-invalid={Boolean(passwordError && !currentPassword)}
                    className="pr-11"
                    value={currentPassword}
                    onChange={(e) => {
                      setPasswordError(null);
                      setCurrentPassword(e.target.value);
                    }}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="absolute top-1/2 right-1.5 size-8 -translate-y-1/2 rounded-[var(--radius-circle)] p-0 text-[var(--text-secondary)]"
                    aria-pressed={showCurrentPassword}
                    aria-label={showCurrentPassword ? t.auth.hidePassword : t.auth.showPassword}
                    onClick={() => setShowCurrentPassword((prev) => !prev)}
                  >
                    {showCurrentPassword ? (
                      <EyeOff className="size-4" aria-hidden="true" />
                    ) : (
                      <Eye className="size-4" aria-hidden="true" />
                    )}
                  </Button>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="new-password">{p.newPasswordLabel}</Label>
                  <div className="relative">
                    <Input
                      ref={newPwdRef}
                      id="new-password"
                      name="newPassword"
                      type={showNewPassword ? "text" : "password"}
                      autoComplete="new-password"
                      minLength={10}
                      required
                      aria-describedby="new-password-hint"
                      aria-invalid={Boolean(passwordError && newPassword.length < 10)}
                      className="pr-11"
                      value={newPassword}
                      onChange={(e) => {
                        setPasswordError(null);
                        setNewPassword(e.target.value);
                      }}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="absolute top-1/2 right-1.5 size-8 -translate-y-1/2 rounded-[var(--radius-circle)] p-0 text-[var(--text-secondary)]"
                      aria-pressed={showNewPassword}
                      aria-label={showNewPassword ? t.auth.hidePassword : t.auth.showPassword}
                      onClick={() => setShowNewPassword((prev) => !prev)}
                    >
                      {showNewPassword ? (
                        <EyeOff className="size-4" aria-hidden="true" />
                      ) : (
                        <Eye className="size-4" aria-hidden="true" />
                      )}
                    </Button>
                  </div>
                  <p id="new-password-hint" className="text-xs text-[var(--text-muted)]">
                    {p.passwordRuleHint}
                  </p>
                  {newPassword.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {passwordChecks.map((check) => (
                        <span
                          key={check.key}
                          className={
                            check.met
                              ? "inline-flex items-center gap-1 rounded-[var(--radius-pill)] bg-[var(--status-success-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--status-success-fg)]"
                              : "inline-flex items-center gap-1 rounded-[var(--radius-pill)] bg-[var(--bg-surface-muted)] px-2 py-0.5 text-[11px] text-[var(--text-muted)]"
                          }
                        >
                          {check.met ? <Check className="size-3" aria-hidden="true" /> : null}
                          <span>{check.label}</span>
                        </span>
                      ))}
                    </div>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="confirm-new-password">{p.confirmPasswordLabel}</Label>
                  <div className="relative">
                    <Input
                      ref={confirmPwdRef}
                      id="confirm-new-password"
                      name="confirmNewPassword"
                      type={showConfirmPassword ? "text" : "password"}
                      autoComplete="new-password"
                      minLength={10}
                      required
                      aria-invalid={Boolean(passwordError && confirmNewPassword !== newPassword)}
                      className="pr-11"
                      value={confirmNewPassword}
                      onChange={(e) => {
                        setPasswordError(null);
                        setConfirmNewPassword(e.target.value);
                      }}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="absolute top-1/2 right-1.5 size-8 -translate-y-1/2 rounded-[var(--radius-circle)] p-0 text-[var(--text-secondary)]"
                      aria-pressed={showConfirmPassword}
                      aria-label={showConfirmPassword ? t.auth.hidePassword : t.auth.showPassword}
                      onClick={() => setShowConfirmPassword((prev) => !prev)}
                    >
                      {showConfirmPassword ? (
                        <EyeOff className="size-4" aria-hidden="true" />
                      ) : (
                        <Eye className="size-4" aria-hidden="true" />
                      )}
                    </Button>
                  </div>
                  {confirmNewPassword.length > 0 ? (
                    <p
                      className={
                        confirmNewPassword === newPassword
                          ? "text-xs font-medium text-[var(--status-success-fg)]"
                          : "text-xs font-medium text-[var(--status-danger-fg)]"
                      }
                    >
                      {confirmNewPassword === newPassword
                        ? pm.passwordsMatch
                        : pm.passwordsDoNotMatch}
                    </p>
                  ) : null}
                </div>
              </div>

              <Button
                type="submit"
                data-testid="change-password-submit"
                className="erp-touch-primary"
                disabled={changePasswordMutation.isPending}
              >
                {changePasswordMutation.isPending ? p.changingPassword : p.changePasswordButton}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>

      {/* Card 3: Counter POS PIN */}
      <Card data-testid="profile-pos-pin-card">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldCheck className="size-4 text-[var(--accent-interactive)]" aria-hidden="true" />
            <span>{p.posPinCardTitle}</span>
          </CardTitle>
          <CardDescription>{p.posPinCardDesc}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {isPosPinSession(session) ? (
            <Alert>
              <AlertTitle>{t.counter.posPinBadge}</AlertTitle>
              <AlertDescription>{p.posPinRequiresPasswordNotice}</AlertDescription>
            </Alert>
          ) : (
            <>
              {posPinError ? (
                <Alert variant="destructive" role="alert">
                  <AlertTitle>{pm.errorTitle}</AlertTitle>
                  <AlertDescription>{posPinError}</AlertDescription>
                </Alert>
              ) : null}

              {posPinSuccess ? (
                <Alert role="status" aria-live="polite" data-testid="pos-pin-saved-status">
                  <AlertTitle>{p.posPinSavedNotice}</AlertTitle>
                  <AlertDescription>{posPinSuccess}</AlertDescription>
                </Alert>
              ) : null}

              <form onSubmit={handlePosPinSubmit} noValidate className="grid gap-4 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor="pos-pin-current-password">{p.currentPasswordLabel}</Label>
                  <Input
                    id="pos-pin-current-password"
                    type="password"
                    autoComplete="current-password"
                    value={pinCurrentPassword}
                    onChange={(event) => {
                      setPosPinError(null);
                      setPinCurrentPassword(event.target.value);
                    }}
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="pos-pin-new">{p.posPinLabel}</Label>
                  <div className="relative">
                    <Input
                      id="pos-pin-new"
                      type={showPosPin ? "text" : "password"}
                      inputMode="numeric"
                      autoComplete="off"
                      minLength={4}
                      maxLength={8}
                      placeholder={pm.posPinPlaceholder}
                      value={posPin}
                      onChange={(event) => {
                        setPosPinError(null);
                        setPosPin(event.target.value.replace(/\D/g, "").slice(0, 8));
                      }}
                      className="pr-11 font-mono"
                      required
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="absolute top-1/2 right-1.5 size-8 -translate-y-1/2 rounded-[var(--radius-circle)] p-0 text-[var(--text-secondary)]"
                      aria-pressed={showPosPin}
                      aria-label={showPosPin ? t.auth.hidePassword : t.auth.showPassword}
                      onClick={() => setShowPosPin((prev) => !prev)}
                    >
                      {showPosPin ? (
                        <EyeOff className="size-4" aria-hidden="true" />
                      ) : (
                        <Eye className="size-4" aria-hidden="true" />
                      )}
                    </Button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="pos-pin-confirm">{p.posPinConfirmLabel}</Label>
                  <Input
                    id="pos-pin-confirm"
                    type={showPosPin ? "text" : "password"}
                    inputMode="numeric"
                    autoComplete="off"
                    minLength={4}
                    maxLength={8}
                    placeholder={pm.posPinConfirmPlaceholder}
                    value={confirmPosPin}
                    onChange={(event) => {
                      setPosPinError(null);
                      setConfirmPosPin(event.target.value.replace(/\D/g, "").slice(0, 8));
                    }}
                    className="font-mono"
                    required
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 sm:col-span-3">
                  <p className="text-xs text-[var(--text-muted)]">{p.posPinHint}</p>
                  <Button
                    type="submit"
                    data-testid="save-pos-pin-button"
                    className="erp-touch-primary"
                    disabled={savePosPinMutation.isPending}
                  >
                    {savePosPinMutation.isPending ? p.posPinSaving : p.posPinSaveButton}
                  </Button>
                </div>
              </form>
            </>
          )}
        </CardContent>
      </Card>

      {/* Card 4: Quick Display & Language Preferences */}
      <Card data-testid="profile-quick-preferences">
        <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <CardTitle className="text-base">{p.quickPreferencesTitle}</CardTitle>
            <CardDescription>{p.quickPreferencesDesc}</CardDescription>
          </div>
          <span className="erp-surface-subtle inline-flex items-center self-start rounded-[var(--radius-pill)] px-2.5 py-0.5 text-xs font-medium text-[var(--text-secondary)]">
            {isSavingPreferences ? t.settings.savingPreferences : t.settings.preferencesSaved}
          </span>
        </CardHeader>
        <CardContent className="divide-y divide-[var(--border-subtle)]">
          <div className="flex flex-col gap-2 py-2.5 first:pt-0 sm:flex-row sm:items-center sm:justify-between">
            <span className="text-[13px] font-medium text-[var(--text-primary)]">
              {t.settings.navigationLayoutLabel}
            </span>
            <div className="erp-segmented" role="group" aria-label={t.shell.layoutLabel}>
              {layoutOptions.map((opt) => {
                const Icon = opt.icon;
                const active = preferences.navigationLayout === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    data-testid={`profile-layout-option-${opt.value}`}
                    aria-pressed={active}
                    disabled={isSavingPreferences}
                    onClick={() => void updatePreferences({ navigationLayout: opt.value })}
                    className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-[var(--radius-pill)] px-3 py-1 text-xs font-medium transition-[background-color,color] duration-[var(--motion-fast)] motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] disabled:opacity-50"
                  >
                    <Icon
                      className={`size-3.5 shrink-0 ${active ? "text-[var(--accent-interactive)]" : ""}`}
                      aria-hidden="true"
                    />
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col gap-2 py-2.5 sm:flex-row sm:items-center sm:justify-between">
            <span className="text-[13px] font-medium text-[var(--text-primary)]">
              {t.settings.themeModeLabel}
            </span>
            <div className="erp-segmented" role="group" aria-label={t.shell.themeLabel}>
              {themeOptions.map((opt) => {
                const Icon = opt.icon;
                const active = preferences.themeMode === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    data-testid={`profile-theme-option-${opt.value}`}
                    aria-pressed={active}
                    disabled={isSavingPreferences}
                    onClick={() => void updatePreferences({ themeMode: opt.value })}
                    className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-[var(--radius-pill)] px-3 py-1 text-xs font-medium transition-[background-color,color] duration-[var(--motion-fast)] motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] disabled:opacity-50"
                  >
                    <Icon
                      className={`size-3.5 shrink-0 ${active ? "text-[var(--accent-interactive)]" : ""}`}
                      aria-hidden="true"
                    />
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col gap-2 py-2.5 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
            <span className="text-[13px] font-medium text-[var(--text-primary)]">
              {t.settings.languageLabel}
            </span>
            <div className="erp-segmented" role="group" aria-label={t.shell.localeLabel}>
              <button
                type="button"
                data-testid="profile-locale-option-EN"
                aria-pressed={preferences.locale === "EN"}
                disabled={isSavingPreferences}
                onClick={() => void updatePreferences({ locale: "EN" })}
                className="inline-flex min-h-8 cursor-pointer items-center justify-center rounded-[var(--radius-pill)] px-3 py-1 text-xs font-medium transition-[background-color,color] duration-[var(--motion-fast)] motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] disabled:opacity-50"
              >
                {authMod.localeOptionEn}
              </button>
              <button
                type="button"
                data-testid="profile-locale-option-MY"
                aria-pressed={preferences.locale === "MY"}
                disabled={isSavingPreferences}
                onClick={() => void updatePreferences({ locale: "MY" })}
                className="font-myanmar inline-flex min-h-8 cursor-pointer items-center justify-center rounded-[var(--radius-pill)] px-3 py-1 text-xs font-medium transition-[background-color,color] duration-[var(--motion-fast)] motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] disabled:opacity-50"
              >
                {authMod.localeOptionMy}
              </button>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
