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
import { GlassSurface } from "@/components/liquid-glass";
import { Button } from "@/components/ui/button";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { useI18n } from "@/i18n/i18n-provider";
import type { ModuleKey } from "@/i18n/types";
import {
  getBoundTerminalServerSnapshot,
  isBoundTerminalForTenant,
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
  const hasTenantBoundTerminal = isBoundTerminalForTenant(
    boundTerminal,
    session?.tenant?.domainCode,
  );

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
      <header
        className={`erp-mist-bar sticky top-0 z-30 border-b px-2.5 sm:px-3.5 lg:px-4 print-hidden ${
          isDrawer ? "lg:rounded-t-[var(--radius-md)]" : ""
        }`}
      >
        <div
          className={`flex min-h-10 items-center justify-between gap-2 py-1 ${
            isDrawer ? "lg:min-h-[42px]" : ""
          }`}
        >
          {/* Left cluster: menu trigger / collapse + page title + inline badge slot */}
          <div
            data-testid="header-left-cluster"
            className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-clip sm:gap-2"
          >
            {onOpenMobileDrawer ? (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                data-testid="mobile-nav-trigger"
                onClick={onOpenMobileDrawer}
                aria-label={t("shell.openNavMenu")}
                className="size-7 min-h-[max(var(--control-height-sm),var(--target-size))] min-w-[max(var(--control-height-sm),var(--target-size))] shrink-0 lg:hidden"
              >
                <Menu className="size-3.5 shrink-0" aria-hidden="true" />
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
                className="hidden size-7 min-h-[max(var(--control-height-sm),var(--target-size))] min-w-[max(var(--control-height-sm),var(--target-size))] shrink-0 lg:inline-flex"
              >
                {preferences.sidebarCollapsed ? (
                  <PanelLeftOpen className="size-3.5 shrink-0" aria-hidden="true" />
                ) : (
                  <PanelLeftClose className="size-3.5 shrink-0" aria-hidden="true" />
                )}
              </Button>
            ) : null}

            <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-clip sm:gap-2">
              <h1
                data-testid="header-page-title"
                className="erp-type-workspace-title min-w-0 py-0.5 break-words sm:truncate text-[var(--text-primary)]"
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
              className="hidden min-w-0 items-center gap-1.5 empty:hidden md:flex [&:not(:empty)]:border-e [&:not(:empty)]:border-[var(--border-subtle)] [&:not(:empty)]:pe-2"
            />
            {posPinActive || hasTenantBoundTerminal ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-testid="header-switch-staff-button"
                disabled={isSigningOut}
                onClick={() => void handleSwitchStaff()}
                className="erp-type-navigation-label min-h-[max(var(--control-height-sm),var(--target-size))] min-w-[max(var(--control-height-sm),var(--target-size))] gap-1.5 px-2 py-1 text-[var(--text-primary)] sm:px-2.5"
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
              className="size-7 min-h-[max(var(--control-height-sm),var(--target-size))] min-w-[max(var(--control-height-sm),var(--target-size))] shrink-0 px-0 py-0 wide:size-auto wide:min-h-[max(var(--control-height-sm),var(--target-size))] wide:min-w-[var(--target-size)] wide:gap-1.5 wide:px-2.5 wide:py-0.5"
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
                className="erp-btn-primary inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-circle)] border text-[var(--accent-primary-ink)] transition-[background-color,box-shadow,transform] duration-[var(--motion-fast)] ease-[var(--ease-standard)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
              >
                <span
                  data-testid="header-user-initials"
                  aria-hidden="true"
                  className={
                    isMyanmar
                      ? "erp-type-label font-myanmar font-semibold text-[var(--accent-primary-ink)]"
                      : "erp-type-label font-bold tracking-tight text-[var(--accent-primary-ink)]"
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
                className="erp-mist-overlay erp-lg-host erp-user-popover max-h-[calc(100dvh-4.5rem)] w-[17.5rem] max-w-[calc(100vw-1rem)] space-y-1.5 overflow-y-auto rounded-[var(--radius-card)] p-2"
              >
                <GlassSurface kind="frosted" radius={18} interactive={false} />
                {/* 1. Compact User Identity */}
                <div className="flex items-center gap-2.5 px-2 py-1.5">
                  <span
                    aria-hidden="true"
                    className="erp-btn-primary inline-flex size-8 shrink-0 items-center justify-center rounded-[var(--radius-circle)] border text-[var(--accent-primary-ink)]"
                  >
                    <span
                      className={
                        isMyanmar
                          ? "erp-type-label font-myanmar font-semibold text-[var(--accent-primary-ink)]"
                          : "erp-type-label font-bold tracking-tight text-[var(--accent-primary-ink)]"
                      }
                    >
                      {initials}
                    </span>
                  </span>
                  <div className="min-w-0">
                    <p className="erp-type-body-strong truncate text-[var(--text-primary)]">
                      {displayName}
                    </p>
                    <p className="erp-type-caption truncate text-[var(--text-muted)]">
                      {roleLabel} · {session.user.email}
                    </p>
                  </div>
                </div>

                {/* 2. Profile Link (hidden during shared-counter POS_PIN sessions) */}
                {!posPinActive ? (
                  <div className="erp-popover-divider border-t pt-1.5">
                    <Link
                      href="/admin/profile"
                      data-testid="popover-user-profile-link"
                      data-erp-control
                      onClick={hideUserPopover}
                      className="erp-popover-row erp-type-navigation-label group flex min-h-[max(var(--control-height-sm),var(--target-size))] items-center justify-between gap-2 px-2.5 py-1.5 text-[var(--text-secondary)]"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <User
                          className="size-3.5 shrink-0 text-[var(--text-muted)] transition-colors duration-[var(--motion-fast)] group-hover:text-[var(--text-primary)]"
                          aria-hidden="true"
                        />
                        <span className="truncate">{t("nav.profile")}</span>
                      </span>
                      <ChevronRight
                        className="size-3.5 shrink-0 text-[var(--text-muted)] transition-transform duration-[var(--motion-fast)] group-hover:translate-x-0.5 group-hover:text-[var(--text-primary)]"
                        aria-hidden="true"
                      />
                    </Link>
                  </div>
                ) : null}

                {/* 3. Sculpted Tier 1 Display Controls */}
                <div className="erp-popover-divider space-y-2 border-t px-2 py-2">
                  <div className="space-y-1.5">
                    <p className="erp-type-label font-medium text-[var(--text-muted)]">
                      {t("shell.layoutLabel")}
                    </p>
                    <div
                      className="erp-popover-segmented grid grid-cols-2 gap-0.5"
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
                            className="erp-popover-seg-btn erp-type-label inline-flex min-w-0 cursor-pointer items-center justify-center gap-1.5 px-2 py-1 font-medium"
                          >
                            <Icon
                              className={`size-3.5 shrink-0 ${active ? "text-[var(--accent-interactive)]" : ""}`}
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
                      className="erp-popover-segmented inline-flex items-center gap-0.5"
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
                            className={`erp-popover-seg-btn inline-flex size-7 cursor-pointer items-center justify-center ${
                              active ? "text-[var(--accent-interactive)]" : ""
                            }`}
                          >
                            <Icon
                              className={`size-3.5 shrink-0 ${active ? "text-[var(--accent-interactive)]" : ""}`}
                              aria-hidden="true"
                            />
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
                      className="erp-popover-segmented inline-flex items-center gap-0.5"
                      role="group"
                      aria-label={t("shell.localeLabel")}
                    >
                      <button
                        type="button"
                        lang="en"
                        data-testid="locale-option-EN"
                        aria-pressed={preferences.locale === "EN"}
                        disabled={isSaving}
                        onClick={() => void updatePreferences({ locale: "EN" })}
                        className="erp-popover-seg-btn erp-type-label inline-flex cursor-pointer items-center justify-center px-3 py-0.5 font-medium"
                      >
                        EN
                      </button>
                      <button
                        type="button"
                        data-testid="locale-option-MY"
                        aria-pressed={preferences.locale === "MY"}
                        disabled={isSaving}
                        onClick={() => void updatePreferences({ locale: "MY" })}
                        className="erp-popover-seg-btn erp-type-label font-myanmar inline-flex cursor-pointer items-center justify-center px-3 py-0.5 font-medium"
                      >
                        မြန်မာ
                      </button>
                    </div>
                  </div>
                </div>

                {/* 4. Switch Staff (if bound/PIN) & Sign Out */}
                <div className="erp-popover-divider space-y-0.5 border-t pt-1.5">
                  {posPinActive || hasTenantBoundTerminal ? (
                    <button
                      type="button"
                      data-testid="popover-switch-staff-button"
                      disabled={isSigningOut}
                      onClick={() => {
                        hideUserPopover();
                        void handleSwitchStaff();
                      }}
                      className="erp-popover-row erp-type-navigation-label flex min-h-[max(var(--control-height-sm),var(--target-size))] w-full cursor-pointer items-center gap-2 px-2.5 py-1.5 text-start text-[var(--accent-interactive)] hover:bg-[var(--accent-soft-bg)] hover:text-[var(--accent-interactive)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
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
                    className="erp-popover-row-danger erp-type-navigation-label flex min-h-[max(var(--control-height-sm),var(--target-size))] w-full cursor-pointer items-center gap-2 px-2.5 py-1.5 text-start focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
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
