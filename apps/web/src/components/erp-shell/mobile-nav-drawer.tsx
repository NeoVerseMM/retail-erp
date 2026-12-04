"use client";

import { motion } from "@retail-erp/design-tokens";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { UserCircle, X } from "lucide-react";
import type { ErpDomainGroup } from "@/components/erp-shell/erp-navigation";
import { ShopBrandMark } from "@/components/erp-shell/shop-brand-mark";
import type { ModuleKey } from "@/i18n/types";
import { useI18n } from "@/i18n/i18n-provider";

interface MobileNavDrawerProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly domainGroups: readonly ErpDomainGroup[];
  readonly activeModuleKey: ModuleKey;
  readonly tenantName: string;
  readonly tenantLogoUrl?: string | null;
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
  tenantLogoUrl,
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
    const reducedMotion =
      document.documentElement.dataset.reducedMotion === "true" ||
      Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
    if (scroller && !reducedMotion) {
      scroller.scrollTo({ left: scroller.scrollWidth, behavior: "smooth" });
      window.setTimeout(() => {
        if (dialog.open) {
          dialog.close("dismiss");
        }
      }, motion.moderateMs);
      return;
    }
    dialog.close("dismiss");
  }

  return (
    <dialog
      ref={dialogRef}
      aria-label={t("shell.primaryNavLabel")}
      onClose={handleDialogClose}
      className="nav-drawer-dialog lg:hidden"
      data-testid="mobile-nav-drawer"
    >
      <div ref={scrollerRef} className="nav-drawer-scroller">
        <div ref={panelRef} className="nav-drawer-panel erp-mist-overlay flex flex-col">
          <div className="flex items-start justify-between gap-2.5 border-b border-[var(--border-subtle)] px-3.5 py-2.5">
            <div className="flex min-w-0 items-center gap-2.5">
              <ShopBrandMark name={tenantName} logoUrl={tenantLogoUrl} size="md" />
              <div className="min-w-0">
                <p className="erp-type-subsection-title truncate text-[var(--text-primary)]">
                  {tenantName}
                </p>
                {roleName ? (
                  <p className="erp-type-caption truncate text-[var(--text-muted)]">{roleName}</p>
                ) : null}
              </div>
            </div>
            <button
              type="button"
              onClick={dismissDrawer}
              aria-label={t("shell.closeNavMenu")}
              className="inline-flex size-8 shrink-0 items-center justify-center rounded-[var(--radius-circle)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>

          {open ? (
            <>
              <nav
                aria-label={t("shell.primaryNavLabel")}
                className="flex-1 space-y-3.5 px-2.5 py-3"
              >
                {domainGroups.map((group) => (
                  <div key={group.domain} className="space-y-0.5">
                    <p className="erp-type-label px-2 pb-0.5 font-medium text-[var(--text-muted)]">
                      {t(`domains.${group.domain}`)}
                    </p>
                    <ul className="space-y-0.5">
                      {group.modules.map((mod) => {
                        const Icon = mod.icon;
                        const active = mod.key === activeModuleKey;
                        return (
                          <li key={mod.key}>
                            <Link
                              href={mod.href}
                              data-erp-control="true"
                              aria-current={active ? "page" : undefined}
                              onClick={() => dialogRef.current?.close("navigate")}
                              className={`erp-type-body relative flex min-h-10 items-center gap-2.5 rounded-[var(--radius-control-web)] px-2.5 py-2 transition-colors duration-[var(--motion-fast)] ease-[var(--ease-standard)] motion-reduce:transition-none ${
                                active
                                  ? "bg-[var(--bg-surface-muted)] font-semibold text-[var(--text-primary)]"
                                  : "font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
                              }`}
                            >
                              <Icon
                                className={`size-4 shrink-0 ${active ? "text-[var(--accent-interactive)]" : ""}`}
                                aria-hidden="true"
                              />
                              <span className="line-clamp-2">{t(`nav.${mod.key}`)}</span>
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
                  className="flex min-h-[44px] items-center gap-2.5 rounded-[var(--radius-control-web)] px-2.5 py-1.5 text-left transition-colors duration-[var(--motion-fast)] ease-[var(--ease-standard)] motion-reduce:transition-none hover:bg-[var(--bg-surface-muted)]"
                >
                  <UserCircle
                    className="size-5 shrink-0 text-[var(--accent-interactive)]"
                    aria-hidden="true"
                  />
                  <span className="min-w-0">
                    <span className="erp-type-navigation-label block truncate font-semibold text-[var(--text-primary)]">
                      {userName || roleName || t("nav.profile")}
                    </span>
                    {userEmail ? (
                      <span className="erp-type-caption block truncate text-[var(--text-muted)]">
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
          aria-label={t("shell.closeNavMenu")}
          className="nav-drawer-dismiss-pane"
        />
      </div>
    </dialog>
  );
}
