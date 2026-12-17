"use client";

import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { PlatformShell } from "@/components/platform-shell/platform-shell";
import { useI18n } from "@/i18n/i18n-provider";
import { useAuth } from "@/providers/auth-provider";

export default function PlatformLayout({ children }: { readonly children: ReactNode }) {
  const router = useRouter();
  const { session, isLoading } = useAuth();
  const { t } = useI18n();

  useEffect(() => {
    if (isLoading) {
      return;
    }
    if (!session) {
      router.replace("/login/platform");
      return;
    }
    if (session.actorType !== "PLATFORM") {
      router.replace("/admin");
    }
  }, [isLoading, router, session]);

  if (isLoading || !session || session.actorType !== "PLATFORM") {
    return (
      <div
        role="status"
        aria-live="polite"
        data-testid="platform-session-verifying"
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

  return <PlatformShell>{children}</PlatformShell>;
}
