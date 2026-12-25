"use client";

import Link from "next/link";
import { useCallback, useEffect, useId, useRef, type CSSProperties } from "react";
import { ChevronDown } from "lucide-react";
import type { ErpDomainGroup } from "@/components/erp-shell/erp-navigation";
import { ShopBrandMark } from "@/components/erp-shell/shop-brand-mark";
import { GlassSurface } from "@/components/liquid-glass";
import { useI18n } from "@/i18n/i18n-provider";
import type { DomainKey, ModuleKey } from "@/i18n/types";

interface TopMenuBarProps {
  readonly domainGroups: readonly ErpDomainGroup[];
  readonly activeModuleKey: ModuleKey;
  readonly tenantName: string;
  readonly tenantLogoUrl?: string | null;
}

type AnchorButtonStyle = CSSProperties & { anchorName?: string };
type AnchorPopoverStyle = CSSProperties & { positionAnchor?: string };

export function TopMenuBar({
  domainGroups,
  activeModuleKey,
  tenantName,
  tenantLogoUrl,
}: TopMenuBarProps) {
  const { t } = useI18n();
  const baseId = useId();
  const hoverOpenedRef = useRef<DomainKey | null>(null);
  const pinnedRef = useRef<DomainKey | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const triggerRefs = useRef<Partial<Record<DomainKey, HTMLButtonElement | null>>>({});
  const popoverRefs = useRef<Partial<Record<DomainKey, HTMLDivElement | null>>>({});

  useEffect(() => {
    return () => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
      }
    };
  }, []);

  const clearPendingClose = useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const positionPopoverFallback = useCallback((domain: DomainKey) => {
    const trigger = triggerRefs.current[domain];
    const popover = popoverRefs.current[domain];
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
      popover.style.position = "";
      popover.style.margin = "";
      return;
    }
    const rect = trigger.getBoundingClientRect();
    const estimatedWidth = 240;
    const clampedLeft = Math.max(8, Math.min(rect.left, window.innerWidth - estimatedWidth - 8));
    popover.style.position = "fixed";
    popover.style.margin = "0";
    popover.style.top = `${Math.round(rect.bottom + 6)}px`;
    popover.style.left = `${Math.round(clampedLeft)}px`;
  }, []);

  const hideAllPopovers = useCallback((except?: DomainKey) => {
    for (const [key, pop] of Object.entries(popoverRefs.current)) {
      if (!pop || key === except) {
        continue;
      }
      try {
        if (pop.matches(":popover-open")) {
          pop.hidePopover();
        }
      } catch {
        // Ignore if unsupported.
      }
    }
  }, []);

  const handleMouseEnterGroup = useCallback(
    (domain: DomainKey) => {
      clearPendingClose();
      const pop = popoverRefs.current[domain];
      if (!pop || typeof pop.showPopover !== "function") {
        return;
      }
      hideAllPopovers(domain);
      try {
        if (!pop.matches(":popover-open")) {
          positionPopoverFallback(domain);
          hoverOpenedRef.current = domain;
          pop.showPopover();
        }
      } catch {
        // Ignore browser support edge cases.
      }
    },
    [clearPendingClose, hideAllPopovers, positionPopoverFallback],
  );

  const scheduleClosePreview = useCallback(
    (domain: DomainKey) => {
      clearPendingClose();
      closeTimerRef.current = window.setTimeout(() => {
        if (pinnedRef.current === domain) {
          return;
        }
        const pop = popoverRefs.current[domain];
        if (!pop || typeof pop.hidePopover !== "function") {
          return;
        }
        try {
          if (pop.matches(":popover-open")) {
            pop.hidePopover();
          }
        } catch {
          // Ignore.
        }
        if (hoverOpenedRef.current === domain) {
          hoverOpenedRef.current = null;
        }
      }, 120);
    },
    [clearPendingClose],
  );

  const executiveGroup = domainGroups.find((group) => group.domain === "executive");
  const dropdownGroups = domainGroups.filter((group) => group.domain !== "executive");

  return (
    <div
      data-testid="erp-top-menu-bar"
      className="erp-surface-bar hidden border-b px-2.5 py-0.5 print-hidden lg:block lg:px-4"
    >
      <nav aria-label={t("shell.primaryNavLabel")} className="flex flex-wrap items-center gap-0.5">
        <Link
          href="/admin"
          data-erp-control
          title={tenantName}
          className="erp-type-navigation-label mr-1.5 flex min-h-[max(var(--control-height-sm),var(--target-size))] max-w-44 min-w-0 items-center gap-1.5 rounded-[var(--radius-control-web)] px-1.5 py-0.5 font-semibold text-[var(--text-primary)] transition-colors duration-[var(--motion-fast)] ease-[var(--ease-standard)] hover:bg-[var(--bg-surface-muted)]"
        >
          <ShopBrandMark name={tenantName} logoUrl={tenantLogoUrl} size="sm" />
          <span className="truncate">{tenantName}</span>
        </Link>
        {executiveGroup?.modules.map((mod) => {
          const Icon = mod.icon;
          const active = mod.key === activeModuleKey;
          return (
            <Link
              key={mod.key}
              href={mod.href}
              data-erp-control
              aria-current={active ? "page" : undefined}
              className={`erp-type-navigation-label inline-flex min-h-[max(var(--control-height-sm),var(--target-size))] items-center gap-1.5 rounded-[var(--radius-pill)] px-2.5 py-0.5 transition-colors duration-[var(--motion-fast)] ease-[var(--ease-standard)] ${
                active
                  ? "bg-[var(--accent-soft-bg)] font-semibold text-[var(--accent-interactive)] ring-1 ring-inset ring-[var(--accent-soft-border)] [box-shadow:var(--t1-chip-active-shadow)]"
                  : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              <Icon className="size-3.5 shrink-0" aria-hidden="true" />
              <span>{t(`nav.${mod.key}`)}</span>
            </Link>
          );
        })}

        {dropdownGroups.map((group) => {
          const popoverId = `${baseId}-${group.domain}-menu`;
          const anchorName = `--erp-topmenu-${group.domain}`;
          const containsActive = group.modules.some((mod) => mod.key === activeModuleKey);

          const buttonStyle: AnchorButtonStyle = { anchorName };
          const popoverStyle: AnchorPopoverStyle = { positionAnchor: anchorName };

          return (
            <div
              key={group.domain}
              className="group/topmenu relative"
              onMouseEnter={() => handleMouseEnterGroup(group.domain)}
              onMouseLeave={() => scheduleClosePreview(group.domain)}
              onBlur={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                  pinnedRef.current = null;
                  scheduleClosePreview(group.domain);
                }
              }}
            >
              <button
                ref={(el) => {
                  triggerRefs.current[group.domain] = el;
                }}
                type="button"
                popoverTarget={popoverId}
                style={buttonStyle}
                onClick={(event) => {
                  positionPopoverFallback(group.domain);
                  if (
                    hoverOpenedRef.current === group.domain &&
                    pinnedRef.current !== group.domain
                  ) {
                    event.preventDefault();
                    pinnedRef.current = group.domain;
                    hoverOpenedRef.current = null;
                    return;
                  }
                  pinnedRef.current = pinnedRef.current === group.domain ? null : group.domain;
                }}
                className={`erp-type-navigation-label inline-flex min-h-[max(var(--control-height-sm),var(--target-size))] cursor-pointer items-center gap-1.5 rounded-[var(--radius-pill)] px-2.5 py-0.5 transition-[background-color,color,transform,scale] duration-[var(--motion-fast)] ease-[var(--ease-standard)] active:scale-[var(--motion-scale-press)] ${
                  containsActive
                    ? "bg-[var(--accent-soft-bg)] font-semibold text-[var(--accent-interactive)] ring-1 ring-inset ring-[var(--accent-soft-border)] [box-shadow:var(--t1-chip-active-shadow)]"
                    : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
                }`}
              >
                <span>{t(`domains.${group.domain}`)}</span>
                <ChevronDown
                  className="size-3.5 shrink-0 opacity-75 transition-transform duration-[var(--motion-fast)] ease-[var(--ease-standard)] group-has-[:popover-open]/topmenu:rotate-180"
                  aria-hidden="true"
                />
              </button>

              <div
                ref={(el) => {
                  popoverRefs.current[group.domain] = el;
                }}
                id={popoverId}
                popover="auto"
                data-erp-popover="true"
                style={popoverStyle}
                onMouseEnter={clearPendingClose}
                onMouseLeave={() => scheduleClosePreview(group.domain)}
                className="erp-mist-overlay erp-lg-host max-h-[min(24rem,calc(100dvh-5rem))] min-w-52 overflow-y-auto"
              >
                <GlassSurface kind="frosted" radius={18} />
                <ul className="space-y-0.5">
                  {group.modules.map((mod) => {
                    const Icon = mod.icon;
                    const active = mod.key === activeModuleKey;
                    return (
                      <li key={mod.key}>
                        <Link
                          href={mod.href}
                          data-erp-control
                          aria-current={active ? "page" : undefined}
                          onClick={() => {
                            pinnedRef.current = null;
                            hoverOpenedRef.current = null;
                            try {
                              popoverRefs.current[group.domain]?.hidePopover?.();
                            } catch {
                              // Ignore if already closed.
                            }
                          }}
                          className={`erp-popover-row erp-type-body flex min-h-[max(var(--control-height-sm),var(--target-size))] items-center gap-2 px-2.5 py-1.5 font-medium ${
                            active
                              ? "bg-[var(--accent-soft-bg)] font-semibold text-[var(--accent-interactive)] ring-1 ring-inset ring-[var(--accent-soft-border)]"
                              : "text-[var(--text-secondary)]"
                          }`}
                        >
                          <Icon className="size-4 shrink-0" aria-hidden="true" />
                          <span>{t(`nav.${mod.key}`)}</span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </div>
          );
        })}
      </nav>
    </div>
  );
}
