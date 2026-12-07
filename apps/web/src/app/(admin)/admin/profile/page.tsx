"use client";

import type { components } from "@retail-erp/api-client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  Columns2,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  Monitor,
  Moon,
  PanelLeft,
  ShieldCheck,
  Smartphone,
  Store,
  Sun,
  UserCircle,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { getUserInitials } from "@/components/erp-shell/user-initials";
import { FormCardSkeleton, PageHeader, StatusBadge } from "@/components/erp-ui";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { validatePosPinInput } from "@/features/cash/cash-helpers";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { formatDisplayDateTime } from "@/lib/date-format";
import { useAuth } from "@/providers/auth-provider";
import { isPosPinSession } from "@/providers/auth-session-helpers";
import type { NavigationLayout, ThemePreference } from "@/providers/preferences-helpers";
import { usePreferences } from "@/providers/preferences-provider";
import { useToast } from "@/providers/toast-provider";

type EnrollMfaResponseDto = components["schemas"]["EnrollMfaResponseDto"];
type UserMfaStatusResponseDto = components["schemas"]["UserMfaStatusResponseDto"];

function formatTotpSecret(secret: string): string {
  return secret
    .replace(/\s+/g, "")
    .replace(/(.{4})/g, "$1 ")
    .trim();
}

