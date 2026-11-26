"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import {
  ArrowLeftRight,
  Check,
  Columns2,
  LayoutGrid,
  LogOut,
  Menu,
  Monitor,
  Moon,
  PanelLeft,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  SlidersHorizontal,
  Sun,
} from "lucide-react";
import { getUserInitials } from "@/components/erp-shell/user-initials";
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
  const roleLabel = activeMembership?.isOwner ? t.profile.ownerRoleLabel : t.profile.staffRoleLabel;
  const displayName = session.user.fullName.trim() || session.user.email;
  const { initials, isMyanmar } = getUserInitials(session.user.fullName, session.user.email);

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

  const isTiles = preferences.navigationLayout === "TILES";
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
      <header className="erp-mist-bar sticky top-0 z-30 border-b px-3 sm:px-4 print-hidden">
        <div className="flex min-h-12 items-center justify-between gap-2">
          {/* Left cluster: menu trigger / collapse / single TILES nav + tenant identity */}
          <div
            data-testid="header-left-cluster"
            className="flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden sm:gap-2"
          >
            {!isTiles && onOpenMobileDrawer ? (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                data-testid="mobile-nav-trigger"
                onClick={onOpenMobileDrawer}
                aria-label={t.shell.openNavMenu}
                className="shrink-0 lg:hidden"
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
                  preferences.sidebarCollapsed ? t.shell.expandSidebar : t.shell.collapseSidebar
                }
                title={
                  preferences.sidebarCollapsed ? t.shell.expandSidebar : t.shell.collapseSidebar
                }
                className="hidden shrink-0 lg:inline-flex"
              >
                {preferences.sidebarCollapsed ? (
                  <PanelLeftOpen className="size-4" aria-hidden="true" />
                ) : (
                  <PanelLeftClose className="size-4" aria-hidden="true" />
                )}
              </Button>
            ) : null}

            {isTiles ? (
              <nav
                aria-label={t.shell.primaryNavLabel}
                className="flex shrink-0 items-center gap-1.5"
              >
                <Link
                  href="/admin"
                  data-testid="tiles-all-modules-button"
                  aria-current={activeModuleKey === "dashboard" ? "page" : undefined}
                  className={`inline-flex items-center gap-1.5 rounded-[var(--radius-control-web)] border px-2.5 py-1 text-xs font-semibold transition-colors ${
                    activeModuleKey === "dashboard"
                      ? "border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--accent-primary-ink)]"
                      : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]"
                  }`}
                >
                  <LayoutGrid className="size-3.5 shrink-0" aria-hidden="true" />
                  <span>{t.common.allModules}</span>
                </Link>
                {activeModuleKey !== "dashboard" ? (
                  <span className="hidden text-xs font-medium text-[var(--text-secondary)] sm:inline">
                    / {t.nav[activeModuleKey]}
                  </span>
                ) : null}
              </nav>
            ) : null}

            <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden sm:gap-2">
              <span
                className={`min-w-0 truncate text-xs font-semibold text-[var(--text-primary)] sm:max-w-[220px] sm:text-[13px] ${
                  isDrawer && !preferences.sidebarCollapsed ? "lg:hidden" : ""
                }`}
              >
                {tenant.name}
              </span>
              <span
                data-testid="header-domain-code"
                className="erp-surface-subtle hidden rounded-[var(--radius-pill)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--text-secondary)] sm:inline"
              >
                {tenant.domainCode}
              </span>
              <span className="erp-surface-subtle hidden rounded-[var(--radius-pill)] px-2 py-0.5 text-[10px] font-semibold text-[var(--text-secondary)] 2xl:inline">
                {tenant.defaultCurrency}
              </span>
              {posPinActive ? (
                <span
                  data-testid="header-pos-pin-badge"
                  className="rounded-[var(--radius-pill)] border border-[var(--status-info-border)] bg-[var(--status-info-bg)] px-2 py-0.5 text-[10px] font-semibold text-[var(--status-info-fg)]"
                >
                  {t.counter.posPinBadge}
                </span>
              ) : null}
            </div>
          </div>

          {/* Right cluster: Quick Search + Switch Staff + Unified User Profile Avatar Menu */}
          <div
            data-testid="header-right-cluster"
            className="flex shrink-0 items-center gap-1.5 sm:gap-2"
          >
            {posPinActive || boundTerminal ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-testid="header-switch-staff-button"
                disabled={isSigningOut}
                onClick={() => void handleSwitchStaff()}
                className="min-h-7 gap-1.5 px-2.5 text-xs"
              >
                <ArrowLeftRight className="size-3.5 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">{t.counter.switchStaffButton}</span>
              </Button>
            ) : null}
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="command-palette-trigger"
              onClick={onOpenCommandPalette}
              aria-label={t.shell.commandPaletteTitle}
              className="min-h-7 gap-1.5 px-2.5 text-xs leading-snug xl:gap-2"
            >
              <Search className="size-3.5 shrink-0" aria-hidden="true" />
              <span className="hidden xl:inline">{t.shell.commandPaletteButton}</span>
              <kbd className="erp-surface-subtle hidden rounded-[var(--radius-xs)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-secondary)] xl:inline">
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
                aria-label={`${displayName} — ${t.shell.userMenuLabel}`}
                title={`${displayName} (${t.shell.userMenuLabel})`}
                className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-circle)] bg-[var(--accent-primary)] text-[var(--accent-primary-ink)] ring-2 ring-[var(--accent-soft-border)] transition-colors hover:bg-[var(--accent-primary-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
              >
                <span
                  data-testid="header-user-initials"
                  aria-hidden="true"
                  className={
                    isMyanmar
                      ? "font-myanmar text-[10px] leading-none font-semibold"
                      : "text-xs leading-none font-bold tracking-tight"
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
                className="erp-mist-overlay max-h-[calc(100dvh-4.5rem)] w-76 max-w-[calc(100vw-1rem)] space-y-2.5 overflow-y-auto p-3"
              >
                {/* 1. Signed-in User Summary & Profile Link */}
                <Link
                  href="/admin/profile"
                  data-testid="popover-user-profile-link"
                  onClick={hideUserPopover}
                  className="flex items-center gap-2.5 rounded-[var(--radius-control-web)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 transition-colors hover:bg-[var(--bg-surface-muted)]"
                >
                  <span
                    aria-hidden="true"
                    className={`flex size-9 shrink-0 items-center justify-center rounded-[var(--radius-circle)] bg-[var(--accent-primary)] text-[var(--accent-primary-ink)] ${
                      isMyanmar
                        ? "font-myanmar text-[11px] leading-none font-semibold"
                        : "text-xs leading-none font-bold tracking-tight"
                    }`}
                  >
                    {initials}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-semibold text-[var(--text-primary)]">
                      {displayName}
                    </span>
                    <span className="block truncate text-[11px] text-[var(--text-muted)]">
                      {roleLabel} · {session.user.email}
                    </span>
                    <span className="mt-0.5 block truncate text-[11px] font-semibold text-[var(--accent-interactive)]">
                      {t.shell.myProfileLinkLabel}
                    </span>
                  </span>
                </Link>

                {/* 2. Read-only Shop & Domain Code Identity */}
                <div className="flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2.5 text-[11px]">
                  <span className="truncate font-medium text-[var(--text-secondary)]">
                    {tenant.name}
                  </span>
                  <span className="erp-surface-subtle shrink-0 rounded-[var(--radius-pill)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--text-primary)]">
                    {tenant.domainCode}
                  </span>
                </div>

                {/* 3. View & Display Settings */}
                <div className="space-y-2.5 border-t border-[var(--border-subtle)] pt-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                      <SlidersHorizontal
                        className="size-3.5 shrink-0 text-[var(--accent-interactive)]"
                        aria-hidden="true"
                      />
                      <span>{t.shell.viewDisplayButton}</span>
                    </span>
                    <span className="rounded-[var(--radius-pill)] bg-[var(--accent-soft-bg)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-interactive)]">
                      {preferences.locale === "MY" ? "မြန်မာ" : "EN"}
                    </span>
                  </div>

                  <div className="space-y-1">
                    <p className="text-[11px] font-medium text-[var(--text-muted)]">
                      {t.shell.layoutLabel}
                    </p>
                    <div
                      className="grid grid-cols-3 gap-1"
                      role="group"
                      aria-label={t.shell.layoutLabel}
                    >
                      {layoutOptions.map((opt) => {
                        const Icon = opt.icon;
                        const active = preferences.navigationLayout === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            data-testid={`layout-option-${opt.value}`}
                            aria-pressed={active}
                            disabled={isSaving}
                            onClick={() => {
                              void updatePreferences({ navigationLayout: opt.value });
                              hideUserPopover();
                            }}
                            className={`flex flex-col items-center justify-center gap-1 rounded-[var(--radius-md)] border px-2 py-1.5 text-center text-[11px] leading-tight font-medium transition-colors ${
                              active
                                ? "border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--accent-primary-ink)]"
                                : "border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
                            }`}
                          >
                            <Icon className="size-3.5 shrink-0" aria-hidden="true" />
                            <span>{opt.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-1">
                    <p className="text-[11px] font-medium text-[var(--text-muted)]">
                      {t.shell.themeLabel}
                    </p>
                    <div
                      className="grid grid-cols-3 gap-1"
                      role="group"
                      aria-label={t.shell.themeLabel}
                    >
                      {themeOptions.map((opt) => {
                        const Icon = opt.icon;
                        const active = preferences.themeMode === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            data-testid={`theme-option-${opt.value}`}
                            aria-pressed={active}
                            disabled={isSaving}
                            onClick={() => void updatePreferences({ themeMode: opt.value })}
                            className={`flex flex-col items-center justify-center gap-1 rounded-[var(--radius-md)] border px-2 py-1.5 text-center text-[11px] leading-tight font-medium transition-colors ${
                              active
                                ? "border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--accent-primary-ink)]"
                                : "border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
                            }`}
                          >
                            <Icon className="size-3.5 shrink-0" aria-hidden="true" />
                            <span>{opt.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-1">
                    <p className="text-[11px] font-medium text-[var(--text-muted)]">
                      {t.shell.localeLabel}
                    </p>
                    <div
                      className="erp-segmented grid w-full grid-cols-2 gap-1"
                      role="group"
                      aria-label={t.shell.localeLabel}
                    >
                      <button
                        type="button"
                        data-testid="locale-option-EN"
                        aria-pressed={preferences.locale === "EN"}
                        disabled={isSaving}
                        onClick={() => void updatePreferences({ locale: "EN" })}
                        className={`flex items-center justify-center gap-1 rounded-[var(--radius-pill)] border px-2.5 py-1 text-xs font-semibold transition-colors ${
                          preferences.locale === "EN"
                            ? "border-transparent bg-[var(--accent-primary)] text-[var(--accent-primary-ink)]"
                            : "border-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
                        }`}
                      >
                        {preferences.locale === "EN" ? (
                          <Check className="size-3 shrink-0" aria-hidden="true" />
                        ) : null}
                        <span>EN</span>
                      </button>
                      <button
                        type="button"
                        data-testid="locale-option-MY"
                        aria-pressed={preferences.locale === "MY"}
                        disabled={isSaving}
                        onClick={() => void updatePreferences({ locale: "MY" })}
                        className={`font-myanmar flex min-h-7 items-center justify-center gap-1 rounded-[var(--radius-pill)] border px-2.5 py-1 text-xs leading-relaxed font-semibold transition-colors ${
                          preferences.locale === "MY"
                            ? "border-transparent bg-[var(--accent-primary)] text-[var(--accent-primary-ink)]"
                            : "border-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
                        }`}
                      >
                        {preferences.locale === "MY" ? (
                          <Check className="size-3 shrink-0" aria-hidden="true" />
                        ) : null}
                        <span>မြန်မာ</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* 4. Switch Staff (if bound/PIN) & Sign Out Trigger */}
                <div className="space-y-1 border-t border-[var(--border-subtle)] pt-2">
                  {posPinActive || boundTerminal ? (
                    <button
                      type="button"
                      data-testid="popover-switch-staff-button"
                      disabled={isSigningOut}
                      onClick={() => {
                        hideUserPopover();
                        void handleSwitchStaff();
                      }}
                      className="flex min-h-8 w-full cursor-pointer items-center gap-2 rounded-[var(--radius-control-web)] px-2.5 py-1.5 text-start text-xs font-semibold text-[var(--accent-interactive)] transition-colors hover:bg-[var(--accent-soft-bg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
                    >
                      <ArrowLeftRight className="size-3.5 shrink-0" aria-hidden="true" />
                      <span>{t.counter.switchStaffButton}</span>
                    </button>
                  ) : null}
                  <button
                    type="button"
                    data-testid="sign-out-button"
                    onClick={() => {
                      hideUserPopover();
                      setSignOutDialogOpen(true);
                    }}
                    className="flex min-h-8 w-full cursor-pointer items-center gap-2 rounded-[var(--radius-control-web)] px-2.5 py-1.5 text-start text-xs font-semibold text-[var(--status-danger-fg)] transition-colors hover:bg-[var(--status-danger-bg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
                  >
                    <LogOut className="size-3.5 shrink-0" aria-hidden="true" />
                    <span>{t.common.signOut}</span>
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
        title={t.shell.signOutConfirmTitle}
        description={t.shell.signOutConfirmDesc}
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
            {t.common.cancel}
          </Button>
          <Button
            type="button"
            variant="destructive"
            data-testid="sign-out-confirm-button"
            disabled={isSigningOut}
            onClick={() => void handleConfirmSignOut()}
          >
            {isSigningOut ? t.shell.signingOut : t.common.signOut}
          </Button>
        </div>
      </ModalDialog>
    </>
  );
}
