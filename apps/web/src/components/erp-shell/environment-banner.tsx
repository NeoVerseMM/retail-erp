"use client";

import { useState } from "react";
import { FlaskConical, RotateCcw, ShieldCheck } from "lucide-react";
import { DemoResetDialog } from "@/components/erp-shell/demo-reset-dialog";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/i18n-provider";
import { useAuth } from "@/providers/auth-provider";
import { useToast } from "@/providers/toast-provider";

export function LiveWorkspaceBadge() {
  const { session } = useAuth();
  const { t } = useI18n();

  if (!session?.tenant || session.tenant.workspaceMode !== "LIVE") {
    return null;
  }

  return (
    <span
      data-testid="workspace-environment-banner"
      data-workspace-mode="LIVE"
      className="inline-flex shrink-0 items-center gap-1 rounded-full border border-emerald-300/80 bg-emerald-50/85 px-2 py-0.5 text-[11px] font-semibold text-emerald-900 backdrop-blur-xs sm:gap-1.5 sm:px-2 sm:text-[11px] dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-200"
      title={`${t.shell.banners.LIVE} · ${session.tenant.slug}`}
    >
      <ShieldCheck className="size-3 shrink-0" aria-hidden="true" />
      <span className="xl:hidden">{session.tenant.workspaceMode}</span>
      <span className="hidden xl:inline">{t.shell.banners.LIVE}</span>
    </span>
  );
}

export function EnvironmentBanner() {
  const { session, hasPermission } = useAuth();
  const { t } = useI18n();
  const { pushToast } = useToast();
  const [resetOpen, setResetOpen] = useState(false);

  if (!session?.tenant) {
    return null;
  }

  const tenant = session.tenant;
  if (tenant.workspaceMode === "LIVE") {
    return null;
  }

  const canResetDemo = hasPermission("settings.write");
  const isDemo = tenant.workspaceMode === "DEMO";

  return (
    <>
      <div
        role="region"
        aria-label={t.shell.workspaceSwitcherLabel}
        data-testid="workspace-environment-banner"
        data-workspace-mode={tenant.workspaceMode}
        className={`flex min-h-7 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b px-3 py-0.5 text-[11px] font-medium backdrop-blur-md print-hidden ${
          isDemo
            ? "border-amber-300/80 bg-amber-50/85 text-amber-950 dark:border-amber-500/40 dark:bg-amber-950/60 dark:text-amber-100"
            : "border-blue-300/80 bg-blue-50/85 text-blue-950 dark:border-blue-500/40 dark:bg-blue-950/60 dark:text-blue-100"
        }`}
      >
        <div className="flex min-w-0 items-center gap-1.5">
          <FlaskConical className="size-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate font-semibold">
            {isDemo ? t.shell.banners.DEMO : t.shell.banners.UAT}
          </span>
          <span className="hidden opacity-75 sm:inline">· {tenant.slug}</span>
        </div>

        {canResetDemo ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="banner-reset-demo-button"
            className="min-h-6 h-6 border-current/25 bg-white/80 px-2 text-[11px] font-medium hover:bg-white dark:bg-slate-900/75 dark:hover:bg-slate-900"
            onClick={() => setResetOpen(true)}
          >
            <RotateCcw className="size-3" aria-hidden="true" />
            <span>{isDemo ? t.shell.banners.resetDemoButton : t.shell.banners.resetUatButton}</span>
          </Button>
        ) : null}
      </div>

      {canResetDemo ? (
        <DemoResetDialog
          open={resetOpen}
          onClose={() => setResetOpen(false)}
          workspaceMode={tenant.workspaceMode}
          onSuccess={(message) =>
            pushToast({
              title: message,
              variant: "success",
            })
          }
        />
      ) : null}
    </>
  );
}
