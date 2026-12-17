"use client";

import { Loader2 } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import {
  isPathnameAllowedForPosPin,
  resolvePosPinFallbackRoute,
} from "@/components/erp-shell/erp-navigation";
import { ErpShell } from "@/components/erp-shell/erp-shell";
import { useI18n } from "@/i18n/i18n-provider";
import { useAuth } from "@/providers/auth-provider";
import { isPosPinSession } from "@/providers/auth-session-helpers";

interface AdminLayoutProps {
  readonly children: ReactNode;
}

export default function AdminLayout({ children }: AdminLayoutProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { session, isLoading, hasPermission } = useAuth();
  const { t } = useI18n();

  const disallowedPosPinRoute = Boolean(
    !isLoading &&
    session &&
    session.actorType === "STAFF" &&
    isPosPinSession(session) &&
    !isPathnameAllowedForPosPin(pathname),
  );

  useEffect(() => {
    if (!isLoading && !session) {
      router.replace("/login");
      return;
    }
    if (!isLoading && session && session.actorType === "PLATFORM") {
      router.replace("/platform");
      return;
    }
    if (!isLoading && session && session.actorType !== "STAFF") {
      router.replace("/login");
      return;
    }
    if (disallowedPosPinRoute) {
      router.replace(resolvePosPinFallbackRoute(hasPermission));
    }
  }, [disallowedPosPinRoute, hasPermission, isLoading, router, session]);

  if (
    isLoading ||
    !session ||
    session.actorType !== "STAFF" ||
    !session.tenant ||
    disallowedPosPinRoute
  ) {
    return (
      <div
        role="status"
        aria-live="polite"
        data-testid="admin-session-verifying"
        className="flex min-h-dvh items-center justify-center bg-[var(--bg-canvas)] px-4 text-[var(--text-secondary)]"
      >
        <div className="erp-surface-card flex items-center gap-3 rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-3.5 shadow-[var(--elevation-card)]">
          <Loader2
            className="size-4 shrink-0 animate-spin text-[var(--accent-interactive)]"
            aria-hidden="true"
          />
          <span className="erp-type-body font-medium text-[var(--text-secondary)]">
            {t("common.verifyingSession")}
          </span>
        </div>
      </div>
    );
  }

  return <ErpShell>{children}</ErpShell>;
}
