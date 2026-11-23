"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  Columns2,
  Eye,
  EyeOff,
  KeyRound,
  LayoutGrid,
  Monitor,
  Moon,
  PanelLeft,
  ShieldCheck,
  Store,
  Sun,
  UserCircle,
} from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { PageHeader } from "@/components/erp-ui";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { useAuth } from "@/providers/auth-provider";
import type { NavigationLayout, ThemePreference } from "@/providers/preferences-helpers";
import { usePreferences } from "@/providers/preferences-provider";
import { useToast } from "@/providers/toast-provider";

function formatRevokedSessionsSummary(count: number, locale: "EN" | "MY"): string {
  if (locale === "MY") {
    return count > 0
      ? `အခြား စက်/ဘရောက်ဇာ ${count} ခုမှ ဝင်ရောက်မှုများကို လုံခြုံရေးအတွက် အလိုအလျောက် ပိတ်သိမ်းပြီးပါပြီ။`
      : "အခြား စက်များတွင် ဝင်ရောက်ထားသော အကောင့်မရှိပါ။";
  }
  if (count === 1) {
    return "1 other active session was signed out across other devices.";
  }
  return `${count} other active sessions were signed out across other devices.`;
}

export default function MyProfilePage() {
  const queryClient = useQueryClient();
  const { session, applyUserProfile } = useAuth();
  const { preferences, isSaving: isSavingPreferences, updatePreferences } = usePreferences();
  const { t, locale } = useI18n();
  const { pushToast } = useToast();

  const p = t.profile;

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
        throw new Error(extractApiErrorMessage(error, "Failed to load user profile."));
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
        throw new Error(extractApiErrorMessage(error, "Failed to update personal profile."));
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
      setProfileError(err instanceof Error ? err.message : "Failed to update profile.");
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
        throw new Error(extractApiErrorMessage(error, "Failed to change password."));
      }
      return data;
    },
    onSuccess: (res) => {
      setCurrentPassword("");
      setNewPassword("");
      setConfirmNewPassword("");
      setPasswordError(null);
      const summary = `${p.passwordChangedBase} ${formatRevokedSessionsSummary(
        res.revokedOtherSessionsCount,
        locale,
      )}`;
      setPasswordSuccess(summary);
      pushToast({ title: p.passwordChangedTitle, description: summary, variant: "success" });
    },
    onError: (err) => {
      setPasswordSuccess(null);
      setPasswordError(err instanceof Error ? err.message : "Unable to update password.");
    },
  });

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

  const layoutOptions: ReadonlyArray<{
    readonly value: NavigationLayout;
    readonly label: string;
    readonly icon: typeof PanelLeft;
  }> = [
    { value: "DRAWER", label: t.shell.layoutOptions.DRAWER, icon: PanelLeft },
    { value: "TOP_MENU", label: t.shell.layoutOptions.TOP_MENU, icon: Columns2 },
    { value: "TILES", label: t.shell.layoutOptions.TILES, icon: LayoutGrid },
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
    <div className="space-y-3">
      <PageHeader
        eyebrow={t.domains.admin}
        title={t.pages.profile.title}
        subtitle={t.pages.profile.subtitle}
      />

      <div className="grid gap-3.5 lg:grid-cols-2 lg:items-start">
        {/* Card 1: Personal Information */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <UserCircle className="size-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              <span>{p.personalCardTitle}</span>
            </CardTitle>
            <CardDescription>{p.personalCardDesc}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="erp-glass-subtle grid grid-cols-1 gap-2.5 rounded-lg p-3 text-xs sm:grid-cols-2">
              <div className="min-w-0 sm:col-span-2">
                <p className="font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
                  {p.emailLabel}
                </p>
                <p className="mt-1 font-mono break-words text-slate-900 dark:text-slate-100">
                  {serverProfile?.email ?? session?.user.email ?? "-"}
                </p>
              </div>
              <div className="min-w-0">
                <p className="font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
                  {p.roleLabel}
                </p>
                <span className="mt-1 inline-flex items-center gap-1 rounded-full border border-blue-500/35 bg-blue-500/12 px-2 py-0.5 font-semibold whitespace-nowrap text-blue-700 dark:border-blue-400/35 dark:bg-blue-500/20 dark:text-blue-200">
                  <ShieldCheck className="size-3 shrink-0" aria-hidden="true" />
                  <span>{roleDisplay}</span>
                </span>
              </div>
              <div className="min-w-0">
                <p className="font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
                  {p.workspaceLabel}
                </p>
                <span className="erp-glass-subtle mt-1 inline-flex max-w-full items-center gap-1 rounded-full px-2 py-0.5 font-medium text-slate-800 dark:text-slate-100">
                  <Store className="size-3 shrink-0" aria-hidden="true" />
                  <span className="truncate">{activeTenant?.name ?? "-"}</span>
                </span>
              </div>
            </div>

            {userProfileQuery.isError ? (
              <Alert variant="destructive" role="alert">
                <AlertTitle>Profile error</AlertTitle>
                <AlertDescription>{userProfileQuery.error.message}</AlertDescription>
              </Alert>
            ) : null}

            {profileError ? (
              <Alert variant="destructive" role="alert">
                <AlertTitle>Error</AlertTitle>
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
                  placeholder="09250001001"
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
                className="min-h-[44px]"
                disabled={updateProfileMutation.isPending}
              >
                {updateProfileMutation.isPending ? p.savingProfile : p.saveProfileButton}
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Card 2: Security & Password */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <KeyRound className="size-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              <span>{p.securityCardTitle}</span>
            </CardTitle>
            <CardDescription>{p.securityCardDesc}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {passwordError ? (
              <Alert variant="destructive" role="alert">
                <AlertTitle>Error</AlertTitle>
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
                    className="pr-20"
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
                    className="absolute top-1 right-1 h-8 px-2 text-xs text-slate-600 dark:text-slate-300"
                    aria-pressed={showCurrentPassword}
                    aria-label={showCurrentPassword ? t.auth.hidePassword : t.auth.showPassword}
                    onClick={() => setShowCurrentPassword((prev) => !prev)}
                  >
                    {showCurrentPassword ? (
                      <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>{showCurrentPassword ? t.auth.hidePassword : t.auth.showPassword}</span>
                  </Button>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="new-password">{p.newPasswordLabel}</Label>
                <p id="new-password-hint" className="text-xs text-slate-500 dark:text-slate-400">
                  {p.passwordRuleHint}
                </p>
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
                    className="pr-20"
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
                    className="absolute top-1 right-1 h-8 px-2 text-xs text-slate-600 dark:text-slate-300"
                    aria-pressed={showNewPassword}
                    aria-label={showNewPassword ? t.auth.hidePassword : t.auth.showPassword}
                    onClick={() => setShowNewPassword((prev) => !prev)}
                  >
                    {showNewPassword ? (
                      <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>{showNewPassword ? t.auth.hidePassword : t.auth.showPassword}</span>
                  </Button>
                </div>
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
                    className="pr-20"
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
                    className="absolute top-1 right-1 h-8 px-2 text-xs text-slate-600 dark:text-slate-300"
                    aria-pressed={showConfirmPassword}
                    aria-label={showConfirmPassword ? t.auth.hidePassword : t.auth.showPassword}
                    onClick={() => setShowConfirmPassword((prev) => !prev)}
                  >
                    {showConfirmPassword ? (
                      <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>{showConfirmPassword ? t.auth.hidePassword : t.auth.showPassword}</span>
                  </Button>
                </div>
              </div>

              <Button
                type="submit"
                data-testid="change-password-submit"
                className="min-h-[44px]"
                disabled={changePasswordMutation.isPending}
              >
                {changePasswordMutation.isPending ? p.changingPassword : p.changePasswordButton}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>

      {/* Card 3: Quick Display & Language Preferences */}
      <Card data-testid="profile-quick-preferences">
        <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <CardTitle className="text-base">{p.quickPreferencesTitle}</CardTitle>
            <CardDescription>{p.quickPreferencesDesc}</CardDescription>
          </div>
          <span className="erp-glass-subtle inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium text-slate-700 dark:text-slate-200">
            {isSavingPreferences ? t.settings.savingPreferences : t.settings.preferencesSaved}
          </span>
        </CardHeader>
        <CardContent className="grid gap-3.5 md:grid-cols-3">
          <div className="space-y-2">
            <p className="text-xs font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
              {t.shell.layoutLabel}
            </p>
            <div className="grid grid-cols-3 gap-1.5" role="group" aria-label={t.shell.layoutLabel}>
              {layoutOptions.map((opt) => {
                const Icon = opt.icon;
                const active = preferences.navigationLayout === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={active}
                    disabled={isSavingPreferences}
                    onClick={() => void updatePreferences({ navigationLayout: opt.value })}
                    className={`flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-lg border px-2 py-2 text-xs font-medium transition-colors ${
                      active
                        ? "border-blue-600 bg-blue-600 text-white shadow-sm shadow-blue-600/20 dark:border-blue-500 dark:bg-blue-500 dark:text-white"
                        : "border-[var(--border-subtle)] bg-white/45 text-slate-700 hover:border-blue-500/35 hover:bg-blue-500/8 dark:bg-slate-900/35 dark:text-slate-200 dark:hover:bg-blue-400/15"
                    }`}
                  >
                    <Icon className="size-4" aria-hidden="true" />
                    <span className="truncate">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
              {t.shell.themeLabel}
            </p>
            <div className="grid grid-cols-3 gap-1.5" role="group" aria-label={t.shell.themeLabel}>
              {themeOptions.map((opt) => {
                const Icon = opt.icon;
                const active = preferences.themeMode === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={active}
                    disabled={isSavingPreferences}
                    onClick={() => void updatePreferences({ themeMode: opt.value })}
                    className={`flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-lg border px-2 py-2 text-xs font-medium transition-colors ${
                      active
                        ? "border-blue-600 bg-blue-600 text-white shadow-sm shadow-blue-600/20 dark:border-blue-500 dark:bg-blue-500 dark:text-white"
                        : "border-[var(--border-subtle)] bg-white/45 text-slate-700 hover:border-blue-500/35 hover:bg-blue-500/8 dark:bg-slate-900/35 dark:text-slate-200 dark:hover:bg-blue-400/15"
                    }`}
                  >
                    <Icon className="size-4" aria-hidden="true" />
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
              {t.shell.localeLabel}
            </p>
            <div className="grid grid-cols-2 gap-1.5" role="group" aria-label={t.shell.localeLabel}>
              <button
                type="button"
                aria-pressed={preferences.locale === "EN"}
                disabled={isSavingPreferences}
                onClick={() => void updatePreferences({ locale: "EN" })}
                className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                  preferences.locale === "EN"
                    ? "border-blue-600 bg-blue-600 text-white shadow-sm shadow-blue-600/20 dark:border-blue-500 dark:bg-blue-500 dark:text-white"
                    : "border-[var(--border-subtle)] bg-white/45 text-slate-700 hover:border-blue-500/35 hover:bg-blue-500/8 dark:bg-slate-900/35 dark:text-slate-200 dark:hover:bg-blue-400/15"
                }`}
              >
                {preferences.locale === "EN" ? (
                  <Check className="size-3.5" aria-hidden="true" />
                ) : null}
                <span>EN</span>
              </button>
              <button
                type="button"
                aria-pressed={preferences.locale === "MY"}
                disabled={isSavingPreferences}
                onClick={() => void updatePreferences({ locale: "MY" })}
                className={`font-myanmar flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs leading-relaxed font-semibold transition-colors ${
                  preferences.locale === "MY"
                    ? "border-blue-600 bg-blue-600 text-white shadow-sm shadow-blue-600/20 dark:border-blue-500 dark:bg-blue-500 dark:text-white"
                    : "border-[var(--border-subtle)] bg-white/45 text-slate-700 hover:border-blue-500/35 hover:bg-blue-500/8 dark:bg-slate-900/35 dark:text-slate-200 dark:hover:bg-blue-400/15"
                }`}
              >
                {preferences.locale === "MY" ? (
                  <Check className="size-3.5" aria-hidden="true" />
                ) : null}
                <span>မြန်မာ</span>
              </button>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
