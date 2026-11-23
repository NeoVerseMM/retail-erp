"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { UserCircle, X } from "lucide-react";
import type { ErpDomainGroup } from "@/components/erp-shell/erp-navigation";
import type { ModuleKey } from "@/i18n/types";
import { useI18n } from "@/i18n/i18n-provider";

interface MobileNavDrawerProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly domainGroups: readonly ErpDomainGroup[];
  readonly activeModuleKey: ModuleKey;
  readonly tenantName: string;
  readonly roleName?: string | null;
  readonly userName?: string | null;
  readonly userEmail?: string | null;
}

export function MobileNavDrawer({
  open,
  onClose,
  domainGroups,
  activeModuleKey,
  tenantName,
  roleName,
  userName,
  userEmail,
}: MobileNavDrawerProps) {
  const { t } = useI18n();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }

    if (open && !dialog.open) {
      dialog.showModal();
      const scroller = scrollerRef.current;
      if (scroller) {
        scroller.scrollLeft = 0;
      }
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  // Dismiss when swipe-scrolling column 1 offscreen on touch viewports.
  useEffect(() => {
    const scroller = scrollerRef.current;
    const panel = panelRef.current;
    const dialog = dialogRef.current;
    if (!open || !scroller || !panel || !dialog) {
      return;
    }

    let armed = false;
    const armTimer = window.setTimeout(() => {
      armed = true;
    }, 150);

    const observer = new IntersectionObserver(
      (entries) => {
        if (!armed) {
          return;
        }
        const entry = entries[0];
        if (entry && !entry.isIntersecting && dialog.open) {
          dialog.close("swipe-dismiss");
        }
      },
      {
        root: scroller,
        threshold: 0.05,
      },
    );

    observer.observe(panel);
    return () => {
      window.clearTimeout(armTimer);
      observer.disconnect();
    };
  }, [open]);

  // Auto-close if viewport crosses desktop lg breakpoint (`>= 1024px`).
  useEffect(() => {
    if (!open || typeof window.matchMedia !== "function") {
      return;
    }
    const mediaQuery = window.matchMedia("(min-width: 1024px)");
    const handleViewportChange = (event: MediaQueryListEvent) => {
      if (event.matches && dialogRef.current?.open) {
        dialogRef.current.close("viewport-upgrade");
      }
    };
    mediaQuery.addEventListener("change", handleViewportChange);
    return () => {
      mediaQuery.removeEventListener("change", handleViewportChange);
    };
  }, [open]);

  function handleDialogClose(): void {
    const dialog = dialogRef.current;
    if (dialog) {
      dialog.returnValue = "";
    }
    if (open) {
      onClose();
    }
  }

  function dismissDrawer(): void {
    const scroller = scrollerRef.current;
    const dialog = dialogRef.current;
    if (!dialog?.open) {
      return;
    }
    if (
      scroller &&
      window.matchMedia &&
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      scroller.scrollTo({ left: scroller.scrollWidth, behavior: "smooth" });
      window.setTimeout(() => {
        if (dialog.open) {
          dialog.close("dismiss");
        }
      }, 220);
      return;
    }
    dialog.close("dismiss");
  }

  return (
    <dialog
      ref={dialogRef}
      aria-label={t.shell.primaryNavLabel}
      onClose={handleDialogClose}
      className="nav-drawer-dialog lg:hidden"
      data-testid="mobile-nav-drawer"
    >
      <div ref={scrollerRef} className="nav-drawer-scroller">
        <div ref={panelRef} className="nav-drawer-panel flex flex-col">
          <div className="flex items-start justify-between gap-2.5 border-b border-[var(--border-subtle)] px-3.5 py-2.5">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                {tenantName}
              </p>
              {roleName ? (
                <p className="truncate text-xs text-slate-500 dark:text-slate-400">{roleName}</p>
              ) : null}
            </div>
            <button
              type="button"
              onClick={dismissDrawer}
              aria-label={t.shell.closeNavMenu}
              className="inline-flex size-8 shrink-0 items-center justify-center rounded-md border border-[var(--border-subtle)] text-slate-700 hover:bg-blue-500/10 dark:text-slate-200 dark:hover:bg-blue-400/15"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>

          {open ? (
            <>
              <nav aria-label={t.shell.primaryNavLabel} className="flex-1 space-y-3.5 px-2.5 py-3">
                {domainGroups.map((group) => (
                  <div key={group.domain} className="space-y-0.5">
                    <p className="px-2 pb-0.5 text-[10px] font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
                      {t.domains[group.domain]}
                    </p>
                    <ul className="space-y-0.5">
                      {group.modules.map((mod) => {
                        const Icon = mod.icon;
                        const active = mod.key === activeModuleKey;
                        return (
                          <li key={mod.key}>
                            <Link
                              href={mod.href}
                              aria-current={active ? "page" : undefined}
                              onClick={() => dialogRef.current?.close("navigate")}
                              className={`relative flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-[13px] transition-colors ${
                                active
                                  ? "bg-blue-600/12 font-semibold text-blue-800 ring-1 ring-blue-600/25 dark:bg-blue-500/18 dark:text-blue-200 dark:ring-blue-400/30"
                                  : "font-medium text-slate-700 hover:bg-blue-500/8 hover:text-slate-900 dark:text-slate-200 dark:hover:bg-blue-400/12 dark:hover:text-white"
                              }`}
                            >
                              {active ? (
                                <span
                                  aria-hidden="true"
                                  className="absolute inset-y-1.5 start-0.5 w-[3px] rounded-full bg-blue-600 dark:bg-blue-400"
                                />
                              ) : null}
                              <Icon
                                className={`size-4 shrink-0 ${active ? "text-blue-600 dark:text-blue-400" : ""}`}
                                aria-hidden="true"
                              />
                              <span className="truncate">{t.nav[mod.key]}</span>
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
              </nav>

              <div className="border-t border-[var(--border-subtle)] p-2.5">
                <Link
                  href="/admin/profile"
                  data-testid="mobile-user-profile-link"
                  onClick={() => dialogRef.current?.close("navigate")}
                  className="flex min-h-[44px] items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left transition-colors hover:bg-blue-500/10 dark:hover:bg-blue-400/15"
                >
                  <UserCircle
                    className="size-5 shrink-0 text-blue-600 dark:text-blue-400"
                    aria-hidden="true"
                  />
                  <span className="min-w-0">
                    <span className="block truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {userName || roleName || t.nav.profile}
                    </span>
                    {userEmail ? (
                      <span className="block truncate text-[11px] text-slate-500 dark:text-slate-400">
                        {userEmail}
                      </span>
                    ) : null}
                  </span>
                </Link>
              </div>
            </>
          ) : null}
        </div>

        <button
          type="button"
          onClick={dismissDrawer}
          aria-label={t.shell.closeNavMenu}
          className="nav-drawer-dismiss-pane"
        />
      </div>
    </dialog>
  );
}
