"use client";

import { useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { ErpShell } from "@/components/erp-shell/erp-shell";
import { useI18n } from "@/i18n/i18n-provider";
import { useAuth } from "@/providers/auth-provider";

interface AdminLayoutProps {
  readonly children: ReactNode;
}

export default function AdminLayout({ children }: AdminLayoutProps) {
  const router = useRouter();
  const { session, isLoading } = useAuth();
  const { t } = useI18n();

  useEffect(() => {
    if (
      !isLoading &&
      (!session || session.requiresTenantSelection || session.actorType !== "STAFF")
    ) {
      router.replace("/login");
    }
  }, [isLoading, router, session]);

  if (isLoading || !session || session.actorType !== "STAFF" || !session.tenant) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg-canvas)] text-sm text-slate-600 dark:text-slate-300">
        {t.common.verifyingSession}
      </div>
    );
  }

  return <ErpShell>{children}</ErpShell>;
}
