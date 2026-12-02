"use client";

import {
  DESIGN_SYSTEM_VERSION,
  componentSpecs,
  designPrinciples,
  foundationSwatches,
  materials,
  motion,
  radii,
  spacing,
  touchTargets,
  typography,
} from "@retail-erp/design-tokens";
import { CheckCircle2, Compass, Layers, Palette, ShieldCheck, Smartphone } from "lucide-react";
import Link from "next/link";
import { useRef, useState, type CSSProperties } from "react";
import { EmptyState, FilterToolbar, PageHeader, StatusBadge } from "@/components/erp-ui";
import { PermissionDeniedAlert, ResponsiveTableWrapper } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { Radio } from "@/components/ui/radio";
import { SearchInput } from "@/components/ui/search-input";
import { Select } from "@/components/ui/select";
import { SlideOverDrawer } from "@/components/ui/slide-over-drawer";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useI18n } from "@/i18n/i18n-provider";
import { useAuth } from "@/providers/auth-provider";
import { useToast } from "@/providers/toast-provider";
import {
  buildContrastAudit,
  buildMaterialContrastAudit,
  type MistLayerTier,
  type PaletteSchemeMode,
} from "./design-system-helpers";
import { RoundedGeometryShowcase } from "./rounded-geometry-showcase";

type ExplorerTabId = "foundations" | "geometry" | "components" | "patterns" | "governance";
type MistFallbackSimulationMode = "standard" | "reduced-transparency" | "high-contrast";
type AnchorButtonStyle = CSSProperties & { anchorName?: string };
type AnchorPopoverStyle = CSSProperties & { positionAnchor?: string };

const MIST_TIER_META: Record<
  MistLayerTier,
  {
    readonly id: MistLayerTier;
    readonly label: string;
    readonly className: string;
    readonly summary: string;
  }
> = {
  chrome: {
    id: "chrome",
    label: "Chrome Bar",
    className: "erp-mist-bar relative isolate border",
    summary: "Sticky utility bar & SlideOverDrawer header/footer",
  },
  floating: {
    id: "floating",
    label: "Floating Pill",
    className: "erp-mist-floating",
    summary: "Flutter Wave 3A floating POS cart bar & docked pills",
  },
  overlay: {
    id: "overlay",
    label: "Overlay Sheet",
    className: "erp-mist-overlay",
    summary: "Popovers, command palette, toasts & modal sheets",
  },
};

const MIST_TIER_OPTIONS = [
  MIST_TIER_META.chrome,
  MIST_TIER_META.floating,
  MIST_TIER_META.overlay,
] as const;

