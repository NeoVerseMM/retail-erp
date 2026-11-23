"use client";

import {
  DESIGN_SYSTEM_VERSION,
  componentSpecs,
  designPrinciples,
  foundationSwatches,
  motion,
  radii,
  spacing,
  touchTargets,
  typography,
} from "@retail-erp/design-tokens";
import { CheckCircle2, Compass, Layers, Palette, ShieldCheck, Smartphone } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { EmptyState, PageHeader, StatusBadge } from "@/components/erp-ui";
import { PermissionDeniedAlert, ResponsiveTableWrapper } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { useI18n } from "@/i18n/i18n-provider";
import { useAuth } from "@/providers/auth-provider";
import { buildContrastAudit, type PaletteSchemeMode } from "./design-system-helpers";

type ExplorerTabId = "foundations" | "components" | "patterns" | "governance";

const TAB_ITEMS: ReadonlyArray<{
  readonly id: ExplorerTabId;
  readonly labelEn: string;
  readonly labelMy: string;
}> = [
  { id: "foundations", labelEn: "Foundations & Tokens", labelMy: "အခြေခံတိုကင်များ" },
  { id: "components", labelEn: "Live Components", labelMy: "UI အစိတ်အပိုင်းများ" },
  { id: "patterns", labelEn: "Patterns & Cross-Platform", labelMy: "Web နှင့် Mobile တွဲဖက်ပုံစံ" },
  { id: "governance", labelEn: "Guidelines & Governance", labelMy: "စံနှုန်းနှင့် ထိန်းသိမ်းမှု" },
];

const STATE_MATRIX_ROWS = [
  {
    state: "Loading",
    web: "TableSkeleton / disabled submit spinner",
    mobile: "AppLoadingState + inline progress indicator",
    recovery: "Non-blocking feedback preserves surrounding chrome",
  },
  {
    state: "Empty",
    web: "EmptyState with reset filter / primary create CTA",
    mobile: "AppEmptyState with clear next action",
    recovery: "One-tap reset filters or add record",
  },
  {
    state: "Partial Data",
    web: "Server-computed subtotal / outstanding pills",
    mobile: "AppBilingualName hides duplicate/missing secondary labels",
    recovery: "Never infers business math client-side",
  },
  {
    state: "Permission Denied",
    web: "PermissionDeniedAlert citing missing RBAC code",
    mobile: "Feature tiles & routes gated by server permissions",
    recovery: "Safe fallback navigation without broken controls",
  },
  {
    state: "Error / Retry",
    web: "Alert (variant='destructive') + Retry query button",
    mobile: "AppErrorBanner with Retry action & Diagnostics Logs link",
    recovery: "Preserves entered form state so operator never re-types",
  },
  {
    state: "Offline Queue",
    web: "Idempotency-Key retries on checkout submission",
    mobile: "AppOfflineSyncBanner + durable queue with Idempotency-Key",
    recovery: "Safe single-click Sync Now without double-charging",
  },
] as const;

