"use client";

import type { components } from "@retail-erp/api-client";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  Check,
  MonitorSmartphone,
  RefreshCw,
  ShieldCheck,
  Tablet,
  Unlink,
  Users,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useState, useSyncExternalStore, type FormEvent } from "react";
import { getUserInitials } from "@/components/erp-shell/user-initials";
import { EmptyState, TableSkeleton } from "@/components/erp-ui";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { CounterPinPad } from "@/features/counter/counter-pin-pad";
import { translate } from "@/i18n/helpers";
import type { TranslateFn, TranslationKey, TranslationParams } from "@/i18n/types";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import {
  clearBoundTerminal,
  getBoundTerminalServerSnapshot,
  readBoundTerminal,
  saveBoundTerminal,
  subscribeBoundTerminal,
} from "@/lib/pos-terminal-storage";
import { useAuth } from "@/providers/auth-provider";
import type { AppLocale } from "@/providers/preferences-helpers";

type PinRosterMemberDto = components["schemas"]["PinRosterMemberDto"];

export default function CounterLockScreenPage() {
  const router = useRouter();
  const { loginWithPin } = useAuth();

  const boundTerminal = useSyncExternalStore(
    subscribeBoundTerminal,
    readBoundTerminal,
    getBoundTerminalServerSnapshot,
  );

  const [locale, setLocale] = useState<AppLocale>("EN");
  const [selectedMembershipId, setSelectedMembershipId] = useState<string>("");
  const [pin, setPin] = useState("");
  const [loginError, setLoginError] = useState<string | null>(null);
  const [isUnlocking, setIsUnlocking] = useState(false);

  const [unbindDialogOpen, setUnbindDialogOpen] = useState(false);
  const [isUnbinding, setIsUnbinding] = useState(false);
  const [showManualBind, setShowManualBind] = useState(false);
  const [manualDomainCode, setManualDomainCode] = useState("");
  const [manualTerminalId, setManualTerminalId] = useState("");
  const [manualDeviceToken, setManualDeviceToken] = useState("");
  const [manualTerminalName, setManualTerminalName] = useState(() =>
    translate("EN", "counter.badgeLabel"),
  );
  const [manualError, setManualError] = useState<string | null>(null);

  const t: TranslateFn = useCallback(
    (key: TranslationKey, params?: TranslationParams) => translate(locale, key, params),
    [locale],
  );

  const rosterQuery = useQuery({
    queryKey: ["counter-pin-roster", boundTerminal?.domainCode, boundTerminal?.terminalId],
    enabled: Boolean(boundTerminal),
    retry: false,
    queryFn: async () => {
      if (!boundTerminal) {
        return [] as PinRosterMemberDto[];
      }
      const { data, error } = await apiClient.POST("/api/v1/auth/staff/pin-roster", {
        body: {
          domainCode: boundTerminal.domainCode,
          terminalId: boundTerminal.terminalId,
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("counter.loadRosterFailed")));
      }
      return data;
    },
  });

  const manualBindMutation = useMutation({
    mutationFn: async () => {
      const normalizedDomain = manualDomainCode.trim().toUpperCase();
      const trimmedTerminalId = manualTerminalId.trim();
      const trimmedToken = manualDeviceToken.trim();
      if (!normalizedDomain || !trimmedTerminalId || trimmedToken.length < 16) {
        throw new Error(t("counter.manualFieldsRequired"));
      }

      const { data, error } = await apiClient.POST("/api/v1/auth/staff/pin-roster", {
        body: {
          domainCode: normalizedDomain,
          terminalId: trimmedTerminalId,
          deviceToken: trimmedToken,
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("counter.invalidTerminalCredentials")));
      }
      saveBoundTerminal({
        domainCode: normalizedDomain,
        terminalId: trimmedTerminalId,
        terminalName: manualTerminalName.trim() || t("counter.defaultTerminalName"),
        branchId: "",
        branchName: t("counter.defaultBranchName"),
        cashDrawerId: "",
        cashDrawerName: t("counter.defaultDrawerName"),
        boundAt: new Date().toISOString(),
      });
      return data;
    },
    onSuccess: () => {
      setManualError(null);
      setManualDeviceToken("");
      setShowManualBind(false);
    },
    onError: (err) => {
      setManualError(err instanceof Error ? err.message : t("counter.verifyTerminalFailed"));
    },
  });

  const roster = rosterQuery.data ?? [];
  const selectedMember =
    roster.find((member) => member.membershipId === selectedMembershipId) ?? roster[0] ?? null;
  const activeMembershipId = selectedMember?.membershipId ?? "";

  async function handleUnlock(): Promise<void> {
    if (!boundTerminal || !selectedMember || pin.length < 6 || isUnlocking) {
      return;
    }
    setLoginError(null);
    setIsUnlocking(true);
    try {
      await loginWithPin({
        domainCode: boundTerminal.domainCode,
        terminalId: boundTerminal.terminalId,
        membershipId: selectedMember.membershipId,
        pin,
      });
      setPin("");
      router.replace("/admin/pos");
    } catch (err) {
      setPin("");
      setLoginError(err instanceof Error ? err.message : t("counter.invalidPin"));
    } finally {
      setIsUnlocking(false);
    }
  }

  async function handleUnbindTerminal(): Promise<void> {
    if (isUnbinding) {
      return;
    }
    setIsUnbinding(true);
    try {
      await apiClient.POST("/api/v1/auth/staff/terminal-unbind", {}).catch(() => undefined);
    } finally {
      clearBoundTerminal();
      setSelectedMembershipId("");
      setPin("");
      setUnbindDialogOpen(false);
      setIsUnbinding(false);
    }
  }

  function handleManualBindSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setManualError(null);
    manualBindMutation.mutate();
  }

  return (
    <main
      lang={locale === "MY" ? "my" : "en"}
      data-locale={locale}
      className={`erp-mist-canvas flex min-h-dvh flex-col justify-between px-4 py-5 sm:px-6 ${
        locale === "MY" ? "font-myanmar" : ""
      }`}
    >
      <div className="mx-auto w-full max-w-5xl space-y-4">
        {/* Top Counter Utility Header */}
        <header className="erp-surface-card flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-xl)] px-4 py-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-[var(--radius-lg)] bg-[var(--accent-primary)] text-[var(--accent-primary-ink)]">
              <Tablet className="size-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="erp-type-page-title min-w-0 break-words">{t("counter.title")}</h1>
                {boundTerminal ? (
                  <span className="erp-surface-subtle erp-type-label rounded-[var(--radius-pill)] px-2.5 py-0.5 font-mono text-[var(--accent-interactive)]">
                    {boundTerminal.domainCode}
                  </span>
                ) : null}
              </div>
              <p className="erp-type-caption text-[var(--text-secondary)]">
                {boundTerminal
                  ? t("counter.terminalHeaderMeta", {
                      terminalName: boundTerminal.terminalName,
                      cashDrawerName: boundTerminal.cashDrawerName,
                    })
                  : t("counter.subtitle")}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <SegmentedControl<AppLocale>
              size="sm"
              ariaLabel={t("shell.localeLabel")}
              value={locale}
              onChange={setLocale}
              options={[
                { value: "EN", label: t("auth.localeOptionEn") },
                { value: "MY", label: t("auth.localeOptionMy") },
              ]}
            />

            {boundTerminal ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void rosterQuery.refetch()}
                  disabled={rosterQuery.isFetching}
                  className="min-h-9 gap-1.5"
                >
                  <RefreshCw
                    className={`size-3.5 ${rosterQuery.isFetching ? "animate-spin motion-reduce:animate-none" : ""}`}
                    aria-hidden="true"
                  />
                  <span className="hidden sm:inline">{t("counter.refreshRoster")}</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  data-testid="counter-unbind-trigger"
                  onClick={() => setUnbindDialogOpen(true)}
                  className="min-h-9 gap-1.5 text-[var(--status-danger-fg)]"
                >
                  <Unlink className="size-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">{t("actions.unbindTablet")}</span>
                </Button>
              </>
            ) : null}
          </div>
        </header>

        {/* Body: Setup state when unbound, Roster + PIN Pad when bound */}
        {!boundTerminal ? (
          <Card className="mx-auto max-w-2xl rounded-[var(--radius-2xl)]">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <MonitorSmartphone
                  className="size-5 text-[var(--accent-interactive)]"
                  aria-hidden="true"
                />
                <span>{t("counter.notBoundTitle")}</span>
              </CardTitle>
              <CardDescription>{t("counter.notBoundDesc")}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap items-center gap-3">
                <Link
                  href="/login/admin?redirect=/admin/cash"
                  data-testid="counter-go-admin-bind"
                  className="erp-type-button-label erp-touch-primary inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[var(--radius-pill)] bg-[var(--accent-primary)] px-5 py-2 text-[var(--accent-primary-ink)] transition-colors motion-reduce:transition-none hover:bg-[var(--accent-primary-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
                >
                  <ShieldCheck className="size-4 shrink-0" aria-hidden="true" />
                  <span>{t("counter.goAdminBindButton")}</span>
                </Link>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowManualBind((prev) => !prev)}
                  className="erp-touch-primary min-h-[44px]"
                >
                  {t("counter.manualBindToggle")}
                </Button>
              </div>

              {showManualBind ? (
                <form
                  onSubmit={handleManualBindSubmit}
                  className="erp-surface-subtle space-y-3 rounded-[var(--radius-lg)] p-4"
                >
                  <h2 className="erp-type-subsection-title">{t("counter.manualBindTitle")}</h2>

                  {manualError ? (
                    <Alert variant="destructive" role="alert">
                      <AlertTitle>{t("counter.staleTerminalErrorTitle")}</AlertTitle>
                      <AlertDescription>{manualError}</AlertDescription>
                    </Alert>
                  ) : null}

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <Label htmlFor="manual-domain-code">{t("auth.domainCodeLabel")}</Label>
                      <Input
                        id="manual-domain-code"
                        value={manualDomainCode}
                        onChange={(e) => setManualDomainCode(e.target.value.toUpperCase())}
                        placeholder={t("auth.domainCodePlaceholder")}
                        className="font-mono"
                        required
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="manual-terminal-name">
                        {t("counter.terminalLabelField")}
                      </Label>
                      <Input
                        id="manual-terminal-name"
                        value={manualTerminalName}
                        onChange={(e) => setManualTerminalName(e.target.value)}
                        placeholder={t("counter.terminalLabelPlaceholder")}
                      />
                    </div>
                    <div className="space-y-1 sm:col-span-2">
                      <Label htmlFor="manual-terminal-id">{t("counter.terminalIdLabel")}</Label>
                      <Input
                        id="manual-terminal-id"
                        value={manualTerminalId}
                        onChange={(e) => setManualTerminalId(e.target.value)}
                        placeholder={t("counter.terminalIdPlaceholder")}
                        className="erp-type-table-cell font-mono"
                        required
                      />
                    </div>
                    <div className="space-y-1 sm:col-span-2">
                      <Label htmlFor="manual-device-token">{t("counter.deviceTokenLabel")}</Label>
                      <Input
                        id="manual-device-token"
                        type="password"
                        value={manualDeviceToken}
                        onChange={(e) => setManualDeviceToken(e.target.value)}
                        placeholder={t("counter.deviceTokenPlaceholder")}
                        className="erp-type-table-cell font-mono"
                        required
                      />
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <Button
                      type="submit"
                      disabled={manualBindMutation.isPending}
                      className="erp-touch-primary min-h-[44px]"
                    >
                      {manualBindMutation.isPending
                        ? t("counter.verifyingTerminal")
                        : t("counter.verifyBindButton")}
                    </Button>
                  </div>
                </form>
              ) : null}
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-4">
            {rosterQuery.isError ? (
              <Alert variant="destructive" role="alert" data-testid="counter-roster-error">
                <AlertTitle>{t("counter.staleTerminalErrorTitle")}</AlertTitle>
                <AlertDescription className="mt-1 flex flex-wrap items-center justify-between gap-2">
                  <span>{rosterQuery.error.message}</span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={isUnbinding}
                    onClick={() => void handleUnbindTerminal()}
                    className="min-h-[max(1.75rem,var(--target-size))]"
                  >
                    {t("counter.clearStaleBinding")}
                  </Button>
                </AlertDescription>
              </Alert>
            ) : null}

            <div className="grid gap-4 lg:grid-cols-12">
              {/* Left Panel: Touch-Friendly Staff Roster */}
              <Card className="lg:col-span-7">
                <CardHeader className="pb-3">
                  <CardTitle className="flex items-center gap-2">
                    <Users className="size-4 text-[var(--accent-interactive)]" aria-hidden="true" />
                    <span>{t("counter.staffRosterTitle")}</span>
                  </CardTitle>
                  <CardDescription>{t("counter.subtitle")}</CardDescription>
                </CardHeader>
                <CardContent>
                  {rosterQuery.isLoading ? (
                    <TableSkeleton rows={4} columns={2} label={t("actions.loading")} />
                  ) : roster.length === 0 ? (
                    <EmptyState title={t("counter.staffRosterEmpty")} />
                  ) : (
                    <div
                      role="listbox"
                      aria-label={t("counter.staffRosterTitle")}
                      className="grid gap-2.5 sm:grid-cols-2"
                    >
                      {roster.map((member) => {
                        const selected = member.membershipId === activeMembershipId;
                        const { initials, isMyanmar } = getUserInitials(member.displayName, null);
                        return (
                          <button
                            key={member.membershipId}
                            type="button"
                            role="option"
                            aria-selected={selected}
                            data-testid={`counter-staff-${member.membershipId}`}
                            onClick={() => {
                              setSelectedMembershipId(member.membershipId);
                              setPin("");
                              setLoginError(null);
                            }}
                            className={`flex min-h-[68px] cursor-pointer items-center gap-3 rounded-[var(--radius-lg)] border px-3.5 py-2.5 text-left transition-colors motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] ${
                              selected
                                ? "border-[var(--accent-primary)] bg-[var(--accent-soft-bg)]"
                                : "border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-muted)]"
                            }`}
                          >
                            <span
                              aria-hidden="true"
                              className={`erp-type-label flex size-10 shrink-0 items-center justify-center rounded-[var(--radius-circle)] ${
                                selected
                                  ? "bg-[var(--accent-primary)] text-[var(--accent-primary-ink)]"
                                  : "bg-[var(--bg-surface-muted)] text-[var(--text-primary)]"
                              } ${isMyanmar ? "font-myanmar" : "font-bold"}`}
                            >
                              {initials}
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="erp-type-body-strong font-myanmar block truncate">
                                {member.displayName}
                              </span>
                            </span>
                            {selected ? (
                              <Check
                                className="size-4 shrink-0 text-[var(--accent-interactive)]"
                                aria-hidden="true"
                              />
                            ) : null}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Right Panel: Personal PIN Pad */}
              <Card className="lg:col-span-5">
                <CardHeader className="pb-3">
                  <CardTitle>{t("counter.pinPadTitle")}</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  {loginError ? (
                    <Alert variant="destructive" role="alert" data-testid="counter-pin-error">
                      <AlertTitle>{t("auth.signInFailedTitle")}</AlertTitle>
                      <AlertDescription>{loginError}</AlertDescription>
                    </Alert>
                  ) : null}

                  <CounterPinPad
                    selectedStaffName={selectedMember?.displayName ?? null}
                    pin={pin}
                    onChangePin={(next) => {
                      setLoginError(null);
                      setPin(next);
                    }}
                    onSubmit={() => void handleUnlock()}
                    isSubmitting={isUnlocking}
                    disabled={rosterQuery.isLoading || rosterQuery.isError}
                    selectedStaffLabel={t("counter.selectedStaffLabel")}
                    selectStaffHint={t("counter.selectStaffHint")}
                    clearLabel={t("counter.clearPin")}
                    backspaceLabel={t("counter.backspacePin")}
                    unlockLabel={t("counter.unlockCounterButton")}
                    unlockingLabel={t("counter.unlockingCounter")}
                    pinPlaceholder={t("counter.pinDigitsPlaceholder")}
                    pinEnteredAriaLabel={t("counter.pinEnteredAriaLabel", {
                      count: pin.length,
                    })}
                  />
                </CardContent>
              </Card>
            </div>
          </div>
        )}
      </div>

      {/* Footer link back to full Admin Password Sign-In */}
      <footer className="erp-type-caption mx-auto mt-6 flex w-full max-w-5xl flex-wrap items-center justify-between gap-2 text-[var(--text-secondary)]">
        <span>
          {t("counter.footerBrand", {
            brandTitle: t("auth.brandTitle"),
            badgeLabel: t("counter.badgeLabel"),
          })}
        </span>
        <Link
          href="/login/admin"
          className="erp-type-navigation-label rounded-[var(--radius-xs)] font-semibold text-[var(--accent-interactive)] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
        >
          {t("counter.ownerPasswordSignIn")}
        </Link>
      </footer>

      <ModalDialog
        open={unbindDialogOpen}
        onClose={() => setUnbindDialogOpen(false)}
        title={t("counter.unbindConfirmTitle")}
        description={t("counter.unbindConfirmDesc")}
        maxWidthClassName="max-w-md"
        testId="counter-unbind-confirm-dialog"
      >
        <div className="flex justify-end gap-2 pt-2">
          <Button
            type="button"
            variant="outline"
            disabled={isUnbinding}
            onClick={() => setUnbindDialogOpen(false)}
          >
            {t("common.cancel")}
          </Button>
          <Button
            type="button"
            variant="destructive"
            data-testid="counter-unbind-confirm-button"
            disabled={isUnbinding}
            onClick={() => void handleUnbindTerminal()}
          >
            {t("actions.unbindTablet")}
          </Button>
        </div>
      </ModalDialog>
    </main>
  );
}