const TAB_ITEMS: ReadonlyArray<{
  readonly id: ExplorerTabId;
  readonly labelEn: string;
  readonly labelMy: string;
}> = [
  { id: "foundations", labelEn: "Foundations & Tokens", labelMy: "အခြေခံတိုကင်များ" },
  { id: "geometry", labelEn: "Rounded Geometry", labelMy: "ထောင့်ဝိုင်း ဒီဇိုင်းစနစ်" },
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
  const { pushToast } = useToast();
  const isMy = locale === "MY";
  const canReadSettings = hasPermission("settings.read");

  const [activeTab, setActiveTab] = useState<ExplorerTabId>("foundations");
  const [schemeMode, setSchemeMode] = useState<PaletteSchemeMode>("light");
  const [mistMode, setMistMode] = useState<MistFallbackSimulationMode>("standard");
  const [activeMistTier, setActiveMistTier] = useState<MistLayerTier>("chrome");
  const [previewInputValue, setPreviewInputValue] = useState("DW-CBL-25");
  const [previewSearchValue, setPreviewSearchValue] = useState("Copper Cable");
  const [previewTextareaValue, setPreviewTextareaValue] = useState(
    "Verified closing balance notes for Yangon Main branch.",
  );
  const [previewBranch, setPreviewBranch] = useState<"YGN-MAIN" | "MDY-01" | "NPT-02">("YGN-MAIN");
  const [previewLowStockOnly, setPreviewLowStockOnly] = useState(true);
  const [previewPaymentMethod, setPreviewPaymentMethod] = useState<"cash" | "kbzpay">("cash");
  const [previewAutoPrint, setPreviewAutoPrint] = useState(true);
  const [previewToolbarQuery, setPreviewToolbarQuery] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const mistPopoverTriggerRef = useRef<HTMLButtonElement>(null);
  const mistPopoverRef = useRef<HTMLDivElement>(null);
  const mistPopoverAnchorName = "--ds-preview-mist-trigger";
  const mistTriggerStyle: AnchorButtonStyle = { anchorName: mistPopoverAnchorName };
  const mistPopoverStyle: AnchorPopoverStyle = { positionAnchor: mistPopoverAnchorName };

  function syncMistPopoverFallback(): void {
    const trigger = mistPopoverTriggerRef.current;
    const popover = mistPopoverRef.current;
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
    popover.style.position = "fixed";
    popover.style.margin = "0";
    popover.style.top = `${Math.round(rect.bottom + 6)}px`;
    popover.style.left = `${Math.max(8, Math.round(rect.left))}px`;
  }

  const contrastEntries = buildContrastAudit(schemeMode);
  const materialContrastEntries = buildMaterialContrastAudit(schemeMode);
  const activeTierMeta = MIST_TIER_META[activeMistTier];
  const activeTierTokens = materials[schemeMode][activeMistTier];

  if (!canReadSettings) {
    return (
      <div className="space-y-3" data-testid="design-system-page">
        <PageHeader
          eyebrow={t("domains.admin")}
          title={t("pages.designSystem.title")}
          subtitle={t("pages.designSystem.subtitle")}
        />
        <PermissionDeniedAlert permission="settings.read" />
      </div>
    );
  }

  return (
    <div className="space-y-2.5" data-testid="design-system-page">
      <PageHeader
        compact
        eyebrow={isMy ? "ဒီဇိုင်းစနစ်" : "Design System"}
        title={t("pages.designSystem.title")}
        subtitle={t("pages.designSystem.subtitle")}
        badge={
          <StatusBadge status="ACTIVE" label={`v${DESIGN_SYSTEM_VERSION} · WCAG AA`} tone="info" />
        }
        actions={
          <Button asChild variant="outline" size="sm">
            <Link href="/admin/settings">{t("nav.settings")}</Link>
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
                      className="h-12 w-full rounded-[var(--radius-control-web)] border border-[var(--border-subtle)]"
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

          <Card variant="surface" data-testid="ds-materials-showcase">
            <CardHeader className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <CardTitle>
                  {isMy
                    ? "Liquid Mist v3.0 ဖန်သားအလွှာများနှင့် Opaque စာရင်းဇယားစနစ်"
                    : "Liquid Mist v3.0 Materials & Opaque Ledger Architecture"}
                </CardTitle>
                <CardDescription>
                  {isMy
                    ? "လုပ်ငန်းသုံး ကတ်များနှင့် စာရင်းဇယားများ 100% Opaque ဖြစ်ပြီး Floating Chrome နှင့် Overlay များသာ ကန့်သတ် Blur သုံးထားသည်။"
                    : "Scoped Material Contract (ADR-0011): 100% opaque operational data paired with bounded Liquid Mist floating chrome and solid fallbacks."}
                </CardDescription>
              </div>
              <div
                className="erp-segmented max-w-full shrink-0 overflow-x-auto whitespace-nowrap"
                role="group"
                aria-label="Liquid Mist fallback mode"
              >
                <Button
                  type="button"
                  size="sm"
                  className="shrink-0 whitespace-nowrap"
                  variant={mistMode === "standard" ? "default" : "ghost"}
                  data-testid="ds-mist-mode-standard"
                  onClick={() => setMistMode("standard")}
                >
                  Standard Mist
                </Button>
                <Button
                  type="button"
                  size="sm"
                  className="shrink-0 whitespace-nowrap"
                  variant={mistMode === "reduced-transparency" ? "default" : "ghost"}
                  data-testid="ds-mist-mode-reduced-transparency"
                  onClick={() => setMistMode("reduced-transparency")}
                >
                  Reduced Transparency
                </Button>
                <Button
                  type="button"
                  size="sm"
                  className="shrink-0 whitespace-nowrap"
                  variant={mistMode === "high-contrast" ? "default" : "ghost"}
                  data-testid="ds-mist-mode-high-contrast"
                  onClick={() => setMistMode("high-contrast")}
                >
                  High Contrast
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div
                  className="erp-segmented max-w-full shrink-0 overflow-x-auto whitespace-nowrap"
                  role="group"
                  aria-label="Preview Liquid Mist layer"
                >
                  {MIST_TIER_OPTIONS.map((tierOption) => (
                    <Button
                      key={tierOption.id}
                      type="button"
                      size="sm"
                      className="shrink-0 whitespace-nowrap"
                      variant={activeMistTier === tierOption.id ? "default" : "ghost"}
                      data-testid={`ds-mist-tier-${tierOption.id}`}
                      onClick={() => setActiveMistTier(tierOption.id)}
                    >
                      {tierOption.label}
                    </Button>
                  ))}
                </div>
                <p className="font-mono text-[11px] text-[var(--text-secondary)]">
                  Active mode:{" "}
                  <span className="font-semibold text-[var(--text-primary)]">{mistMode}</span> ·{" "}
                  Layer cap: &le; {materials.maxActiveBlurRegions} blur regions/viewport
                </p>
              </div>

              <div
                data-testid="ds-mist-stage"
                data-theme-preview={schemeMode}
                data-mist-fallback={mistMode === "standard" ? undefined : mistMode}
                className="relative overflow-hidden rounded-[var(--radius-card)] border border-[var(--border-subtle)] p-4"
                style={{
                  backgroundImage:
                    "repeating-linear-gradient(125deg, #2D43D6 0 28px, #2A97A6 28px 56px, #6898F9 56px 84px, #1E273B 84px 112px)",
                }}
              >
                <div className="grid gap-3 md:grid-cols-2">
                  <div
                    data-testid="ds-opaque-ledger-sample"
                    className="erp-surface-card rounded-[var(--radius-card)] p-3.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <StatusBadge status="FINALIZED" label="Layer A · 100% Opaque" tone="info" />
                      <span className="font-mono text-[11px] text-[var(--text-muted)]">
                        blur: 0px
                      </span>
                    </div>
                    <p className="font-myanmar mt-2 text-sm font-semibold text-[var(--text-primary)]">
                      ဓူ၀ံကြယ် လျှပ်စစ်ပစ္စည်း
                    </p>
                    <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                      POS product cards, financial tables, invoices, and inputs always stay 100%
                      solid for daylight legibility.
                    </p>
                    <div className="mt-2.5 flex items-baseline justify-between border-t border-[var(--border-subtle)] pt-2 tabular-nums">
                      <span className="text-xs text-[var(--text-secondary)]">Line Subtotal</span>
                      <span className="font-mono text-base font-bold text-[var(--text-primary)]">
                        102,000 MMK
                      </span>
                    </div>
                  </div>

                  <div
                    data-testid="ds-live-mist-sample"
                    className={`${activeTierMeta.className} rounded-[var(--radius-card)] p-3.5`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <StatusBadge
                        status="ACTIVE"
                        label={`Layer B · ${activeTierMeta.label}`}
                        tone="success"
                      />
                      <span className="font-mono text-[11px] text-[var(--text-secondary)] tabular-nums">
                        {mistMode === "standard"
                          ? `Web ${activeTierTokens.webBlurPx}px · σ${activeTierTokens.flutterBlurSigma}`
                          : "Opaque Fallback (0px)"}
                      </span>
                    </div>
                    <p className="mt-2 text-sm font-semibold text-[var(--text-primary)]">
                      {activeTierMeta.label} Material Preview
                    </p>
                    <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                      {activeTierMeta.summary}. Alpha={activeTierTokens.alpha} ({schemeMode}) with
                      mandatory solid surface fallback when reduced transparency or high contrast is
                      enabled.
                    </p>
                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2 font-mono text-[11px] text-[var(--text-primary)] tabular-nums">
                      <span>Base {activeTierTokens.baseHex}</span>
                      <span>Fallback {activeTierTokens.fallbackHex}</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid gap-2.5 md:grid-cols-3">
                {MIST_TIER_OPTIONS.map((tierOption) => {
                  const layer = materials[schemeMode][tierOption.id];
                  return (
                    <div
                      key={tierOption.id}
                      className="erp-surface-subtle rounded-[var(--radius-control)] p-2.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[var(--text-primary)]">
                          {tierOption.label}
                        </span>
                        <code className="font-mono text-[11px] text-[var(--accent-interactive)]">
                          .{tierOption.className.split(" ")[0]}
                        </code>
                      </div>
                      <p className="mt-1 font-mono text-[11px] text-[var(--text-secondary)] tabular-nums">
                        α={layer.alpha} · Web {layer.webBlurPx}px · Flutter σ
                        {layer.flutterBlurSigma}
                      </p>
                    </div>
                  );
                })}
              </div>

              <p className="erp-surface-subtle rounded-[var(--radius-control-web)] px-3 py-2 font-mono text-[11px] text-[var(--text-secondary)]">
                Guardrails: Web blur &le; {materials.webMaxBlurPx}px · Flutter &sigma; &le;{" "}
                {materials.flutterMaxBlurSigma} · Max {materials.maxActiveBlurRegions} active blur
                regions/viewport · Never animate backdrop-filter
              </p>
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
              <div className="erp-segmented max-w-full shrink-0 overflow-x-auto whitespace-nowrap">
                <Button
                  type="button"
                  size="sm"
                  className="shrink-0 whitespace-nowrap"
                  variant={schemeMode === "light" ? "default" : "ghost"}
                  data-testid="ds-scheme-light"
                  onClick={() => setSchemeMode("light")}
                >
                  Light Mode
                </Button>
                <Button
                  type="button"
                  size="sm"
                  className="shrink-0 whitespace-nowrap"
                  variant={schemeMode === "dark" ? "default" : "ghost"}
                  data-testid="ds-scheme-dark"
                  onClick={() => setSchemeMode("dark")}
                >
                  Dark Mode
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {contrastEntries.map((entry) => (
                  <div
                    key={entry.id}
                    className="flex flex-col justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] p-2.5"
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
                        className="inline-flex shrink-0 items-center rounded-[var(--radius-pill)] border border-current/25 px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums"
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

              <div
                className="space-y-2.5 border-t border-[var(--border-subtle)] pt-3.5"
                data-testid="ds-material-contrast-audit"
              >
                <div>
                  <p className="text-xs font-semibold text-[var(--text-primary)]">
                    Alpha-Composited Liquid Mist WCAG 2.1 AA Audit
                  </p>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Translucent Chrome, Floating, and Overlay layers blended over worst-case Light (
                    #0D1B31 / #2D43D6) and Dark (#F4F6FB / #2D43D6) underlays.
                  </p>
                </div>
                <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  {materialContrastEntries.map((entry) => (
                    <div
                      key={entry.id}
                      className="flex flex-col justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] p-2.5"
                      style={{
                        backgroundColor: entry.compositedHex,
                        color: entry.foregroundHex,
                      }}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-[10px] font-bold tracking-wide uppercase opacity-80">
                            {entry.tierLabel} · Web {entry.webBlurPx}px / Flutter σ
                            {entry.flutterBlurSigma}
                          </p>
                          <p className="mt-0.5 text-xs font-semibold leading-snug">{entry.label}</p>
                          <p className="mt-0.5 font-mono text-[11px] opacity-90">
                            {entry.foregroundName} @ α={entry.alpha} over {entry.underlayName}
                          </p>
                        </div>
                        <span
                          className="inline-flex shrink-0 items-center rounded-[var(--radius-pill)] border border-current/25 px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums"
                          data-testid={`material-contrast-pill-${entry.id}`}
                        >
                          {entry.ratioFormatted} {entry.levelLabel}
                        </span>
                      </div>
                      <div className="flex items-center justify-between font-mono text-[10px] opacity-85">
                        <span>FG {entry.foregroundHex}</span>
                        <span>Blended {entry.compositedHex}</span>
                      </div>
                    </div>
                  ))}
                </div>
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
                <div className="divide-y divide-[var(--border-subtle)] rounded-[var(--radius-card)] border border-[var(--border-subtle)]">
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
                        className="h-3 rounded-[var(--radius-xs)] bg-[var(--accent-primary)]"
                        style={{ width: `${px * 4}px` }}
                      />
                    </div>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-2 pt-1 text-xs">
                  <div className="erp-surface-subtle rounded-[var(--radius-control)] p-2.5">
                    <p className="font-semibold text-[var(--text-primary)]">Radii</p>
                    <p className="mt-1 font-mono text-[11px] text-[var(--text-secondary)]">
                      Scale: {radii.xs}–{radii["2xl"]}px · pill
                      <br />
                      Card {radii.card}px · Dialog {radii.dialog}px · Sheet {radii.sheet}px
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

      {/* TAB 1B: Rounded Geometry */}
      {activeTab === "geometry" ? (
        <section
          id="ds-panel-geometry"
          role="tabpanel"
          aria-labelledby="ds-tab-geometry"
          className="space-y-3.5"
          data-testid="ds-panel-geometry"
        >
          <RoundedGeometryShowcase isMy={isMy} onOpenModal={() => setModalOpen(true)} />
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
                  <Button type="button" size="xs" variant="outline">
                    Extra Small (xs)
                  </Button>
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
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    data-testid="ds-open-drawer-btn"
                    onClick={() => setDrawerOpen(true)}
                  >
                    Open SlideOverDrawer
                  </Button>
                  <Button
                    ref={mistPopoverTriggerRef}
                    type="button"
                    variant="outline"
                    size="sm"
                    popoverTarget="ds-preview-mist-popover"
                    style={mistTriggerStyle}
                    onClick={syncMistPopoverFallback}
                    data-testid="ds-mist-popover-trigger"
                  >
                    Mist Popover
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    data-testid="ds-trigger-toast-btn"
                    onClick={() =>
                      pushToast({
                        title: "Liquid Mist Overlay Toast",
                        description:
                          "Top-layer notification using erp-mist-overlay with opaque fallback.",
                        variant: "info",
                      })
                    }
                  >
                    Trigger Toast
                  </Button>
                </div>
                <div
                  ref={mistPopoverRef}
                  id="ds-preview-mist-popover"
                  popover="auto"
                  data-erp-popover="true"
                  style={mistPopoverStyle}
                  data-testid="ds-mist-popover"
                  className="erp-mist-overlay w-64 max-w-[calc(100vw-2rem)] space-y-1.5 p-3 text-xs"
                >
                  <p className="font-semibold text-[var(--text-primary)]">
                    Native HTML Mist Popover
                  </p>
                  <p className="leading-relaxed text-[var(--text-secondary)]">
                    Uses top-layer{" "}
                    <code className="font-mono text-[11px]">[popover=&quot;auto&quot;]</code> with{" "}
                    <code className="font-mono text-[11px]">.erp-mist-overlay</code> blur (
                    {materials[schemeMode].overlay.webBlurPx}px) and Escape dismissal.
                  </p>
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
                <CardTitle>Search, Form Controls &amp; EmptyState</CardTitle>
                <CardDescription>
                  100% opaque controls following Global Rounded Geometry without unnecessary nested
                  field cards.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="space-y-1.5">
                  <Label htmlFor="ds-preview-search-pill">SearchInput (Pill 9999px)</Label>
                  <SearchInput
                    id="ds-preview-search-pill"
                    data-testid="ds-preview-search-pill"
                    value={previewSearchValue}
                    onChange={(event) => setPreviewSearchValue(event.target.value)}
                    onClear={() => setPreviewSearchValue("")}
                    clearLabel="Clear SKU search preview"
                    placeholder="Search SKU or Burmese product name..."
                  />
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="ds-preview-sku">Product SKU Filter (10px)</Label>
                    <Input
                      id="ds-preview-sku"
                      value={previewInputValue}
                      onChange={(event) => setPreviewInputValue(event.target.value)}
                      placeholder="Enter SKU or Burmese product name..."
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="ds-preview-branch">Branch Scope (10px)</Label>
                    <Select
                      id="ds-preview-branch"
                      data-testid="ds-preview-branch"
                      value={previewBranch}
                      onChange={(event) =>
                        setPreviewBranch(event.target.value as "YGN-MAIN" | "MDY-01" | "NPT-02")
                      }
                      className="w-full"
                    >
                      <option value="YGN-MAIN">Yangon Main Branch</option>
                      <option value="MDY-01">Mandalay Branch</option>
                      <option value="NPT-02">Naypyidaw Depot</option>
                    </Select>
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="ds-preview-textarea">Textarea Notes (14px)</Label>
                  <Textarea
                    id="ds-preview-textarea"
                    data-testid="ds-preview-textarea"
                    rows={2}
                    value={previewTextareaValue}
                    onChange={(event) => setPreviewTextareaValue(event.target.value)}
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-control-web)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-3 py-2">
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="flex items-center gap-2">
                      <Checkbox
                        id="ds-preview-low-stock"
                        data-testid="ds-preview-low-stock"
                        checked={previewLowStockOnly}
                        onChange={(event) => setPreviewLowStockOnly(event.target.checked)}
                      />
                      <label
                        htmlFor="ds-preview-low-stock"
                        className="cursor-pointer text-xs font-medium text-[var(--text-primary)]"
                      >
                        Low-stock only ({previewBranch})
                      </label>
                    </div>
                    <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-[var(--text-primary)]">
                      <Radio
                        data-testid="ds-preview-radio-cash"
                        name="ds-preview-method"
                        checked={previewPaymentMethod === "cash"}
                        onChange={() => setPreviewPaymentMethod("cash")}
                      />
                      <span>Cash</span>
                    </label>
                    <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-[var(--text-primary)]">
                      <Radio
                        data-testid="ds-preview-radio-kbzpay"
                        name="ds-preview-method"
                        checked={previewPaymentMethod === "kbzpay"}
                        onChange={() => setPreviewPaymentMethod("kbzpay")}
                      />
                      <span>KBZPay</span>
                    </label>
                  </div>
                  <div className="inline-flex items-center gap-2">
                    <Switch
                      id="ds-preview-switch"
                      data-testid="ds-preview-switch"
                      checked={previewAutoPrint}
                      aria-label="Auto-print POS receipt"
                      onCheckedChange={setPreviewAutoPrint}
                    />
                    <label
                      htmlFor="ds-preview-switch"
                      className="cursor-pointer text-xs font-medium text-[var(--text-primary)]"
                    >
                      Auto-print
                    </label>
                  </div>
                </div>
                <EmptyState
                  title="No matching records"
                  description={`Previewing empty state for query "${previewInputValue || "(empty)"}" (${previewBranch}).`}
                  actionLabel="Reset filter"
                  onAction={() => {
                    setPreviewInputValue("DW-CBL-25");
                    setPreviewSearchValue("Copper Cable");
                    setPreviewBranch("YGN-MAIN");
                    setPreviewLowStockOnly(true);
                  }}
                />
              </CardContent>
            </Card>
          </div>

          <Card variant="surface" data-testid="ds-filter-toolbar-preview">
            <CardHeader>
              <CardTitle>FilterToolbar Primitive</CardTitle>
              <CardDescription>
                Shared search, branch scope, and tabular count bar used across POS, Stock, Invoices,
                and Payments worklists.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <FilterToolbar
                searchValue={previewToolbarQuery}
                onSearchChange={setPreviewToolbarQuery}
                searchInputId="ds-toolbar-search"
                searchPlaceholder="Search SKU, invoice # or receipt..."
                searchLabel="Filter preview records"
                summaryText={`${previewLowStockOnly ? "14 low-stock" : "128 total"} · ${previewBranch}`}
                filters={
                  <Select
                    aria-label="Toolbar status filter"
                    value={previewBranch}
                    onChange={(event) =>
                      setPreviewBranch(event.target.value as "YGN-MAIN" | "MDY-01" | "NPT-02")
                    }
                  >
                    <option value="YGN-MAIN">Yangon Main</option>
                    <option value="MDY-01">Mandalay</option>
                    <option value="NPT-02">Naypyidaw</option>
                  </Select>
                }
                actions={
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setPreviewToolbarQuery("")}
                  >
                    Clear All
                  </Button>
                }
              />
            </CardContent>
          </Card>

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
                    className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-xs"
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
                <span>Token Contribution &amp; Sync Governance</span>
              </CardTitle>
              <CardDescription>
                Required CI gates keeping{" "}
                <code className="font-mono text-[11px]">packages/design-tokens</code>,{" "}
                <code className="font-mono text-[11px]">apps/web</code>, and{" "}
                <code className="font-mono text-[11px]">apps/mobile</code> in lockstep (
                <code className="font-mono text-[11px]">ADR-0010</code> &amp;{" "}
                <code className="font-mono text-[11px]">ADR-0011</code> Scoped Material Contract).
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-1.5 font-mono text-xs text-[var(--text-secondary)]">
              <p>1. Edit canonical values in packages/design-tokens/src/tokens.ts</p>
              <p>
                2. Run pnpm --filter @retail-erp/design-tokens generate (updates tokens.css &amp;
                app_tokens.g.dart)
              </p>
              <p>
                3. Enforce Scoped Material Contract: opaque operational ledgers, &le;{" "}
                {materials.maxActiveBlurRegions} active blur layers/viewport, Web &le;{" "}
                {materials.webMaxBlurPx}px, Flutter &sigma; &le; {materials.flutterMaxBlurSigma}
              </p>
              <p>
                4. Run pnpm --filter @retail-erp/design-tokens check:sync &amp; pnpm turbo run test
                (opaque + alpha-composited WCAG AA gate)
              </p>
              <p>5. Run dart format, flutter analyze, and flutter test in apps/mobile</p>
              <p>
                6. Enforce Global Rounded Geometry: use canonical --radius-* / AppRadius.* tokens (0
                sharp square corners or hardcoded border-radius)
              </p>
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
              {t("common.close")}
            </Button>
          </div>
        </div>
      </ModalDialog>

      <SlideOverDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title="SlideOverDrawer Liquid Mist Chrome"
        description="Sticky erp-mist-bar header & footer framing 100% opaque form fields."
        testId="ds-preview-drawer"
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setDrawerOpen(false)}>
              {t("common.close")}
            </Button>
          </div>
        }
      >
        <div className="space-y-3 text-xs">
          <Alert>
            <AlertTitle>Scoped Material Separation</AlertTitle>
            <AlertDescription>
              The drawer header and footer use <code>.erp-mist-bar</code>, while all inputs,
              selects, and invoice/branch details inside the scrollable body stay 100% solid.
            </AlertDescription>
          </Alert>
          <div className="space-y-1.5">
            <Label htmlFor="ds-drawer-sku">Opaque Drawer Input</Label>
            <Input
              id="ds-drawer-sku"
              value={previewInputValue}
              onChange={(event) => setPreviewInputValue(event.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ds-drawer-branch">Opaque Drawer Select</Label>
            <Select
              id="ds-drawer-branch"
              value={previewBranch}
              onChange={(event) =>
                setPreviewBranch(event.target.value as "YGN-MAIN" | "MDY-01" | "NPT-02")
              }
              className="w-full"
            >
              <option value="YGN-MAIN">Yangon Main Branch</option>
              <option value="MDY-01">Mandalay Branch</option>
              <option value="NPT-02">Naypyidaw Depot</option>
            </Select>
          </div>
          <div className="erp-surface-subtle space-y-2 rounded-[var(--radius-control)] p-3 text-[var(--text-secondary)]">
            <p className="font-semibold text-[var(--text-primary)]">
              Scroll Containment &amp; Accessibility Verification Notes
            </p>
            <p>
              Backdrop scrim uses <code>--mist-scrim-bg</code> and subtle{" "}
              <code>--mist-blur-scrim</code> ({materials.light.scrim.webBlurPx}px), automatically
              disabling blur under <code>prefers-reduced-transparency: reduce</code> and{" "}
              <code>prefers-contrast: more</code>.
            </p>
          </div>
        </div>
      </SlideOverDrawer>
    </div>
  );
}
