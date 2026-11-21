"use client";

import { AlertTriangle, FlaskConical, RotateCcw, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/i18n-provider";
import { useAuth } from "@/providers/auth-provider";
import { DemoResetDialog } from "./demo-reset-dialog";

export function EnvironmentBanner() {
  const { session, hasPermission, switchTenant } = useAuth();
  const { t } = useI18n();
  const [resetOpen, setResetOpen] = useState(false);
  const [bannerFeedback, setBannerFeedback] = useState<string | null>(null);
  const [isSwitching, setIsSwitching] = useState(false);

  const tenant = session?.tenant;
  if (!tenant) {
    return null;
  }

  const activeMembership = session.memberships.find((m) => m.tenantId === tenant.id);
  const canResetSandbox =
    tenant.workspaceMode !== "LIVE" &&
    Boolean(activeMembership?.isOwner) &&
    hasPermission("settings.write");

  const otherMemberships = session.memberships.filter(
    (m) => m.tenantId !== tenant.id && m.status === "ACTIVE" && m.tenantStatus !== "SUSPENDED",
  );

  async function handleQuickSwitch(tenantId: string): Promise<void> {
    setIsSwitching(true);
    try {
      await switchTenant(tenantId);
    } finally {
      setIsSwitching(false);
    }
  }

  if (tenant.workspaceMode === "LIVE") {
    return (
      <div
        data-testid="workspace-environment-banner"
        data-workspace-mode="LIVE"
        className="print-hidden border-b border-emerald-200 bg-emerald-50/80 px-4 py-1.5 text-xs text-emerald-950 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-200"
      >
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span
              className="inline-flex h-2 w-2 rounded-full bg-emerald-600 dark:bg-emerald-400"
              aria-hidden="true"
            />
            <ShieldCheck
              className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-300"
              aria-hidden="true"
            />
            <span className="font-semibold">{t.shell.banners.LIVE}</span>
            <span className="text-emerald-800/80 dark:text-emerald-300/80">· {tenant.slug}</span>
          </div>
          {bannerFeedback ? <span className="font-medium">{bannerFeedback}</span> : null}
        </div>
      </div>
    );
  }

  const isDemo = tenant.workspaceMode === "DEMO";

  return (
    <>
      <div
        data-testid="workspace-environment-banner"
        data-workspace-mode={tenant.workspaceMode}
        className={`print-hidden border-b px-4 py-2 text-xs ${
          isDemo
            ? "border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-700/70 dark:bg-amber-950/60 dark:text-amber-100"
            : "border-indigo-300 bg-indigo-50 text-indigo-950 dark:border-indigo-700/70 dark:bg-indigo-950/60 dark:text-indigo-100"
        }`}
      >
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 font-medium">
            {isDemo ? (
              <AlertTriangle
                className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300"
                aria-hidden="true"
              />
            ) : (
              <FlaskConical
                className="h-4 w-4 shrink-0 text-indigo-700 dark:text-indigo-300"
                aria-hidden="true"
              />
            )}
            <span>{isDemo ? t.shell.banners.DEMO : t.shell.banners.UAT}</span>
            {bannerFeedback ? (
              <span className="rounded bg-white/70 px-2 py-0.5 text-[11px] font-semibold dark:bg-slate-900/70">
                {bannerFeedback}
              </span>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {otherMemberships.length > 0 ? (
              <div className="flex flex-wrap items-center gap-1.5">
                {otherMemberships.map((m) => (
                  <Button
                    key={m.tenantId}
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={isSwitching}
                    className="h-7 px-2 text-xs"
                    onClick={() => void handleQuickSwitch(m.tenantId)}
                  >
                    {m.workspaceMode}
                  </Button>
                ))}
              </div>
            ) : null}

            {canResetSandbox ? (
              <Button
                type="button"
                size="sm"
                variant={isDemo ? "default" : "outline"}
                data-testid="banner-reset-demo-button"
                className="h-7 gap-1.5 px-2.5 text-xs"
                onClick={() => setResetOpen(true)}
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {isDemo ? t.shell.banners.resetDemoButton : t.shell.banners.resetUatButton}
                </span>
              </Button>
            ) : null}
          </div>
        </div>
      </div>

      {canResetSandbox ? (
        <DemoResetDialog
          open={resetOpen}
          onClose={() => setResetOpen(false)}
          workspaceMode={tenant.workspaceMode}
          onSuccess={(msg) => setBannerFeedback(msg)}
        />
      ) : null}
    </>
  );
}