export function DesignSystemExplorer() {
  const { hasPermission } = useAuth();
  const { locale, t } = useI18n();
  const isMy = locale === "MY";
  const canReadSettings = hasPermission("settings.read");

  const [activeTab, setActiveTab] = useState<ExplorerTabId>("foundations");
  const [schemeMode, setSchemeMode] = useState<PaletteSchemeMode>("light");
  const [previewInputValue, setPreviewInputValue] = useState("DW-CBL-25");
  const [modalOpen, setModalOpen] = useState(false);

  const contrastEntries = buildContrastAudit(schemeMode);

  if (!canReadSettings) {
    return (
      <div className="space-y-3" data-testid="design-system-page">
        <PageHeader
          eyebrow={t.domains.admin}
          title={t.pages.designSystem.title}
          subtitle={t.pages.designSystem.subtitle}
        />
        <PermissionDeniedAlert permission="settings.read" />
      </div>
    );
  }

  return (
    <div className="space-y-3.5" data-testid="design-system-page">
      <PageHeader
        eyebrow={isMy ? "ဒီဇိုင်းစနစ်" : "Design System"}
        title={t.pages.designSystem.title}
        subtitle={t.pages.designSystem.subtitle}
        badge={
          <StatusBadge status="ACTIVE" label={`v${DESIGN_SYSTEM_VERSION} · WCAG AA`} tone="info" />
        }
        actions={
          <Button asChild variant="outline" size="sm">
            <Link href="/admin/settings">{t.nav.settings}</Link>
          </Button>
        }
      />

      {/* Unified Horizontal Tablist */}
      <div
        role="tablist"
        aria-label={isMy ? "ဒီဇိုင်းစနစ် ကဏ္ဍများ" : "Design System sections"}
        className="erp-tablist"
        data-testid="design-system-tablist"
      >
        {TAB_ITEMS.map((tab) => {
          const selected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              id={`ds-tab-${tab.id}`}
              aria-selected={selected}
              aria-controls={`ds-panel-${tab.id}`}
              data-testid={`ds-tab-${tab.id}`}
              className="erp-tab"
              onClick={() => setActiveTab(tab.id)}
            >
              {isMy ? tab.labelMy : tab.labelEn}
            </button>
          );
        })}
      </div>

      {/* TAB 1: Foundations & Tokens */}
      {activeTab === "foundations" ? (
        <section
          id="ds-panel-foundations"
          role="tabpanel"
          aria-labelledby="ds-tab-foundations"
          className="space-y-3.5"
          data-testid="ds-panel-foundations"
        >
          <Card variant="surface" data-testid="ds-foundation-swatches">
            <CardHeader>
              <CardTitle>{isMy ? "အခြေခံ Foundation Colors ၅ ရောင်" : "Foundation Colors"}</CardTitle>
              <CardDescription>
                {isMy
                  ? "Royal Indigo, Periwinkle Sky, Ocean Teal, Cool Mist နှင့် Deep Slate စနစ်သုံး အရောင်အခြေခံ ၅ မျိုး။"
                  : "Core 5-color brand, accent, border, and ink foundation powering Web ERP and Flutter Mobile."}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
                {foundationSwatches.map((swatch) => (
                  <div
                    key={swatch.id}
                    data-testid={`foundation-swatch-${swatch.id}`}
                    className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5"
                  >
                    <div
                      className="h-12 w-full rounded-[var(--radius-control-web)] border border-black/10 dark:border-white/10"
                      style={{ backgroundColor: swatch.hex }}
                      aria-hidden="true"
                    />
                    <div className="mt-2 space-y-0.5">
                      <div className="flex items-center justify-between gap-1">
                        <p className="text-xs font-semibold text-[var(--text-primary)]">
                          {swatch.name}
                        </p>
                        <code className="font-mono text-[11px] font-semibold text-[var(--accent-interactive)]">
                          {swatch.hex}
                        </code>
                      </div>
                      <p className="text-[11px] leading-snug text-[var(--text-secondary)]">
                        {swatch.role}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card variant="surface">
            <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="flex items-center gap-1.5">
                  <Palette className="size-4 text-[var(--accent-interactive)]" aria-hidden="true" />
                  <span>
                    {isMy
                      ? "အရောင်တိုကင်များနှင့် WCAG AA Contrast စစ်ဆေးမှု"
                      : "Semantic Color Tokens & Live WCAG 2.1 AA Audit"}
                  </span>
                </CardTitle>
                <CardDescription>
                  {isMy
                    ? "packages/design-tokens မှ Web (tokens.css) နှင့် Mobile (app_tokens.g.dart) သို့ တိုက်ရိုက်ထုတ်ပေးထားသော တိုကင်များ။"
                    : "Single canonical token set compiled to Web CSS custom properties and Flutter Material 3 Color constants."}
                </CardDescription>
              </div>
              <div className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-0.5">
                <Button
                  type="button"
                  size="sm"
                  variant={schemeMode === "light" ? "default" : "ghost"}
                  data-testid="ds-scheme-light"
                  onClick={() => setSchemeMode("light")}
                >
                  Light Mode
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={schemeMode === "dark" ? "default" : "ghost"}
                  data-testid="ds-scheme-dark"
                  onClick={() => setSchemeMode("dark")}
                >
                  Dark Mode
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {contrastEntries.map((entry) => (
                  <div
                    key={entry.id}
                    className="flex flex-col justify-between gap-2 rounded-lg border border-[var(--border-subtle)] p-2.5"
                    style={{
                      backgroundColor: entry.backgroundHex,
                      color: entry.foregroundHex,
                    }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold leading-snug">{entry.label}</p>
                        <p className="mt-0.5 font-mono text-[11px] opacity-90">
                          {entry.foregroundName} / {entry.backgroundName}
                        </p>
                      </div>
                      <span
                        className="inline-flex shrink-0 items-center rounded-full border border-current/25 px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums"
                        data-testid={`contrast-pill-${entry.id}`}
                      >
                        {entry.ratioFormatted} {entry.levelLabel}
                      </span>
                    </div>
                    <div className="flex items-center justify-between font-mono text-[10px] opacity-85">
                      <span>FG {entry.foregroundHex}</span>
                      <span>BG {entry.backgroundHex}</span>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          <div className="grid gap-3.5 lg:grid-cols-12">
            <Card variant="surface" className="lg:col-span-7">
              <CardHeader>
                <CardTitle>
                  {isMy
                    ? "စာလုံးအရွယ်အစားစကေးနှင့် မြန်မာစာ 1.6 Line Height"
                    : "Typography Scale, Tabular Numerals & Myanmar Safety"}
                </CardTitle>
                <CardDescription>
                  Myanmar line height locked at {typography.myanmarLineHeight} to keep stacked
                  diacritics clean, paired with{" "}
                  <code className="font-mono text-[11px]">tabular-nums</code> for MMK ledgers.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2.5">
                <div className="erp-surface-subtle flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-control)] p-3">
                  <div>
                    <p className="font-myanmar text-sm font-semibold text-[var(--text-primary)]">
                      ဓူ၀ံကြယ် လျှပ်စစ်နှင့် အီလက်ထရောနစ် ပစ္စည်းဆိုင်
                    </p>
                    <p className="text-xs text-[var(--text-secondary)]">
                      2.5mm Pure Copper Cable · line-height {typography.myanmarLineHeight}
                    </p>
                  </div>
                  <div className="text-right tabular-nums">
                    <p className="text-lg font-bold text-[var(--text-primary)]">102,000 MMK</p>
                    <p className="text-xs text-[var(--text-secondary)]">1,200 MMK / MTR</p>
                  </div>
                </div>
                <div className="divide-y divide-[var(--border-subtle)] rounded-lg border border-[var(--border-subtle)]">
                  {Object.entries(typography.scale).map(([tokenName, token]) => (
                    <div
                      key={tokenName}
                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
                    >
                      <div className="min-w-0">
                        <p
                          className="text-[var(--text-primary)]"
                          style={{
                            fontSize: `${token.fontSizePx}px`,
                            lineHeight: `${token.lineHeightPx}px`,
                            fontWeight: token.fontWeight,
                          }}
                        >
                          {tokenName} — 125,000 MMK
                        </p>
                        <p className="text-[11px] text-[var(--text-secondary)]">{token.usage}</p>
                      </div>
                      <span className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                        {token.fontSizePx}/{token.lineHeightPx}px · w{token.fontWeight}
                      </span>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>

            <Card variant="surface" className="lg:col-span-5">
              <CardHeader>
                <CardTitle>
                  {isMy
                    ? "4px အကွာအဝေးစနစ်၊ ထောင့်အဝိုင်းနှင့် Touch Targets"
                    : "4px Spatial Grid, Radii, Motion & Touch Floors"}
                </CardTitle>
                <CardDescription>
                  Consistent rhythm from compact Web desktop grids to 48 dp mobile touch targets.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="space-y-1.5">
                  {Object.entries(spacing).map(([key, px]) => (
                    <div key={key} className="flex items-center gap-2 text-xs">
                      <span className="w-12 font-mono text-[var(--text-secondary)]">{key}</span>
                      <span className="w-10 font-mono text-[var(--text-muted)] tabular-nums">
                        {px}px
                      </span>
                      <div
                        className="h-3 rounded bg-[var(--accent-primary)]"
                        style={{ width: `${px * 4}px` }}
                      />
                    </div>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-2 pt-1 text-xs">
                  <div className="erp-surface-subtle rounded-[var(--radius-control)] p-2.5">
                    <p className="font-semibold text-[var(--text-primary)]">Radii</p>
                    <p className="mt-1 font-mono text-[11px] text-[var(--text-secondary)]">
                      Web control: {radii.controlWeb}px
                      <br />
                      Card: {radii.card}px · Sheet: {radii.sheet}px
                    </p>
                  </div>
                  <div className="erp-surface-subtle rounded-[var(--radius-control)] p-2.5">
                    <p className="font-semibold text-[var(--text-primary)]">Motion & Targets</p>
                    <p className="mt-1 font-mono text-[11px] text-[var(--text-secondary)]">
                      {motion.fastMs}ms / {motion.normalMs}ms / {motion.slowMs}ms
                      <br />
                      Mobile min: {touchTargets.mobileMinDp}dp
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </section>
      ) : null}

      {/* TAB 2: Live Components */}
      {activeTab === "components" ? (
        <section
          id="ds-panel-components"
          role="tabpanel"
          aria-labelledby="ds-tab-components"
          className="space-y-3.5"
          data-testid="ds-panel-components"
        >
          <div className="grid gap-3.5 lg:grid-cols-2">
            <Card variant="surface">
              <CardHeader>
                <CardTitle>Button Hierarchy & Sizes</CardTitle>
                <CardDescription>
                  Bound to <code className="font-mono text-[11px]">--accent-primary</code>,{" "}
                  <code className="font-mono text-[11px]">--status-danger-solid</code>,{" "}
                  <code className="font-mono text-[11px]">--border-default</code>, and{" "}
                  <code className="font-mono text-[11px]">--focus-ring</code>.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Button type="button">Primary</Button>
                  <Button type="button" variant="outline">
                    Secondary
                  </Button>
                  <Button type="button" variant="tertiary">
                    Tertiary
                  </Button>
                  <Button type="button" variant="secondary">
                    Subtle
                  </Button>
                  <Button type="button" variant="ghost">
                    Ghost
                  </Button>
                  <Button type="button" variant="destructive">
                    Destructive
                  </Button>
                  <Button type="button" disabled>
                    Disabled
                  </Button>
                </div>
                <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border-subtle)] pt-2.5">
                  <Button type="button" size="sm">
                    Small (sm)
                  </Button>
                  <Button type="button" size="default">
                    Default
                  </Button>
                  <Button type="button" size="lg">
                    Large (lg)
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setModalOpen(true)}
                  >
                    Open ModalDialog
                  </Button>
                </div>
              </CardContent>
            </Card>

            <Card variant="surface">
              <CardHeader>
                <CardTitle>StatusBadge Semantic Tones</CardTitle>
                <CardDescription>
                  Every status pairs semantic icon + readable label + AA border/fill contrast.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status="FINALIZED" />
                  <StatusBadge status="LIVE" />
                  <StatusBadge status="LOW_STOCK" />
                  <StatusBadge status="VOIDED" />
                  <StatusBadge status="DRAFT" />
                </div>
                <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border-subtle)] pt-2.5">
                  <StatusBadge status="POSTED" />
                  <StatusBadge status="UAT" />
                  <StatusBadge status="DEMO" />
                  <StatusBadge status="OVERDUE" />
                  <StatusBadge status="ARCHIVED" />
                </div>
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-3.5 lg:grid-cols-2">
            <Card variant="surface">
              <CardHeader>
                <CardTitle>Inline Alerts & Recovery Feedback</CardTitle>
                <CardDescription>
                  Semantic variants using{" "}
                  <code className="font-mono text-[11px]">--status-info-*</code>,{" "}
                  <code className="font-mono text-[11px]">--status-success-*</code>,{" "}
                  <code className="font-mono text-[11px]">--status-warning-*</code>, and{" "}
                  <code className="font-mono text-[11px]">--status-danger-*</code>.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                <Alert>
                  <AlertTitle>Info</AlertTitle>
                  <AlertDescription>
                    Server calculates invoice taxes and discounts authoritatively before posting.
                  </AlertDescription>
                </Alert>
                <Alert variant="success">
                  <AlertTitle>Success</AlertTitle>
                  <AlertDescription>
                    Invoice finalized and branch stock updated in base units.
                  </AlertDescription>
                </Alert>
                <Alert variant="warning">
                  <AlertTitle>Warning</AlertTitle>
                  <AlertDescription>
                    Cashier discount exceeds 5.00% role cap. Manager approval required.
                  </AlertDescription>
                </Alert>
                <Alert variant="destructive">
                  <AlertTitle>Error</AlertTitle>
                  <AlertDescription>
                    Insufficient branch stock on hand to finalize this draft invoice.
                  </AlertDescription>
                </Alert>
              </CardContent>
            </Card>

            <Card variant="form">
              <CardHeader>
                <CardTitle>Form Input, Label & EmptyState</CardTitle>
                <CardDescription>
                  Accessible label pairing and standardized empty-result recovery.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="space-y-1.5">
                  <Label htmlFor="ds-preview-sku">Product SKU Filter</Label>
                  <Input
                    id="ds-preview-sku"
                    value={previewInputValue}
                    onChange={(event) => setPreviewInputValue(event.target.value)}
                    placeholder="Enter SKU or Burmese product name..."
                  />
                </div>
                <EmptyState
                  title="No matching records"
                  description={`Previewing empty state for query "${previewInputValue || "(empty)"}".`}
                  actionLabel="Reset filter"
                  onAction={() => setPreviewInputValue("DW-CBL-25")}
                />
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {(["surface", "metric", "worklist", "form", "inspector", "warning"] as const).map(
              (variant) => (
                <Card key={variant} variant={variant}>
                  <CardHeader>
                    <CardTitle>Card · variant=&quot;{variant}&quot;</CardTitle>
                    <CardDescription>Semantic ERP container contract</CardDescription>
                  </CardHeader>
                  <CardContent className="text-xs text-[var(--text-secondary)]">
                    Distinguishes purpose cleanly without identical generic card grids.
                  </CardContent>
                </Card>
              ),
            )}
          </div>
        </section>
      ) : null}

      {/* TAB 3: Patterns & Cross-Platform */}
      {activeTab === "patterns" ? (
        <section
          id="ds-panel-patterns"
          role="tabpanel"
          aria-labelledby="ds-tab-patterns"
          className="space-y-3.5"
          data-testid="ds-panel-patterns"
        >
          <Card variant="surface">
            <CardHeader>
              <CardTitle className="flex items-center gap-1.5">
                <Smartphone
                  className="size-4 text-[var(--accent-interactive)]"
                  aria-hidden="true"
                />
                <span>
                  {isMy
                    ? "Web ERP နှင့် Flutter Mobile တွဲဖက်အသုံးပြုပုံ ဇယား"
                    : "Web Admin ERP ↔ Flutter Mobile Component Parity Matrix"}
                </span>
              </CardTitle>
              <CardDescription>
                One shared design vocabulary adapting naturally to desktop mouse/keyboard density
                and native mobile touch targets.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ResponsiveTableWrapper headingId="ds-parity-heading" mode="scroll">
                <table className="responsive-table" aria-label="Cross-platform component parity">
                  <caption id="ds-parity-heading" className="sr-only">
                    Web and Mobile Design System Component Mapping
                  </caption>
                  <thead>
                    <tr>
                      <th>Component</th>
                      <th>
                        Web Implementation (<code className="font-mono text-[11px]">apps/web</code>)
                      </th>
                      <th>
                        Mobile Implementation (
                        <code className="font-mono text-[11px]">apps/mobile</code>)
                      </th>
                      <th>Supported Variants</th>
                    </tr>
                  </thead>
                  <tbody>
                    {componentSpecs.map((spec) => (
                      <tr key={spec.id}>
                        <td className="font-semibold text-[var(--text-primary)]">{spec.name}</td>
                        <td className="font-mono text-xs text-[var(--text-secondary)]">
                          {spec.webSymbol}
                        </td>
                        <td className="font-mono text-xs text-[var(--text-secondary)]">
                          {spec.mobileSymbol}
                        </td>
                        <td className="text-xs text-[var(--text-secondary)]">
                          {spec.variants.join(", ")}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </ResponsiveTableWrapper>
            </CardContent>
          </Card>

          <Card variant="worklist">
            <CardHeader>
              <CardTitle>Mandatory Operational State Matrix</CardTitle>
              <CardDescription>
                Every Web and Mobile workflow must handle all 6 lifecycle states before release.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid gap-2.5 md:grid-cols-2 lg:grid-cols-3">
                {STATE_MATRIX_ROWS.map((row) => (
                  <div
                    key={row.state}
                    className="erp-surface-subtle rounded-[var(--radius-control)] p-3 text-xs"
                  >
                    <p className="font-semibold text-[var(--text-primary)]">{row.state}</p>
                    <p className="mt-1 text-[var(--text-secondary)]">
                      <span className="font-medium text-[var(--text-primary)]">Web:</span> {row.web}
                    </p>
                    <p className="mt-0.5 text-[var(--text-secondary)]">
                      <span className="font-medium text-[var(--text-primary)]">Mobile:</span>{" "}
                      {row.mobile}
                    </p>
                    <p className="mt-1 text-[11px] text-[var(--accent-interactive)]">
                      Recovery: {row.recovery}
                    </p>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </section>
      ) : null}

      {/* TAB 4: Guidelines & Governance */}
      {activeTab === "governance" ? (
        <section
          id="ds-panel-governance"
          role="tabpanel"
          aria-labelledby="ds-tab-governance"
          className="space-y-3.5"
          data-testid="ds-panel-governance"
        >
          <Card variant="surface">
            <CardHeader>
              <CardTitle className="flex items-center gap-1.5">
                <Compass className="size-4 text-[var(--accent-interactive)]" aria-hidden="true" />
                <span>Core Product-Design Principles</span>
              </CardTitle>
              <CardDescription>
                Design systems encode shared engineering & product decisions—not just visual kits.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid gap-2.5 md:grid-cols-2">
                {designPrinciples.map((principle) => (
                  <div
                    key={principle.id}
                    className="erp-surface-subtle rounded-[var(--radius-control)] p-3 text-xs"
                  >
                    <p className="font-semibold text-[var(--text-primary)]">{principle.title}</p>
                    <p className="mt-1 leading-relaxed text-[var(--text-secondary)]">
                      {principle.summary}
                    </p>
                    <p className="mt-1.5 border-t border-[var(--border-subtle)] pt-1.5 text-[11px] font-medium text-[var(--accent-interactive)]">
                      Enforcement: {principle.enforcement}
                    </p>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card variant="surface">
            <CardHeader>
              <CardTitle className="flex items-center gap-1.5">
                <Layers className="size-4 text-[var(--accent-interactive)]" aria-hidden="true" />
                <span>Component Decision Contracts (When to Use / Avoid)</span>
              </CardTitle>
              <CardDescription>
                Prevents duplicate components, inconsistent patterns, and accumulated design debt.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid gap-2.5 md:grid-cols-2">
                {componentSpecs.map((spec) => (
                  <div
                    key={spec.id}
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-xs"
                  >
                    <p className="text-sm font-semibold text-[var(--text-primary)]">{spec.name}</p>
                    <p className="mt-1 text-[var(--text-secondary)]">{spec.purpose}</p>
                    <p className="mt-1.5 text-[var(--status-success-fg)]">
                      <strong>Do:</strong> {spec.whenToUse}
                    </p>
                    <p className="mt-1 text-[var(--status-danger-fg)]">
                      <strong>Avoid:</strong> {spec.whenToAvoid}
                    </p>
                    <ul className="mt-1.5 space-y-0.5 border-t border-[var(--border-subtle)] pt-1.5 text-[11px] text-[var(--text-muted)]">
                      {spec.a11yRequirements.map((req) => (
                        <li key={req} className="flex items-start gap-1">
                          <CheckCircle2
                            className="mt-0.5 size-3 shrink-0 text-[var(--accent-interactive)]"
                            aria-hidden="true"
                          />
                          <span>{req}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card variant="inspector">
            <CardHeader>
              <CardTitle className="flex items-center gap-1.5">
                <ShieldCheck
                  className="size-4 text-[var(--accent-interactive)]"
                  aria-hidden="true"
                />
                <span>Token Contribution & Sync Governance</span>
              </CardTitle>
              <CardDescription>
                Required CI gates keeping{" "}
                <code className="font-mono text-[11px]">packages/design-tokens</code>,{" "}
                <code className="font-mono text-[11px]">apps/web</code>, and{" "}
                <code className="font-mono text-[11px]">apps/mobile</code> in lockstep (
                <code className="font-mono text-[11px]">ADR-0010</code>).
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-1.5 font-mono text-xs text-[var(--text-secondary)]">
              <p>1. Edit canonical values in packages/design-tokens/src/tokens.ts</p>
              <p>
                2. Run pnpm --filter @retail-erp/design-tokens generate (updates tokens.css &amp;
                app_tokens.g.dart)
              </p>
              <p>
                3. Run pnpm --filter @retail-erp/design-tokens check:sync &amp; pnpm turbo run test
                (WCAG AA gate)
              </p>
              <p>4. Run dart format, flutter analyze, and flutter test in apps/mobile</p>
            </CardContent>
          </Card>
        </section>
      ) : null}

      <ModalDialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="ModalDialog Focus & Top-Layer Preview"
        description="Uses native HTML <dialog>.showModal() with Escape handling, calm backdrop scrim, and scroll containment."
        testId="ds-preview-modal"
      >
        <div className="space-y-3 text-xs text-[var(--text-secondary)]">
          <p>
            Dialogs trap focus naturally in the browser top-layer without brittle third-party portal
            hacks and inherit semantic elevation tokens (
            <code className="font-mono text-[11px]">--bg-surface-elevated</code>).
          </p>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setModalOpen(false)}>
              {t.common.close}
            </Button>
          </div>
        </div>
      </ModalDialog>
    </div>
  );
}