export default function MyProfilePage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { session, applyUserProfile, logout } = useAuth();
  const {
    preferences,
    motionPreference,
    systemPrefersReducedMotion,
    isReducedMotion,
    setMotionPreference,
    isSaving: isSavingPreferences,
    updatePreferences,
  } = usePreferences();
  const { t, locale } = useI18n();
  const { pushToast } = useToast();
  const posPinActive = isPosPinSession(session);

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
  const [revokeAllError, setRevokeAllError] = useState<string | null>(null);

  const [mfaPassword, setMfaPassword] = useState("");
  const [mfaEnrollment, setMfaEnrollment] = useState<EnrollMfaResponseDto | null>(null);
  const [mfaConfirmCode, setMfaConfirmCode] = useState("");
  const [copiedMfaSecret, setCopiedMfaSecret] = useState(false);
  const [showDisableMfaForm, setShowDisableMfaForm] = useState(false);
  const [mfaDisablePassword, setMfaDisablePassword] = useState("");
  const [mfaDisableCode, setMfaDisableCode] = useState("");
  const [mfaError, setMfaError] = useState<string | null>(null);
  const [mfaSuccess, setMfaSuccess] = useState<string | null>(null);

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
        throw new Error(extractApiErrorMessage(error, t("profile.loadProfileError")));
      }
      return data;
    },
  });

  const mfaStatusQuery = useQuery({
    queryKey: ["my-mfa-status"],
    enabled: Boolean(session) && !posPinActive,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/users/me/mfa");
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("profile.mfaLoadError")));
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
        throw new Error(extractApiErrorMessage(error, t("profile.updateProfileError")));
      }
      return data;
    },
    onSuccess: (updated) => {
      setProfileError(null);
      setProfileSuccess(t("profile.profileSavedNotice"));
      setProfileDraft({});
      queryClient.setQueryData(["my-user-profile"], updated);
      applyUserProfile({
        fullName: updated.fullName,
        phone: updated.phone ?? null,
      });
      pushToast({ title: t("profile.profileSavedNotice"), variant: "success" });
    },
    onError: (err) => {
      setProfileSuccess(null);
      setProfileError(err instanceof Error ? err.message : t("profile.updateProfileError"));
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
        throw new Error(extractApiErrorMessage(error, t("profile.changePasswordError")));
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
          ? t("profile.revokedSessionsNone")
          : revokedCount === 1
            ? t("profile.revokedSessionsSingular")
            : t("profile.revokedSessionsPlural", { count: revokedCount });
      const summary = `${t("profile.passwordChangedBase")} ${revokedSummary}`;
      setPasswordSuccess(summary);
      pushToast({
        title: t("profile.passwordChangedTitle"),
        description: summary,
        variant: "success",
      });
    },
    onError: (err) => {
      setPasswordSuccess(null);
      setPasswordError(err instanceof Error ? err.message : t("profile.unableUpdatePasswordError"));
    },
  });

  const savePosPinMutation = useMutation({
    mutationFn: async (input: { readonly currentPassword: string; readonly pin: string }) => {
      const { data, error } = await apiClient.PUT("/api/v1/users/me/pos-pin", {
        body: input,
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("profile.updatePosPinError")));
      }
      return data;
    },
    onSuccess: (res) => {
      setPinCurrentPassword("");
      setPosPin("");
      setConfirmPosPin("");
      setPosPinError(null);
      const msg = `${t("profile.posPinSavedNotice")} (${formatDisplayDateTime(res.pinSetAt, locale)})`;
      setPosPinSuccess(msg);
      pushToast({ title: t("profile.posPinSavedNotice"), variant: "success" });
    },
    onError: (err) => {
      setPosPinSuccess(null);
      setPosPinError(err instanceof Error ? err.message : t("errors.unableUpdatePosPin"));
    },
  });

  const revokeAllSessionsMutation = useMutation({
    mutationFn: async () => {
      const { data, error } = await apiClient.POST("/api/v1/users/me/revoke-all-sessions", {});
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("profile.revokeAllError")));
      }
      return data;
    },
    onSuccess: async () => {
      setRevokeAllError(null);
      pushToast({ title: t("profile.revokeAllSuccessToast"), variant: "info" });
      await logout().catch(() => undefined);
      router.replace("/login/admin");
    },
    onError: (err) => {
      setRevokeAllError(err instanceof Error ? err.message : t("profile.revokeAllError"));
    },
  });

  const enrollMfaMutation = useMutation({
    mutationFn: async (currentPasswordInput: string) => {
      const { data, error } = await apiClient.POST("/api/v1/users/me/mfa/enroll", {
        body: { currentPassword: currentPasswordInput },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("profile.mfaEnrollError")));
      }
      return data;
    },
    onSuccess: (res) => {
      setMfaEnrollment(res);
      setMfaPassword("");
      setMfaConfirmCode("");
      setCopiedMfaSecret(false);
      setMfaError(null);
      setMfaSuccess(null);
    },
    onError: (err) => {
      setMfaSuccess(null);
      setMfaError(err instanceof Error ? err.message : t("profile.mfaEnrollError"));
    },
  });

  const confirmMfaMutation = useMutation({
    mutationFn: async (input: { readonly enrollmentToken: string; readonly code: string }) => {
      const { data, error } = await apiClient.POST("/api/v1/users/me/mfa/confirm", {
        body: input,
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("profile.mfaConfirmError")));
      }
      return data;
    },
    onSuccess: (res) => {
      setMfaEnrollment(null);
      setMfaConfirmCode("");
      setCopiedMfaSecret(false);
      setMfaError(null);
      setMfaSuccess(t("profile.mfaEnabledToast"));
      queryClient.setQueryData<UserMfaStatusResponseDto>(["my-mfa-status"], (prev) => ({
        enabled: res.enabled,
        required: prev?.required ?? false,
      }));
      void queryClient.invalidateQueries({ queryKey: ["my-mfa-status"] });
      pushToast({ title: t("profile.mfaEnabledToast"), variant: "success" });
    },
    onError: (err) => {
      setMfaSuccess(null);
      setMfaError(err instanceof Error ? err.message : t("profile.mfaConfirmError"));
    },
  });

  const disableMfaMutation = useMutation({
    mutationFn: async (input: { readonly currentPassword: string; readonly code: string }) => {
      const { data, error } = await apiClient.POST("/api/v1/users/me/mfa/disable", {
        body: input,
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("profile.mfaDisableError")));
      }
      return data;
    },
    onSuccess: (res) => {
      setMfaDisablePassword("");
      setMfaDisableCode("");
      setShowDisableMfaForm(false);
      setMfaError(null);
      setMfaSuccess(t("profile.mfaDisabledToast"));
      queryClient.setQueryData<UserMfaStatusResponseDto>(["my-mfa-status"], (prev) => ({
        enabled: res.enabled,
        required: prev?.required ?? false,
      }));
      void queryClient.invalidateQueries({ queryKey: ["my-mfa-status"] });
      pushToast({ title: t("profile.mfaDisabledToast"), variant: "info" });
    },
    onError: (err) => {
      setMfaSuccess(null);
      setMfaError(err instanceof Error ? err.message : t("profile.mfaDisableError"));
    },
  });

  function handleEnrollMfaSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setMfaError(null);
    setMfaSuccess(null);
    if (!mfaPassword) {
      setMfaError(t("profile.currentPasswordRequiredError"));
      return;
    }
    enrollMfaMutation.mutate(mfaPassword);
  }

  function handleConfirmMfaSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setMfaError(null);
    setMfaSuccess(null);
    if (!mfaEnrollment) {
      return;
    }
    const cleanCode = mfaConfirmCode.replace(/\D/g, "");
    if (cleanCode.length !== 6) {
      setMfaError(t("auth.mfaCodeInvalidError"));
      return;
    }
    confirmMfaMutation.mutate({
      enrollmentToken: mfaEnrollment.enrollmentToken,
      code: cleanCode,
    });
  }

  function handleDisableMfaSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setMfaError(null);
    setMfaSuccess(null);
    if (!mfaDisablePassword) {
      setMfaError(t("profile.currentPasswordRequiredError"));
      return;
    }
    const cleanCode = mfaDisableCode.replace(/\D/g, "");
    if (cleanCode.length !== 6) {
      setMfaError(t("auth.mfaCodeInvalidError"));
      return;
    }
    disableMfaMutation.mutate({
      currentPassword: mfaDisablePassword,
      code: cleanCode,
    });
  }

  function handlePosPinSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setPosPinError(null);
    setPosPinSuccess(null);
    if (!pinCurrentPassword) {
      setPosPinError(t("profile.currentPasswordRequiredError"));
      return;
    }
    if (!validatePosPinInput(posPin)) {
      setPosPinError(t("profile.posPinInvalidError"));
      return;
    }
    if (posPin !== confirmPosPin) {
      setPosPinError(t("profile.posPinMismatchError"));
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
      setProfileError(t("profile.fullNameRequiredError"));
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
      setPasswordError(t("profile.currentPasswordRequiredError"));
      currentPwdRef.current?.focus();
      return;
    }
    if (newPassword.length < 10) {
      setPasswordError(t("errors.passwordTooShort"));
      newPwdRef.current?.focus();
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setPasswordError(t("profile.passwordMismatchError"));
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
  const roleDisplay = activeMembership?.isOwner
    ? t("profile.ownerRoleLabel")
    : t("profile.staffRoleLabel");
  const { initials: userInitials, isMyanmar: isMyanmarInitials } = getUserInitials(
    fullNameValue,
    serverProfile?.email ?? session?.user.email,
  );
  const passwordChecks = [
    { key: "length", met: newPassword.length >= 10, label: t("profile.checkMinLength") },
    {
      key: "mixed",
      met: /[a-z]/.test(newPassword) && /[A-Z]/.test(newPassword),
      label: t("profile.checkMixedCase"),
    },
    {
      key: "special",
      met: /[\d\W_]/.test(newPassword),
      label: t("profile.checkSpecialOrDigit"),
    },
  ] as const;

  const layoutOptions: ReadonlyArray<{
    readonly value: NavigationLayout;
    readonly label: string;
    readonly icon: typeof PanelLeft;
  }> = [
    { value: "DRAWER", label: t("shell.layoutOptions.DRAWER"), icon: PanelLeft },
    { value: "TOP_MENU", label: t("shell.layoutOptions.TOP_MENU"), icon: Columns2 },
  ];

  const themeOptions: ReadonlyArray<{
    readonly value: ThemePreference;
    readonly label: string;
    readonly icon: typeof Sun;
  }> = [
    { value: "LIGHT", label: t("shell.themeOptions.LIGHT"), icon: Sun },
    { value: "DARK", label: t("shell.themeOptions.DARK"), icon: Moon },
    { value: "SYSTEM", label: t("shell.themeOptions.SYSTEM"), icon: Monitor },
  ];

  return (
    <div className="space-y-3">
      <PageHeader
        compact
        title={t("pages.profile.title")}
        badge={
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="erp-surface-subtle erp-type-label inline-flex items-center gap-1 rounded-[var(--radius-pill)] px-2.5 py-0.5 whitespace-nowrap">
              <ShieldCheck className="size-3.5 shrink-0" aria-hidden="true" />
              <span className="sr-only">{t("profile.roleLabel")}: </span>
              <span>{roleDisplay}</span>
            </span>
            <span className="erp-surface-subtle erp-type-label inline-flex max-w-full items-center gap-1.5 rounded-[var(--radius-pill)] px-2.5 py-0.5 font-medium text-[var(--text-primary)]">
              <Store className="size-3.5 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
              <span className="sr-only">{t("profile.workspaceLabel")}: </span>
              <span className="truncate">{activeTenant?.name ?? "-"}</span>
            </span>
          </div>
        }
      />

      <div className="grid gap-3 lg:grid-cols-12 lg:items-start">
        {/* Left Column: Account & Personal Info + Quick Display Preferences */}
        <div className="min-w-0 space-y-3 lg:col-span-5">
          {/* Card 1: Personal Information (with integrated compact identity strip) */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2 border-b border-[var(--border-subtle)]">
              <div className="min-w-0">
                <CardTitle className="flex items-center gap-2">
                  <UserCircle
                    className="size-4 shrink-0 text-[var(--text-muted)]"
                    aria-hidden="true"
                  />
                  <span>{t("profile.personalCardTitle")}</span>
                </CardTitle>
                <CardDescription>{t("profile.personalCardDesc")}</CardDescription>
              </div>
              <Button
                type="submit"
                form="user-profile-form"
                size="sm"
                data-testid="save-user-profile-button"
                disabled={updateProfileMutation.isPending}
                className="shrink-0"
              >
                {updateProfileMutation.isPending
                  ? t("profile.savingProfile")
                  : t("profile.saveProfileButton")}
              </Button>
            </CardHeader>
            <CardContent className="space-y-2.5 pt-3">
              {/* Integrated Compact Identity Strip */}
              <div className="erp-surface-subtle flex min-w-0 items-center gap-2.5 rounded-[var(--radius-md)] px-2.5 py-2">
                <div
                  aria-hidden="true"
                  className={`flex size-9 shrink-0 items-center justify-center rounded-[var(--radius-circle)] bg-[var(--accent-primary)] text-[var(--accent-primary-ink)] ${
                    isMyanmarInitials
                      ? "erp-type-label font-myanmar text-[var(--accent-primary-ink)]"
                      : "erp-type-body-strong font-bold text-[var(--accent-primary-ink)]"
                  }`}
                >
                  {userInitials}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="erp-type-body-strong truncate">
                    {fullNameValue || session?.user.email || "-"}
                  </p>
                  <p className="erp-type-caption truncate">
                    <span className="sr-only">{t("profile.emailLabel")}: </span>
                    {serverProfile?.email ?? session?.user.email ?? "-"}
                  </p>
                </div>
              </div>

              {userProfileQuery.isError ? (
                <Alert variant="destructive" role="alert">
                  <AlertTitle>{t("profile.profileErrorTitle")}</AlertTitle>
                  <AlertDescription>{userProfileQuery.error.message}</AlertDescription>
                </Alert>
              ) : null}

              {profileError ? (
                <Alert variant="destructive" role="alert">
                  <AlertTitle>{t("errors.title")}</AlertTitle>
                  <AlertDescription>{profileError}</AlertDescription>
                </Alert>
              ) : null}

              {profileSuccess ? (
                <Alert role="status" aria-live="polite">
                  <AlertTitle>{t("status.ACTIVE")}</AlertTitle>
                  <AlertDescription>{profileSuccess}</AlertDescription>
                </Alert>
              ) : null}

              {userProfileQuery.isLoading && !serverProfile ? (
                <FormCardSkeleton rows={2} columns={2} label={t("actions.loading")} />
              ) : (
                <form
                  id="user-profile-form"
                  data-testid="user-profile-form"
                  onSubmit={handleProfileSubmit}
                  noValidate
                  className="grid items-end gap-2.5 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2"
                >
                  <div className="space-y-1">
                    <Label htmlFor="profile-full-name">{t("profile.fullNameLabel")}</Label>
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

                  <div className="space-y-1">
                    <Label htmlFor="profile-phone">{t("profile.phoneLabel")}</Label>
                    <Input
                      id="profile-phone"
                      name="phone"
                      type="tel"
                      autoComplete="tel"
                      maxLength={40}
                      placeholder={t("profile.phonePlaceholder")}
                      value={phoneValue}
                      onChange={(e) => {
                        setProfileError(null);
                        setProfileDraft((prev) => ({ ...prev, phone: e.target.value }));
                      }}
                    />
                  </div>
                </form>
              )}
            </CardContent>
          </Card>

          {/* Card 2: Quick Display & Language Preferences (elevated above the fold) */}
          <Card data-testid="profile-quick-preferences">
            <CardHeader className="space-y-1 border-b border-[var(--border-subtle)]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle>{t("profile.quickPreferencesTitle")}</CardTitle>
                <span className="erp-surface-subtle erp-type-label inline-flex shrink-0 items-center rounded-[var(--radius-pill)] px-2.5 py-0.5">
                  {isSavingPreferences
                    ? t("settings.savingPreferences")
                    : t("settings.preferencesSaved")}
                </span>
              </div>
              <CardDescription>{t("profile.quickPreferencesDesc")}</CardDescription>
            </CardHeader>
            <CardContent className="divide-y divide-[var(--border-subtle)] pt-1">
              <div className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="erp-type-label text-[var(--text-primary)]">
                  {t("settings.navigationLayoutLabel")}
                </span>
                <div className="erp-segmented" role="group" aria-label={t("shell.layoutLabel")}>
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
                        className="erp-type-label inline-flex min-h-[max(1.75rem,var(--chip-target-size))] cursor-pointer items-center gap-1.5 rounded-[var(--radius-pill)] px-2.5 py-0.5 transition-[background-color,color] duration-[var(--motion-fast)] ease-[var(--ease-standard)] motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] disabled:opacity-50"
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

              <div className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="erp-type-label text-[var(--text-primary)]">
                  {t("settings.themeModeLabel")}
                </span>
                <div className="erp-segmented" role="group" aria-label={t("shell.themeLabel")}>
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
                        className="erp-type-label inline-flex min-h-[max(1.75rem,var(--chip-target-size))] cursor-pointer items-center gap-1.5 rounded-[var(--radius-pill)] px-2.5 py-0.5 transition-[background-color,color] duration-[var(--motion-fast)] ease-[var(--ease-standard)] motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] disabled:opacity-50"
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

              <div className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="erp-type-label text-[var(--text-primary)]">
                  {t("settings.languageLabel")}
                </span>
                <div className="erp-segmented" role="group" aria-label={t("shell.localeLabel")}>
                  <button
                    type="button"
                    data-testid="profile-locale-option-EN"
                    aria-pressed={preferences.locale === "EN"}
                    disabled={isSavingPreferences}
                    onClick={() => void updatePreferences({ locale: "EN" })}
                    className="erp-type-label inline-flex min-h-[max(1.75rem,var(--chip-target-size))] cursor-pointer items-center justify-center rounded-[var(--radius-pill)] px-2.5 py-0.5 transition-[background-color,color] duration-[var(--motion-fast)] ease-[var(--ease-standard)] motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] disabled:opacity-50"
                  >
                    {t("auth.localeOptionEn")}
                  </button>
                  <button
                    type="button"
                    data-testid="profile-locale-option-MY"
                    aria-pressed={preferences.locale === "MY"}
                    disabled={isSavingPreferences}
                    onClick={() => void updatePreferences({ locale: "MY" })}
                    className="erp-type-label font-myanmar inline-flex min-h-[max(1.75rem,var(--chip-target-size))] cursor-pointer items-center justify-center rounded-[var(--radius-pill)] px-2.5 py-0.5 transition-[background-color,color] duration-[var(--motion-fast)] ease-[var(--ease-standard)] motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] disabled:opacity-50"
                  >
                    {t("auth.localeOptionMy")}
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 pb-0">
                <div className="min-w-0">
                  <span className="erp-type-label text-[var(--text-primary)]">
                    {t("settings.motionPreferenceLabel")}
                  </span>
                  {systemPrefersReducedMotion ? (
                    <p className="erp-type-helper-text text-[var(--text-muted)]">
                      {t("settings.motionSystemEnforcedHint")}
                    </p>
                  ) : null}
                </div>
                <div
                  className="erp-segmented"
                  role="group"
                  aria-label={t("settings.motionPreferenceLabel")}
                >
                  <button
                    type="button"
                    data-testid="profile-motion-option-SYSTEM"
                    aria-pressed={!isReducedMotion && motionPreference === "SYSTEM"}
                    disabled={systemPrefersReducedMotion}
                    onClick={() => setMotionPreference("SYSTEM")}
                    className="erp-type-label inline-flex min-h-[max(1.75rem,var(--chip-target-size))] cursor-pointer items-center justify-center rounded-[var(--radius-pill)] px-2.5 py-0.5 transition-[background-color,color] duration-[var(--motion-fast)] ease-[var(--ease-standard)] motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {t("settings.motionOptionSystem")}
                  </button>
                  <button
                    type="button"
                    data-testid="profile-motion-option-REDUCE"
                    aria-pressed={isReducedMotion}
                    onClick={() => setMotionPreference("REDUCE")}
                    className="erp-type-label inline-flex min-h-[max(1.75rem,var(--chip-target-size))] cursor-pointer items-center justify-center rounded-[var(--radius-pill)] px-2.5 py-0.5 transition-[background-color,color] duration-[var(--motion-fast)] ease-[var(--ease-standard)] motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] disabled:opacity-50"
                  >
                    {t("settings.motionOptionReduce")}
                  </button>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Right Column: Password & Sessions + Counter POS PIN + Two-Factor Auth */}
        <div className="min-w-0 space-y-3 lg:col-span-7">
          {/* Card 3: Security & Password */}
          <Card>
            <CardHeader className="border-b border-[var(--border-subtle)]">
              <CardTitle className="flex items-center gap-2">
                <KeyRound className="size-4 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
                <span>{t("profile.securityCardTitle")}</span>
              </CardTitle>
              <CardDescription>{t("profile.securityCardDesc")}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 pt-3">
              {passwordError ? (
                <Alert variant="destructive" role="alert">
                  <AlertTitle>{t("errors.title")}</AlertTitle>
                  <AlertDescription>{passwordError}</AlertDescription>
                </Alert>
              ) : null}

              {passwordSuccess ? (
                <Alert role="status" aria-live="polite" data-testid="password-changed-status">
                  <AlertTitle>{t("profile.passwordChangedTitle")}</AlertTitle>
                  <AlertDescription>{passwordSuccess}</AlertDescription>
                </Alert>
              ) : null}

              <form
                data-testid="change-password-form"
                onSubmit={handlePasswordSubmit}
                noValidate
                className="space-y-2.5"
              >
                <div className="grid items-end gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
                  <div className="space-y-1 sm:col-span-2 xl:col-span-1">
                    <Label htmlFor="current-password">{t("profile.currentPasswordLabel")}</Label>
                    <div className="relative">
                      <Input
                        ref={currentPwdRef}
                        id="current-password"
                        name="currentPassword"
                        type={showCurrentPassword ? "text" : "password"}
                        autoComplete="current-password"
                        required
                        aria-invalid={Boolean(passwordError && !currentPassword)}
                        className="pr-10"
                        value={currentPassword}
                        onChange={(e) => {
                          setPasswordError(null);
                          setCurrentPassword(e.target.value);
                        }}
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="absolute top-1/2 right-0.5 size-7 min-h-[max(1.75rem,var(--target-size))] min-w-[max(1.75rem,var(--target-size))] -translate-y-1/2 rounded-[var(--radius-circle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                        aria-pressed={showCurrentPassword}
                        aria-label={
                          showCurrentPassword ? t("auth.hidePassword") : t("auth.showPassword")
                        }
                        onClick={() => setShowCurrentPassword((prev) => !prev)}
                      >
                        {showCurrentPassword ? (
                          <EyeOff className="size-3.5" aria-hidden="true" />
                        ) : (
                          <Eye className="size-3.5" aria-hidden="true" />
                        )}
                      </Button>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="new-password">{t("profile.newPasswordLabel")}</Label>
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
                        className="pr-10"
                        value={newPassword}
                        onChange={(e) => {
                          setPasswordError(null);
                          setNewPassword(e.target.value);
                        }}
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="absolute top-1/2 right-0.5 size-7 min-h-[max(1.75rem,var(--target-size))] min-w-[max(1.75rem,var(--target-size))] -translate-y-1/2 rounded-[var(--radius-circle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                        aria-pressed={showNewPassword}
                        aria-label={
                          showNewPassword ? t("auth.hidePassword") : t("auth.showPassword")
                        }
                        onClick={() => setShowNewPassword((prev) => !prev)}
                      >
                        {showNewPassword ? (
                          <EyeOff className="size-3.5" aria-hidden="true" />
                        ) : (
                          <Eye className="size-3.5" aria-hidden="true" />
                        )}
                      </Button>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="confirm-new-password">
                      {t("profile.confirmPasswordLabel")}
                    </Label>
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
                        className="pr-10"
                        value={confirmNewPassword}
                        onChange={(e) => {
                          setPasswordError(null);
                          setConfirmNewPassword(e.target.value);
                        }}
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="absolute top-1/2 right-0.5 size-7 min-h-[max(1.75rem,var(--target-size))] min-w-[max(1.75rem,var(--target-size))] -translate-y-1/2 rounded-[var(--radius-circle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                        aria-pressed={showConfirmPassword}
                        aria-label={
                          showConfirmPassword ? t("auth.hidePassword") : t("auth.showPassword")
                        }
                        onClick={() => setShowConfirmPassword((prev) => !prev)}
                      >
                        {showConfirmPassword ? (
                          <EyeOff className="size-3.5" aria-hidden="true" />
                        ) : (
                          <Eye className="size-3.5" aria-hidden="true" />
                        )}
                      </Button>
                    </div>
                  </div>
                </div>

                {newPassword.length > 0 || confirmNewPassword.length > 0 ? (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {newPassword.length > 0
                      ? passwordChecks.map((check) => (
                          <span
                            key={check.key}
                            className={
                              check.met
                                ? "erp-type-label inline-flex items-center gap-1 rounded-[var(--radius-pill)] bg-[var(--status-success-bg)] px-2 py-0.5 font-medium text-[var(--status-success-fg)]"
                                : "erp-type-caption inline-flex items-center gap-1 rounded-[var(--radius-pill)] bg-[var(--bg-surface-muted)] px-2 py-0.5"
                            }
                          >
                            {check.met ? <Check className="size-3" aria-hidden="true" /> : null}
                            <span>{check.label}</span>
                          </span>
                        ))
                      : null}
                    {confirmNewPassword.length > 0 ? (
                      <span
                        className={
                          confirmNewPassword === newPassword
                            ? "erp-type-helper-text font-medium text-[var(--status-success-fg)]"
                            : "erp-type-helper-text font-medium text-[var(--status-danger-fg)]"
                        }
                      >
                        {confirmNewPassword === newPassword
                          ? t("profile.passwordsMatch")
                          : t("profile.passwordsDoNotMatch")}
                      </span>
                    ) : null}
                  </div>
                ) : null}

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p id="new-password-hint" className="erp-type-helper-text">
                    {t("errors.passwordTooShort")}
                  </p>
                  <Button
                    type="submit"
                    size="sm"
                    data-testid="change-password-submit"
                    disabled={changePasswordMutation.isPending}
                  >
                    {changePasswordMutation.isPending
                      ? t("profile.changingPassword")
                      : t("profile.changePasswordButton")}
                  </Button>
                </div>
              </form>

              {!posPinActive ? (
                <div className="space-y-2 border-t border-[var(--border-subtle)] pt-2.5">
                  {revokeAllError ? (
                    <Alert variant="destructive" role="alert">
                      <AlertTitle>{t("errors.title")}</AlertTitle>
                      <AlertDescription>{revokeAllError}</AlertDescription>
                    </Alert>
                  ) : null}

                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0 flex-1">
                      <p className="erp-type-label text-[var(--text-primary)]">
                        {t("profile.revokeAllTitle")}
                      </p>
                      <p className="erp-type-helper-text">{t("profile.revokeAllDesc")}</p>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      data-testid="revoke-all-sessions-button"
                      disabled={revokeAllSessionsMutation.isPending}
                      onClick={() => {
                        setRevokeAllError(null);
                        revokeAllSessionsMutation.mutate();
                      }}
                      className="min-h-[max(1.75rem,var(--target-size))] shrink-0 gap-1.5 text-[var(--status-danger-fg)]"
                    >
                      <LogOut className="size-3.5 shrink-0" aria-hidden="true" />
                      <span>
                        {revokeAllSessionsMutation.isPending
                          ? t("profile.revokingAllButton")
                          : t("profile.revokeAllButton")}
                      </span>
                    </Button>
                  </div>
                </div>
              ) : null}
            </CardContent>
          </Card>

          {/* Card 4: Counter POS PIN */}
          <Card data-testid="profile-pos-pin-card">
            <CardHeader className="border-b border-[var(--border-subtle)]">
              <CardTitle className="flex items-center gap-2">
                <ShieldCheck
                  className="size-4 shrink-0 text-[var(--accent-interactive)]"
                  aria-hidden="true"
                />
                <span>{t("profile.posPinCardTitle")}</span>
              </CardTitle>
              <CardDescription>{t("profile.posPinCardDesc")}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5 pt-3">
              {posPinActive ? (
                <Alert>
                  <AlertTitle>{t("status.POS_PIN")}</AlertTitle>
                  <AlertDescription>{t("profile.posPinRequiresPasswordNotice")}</AlertDescription>
                </Alert>
              ) : (
                <>
                  {posPinError ? (
                    <Alert variant="destructive" role="alert">
                      <AlertTitle>{t("errors.title")}</AlertTitle>
                      <AlertDescription>{posPinError}</AlertDescription>
                    </Alert>
                  ) : null}

                  {posPinSuccess ? (
                    <Alert role="status" aria-live="polite" data-testid="pos-pin-saved-status">
                      <AlertTitle>{t("profile.posPinSavedNotice")}</AlertTitle>
                      <AlertDescription>{posPinSuccess}</AlertDescription>
                    </Alert>
                  ) : null}

                  <form
                    onSubmit={handlePosPinSubmit}
                    noValidate
                    className="grid items-end gap-2.5 sm:grid-cols-3"
                  >
                    <div className="space-y-1">
                      <Label htmlFor="pos-pin-current-password">
                        {t("profile.currentPasswordLabel")}
                      </Label>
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

                    <div className="space-y-1">
                      <Label htmlFor="pos-pin-new">{t("profile.posPinLabel")}</Label>
                      <div className="relative">
                        <Input
                          id="pos-pin-new"
                          type={showPosPin ? "text" : "password"}
                          inputMode="numeric"
                          autoComplete="off"
                          minLength={6}
                          maxLength={8}
                          placeholder={t("common.pinPlaceholder")}
                          value={posPin}
                          onChange={(event) => {
                            setPosPinError(null);
                            setPosPin(event.target.value.replace(/\D/g, "").slice(0, 8));
                          }}
                          className="pr-10 font-mono"
                          required
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="absolute top-1/2 right-0.5 size-7 min-h-[max(1.75rem,var(--target-size))] min-w-[max(1.75rem,var(--target-size))] -translate-y-1/2 rounded-[var(--radius-circle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                          aria-pressed={showPosPin}
                          aria-label={showPosPin ? t("auth.hidePassword") : t("auth.showPassword")}
                          onClick={() => setShowPosPin((prev) => !prev)}
                        >
                          {showPosPin ? (
                            <EyeOff className="size-3.5" aria-hidden="true" />
                          ) : (
                            <Eye className="size-3.5" aria-hidden="true" />
                          )}
                        </Button>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <Label htmlFor="pos-pin-confirm">{t("profile.posPinConfirmLabel")}</Label>
                      <Input
                        id="pos-pin-confirm"
                        type={showPosPin ? "text" : "password"}
                        inputMode="numeric"
                        autoComplete="off"
                        minLength={6}
                        maxLength={8}
                        placeholder={t("profile.posPinConfirmPlaceholder")}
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
                      <p className="erp-type-helper-text">{t("profile.posPinHint")}</p>
                      <Button
                        type="submit"
                        variant="outline"
                        size="sm"
                        data-testid="save-pos-pin-button"
                        disabled={savePosPinMutation.isPending}
                      >
                        {savePosPinMutation.isPending
                          ? t("profile.posPinSaving")
                          : t("profile.posPinSaveButton")}
                      </Button>
                    </div>
                  </form>
                </>
              )}
            </CardContent>
          </Card>

          {/* Card 5: Two-Factor Authentication (Authenticator App) */}
          <Card data-testid="profile-mfa-card">
            <CardHeader className="flex flex-row items-center justify-between gap-2 border-b border-[var(--border-subtle)]">
              <div className="min-w-0">
                <CardTitle className="flex items-center gap-2">
                  <Smartphone
                    className="size-4 shrink-0 text-[var(--accent-interactive)]"
                    aria-hidden="true"
                  />
                  <span>{t("profile.mfaCardTitle")}</span>
                </CardTitle>
                <CardDescription>{t("profile.mfaCardDesc")}</CardDescription>
              </div>
              {!posPinActive && mfaStatusQuery.data ? (
                <StatusBadge
                  status={mfaStatusQuery.data.enabled ? "ACTIVE" : "INACTIVE"}
                  label={
                    mfaStatusQuery.data.enabled
                      ? t("profile.mfaStatusEnabled")
                      : t("profile.mfaStatusDisabled")
                  }
                />
              ) : null}
            </CardHeader>
            <CardContent className="space-y-2.5 pt-3">
              {posPinActive ? (
                <Alert>
                  <AlertTitle>{t("status.POS_PIN")}</AlertTitle>
                  <AlertDescription>{t("profile.mfaRequiresPasswordNotice")}</AlertDescription>
                </Alert>
              ) : (
                <>
                  {mfaStatusQuery.isError ? (
                    <Alert variant="destructive" role="alert">
                      <AlertTitle>{t("errors.title")}</AlertTitle>
                      <AlertDescription>{mfaStatusQuery.error.message}</AlertDescription>
                    </Alert>
                  ) : null}

                  {mfaError ? (
                    <Alert variant="destructive" role="alert" data-testid="mfa-error-alert">
                      <AlertTitle>{t("errors.title")}</AlertTitle>
                      <AlertDescription>{mfaError}</AlertDescription>
                    </Alert>
                  ) : null}

                  {mfaSuccess ? (
                    <Alert role="status" aria-live="polite" data-testid="mfa-success-alert">
                      <AlertTitle>{t("profile.mfaCardTitle")}</AlertTitle>
                      <AlertDescription>{mfaSuccess}</AlertDescription>
                    </Alert>
                  ) : null}

                  {mfaStatusQuery.isLoading ? (
                    <FormCardSkeleton rows={2} columns={1} label={t("actions.loading")} />
                  ) : mfaStatusQuery.data?.enabled ? (
                    <div className="space-y-2.5">
                      <div className="erp-surface-subtle flex flex-wrap items-center justify-between gap-2.5 rounded-[var(--radius-md)] px-3 py-2">
                        <p className="erp-type-helper-text text-[var(--text-secondary)]">
                          {t("profile.mfaActiveDescription")}
                        </p>
                        {!showDisableMfaForm ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            data-testid="mfa-disable-start-button"
                            onClick={() => {
                              setMfaError(null);
                              setMfaSuccess(null);
                              setShowDisableMfaForm(true);
                            }}
                            className="min-h-[max(1.75rem,var(--target-size))] shrink-0 text-[var(--status-danger-fg)]"
                          >
                            {t("profile.mfaDisableButton")}
                          </Button>
                        ) : null}
                      </div>

                      {showDisableMfaForm ? (
                        <form
                          onSubmit={handleDisableMfaSubmit}
                          noValidate
                          className="erp-surface-subtle grid gap-2.5 rounded-[var(--radius-md)] p-3 sm:grid-cols-2"
                        >
                          <div className="space-y-1">
                            <Label htmlFor="mfa-disable-password">
                              {t("profile.currentPasswordLabel")}
                            </Label>
                            <Input
                              id="mfa-disable-password"
                              data-testid="mfa-disable-password"
                              type="password"
                              autoComplete="current-password"
                              value={mfaDisablePassword}
                              onChange={(event) => {
                                setMfaError(null);
                                setMfaDisablePassword(event.target.value);
                              }}
                              required
                            />
                          </div>

                          <div className="space-y-1">
                            <Label htmlFor="mfa-disable-code">{t("auth.mfaCodeLabel")}</Label>
                            <Input
                              id="mfa-disable-code"
                              data-testid="mfa-disable-code"
                              type="text"
                              inputMode="numeric"
                              autoComplete="one-time-code"
                              maxLength={6}
                              placeholder={t("auth.mfaCodePlaceholder")}
                              value={mfaDisableCode}
                              onChange={(event) => {
                                setMfaError(null);
                                setMfaDisableCode(
                                  event.target.value.replace(/\D/g, "").slice(0, 6),
                                );
                              }}
                              className="font-mono"
                              required
                            />
                          </div>

                          <div className="flex flex-wrap justify-end gap-2 sm:col-span-2">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={disableMfaMutation.isPending}
                              onClick={() => {
                                setShowDisableMfaForm(false);
                                setMfaDisablePassword("");
                                setMfaDisableCode("");
                                setMfaError(null);
                              }}
                              className="min-h-[max(1.75rem,var(--target-size))]"
                            >
                              {t("common.cancel")}
                            </Button>
                            <Button
                              type="submit"
                              size="sm"
                              variant="destructive"
                              data-testid="mfa-disable-submit"
                              disabled={disableMfaMutation.isPending}
                              className="min-h-[max(1.75rem,var(--target-size))]"
                            >
                              {disableMfaMutation.isPending
                                ? t("profile.mfaDisablingButton")
                                : t("profile.mfaConfirmDisableButton")}
                            </Button>
                          </div>
                        </form>
                      ) : null}
                    </div>
                  ) : mfaEnrollment ? (
                    <div className="erp-surface-subtle space-y-2.5 rounded-[var(--radius-md)] p-3">
                      <p className="erp-type-body-strong">{t("profile.mfaSetupInstructions")}</p>

                      <div className="space-y-1">
                        <p className="erp-type-label text-[var(--text-muted)]">
                          {t("profile.mfaManualSecretLabel")}
                        </p>
                        <div className="flex flex-wrap items-center gap-2">
                          <code
                            data-testid="mfa-manual-secret"
                            className="erp-type-table-cell rounded-[var(--radius-xs)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 font-mono font-semibold tracking-wider"
                          >
                            {formatTotpSecret(mfaEnrollment.secret)}
                          </code>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            data-testid="mfa-copy-secret-button"
                            onClick={() => {
                              void navigator.clipboard?.writeText(mfaEnrollment.secret);
                              setCopiedMfaSecret(true);
                            }}
                            className="min-h-[max(1.75rem,var(--target-size))] gap-1.5"
                          >
                            {copiedMfaSecret ? (
                              <Check className="size-3.5" aria-hidden="true" />
                            ) : (
                              <Copy className="size-3.5" aria-hidden="true" />
                            )}
                            <span>
                              {copiedMfaSecret
                                ? t("profile.mfaSecretCopied")
                                : t("profile.mfaCopySecretButton")}
                            </span>
                          </Button>
                          {mfaEnrollment.otpauthUrl.startsWith("otpauth://") ? (
                            <a
                              href={mfaEnrollment.otpauthUrl}
                              data-testid="mfa-otpauth-link"
                              data-erp-control="true"
                              className="erp-type-button-label inline-flex min-h-[max(1.75rem,var(--target-size))] items-center gap-1.5 rounded-[var(--radius-button)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-[var(--accent-interactive)] hover:bg-[var(--bg-surface-muted)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
                            >
                              <ExternalLink className="size-3.5" aria-hidden="true" />
                              <span>{t("profile.mfaOpenAppLink")}</span>
                            </a>
                          ) : null}
                        </div>
                      </div>

                      <form
                        onSubmit={handleConfirmMfaSubmit}
                        noValidate
                        className="flex flex-wrap items-end gap-2 border-t border-[var(--border-subtle)] pt-2.5"
                      >
                        <div className="min-w-[160px] flex-1 space-y-1">
                          <Label htmlFor="mfa-confirm-code">
                            {t("profile.mfaConfirmCodeLabel")}
                          </Label>
                          <Input
                            id="mfa-confirm-code"
                            data-testid="mfa-confirm-code-input"
                            type="text"
                            inputMode="numeric"
                            autoComplete="one-time-code"
                            maxLength={6}
                            placeholder={t("auth.mfaCodePlaceholder")}
                            value={mfaConfirmCode}
                            onChange={(event) => {
                              setMfaError(null);
                              setMfaConfirmCode(event.target.value.replace(/\D/g, "").slice(0, 6));
                            }}
                            className="font-mono"
                            required
                          />
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={confirmMfaMutation.isPending}
                          onClick={() => {
                            setMfaEnrollment(null);
                            setMfaConfirmCode("");
                            setCopiedMfaSecret(false);
                            setMfaError(null);
                          }}
                          className="min-h-[max(1.75rem,var(--target-size))]"
                        >
                          {t("common.cancel")}
                        </Button>
                        <Button
                          type="submit"
                          size="sm"
                          data-testid="mfa-confirm-submit"
                          disabled={confirmMfaMutation.isPending}
                          className="min-h-[max(1.75rem,var(--target-size))]"
                        >
                          {confirmMfaMutation.isPending
                            ? t("actions.verifying")
                            : t("profile.mfaConfirmButton")}
                        </Button>
                      </form>
                    </div>
                  ) : (
                    <form
                      onSubmit={handleEnrollMfaSubmit}
                      noValidate
                      className="flex flex-wrap items-end gap-2.5"
                    >
                      <div className="min-w-[200px] flex-1 space-y-1">
                        <Label htmlFor="mfa-enroll-password">
                          {t("profile.currentPasswordLabel")}
                        </Label>
                        <Input
                          id="mfa-enroll-password"
                          data-testid="mfa-enroll-password"
                          type="password"
                          autoComplete="current-password"
                          value={mfaPassword}
                          onChange={(event) => {
                            setMfaError(null);
                            setMfaPassword(event.target.value);
                          }}
                          required
                        />
                      </div>
                      <Button
                        type="submit"
                        variant="outline"
                        size="sm"
                        data-testid="mfa-enroll-submit"
                        disabled={enrollMfaMutation.isPending}
                      >
                        {enrollMfaMutation.isPending
                          ? t("profile.mfaEnrollingButton")
                          : t("profile.mfaEnrollButton")}
                      </Button>
                    </form>
                  )}
                </>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
