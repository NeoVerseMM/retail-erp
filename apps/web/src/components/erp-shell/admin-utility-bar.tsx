"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import {
  ArrowLeftRight,
  ChevronRight,
  Columns2,
  LogOut,
  Menu,
  Monitor,
  Moon,
  PanelLeft,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Sun,
  User,
} from "lucide-react";
import { getUserInitials } from "@/components/erp-shell/user-initials";
import { usePageHeaderSlot } from "@/components/erp-shell/page-header-context";
import { StatusBadge } from "@/components/erp-ui";
import { Button } from "@/components/ui/button";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { useI18n } from "@/i18n/i18n-provider";
import type { ModuleKey } from "@/i18n/types";
import {
  getBoundTerminalServerSnapshot,
  readBoundTerminal,
  subscribeBoundTerminal,
} from "@/lib/pos-terminal-storage";
import { useAuth } from "@/providers/auth-provider";
import { isPosPinSession } from "@/providers/auth-session-helpers";
import { usePreferences } from "@/providers/preferences-provider";
import type { NavigationLayout, ThemePreference } from "@/providers/preferences-helpers";

interface AdminUtilityBarProps {
  readonly activeModuleKey: ModuleKey;
  readonly onOpenCommandPalette: () => void;
  readonly onOpenMobileDrawer?: () => void;
}

type AnchorButtonStyle = CSSProperties & { anchorName?: string };
type AnchorPopoverStyle = CSSProperties & { positionAnchor?: string };

export function AdminUtilityBar({
  activeModuleKey,
  onOpenCommandPalette,
  onOpenMobileDrawer,
}: AdminUtilityBarProps) {
  const router = useRouter();
  const { session, logout } = useAuth();
  const { preferences, updatePreferences, isSaving } = usePreferences();
  const { t } = useI18n();
  const headerSlot = usePageHeaderSlot();

  const boundTerminal = useSyncExternalStore(
    subscribeBoundTerminal,
    readBoundTerminal,
    getBoundTerminalServerSnapshot,
  );
  const posPinActive = isPosPinSession(session);

  const userPopoverId = useId();
  const userTriggerRef = useRef<HTMLButtonElement>(null);
  const userPopoverRef = useRef<HTMLDivElement>(null);

  const [signOutDialogOpen, setSignOutDialogOpen] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);

  async function handleSwitchStaff(): Promise<void> {
    if (isSigningOut) {
      return;
    }
    setIsSigningOut(true);
    try {
      await logout();
      router.replace("/counter");
    } finally {
      setIsSigningOut(false);
    }
  }

  if (!session?.tenant) {
    return null;
  }

  const tenant = session.tenant;
  const activeMembership = session.memberships.find(
    (membership) => membership.tenantId === tenant.id,
  );
  const roleLabel = activeMembership?.isOwner
    ? t("profile.ownerRoleLabel")
    : t("profile.staffRoleLabel");
  const displayName = session.user.fullName.trim() || session.user.email;
  const { initials, isMyanmar } = getUserInitials(session.user.fullName, session.user.email);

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

  const isDrawer = preferences.navigationLayout === "DRAWER";
  const userAnchorName = "--erp-user-menu-trigger";
  const triggerStyle: AnchorButtonStyle = { anchorName: userAnchorName };
  const popoverStyle: AnchorPopoverStyle = { positionAnchor: userAnchorName };

  function hideUserPopover(): void {
    try {
      userPopoverRef.current?.hidePopover?.();
    } catch {
      // Ignore if already closed or unsupported.
    }
  }

  function syncUserPopoverFallback(): void {
    const trigger = userTriggerRef.current;
    const popover = userPopoverRef.current;
    if (!trigger || !popover) {
      return;
    }
    if (
      typeof CSS !== "undefined" &&
      typeof CSS.supports === "function" &&
      CSS.supports("position-area", "block-end")
    ) {
      popover.style.top = "";
      popover.style.left = "";
      popover.style.right = "";
      popover.style.position = "";
      popover.style.margin = "";
      return;
    }
    const rect = trigger.getBoundingClientRect();
    popover.style.position = "fixed";
    popover.style.margin = "0";
    popover.style.top = `${Math.round(rect.bottom + 6)}px`;
    popover.style.right = `${Math.max(8, Math.round(window.innerWidth - rect.right))}px`;
    popover.style.left = "auto";
  }

  async function handleConfirmSignOut(): Promise<void> {
    if (isSigningOut) {
      return;
    }
    setIsSigningOut(true);
    try {
      await logout();
    } finally {
      setIsSigningOut(false);
      setSignOutDialogOpen(false);
    }
  }

  return (
    <>
      <header className="erp-mist-bar sticky top-0 z-30 border-b px-2.5 sm:px-3.5 lg:px-4 print-hidden">
        <div className="flex min-h-10 items-center justify-between gap-2 py-1">
          {/* Left cluster: menu trigger / collapse + page title + inline badge slot */}
          <div
            data-testid="header-left-cluster"
            className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-hidden sm:gap-2"
          >
            {onOpenMobileDrawer ? (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                data-testid="mobile-nav-trigger"
                onClick={onOpenMobileDrawer}
                aria-label={t("shell.openNavMenu")}
                className="size-7 shrink-0 lg:hidden"
              >
                <Menu className="size-4" aria-hidden="true" />
              </Button>
            ) : null}

            {isDrawer ? (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                data-testid="sidebar-collapse-toggle"
                onClick={() =>
                  void updatePreferences({ sidebarCollapsed: !preferences.sidebarCollapsed })
                }
                aria-label={
                  preferences.sidebarCollapsed
                    ? t("shell.expandSidebar")
                    : t("shell.collapseSidebar")
                }
                title={
                  preferences.sidebarCollapsed
                    ? t("shell.expandSidebar")
                    : t("shell.collapseSidebar")
                }
                className="hidden size-7 shrink-0 lg:inline-flex"
              >
                {preferences.sidebarCollapsed ? (
                  <PanelLeftOpen className="size-4" aria-hidden="true" />
                ) : (
                  <PanelLeftClose className="size-4" aria-hidden="true" />
                )}
              </Button>
            ) : null}

            <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-hidden sm:gap-2">
              <h1
                data-testid="header-page-title"
                className="erp-type-section-title min-w-0 py-1 break-words sm:truncate text-[var(--text-primary)]"
              >
                {t(`pages.${activeModuleKey}.title`)}
              </h1>
              {posPinActive ? (
                <StatusBadge
                  status="POS_PIN"
                  data-testid="header-pos-pin-badge"
                  className="shrink-0"
                />
              ) : null}
              <div
                ref={headerSlot?.setBadgeHost}
                data-testid="header-badge-slot"
                className="hidden shrink-0 items-center gap-1.5 empty:hidden xl:inline-flex"
              />
            </div>
          </div>

          {/* Right cluster: Portaled Page Actions + Quick Search + Switch Staff + Unified User Profile Avatar Menu */}
          <div
            data-testid="header-right-cluster"
            className="flex shrink-0 items-center gap-1.5 sm:gap-2"
          >
            <div
              ref={headerSlot?.setActionsHost}
              data-testid="header-actions-slot"
              className="flex min-w-0 items-center gap-1.5 empty:hidden [&:not(:empty)]:border-e [&:not(:empty)]:border-[var(--border-subtle)] [&:not(:empty)]:pe-2"
            />
            {posPinActive || boundTerminal ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-testid="header-switch-staff-button"
                disabled={isSigningOut}
                onClick={() => void handleSwitchStaff()}
                className="erp-type-navigation-label min-h-[max(1.75rem,var(--target-size))] gap-1.5 px-2.5 text-[var(--text-primary)]"
              >
                <ArrowLeftRight className="size-3.5 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">{t("counter.switchStaffButton")}</span>
              </Button>
            ) : null}
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="command-palette-trigger"
              onClick={onOpenCommandPalette}
              aria-label={t("shell.commandPaletteTitle")}
              title={t("shell.commandPaletteTitle")}
              className="size-7 min-h-[max(1.75rem,var(--target-size))] min-w-[max(1.75rem,var(--target-size))] shrink-0 px-0 wide:size-auto wide:min-h-[max(1.75rem,var(--target-size))] wide:min-w-[var(--target-size)] wide:gap-1.5 wide:px-2.5"
            >
              <Search className="size-3.5 shrink-0" aria-hidden="true" />
              <span className="erp-type-navigation-label hidden text-[var(--text-primary)] wide:inline">
                {t("shell.commandPaletteButton").replace(/\s*\(⌘K\)\s*$/, "")}
              </span>
              <kbd className="erp-surface-subtle erp-type-caption hidden rounded-[var(--radius-xs)] px-1.5 py-0.5 font-mono text-[var(--text-secondary)] wide:inline">
                ⌘K
              </kbd>
            </Button>

            <div>
              <button
                ref={userTriggerRef}
                type="button"
                popoverTarget={userPopoverId}
                style={triggerStyle}
                onClick={syncUserPopoverFallback}
                data-testid="header-user-menu-trigger"
                aria-label={`${displayName} — ${t("shell.userMenuLabel")}`}
                title={`${displayName} (${t("shell.userMenuLabel")})`}
                className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-circle)] bg-[var(--accent-primary)] text-[var(--accent-primary-ink)] transition-colors duration-[var(--motion-fast)] ease-[var(--ease-standard)] motion-reduce:transition-none hover:bg-[var(--accent-primary-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] sm:size-7.5"
              >
                <span
                  data-testid="header-user-initials"
                  aria-hidden="true"
                  className={
                    isMyanmar
                      ? "erp-type-label font-myanmar leading-none font-semibold text-[var(--accent-primary-ink)]"
                      : "erp-type-label leading-none font-bold tracking-tight text-[var(--accent-primary-ink)]"
                  }
                >
                  {initials}
                </span>
              </button>

              <div
                ref={userPopoverRef}
                id={userPopoverId}
                popover="auto"
                data-erp-popover="true"
                data-erp-popover-align="end"
                style={popoverStyle}
                data-testid="header-user-menu-popover"
                className="erp-mist-overlay max-h-[calc(100dvh-4.5rem)] w-64 max-w-[calc(100vw-1rem)] space-y-1 overflow-y-auto rounded-[var(--radius-md)] p-1.5"
              >
                {/* 1. Compact User Identity */}
                <div className="px-2 py-1">
                  <p className="erp-type-navigation-label truncate font-semibold text-[var(--text-primary)]">
                    {displayName}
                  </p>
                  <p className="erp-type-caption truncate text-[var(--text-muted)]">
                    {roleLabel} · {session.user.email}
                  </p>
                </div>

                {/* 2. Profile Link */}
                <div className="border-t border-[var(--border-subtle)] pt-1">
                  <Link
                    href="/admin/profile"
                    data-testid="popover-user-profile-link"
                    data-erp-control
                    onClick={hideUserPopover}
                    className="erp-type-navigation-label flex min-h-[max(1.75rem,var(--target-size))] items-center justify-between gap-2 rounded-[var(--radius-control-web)] px-2 py-1 text-[var(--text-secondary)] transition-colors duration-[var(--motion-fast)] ease-[var(--ease-standard)] motion-reduce:transition-none hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <User
                        className="size-3.5 shrink-0 text-[var(--text-muted)]"
                        aria-hidden="true"
                      />
                      <span className="truncate">{t("nav.profile")}</span>
                    </span>
                    <ChevronRight
                      className="size-3.5 shrink-0 text-[var(--text-muted)]"
                      aria-hidden="true"
                    />
                  </Link>
                </div>

                {/* 3. Minimal Display Controls */}
                <div className="space-y-1.5 border-t border-[var(--border-subtle)] px-2 py-1.5">
                  <div className="space-y-1">
                    <p className="erp-type-label font-medium text-[var(--text-muted)]">
                      {t("shell.layoutLabel")}
                    </p>
                    <div
                      className="grid grid-cols-2 gap-0.5 rounded-[var(--radius-control-web)] bg-[var(--bg-surface-muted)] p-0.5"
                      role="group"
                      aria-label={t("shell.layoutLabel")}
                    >
                      {layoutOptions.map((opt) => {
                        const Icon = opt.icon;
                        const active = preferences.navigationLayout === opt.value;
                        const compactLabel = opt.label.replace(/\s*\([^)]*\)/g, "").trim();
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            data-testid={`layout-option-${opt.value}`}
                            aria-pressed={active}
                            title={opt.label}
                            disabled={isSaving}
                            onClick={() => {
                              void updatePreferences({ navigationLayout: opt.value });
                              hideUserPopover();
                            }}
                            className={`erp-type-label inline-flex min-w-0 cursor-pointer items-center justify-center gap-1 rounded-[calc(var(--radius-control-web)-2px)] px-1.5 py-1 transition-colors duration-[var(--motion-fast)] ease-[var(--ease-standard)] motion-reduce:transition-none ${
                              active
                                ? "bg-[var(--bg-surface)] font-semibold text-[var(--text-primary)] shadow-2xs ring-1 ring-[var(--border-subtle)]"
                                : "font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                            }`}
                          >
                            <Icon
                              className={`size-3 shrink-0 ${active ? "text-[var(--accent-interactive)]" : ""}`}
                              aria-hidden="true"
                            />
                            <span className="truncate">{compactLabel || opt.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="erp-type-label font-medium text-[var(--text-muted)]">
                      {t("shell.themeLabel")}
                    </span>
                    <div
                      className="inline-flex items-center gap-0.5 rounded-[var(--radius-control-web)] bg-[var(--bg-surface-muted)] p-0.5"
                      role="group"
                      aria-label={t("shell.themeLabel")}
                    >
                      {themeOptions.map((opt) => {
                        const Icon = opt.icon;
                        const active = preferences.themeMode === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            data-testid={`theme-option-${opt.value}`}
                            aria-label={opt.label}
                            aria-pressed={active}
                            title={opt.label}
                            disabled={isSaving}
                            onClick={() => void updatePreferences({ themeMode: opt.value })}
                            className={`inline-flex size-6.5 cursor-pointer items-center justify-center rounded-[calc(var(--radius-control-web)-2px)] transition-colors duration-[var(--motion-fast)] ease-[var(--ease-standard)] motion-reduce:transition-none ${
                              active
                                ? "bg-[var(--bg-surface)] text-[var(--accent-interactive)] shadow-2xs ring-1 ring-[var(--border-subtle)]"
                                : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                            }`}
                          >
                            <Icon className="size-3.5 shrink-0" aria-hidden="true" />
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="erp-type-label font-medium text-[var(--text-muted)]">
                      {t("shell.localeLabel")}
                    </span>
                    <div
                      className="inline-flex items-center gap-0.5 rounded-[var(--radius-control-web)] bg-[var(--bg-surface-muted)] p-0.5"
                      role="group"
                      aria-label={t("shell.localeLabel")}
                    >
                      <button
                        type="button"
                        data-testid="locale-option-EN"
                        aria-pressed={preferences.locale === "EN"}
                        disabled={isSaving}
                        onClick={() => void updatePreferences({ locale: "EN" })}
                        className={`erp-type-label inline-flex cursor-pointer items-center justify-center rounded-[calc(var(--radius-control-web)-2px)] px-2.5 py-0.5 transition-colors duration-[var(--motion-fast)] ease-[var(--ease-standard)] motion-reduce:transition-none ${
                          preferences.locale === "EN"
                            ? "bg-[var(--bg-surface)] font-semibold text-[var(--text-primary)] shadow-2xs ring-1 ring-[var(--border-subtle)]"
                            : "font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                        }`}
                      >
                        EN
                      </button>
                      <button
                        type="button"
                        data-testid="locale-option-MY"
                        aria-pressed={preferences.locale === "MY"}
                        disabled={isSaving}
                        onClick={() => void updatePreferences({ locale: "MY" })}
                        className={`erp-type-label font-myanmar inline-flex cursor-pointer items-center justify-center rounded-[calc(var(--radius-control-web)-2px)] px-2.5 py-0.5 transition-colors duration-[var(--motion-fast)] ease-[var(--ease-standard)] motion-reduce:transition-none ${
                          preferences.locale === "MY"
                            ? "bg-[var(--bg-surface)] font-semibold text-[var(--text-primary)] shadow-2xs ring-1 ring-[var(--border-subtle)]"
                            : "font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                        }`}
                      >
                        မြန်မာ
                      </button>
                    </div>
                  </div>
                </div>

                {/* 4. Switch Staff (if bound/PIN) & Sign Out */}
                <div className="space-y-0.5 border-t border-[var(--border-subtle)] pt-1">
                  {posPinActive || boundTerminal ? (
                    <button
                      type="button"
                      data-testid="popover-switch-staff-button"
                      disabled={isSigningOut}
                      onClick={() => {
                        hideUserPopover();
                        void handleSwitchStaff();
                      }}
                      className="erp-type-navigation-label flex min-h-[max(1.75rem,var(--target-size))] w-full cursor-pointer items-center gap-2 rounded-[var(--radius-control-web)] px-2 py-1 text-start text-[var(--accent-interactive)] transition-colors duration-[var(--motion-fast)] ease-[var(--ease-standard)] motion-reduce:transition-none hover:bg-[var(--accent-soft-bg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
                    >
                      <ArrowLeftRight className="size-3.5 shrink-0" aria-hidden="true" />
                      <span>{t("counter.switchStaffButton")}</span>
                    </button>
                  ) : null}
                  <button
                    type="button"
                    data-testid="sign-out-button"
                    onClick={() => {
                      hideUserPopover();
                      setSignOutDialogOpen(true);
                    }}
                    className="erp-type-navigation-label flex min-h-[max(1.75rem,var(--target-size))] w-full cursor-pointer items-center gap-2 rounded-[var(--radius-control-web)] px-2 py-1 text-start text-[var(--status-danger-fg)] transition-colors duration-[var(--motion-fast)] ease-[var(--ease-standard)] motion-reduce:transition-none hover:bg-[var(--status-danger-bg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
                  >
                    <LogOut className="size-3.5 shrink-0" aria-hidden="true" />
                    <span>{t("common.signOut")}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </header>

      <ModalDialog
        open={signOutDialogOpen}
        onClose={() => {
          if (!isSigningOut) {
            setSignOutDialogOpen(false);
          }
        }}
        closeOnBackdropClick={!isSigningOut}
        maxWidthClassName="max-w-md"
        testId="sign-out-confirm-dialog"
        title={t("shell.signOutConfirmTitle")}
        description={t("shell.signOutConfirmDesc")}
      >
        <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
          <Button
            ref={(node) => {
              node?.setAttribute("autofocus", "");
            }}
            type="button"
            variant="outline"
            autoFocus
            data-testid="sign-out-cancel-button"
            disabled={isSigningOut}
            onClick={() => setSignOutDialogOpen(false)}
          >
            {t("common.cancel")}
          </Button>
          <Button
            type="button"
            variant="destructive"
            data-testid="sign-out-confirm-button"
            disabled={isSigningOut}
            onClick={() => void handleConfirmSignOut()}
          >
            {isSigningOut ? t("shell.signingOut") : t("common.signOut")}
          </Button>
        </div>
      </ModalDialog>
    </>
  );
}
