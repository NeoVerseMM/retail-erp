"use client";

import {
  DESIGN_SYSTEM_VERSION,
  breakpoints,
  breakpointTiers,
  componentSpecs,
  designPrinciples,
  foundationSwatches,
  iconography,
  layoutGrid,
  liquidGlass,
  materials,
  microSpacing,
  motion,
  radii,
  semanticColors,
  spacing,
  surfacePresets,
  touchTargets,
  typography,
  type TypographyRoleKey,
} from "@retail-erp/design-tokens";
import {
  Building2,
  CheckCircle2,
  ChevronDown,
  Compass,
  Copy,
  Download,
  Ellipsis,
  Layers,
  LayoutGrid,
  Palette,
  Pencil,
  Printer,
  Share2,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRef, useState, type CSSProperties } from "react";
import {
  EmptyState,
  FilterDropdown,
  FilterToolbar,
  MetricStrip,
  PageHeader,
  QuantityDisplay,
  StatusBadge,
  TableSkeleton,
} from "@/components/erp-ui";
import {
  GlassActionButton,
  GlassButtonGroup,
  GlassButtonGroupItem,
  GlassButtonGroupSeparator,
  GlassCard,
  GlassDatePicker,
  GlassDateRangePicker,
  GlassDropdownMenu,
  GlassDropdownMenuContent,
  GlassDropdownMenuItem,
  GlassDropdownMenuSeparator,
  GlassDropdownMenuTrigger,
  GlassMenu,
  GlassMenuCheckboxItem,
  GlassMenuContent,
  GlassMenuGroup,
  GlassMenuItem,
  GlassMenuLabel,
  GlassMenuRadioGroup,
  GlassMenuRadioItem,
  GlassMenuSeparator,
  GlassMenuSub,
  GlassMenuSubContent,
  GlassMenuSubTrigger,
  GlassMenuTrigger,
  GlassSurface,
} from "@/components/liquid-glass";
import { PermissionDeniedAlert, ResponsiveTableWrapper } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AppleBarcodeFillIcon,
  AppleDotsFillIcon,
  ApplePrinterFillIcon,
} from "@/components/ui/apple-fill-icons";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { Radio } from "@/components/ui/radio";
import { SearchInput } from "@/components/ui/search-input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { localizeStatus } from "@/i18n/helpers";
import { useI18n } from "@/i18n/i18n-provider";
import { useAuth } from "@/providers/auth-provider";
import { usePreferences } from "@/providers/preferences-provider";
import { useToast } from "@/providers/toast-provider";
import {
  TYPOGRAPHY_ROLE_CLASS_MAP,
  TYPOGRAPHY_ROLE_ORDER,
  V351_BUTTON_ALIGNMENT_TIERS,
  V351_SEMANTIC_SPACING_TOKENS,
  V351_SPACING_SCALE,
  buildContrastAudit,
  buildMaterialContrastAudit,
  createInitialStageSchemeState,
  reconcileStageSchemeWithGlobal,
  resolveEffectiveStageSchemeMode,
  selectStageSchemeOverride,
  type MistLayerTier,
  type PaletteSchemeMode,
  type StageSchemeState,
} from "./design-system-helpers";
import { BilingualValidationLab } from "./bilingual-validation-lab";
import { ColorUsageGuidelines } from "./color-usage-guidelines";
import { MotionShowcase } from "./motion-showcase";
import { RoundedGeometryShowcase } from "./rounded-geometry-showcase";

type ExplorerTabId =
  "foundations" | "geometry" | "motion" | "components" | "patterns" | "governance";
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
    summary: "Sticky AdminUtilityBar & floating top chrome",
  },
  floating: {
    id: "floating",
    label: "Floating Pill",
    className: "erp-mist-floating",
    summary: "Floating POS cart bars, utility action pills & docked controls",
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
  { id: "motion", labelEn: "Motion", labelMy: "လှုပ်ရှားမှုစနစ်" },
  { id: "components", labelEn: "Live Components", labelMy: "UI အစိတ်အပိုင်းများ" },
  { id: "patterns", labelEn: "Patterns & Catalog", labelMy: "ပုံစံနှင့် အစိတ်အပိုင်းစာရင်း" },
  { id: "governance", labelEn: "Guidelines & Governance", labelMy: "စံနှုန်းနှင့် ထိန်းသိမ်းမှု" },
];

const STATE_MATRIX_ROWS = [
  {
    state: "Loading",
    web: "TableSkeleton / disabled submit spinner",
    recovery: "Non-blocking feedback preserves surrounding chrome and filters",
  },
  {
    state: "Empty",
    web: "EmptyState with reset filter / primary create CTA",
    recovery: "One-click reset filters or create the first record",
  },
  {
    state: "Partial Data",
    web: "Server-computed subtotal / outstanding pills & QuantityDisplay",
    recovery: "Never infers pricing, tax, or stock math client-side",
  },
  {
    state: "Permission Denied",
    web: "PermissionDeniedAlert citing missing RBAC code",
    recovery: "Safe fallback navigation without broken controls or leaked actions",
  },
  {
    state: "Error / Retry",
    web: "Alert (variant='destructive') + Retry query button",
    recovery: "Preserves entered form state so staff never re-type",
  },
  {
    state: "Idempotent Checkout",
    web: "Idempotency-Key header + disabled pending submit button",
    recovery: "Safe single-click retry on transient network faults without double-charging",
  },
] as const;

const TABULAR_ALIGNMENT_SAMPLES = [
  { label: "Wholesale Cable Order (INV-2026-0412)", amount: "1,250,000.00 MMK" },
  { label: "Retail Counter Sale (INV-2026-0413)", amount: "12,450.50 MMK" },
  { label: "Service Fee Adjustment", amount: "990.00 MMK" },
  { label: "Credit Note Reversal", amount: "-2,500.00 MMK" },
] as const;

const LIVE_TABLE_PREVIEW_ROWS = [
  {
    sku: "DW-CBL-25",
    nameEn: "2.5mm Pure Copper Cable",
    nameMy: "၂.၅ မီလီမီတာ ကြေးနီဝါယာကြိုး",
    qty: "148.0",
    unitCode: "MTR",
    total: "177,600.00 MMK",
    status: "ACTIVE" as const,
    statusLabel: "In Stock",
    tone: "success" as const,
  },
  {
    sku: "DW-SW-02G",
    nameEn: "2-Gang Flush Wall Switch",
    nameMy: "နံရံကပ် ခလုတ် ၂ ခုတွဲ",
    qty: "12.3456",
    unitCode: "BOX",
    total: "45,600.00 MMK",
    status: "LOW_STOCK" as const,
    statusLabel: "Low Stock",
    tone: "warning" as const,
  },
] as const;

export function DesignSystemExplorer() {
  const { hasPermission } = useAuth();
  const { locale, t } = useI18n();
  const { resolvedTheme } = usePreferences();
  const { pushToast } = useToast();
  const isMy = locale === "MY";
  const canReadSettings = hasPermission("settings.read");

  const [activeTab, setActiveTab] = useState<ExplorerTabId>("foundations");
  const globalSchemeMode: PaletteSchemeMode = resolvedTheme === "DARK" ? "dark" : "light";
  const [schemeState, setSchemeState] = useState<StageSchemeState>(() =>
    createInitialStageSchemeState(globalSchemeMode),
  );
  const reconciledSchemeState = reconcileStageSchemeWithGlobal(schemeState, globalSchemeMode);
  if (reconciledSchemeState !== schemeState) {
    setSchemeState(reconciledSchemeState);
  }
  const schemeMode: PaletteSchemeMode = resolveEffectiveStageSchemeMode(
    reconciledSchemeState,
    globalSchemeMode,
  );

  function setSchemeMode(nextMode: PaletteSchemeMode): void {
    setSchemeState(selectStageSchemeOverride(globalSchemeMode, nextMode));
  }
  const [mistMode, setMistMode] = useState<MistFallbackSimulationMode>("standard");
  const [activeMistTier, setActiveMistTier] = useState<MistLayerTier>("chrome");
  const [previewInputValue, setPreviewInputValue] = useState("DW-CBL-25");
  const [previewInputInvalid, setPreviewInputInvalid] = useState(false);
  const [previewSearchValue, setPreviewSearchValue] = useState("Copper Cable");
  const [previewTextareaValue, setPreviewTextareaValue] = useState(
    "Verified closing balance notes for Yangon Main branch.",
  );
  const [previewBranch, setPreviewBranch] = useState<"YGN-MAIN" | "MDY-01" | "NPT-02">("YGN-MAIN");
  const [previewLowStockOnly, setPreviewLowStockOnly] = useState(true);
  const [previewPaymentMethod, setPreviewPaymentMethod] = useState<"cash" | "kbzpay">("cash");
  const [previewAutoPrint, setPreviewAutoPrint] = useState(true);
  const [previewToolbarQuery, setPreviewToolbarQuery] = useState("");
  const [previewButtonLoading, setPreviewButtonLoading] = useState(false);
  const [previewAlertApproved, setPreviewAlertApproved] = useState(false);
  const [previewSegmentedScope, setPreviewSegmentedScope] = useState<"7d" | "30d" | "90d">("30d");
  const [previewLiveTab, setPreviewLiveTab] = useState<"overview" | "ledger" | "audit">("overview");
  const [previewFilterChips, setPreviewFilterChips] = useState<readonly string[]>(["low-stock"]);
  const [previewTableMode, setPreviewTableMode] = useState<"stack" | "scroll">("stack");
  const [previewShowSkeleton, setPreviewShowSkeleton] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [confirmDialogOpen, setConfirmDialogOpen] = useState(false);
  const [previewNavMode, setPreviewNavMode] = useState<"detail" | "edit">("detail");
  const [previewStatusFilter, setPreviewStatusFilter] = useState<
    "ALL" | "PAID" | "UNPAID" | "OVERDUE"
  >("ALL");
  const [previewMenuSort, setPreviewMenuSort] = useState<"newest" | "amount">("newest");
  const [previewShowMyanmarSub, setPreviewShowMyanmarSub] = useState(true);
  const [previewDateFrom, setPreviewDateFrom] = useState("2026-12-01");
  const [previewDateTo, setPreviewDateTo] = useState("2026-12-10");
  const [previewPaymentDate, setPreviewPaymentDate] = useState("2026-12-10");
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

      {/* Unified Horizontal Tablist (wraps cleanly across 390px and 768px) */}
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2.5">
        <div
          role="tablist"
          aria-label={isMy ? "ဒီဇိုင်းစနစ် ကဏ္ဍများ" : "Design System sections"}
          className="erp-tablist erp-tablist--wrap gap-y-1.5"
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

        <div className="flex flex-wrap items-center gap-2" data-testid="ds-global-scheme-bar">
          <span className="erp-type-label text-[var(--text-secondary)]">
            {isMy ? "အရောင်အပြင်အဆင် နမူနာ" : "Stage Theme Preview"}
          </span>
          <SegmentedControl
            size="sm"
            ariaLabel={isMy ? "အရောင်အပြင်အဆင် ရွေးချယ်ရန်" : "Preview theme mode"}
            value={schemeMode}
            onChange={setSchemeMode}
            options={[
              { value: "light", label: "Light Mode", testId: "ds-scheme-light" },
              { value: "dark", label: "Dark Mode", testId: "ds-scheme-dark" },
            ]}
          />
        </div>
      </div>

      {/* TAB 1: Foundations & Tokens */}
      {activeTab === "foundations" ? (
        <section
          id="ds-panel-foundations"
          role="tabpanel"
          aria-labelledby="ds-tab-foundations"
          data-theme-preview={schemeMode}
          className="space-y-3.5 rounded-[var(--radius-xl)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-[var(--text-primary)] sm:p-4"
          data-testid="ds-panel-foundations"
        >
          <Card variant="surface" data-testid="ds-foundation-swatches">
            <CardHeader>
              <CardTitle>{isMy ? "အခြေခံ Foundation Colors ၅ ရောင်" : "Foundation Colors"}</CardTitle>
              <CardDescription>
                {isMy
                  ? "Royal Indigo, Periwinkle Sky, Ocean Teal, Cool Mist နှင့် Deep Slate စနစ်သုံး အရောင်အခြေခံ ၅ မျိုး။"
                  : "Core 5-color brand, accent, border, and ink foundation powering the Web Staff Admin ERP (Royal Indigo #2D43D6 shared as the Duwun Star brand anchor)."}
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
                      <div className="flex min-w-0 flex-wrap items-center justify-between gap-1">
                        <p className="erp-type-body-strong min-w-0 text-[var(--text-primary)]">
                          {swatch.name}
                        </p>
                        <code className="erp-type-label shrink-0 font-mono text-[var(--accent-interactive)]">
                          {swatch.hex}
                        </code>
                      </div>
                      <p className="erp-type-helper-text text-[var(--text-secondary)]">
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
              <div className="min-w-0">
                <CardTitle>
                  {isMy
                    ? `Liquid Mist v${DESIGN_SYSTEM_VERSION} ဖန်သားအလွှာများနှင့် Opaque စာရင်းဇယားစနစ်`
                    : `Liquid Mist v${DESIGN_SYSTEM_VERSION} Materials & Opaque Ledger Architecture`}
                </CardTitle>
                <CardDescription>
                  {isMy
                    ? "လုပ်ငန်းသုံး ကတ်များနှင့် စာရင်းဇယားများ 100% Opaque ဖြစ်ပြီး Floating Chrome နှင့် Overlay များသာ ကန့်သတ် Blur သုံးထားသည်။"
                    : "Scoped Material Contract (ADR-0011): 100% opaque operational data paired with bounded Liquid Mist floating chrome and solid fallbacks."}
                </CardDescription>
              </div>
              <SegmentedControl
                size="sm"
                ariaLabel="Liquid Mist fallback mode"
                value={mistMode}
                onChange={setMistMode}
                options={[
                  { value: "standard", label: "Standard Mist", testId: "ds-mist-mode-standard" },
                  {
                    value: "reduced-transparency",
                    label: "Reduced Transparency",
                    testId: "ds-mist-mode-reduced-transparency",
                  },
                  {
                    value: "high-contrast",
                    label: "High Contrast",
                    testId: "ds-mist-mode-high-contrast",
                  },
                ]}
              />
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                <SegmentedControl
                  size="sm"
                  ariaLabel="Preview Liquid Mist layer"
                  value={activeMistTier}
                  onChange={setActiveMistTier}
                  options={MIST_TIER_OPTIONS.map((tierOption) => ({
                    value: tierOption.id,
                    label: tierOption.label,
                    testId: `ds-mist-tier-${tierOption.id}`,
                  }))}
                />
                <p className="erp-type-caption font-mono text-[var(--text-secondary)]">
                  Active mode:{" "}
                  <span className="font-semibold text-[var(--text-primary)]">{mistMode}</span> ·{" "}
                  Layer cap: &le; {materials.maxActiveBlurRegions} blur regions/viewport
                </p>
              </div>

              <div
                data-testid="ds-mist-stage"
                data-theme-preview={schemeMode}
                data-mist-fallback={mistMode === "standard" ? undefined : mistMode}
                className="erp-mist-stage-backdrop relative overflow-hidden rounded-[var(--radius-card)] border border-[var(--border-subtle)] p-4"
              >
                <div className="grid gap-3 md:grid-cols-2">
                  <div
                    data-testid="ds-opaque-ledger-sample"
                    className="erp-surface-card rounded-[var(--radius-card)] p-3.5"
                  >
                    <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                      <StatusBadge status="FINALIZED" label="Layer A · 100% Opaque" tone="info" />
                      <span className="erp-type-caption shrink-0 font-mono text-[var(--text-muted)]">
                        blur: 0px
                      </span>
                    </div>
                    <p className="erp-type-body-strong font-myanmar mt-2 text-[var(--text-primary)]">
                      ဓူ၀ံကြယ် လျှပ်စစ်ပစ္စည်း
                    </p>
                    <p className="erp-type-helper-text mt-0.5 text-[var(--text-secondary)]">
                      POS product cards, financial tables, invoices, and inputs always stay 100%
                      solid for daylight legibility.
                    </p>
                    <div className="mt-2.5 flex min-w-0 flex-wrap items-baseline justify-between gap-2 border-t border-[var(--border-subtle)] pt-2">
                      <span className="erp-type-label text-[var(--text-secondary)]">
                        Line Subtotal
                      </span>
                      <span className="erp-type-financial-amount text-[var(--text-primary)]">
                        102,000 MMK
                      </span>
                    </div>
                  </div>

                  <div
                    data-testid="ds-live-mist-sample"
                    className={`${activeTierMeta.className} rounded-[var(--radius-card)] p-3.5`}
                  >
                    <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                      <StatusBadge
                        status="ACTIVE"
                        label={`Layer B · ${activeTierMeta.label}`}
                        tone="success"
                      />
                      <span className="erp-type-caption shrink-0 font-mono text-[var(--text-secondary)] tabular-nums">
                        {mistMode === "standard"
                          ? `Blur ${activeTierTokens.webBlurPx}px`
                          : "Opaque Fallback (0px)"}
                      </span>
                    </div>
                    <p className="erp-type-body-strong mt-2 text-[var(--text-primary)]">
                      {activeTierMeta.label} Material Preview
                    </p>
                    <p className="erp-type-helper-text mt-0.5 text-[var(--text-secondary)]">
                      {activeTierMeta.summary}. Alpha={activeTierTokens.alpha} ({schemeMode}) with
                      mandatory solid surface fallback when reduced transparency or high contrast is
                      enabled.
                    </p>
                    <div className="erp-type-caption mt-2.5 flex min-w-0 flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2 font-mono text-[var(--text-primary)] tabular-nums">
                      <span>Base {activeTierTokens.baseHex}</span>
                      <span>Fallback {activeTierTokens.fallbackHex}</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid gap-2.5 md:grid-cols-3">
                {MIST_TIER_OPTIONS.map((tierOption) => {
                  const layer = materials[schemeMode][tierOption.id];
                  const tierSat =
                    tierOption.id === "chrome"
                      ? liquidGlass.saturationBoost.webChrome
                      : tierOption.id === "floating"
                        ? liquidGlass.saturationBoost.webFloating
                        : liquidGlass.saturationBoost.webOverlay;
                  return (
                    <div
                      key={tierOption.id}
                      className="erp-surface-subtle rounded-[var(--radius-control)] p-2.5"
                    >
                      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                        <span className="erp-type-body-strong min-w-0 text-[var(--text-primary)]">
                          {tierOption.label}
                        </span>
                        <code className="erp-type-caption shrink-0 font-mono text-[var(--accent-interactive)]">
                          .{tierOption.className.split(" ")[0]}
                        </code>
                      </div>
                      <p className="erp-type-caption mt-1 font-mono text-[var(--text-secondary)] tabular-nums">
                        α={layer.alpha} · Blur {layer.webBlurPx}px · sat {tierSat}×
                      </p>
                    </div>
                  );
                })}
              </div>

              <div
                data-testid="ds-liquid-glass-v35-tokens"
                className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4"
              >
                <div className="erp-surface-subtle rounded-[var(--radius-control)] p-2.5">
                  <p className="erp-type-label text-[var(--text-primary)]">
                    Saturation Boost (--lg-sat-*)
                  </p>
                  <p className="erp-type-caption mt-1 font-mono text-[var(--text-secondary)] tabular-nums">
                    Chrome {liquidGlass.saturationBoost.webChrome}× · Float{" "}
                    {liquidGlass.saturationBoost.webFloating}× · Overlay{" "}
                    {liquidGlass.saturationBoost.webOverlay}×
                  </p>
                </div>
                <div className="erp-surface-subtle rounded-[var(--radius-control)] p-2.5">
                  <p className="erp-type-label text-[var(--text-primary)]">
                    Scroll-Edge Feather (--lg-scroll-edge-height)
                  </p>
                  <p className="erp-type-caption mt-1 font-mono text-[var(--text-secondary)] tabular-nums">
                    {liquidGlass.scrollEdgeHeightPx}px gradient fade · 0 extra blur
                  </p>
                </div>
                <div className="erp-surface-subtle rounded-[var(--radius-control)] p-2.5">
                  <p className="erp-type-label text-[var(--text-primary)]">
                    Specular Rim Alpha ({schemeMode})
                  </p>
                  <p className="erp-type-caption mt-1 font-mono text-[var(--text-secondary)] tabular-nums">
                    Top {liquidGlass.rim[schemeMode].topAlpha} (--lg-rim-top-alpha) · Edge{" "}
                    {liquidGlass.rim[schemeMode].edgeAlpha}
                  </p>
                </div>
                <div className="erp-surface-subtle rounded-[var(--radius-control)] p-2.5">
                  <p className="erp-type-label text-[var(--text-primary)]">
                    Optical Tempo (--lg-seg / --lg-popup)
                  </p>
                  <p className="erp-type-caption mt-1 font-mono text-[var(--text-secondary)] tabular-nums">
                    Segment {liquidGlass.timing.segmentedGlideMs}ms · Popup{" "}
                    {liquidGlass.timing.popupOpenMs}ms / {liquidGlass.timing.popupCloseMs}ms
                  </p>
                </div>
              </div>

              <p className="erp-surface-subtle erp-type-caption rounded-[var(--radius-control-web)] px-3 py-2 font-mono text-[var(--text-secondary)]">
                Guardrails: Max blur &le; {materials.webMaxBlurPx}px · Max{" "}
                {materials.maxActiveBlurRegions} active blur regions/viewport · Never animate
                backdrop-filter · Opaque fallback on reduced transparency
              </p>
            </CardContent>
          </Card>

          <Card variant="surface">
            <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <CardTitle className="flex items-center gap-1.5">
                  <Palette
                    className="size-4 shrink-0 text-[var(--accent-interactive)]"
                    aria-hidden="true"
                  />
                  <span>
                    {isMy
                      ? "အရောင်တိုကင်များနှင့် WCAG AA Contrast စစ်ဆေးမှု"
                      : "Semantic Color Tokens & Live WCAG 2.1 AA Audit"}
                  </span>
                </CardTitle>
                <CardDescription>
                  {isMy
                    ? "packages/design-tokens မှ Web CSS custom properties (generated/tokens.css) သို့ တိုက်ရိုက်ထုတ်ပေးထားသော တိုကင်များ။"
                    : "Single canonical Web token set compiled from packages/design-tokens to generated/tokens.css CSS custom properties."}
                </CardDescription>
              </div>
              <StatusBadge
                status="ACTIVE"
                label={`Preview: ${schemeMode === "dark" ? "True Dark Mode" : "Light Mode"}`}
                tone="info"
              />
            </CardHeader>
            <CardContent className="space-y-4">
              {schemeMode === "dark" ? (
                <div
                  data-testid="ds-true-dark-elevation-strip"
                  className="space-y-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3"
                >
                  <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                    <p className="erp-type-subsection-title text-[var(--text-primary)]">
                      Liquid Mist True Dark — Neutral Surface Hierarchy (Web CSS Tokens)
                    </p>
                    <code className="erp-type-caption font-mono text-[var(--accent-interactive)]">
                      #09090B → #111114 → #18181B → #202024 → #252529
                    </code>
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
                    {[
                      {
                        label: "Canvas",
                        hex: semanticColors.dark.canvas,
                        token: "--bg-canvas",
                      },
                      {
                        label: "Sidebar",
                        hex: surfacePresets.dark.bgSidebar.toUpperCase(),
                        token: "--bg-sidebar",
                      },
                      {
                        label: "Surface",
                        hex: semanticColors.dark.surface,
                        token: "--bg-surface",
                      },
                      {
                        label: "Subtle",
                        hex: semanticColors.dark.surfaceSubtle,
                        token: "--bg-surface-muted",
                      },
                      {
                        label: "Elevated",
                        hex: semanticColors.dark.surfaceElevated,
                        token: "--bg-surface-elevated",
                      },
                      {
                        label: "Nav Active",
                        hex: semanticColors.dark.accentSoft,
                        token: "--accent-soft-bg",
                      },
                    ].map((tier) => (
                      <div
                        key={tier.label}
                        className="min-w-0 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] p-2"
                        style={{ backgroundColor: tier.hex }}
                      >
                        <p className="erp-type-label text-[var(--text-primary)]">{tier.label}</p>
                        <p className="erp-type-caption mt-0.5 font-mono text-[var(--accent-interactive)]">
                          {tier.hex}
                        </p>
                        <p className="erp-type-caption truncate font-mono text-[var(--text-muted)]">
                          {tier.token}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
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
                    <div className="flex min-w-0 items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="erp-type-body-strong text-inherit">{entry.label}</p>
                        <p className="erp-type-caption mt-0.5 font-mono text-inherit opacity-90">
                          {entry.foregroundName} / {entry.backgroundName}
                        </p>
                      </div>
                      <span
                        className="erp-type-label inline-flex shrink-0 items-center rounded-[var(--radius-pill)] border border-current/25 px-1.5 py-0.5 font-mono text-inherit tabular-nums"
                        data-testid={`contrast-pill-${entry.id}`}
                      >
                        {entry.ratioFormatted} {entry.levelLabel}
                      </span>
                    </div>
                    <div className="erp-type-caption flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-0.5 font-mono text-inherit opacity-85">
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
                  <p className="erp-type-subsection-title text-[var(--text-primary)]">
                    Alpha-Composited Liquid Mist WCAG 2.1 AA Audit
                  </p>
                  <p className="erp-type-helper-text text-[var(--text-secondary)]">
                    Translucent Chrome, Floating, and Overlay layers blended over worst-case Light (
                    #0D1B31 / #2D43D6) and Dark (#FAFAFA / #2D43D6) underlays.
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
                      <div className="flex min-w-0 items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="erp-type-label text-inherit opacity-85">
                            {entry.tierLabel} · Blur {entry.webBlurPx}px
                          </p>
                          <p className="erp-type-body-strong mt-0.5 text-inherit">{entry.label}</p>
                          <p className="erp-type-caption mt-0.5 font-mono text-inherit opacity-90">
                            {entry.foregroundName} @ α={entry.alpha} over {entry.underlayName}
                          </p>
                        </div>
                        <span
                          className="erp-type-label inline-flex shrink-0 items-center rounded-[var(--radius-pill)] border border-current/25 px-1.5 py-0.5 font-mono text-inherit tabular-nums"
                          data-testid={`material-contrast-pill-${entry.id}`}
                        >
                          {entry.ratioFormatted} {entry.levelLabel}
                        </span>
                      </div>
                      <div className="erp-type-caption flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-0.5 font-mono text-inherit opacity-85">
                        <span>FG {entry.foregroundHex}</span>
                        <span>Blended {entry.compositedHex}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Neutral-First, Indigo-Led Color Usage Guidelines */}
          <ColorUsageGuidelines isMy={isMy} />

          {/* Typography Scale (All 15 Roles) + EN vs MY + Tabular Alignment */}
          <Card variant="surface" data-testid="ds-typography-showcase">
            <CardHeader>
              <CardTitle>
                {isMy
                  ? `v${DESIGN_SYSTEM_VERSION} စာလုံးပုံစံ ၁၅ မျိုး (Noto Sans + Noto Sans Myanmar) နှင့် ကိန်းဂဏန်းညီညာမှု`
                  : "Typography Scale (15 Semantic Roles), EN/MY Script Parity & Tabular Numerals"}
              </CardTitle>
              <CardDescription>
                Liquid Mist v3.5.1 Web Typography, Spacing &amp; Alignment Refactor unifies Latin (
                <code className="font-mono">Noto Sans</code>) and Myanmar (
                <code className="font-mono">Noto Sans Myanmar</code>) inside one{" "}
                <code className="font-mono">--font-family-base</code> font stack with zero language
                switching, heading line-height 1.45, button line-height 1.55, and body line-height{" "}
                {typography.myanmarLineHeight} to keep stacked diacritics unclipped.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Live EN vs MY & Mixed-Script Side-by-Side Comparison */}
              <div
                data-testid="ds-typography-en-my-comparison"
                className="grid gap-3 md:grid-cols-3"
              >
                <div className="erp-surface-subtle rounded-[var(--radius-control)] p-3">
                  <p className="erp-type-label text-[var(--text-secondary)]">English (Noto Sans)</p>
                  <p className="erp-type-section-title mt-1 text-[var(--text-primary)]">
                    2.5mm Pure Copper Cable
                  </p>
                  <p className="erp-type-body mt-1 text-[var(--text-secondary)]">
                    Authoritative server pricing and branch stock ledger with balanced letter
                    spacing.
                  </p>
                  <p className="erp-type-financial-amount mt-2 text-[var(--text-primary)]">
                    125,000.00 MMK
                  </p>
                </div>

                <div className="erp-surface-subtle rounded-[var(--radius-control)] p-3">
                  <p className="erp-type-label text-[var(--text-secondary)]">
                    Myanmar (Noto Sans Myanmar · 1.45 / 1.6)
                  </p>
                  <p className="erp-type-section-title font-myanmar mt-1 text-[var(--text-primary)]">
                    ၂.၅ မီလီမီတာ ကြေးနီဝါယာကြိုး
                  </p>
                  <p className="erp-type-body font-myanmar mt-1 text-[var(--text-secondary)]">
                    ဓူ၀ံကြယ် လျှပ်စစ်နှင့် အီလက်ထရောနစ် ပစ္စည်းဆိုင် — ထပ်ဆင့်ဗျည်းများ မပြတ်တောက်စေရန် 1.6 line-height
                    သုံးထားသည်။
                  </p>
                  <p className="erp-type-financial-amount font-myanmar mt-2 text-[var(--text-primary)]">
                    ၁၂၅,၀၀၀ ကျပ်
                  </p>
                </div>

                <div className="erp-surface-subtle rounded-[var(--radius-control)] p-3">
                  <p className="erp-type-label text-[var(--text-secondary)]">
                    Mixed Script (EN + MY Fallback)
                  </p>
                  <p className="erp-type-section-title font-myanmar mt-1 text-[var(--text-primary)]">
                    INV-2026-0412 · ဓူ၀ံကြယ် လျှပ်စစ်ပစ္စည်း
                  </p>
                  <p className="erp-type-body font-myanmar mt-1 text-[var(--text-secondary)]">
                    Branch YGN-MAIN · ဝယ်ယူသူ ကုန်ပစ္စည်းစာရင်း (48.0 MTR)
                  </p>
                  <p className="erp-type-financial-amount mt-2 text-[var(--text-primary)]">
                    1,250,000.00 MMK
                  </p>
                </div>
              </div>

              {/* Tabular Numeral & Decimal Alignment Specimen */}
              <div
                data-testid="ds-typography-tabular-specimen"
                className="erp-surface-subtle rounded-[var(--radius-control)] p-3"
              >
                <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2">
                  <div className="min-w-0">
                    <p className="erp-type-subsection-title text-[var(--text-primary)]">
                      Tabular Numeral &amp; Decimal Alignment
                    </p>
                    <p className="erp-type-helper-text text-[var(--text-secondary)]">
                      <code className="font-mono">.erp-type-financial-amount</code> enforces{" "}
                      <code className="font-mono">Noto Sans</code> +{" "}
                      <code className="font-mono">tabular-nums</code> so MMK decimals align
                      vertically.
                    </p>
                  </div>
                  <StatusBadge status="FINALIZED" label="NUMERIC(18,2)" tone="info" />
                </div>
                <div className="mt-2 divide-y divide-[var(--border-subtle)]">
                  {TABULAR_ALIGNMENT_SAMPLES.map((row) => (
                    <div
                      key={row.label}
                      className="flex min-w-0 flex-wrap items-baseline justify-between gap-2 py-1.5"
                    >
                      <span className="erp-type-body text-[var(--text-secondary)]">
                        {row.label}
                      </span>
                      <span className="erp-type-financial-amount text-right text-[var(--text-primary)]">
                        {row.amount}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* All 15 Canonical Semantic Roles */}
              <div className="divide-y divide-[var(--border-subtle)] rounded-[var(--radius-card)] border border-[var(--border-subtle)]">
                {TYPOGRAPHY_ROLE_ORDER.map((roleKey: TypographyRoleKey) => {
                  const token = typography.scale[roleKey];
                  const cssClass = TYPOGRAPHY_ROLE_CLASS_MAP[roleKey];
                  return (
                    <div
                      key={roleKey}
                      data-testid={`ds-type-role-${roleKey}`}
                      className="flex flex-col gap-1.5 px-3 py-2.5 lg:flex-row lg:items-center lg:justify-between"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <p className={cssClass}>
                          {token.displayName} —{" "}
                          {token.tabularNums ? "1,250,000.00 MMK" : "2.5mm Pure Copper Cable"}
                        </p>
                        <p className="erp-type-helper-text text-[var(--text-secondary)]">
                          {token.usage}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 lg:justify-end">
                        <code className="erp-type-caption rounded-[var(--radius-xs)] bg-[var(--bg-surface-muted)] px-1.5 py-0.5 font-mono text-[var(--accent-interactive)]">
                          .{cssClass}
                        </code>
                        <span className="erp-type-caption font-mono text-[var(--text-muted)] tabular-nums">
                          {roleKey} · {token.fontSizePx}/{token.lineHeightPx}px · w
                          {token.fontWeight} · track {token.letterSpacingPx}px · {token.colorRole} ·
                          MY {token.myanmarLineHeight} ·{" "}
                          {token.tabularNums ? "tabular-nums" : "proportional"}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Liquid Mist v3.5.1 · Single Unified Noto Sans Font Stack & Button/Icon Alignment Contract */}
              <div className="grid gap-3 lg:grid-cols-12">
                <div
                  data-testid="ds-v351-font-stack-contract"
                  className="erp-surface-subtle min-w-0 space-y-2.5 rounded-[var(--radius-control)] border border-[var(--border-subtle)] p-3 lg:col-span-5"
                >
                  <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                    <p className="erp-type-subsection-title text-[var(--text-primary)]">
                      v3.5.1 Single Unified Noto Sans Font Stack
                    </p>
                    <code className="erp-type-caption min-w-0 break-words font-mono text-[var(--accent-interactive)]">
                      --font-family-base
                    </code>
                  </div>
                  <p className="erp-type-helper-text text-[var(--text-secondary)]">
                    Eliminates EN vs MY font-family swaps. Latin-subset{" "}
                    <code className="font-mono">Noto Sans</code> leads for symmetric vertical
                    metrics across English, numerals, and icons while Myanmar codepoints
                    (U+1000–109F + Extended) resolve seamlessly from{" "}
                    <code className="font-mono">Noto Sans Myanmar</code>.
                  </p>
                  <div className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 font-mono">
                    <p className="erp-type-caption break-words text-[var(--text-primary)]">
                      --font-family-base: var(--font-noto-sans), var(--font-noto-sans-myanmar),
                      &quot;Noto Sans&quot;, &quot;Noto Sans Myanmar&quot;, sans-serif;
                    </p>
                    <p className="erp-type-caption mt-1 text-[var(--text-muted)]">
                      --font-sans-ui &amp; --font-myanmar-ui both alias --font-family-base (zero
                      language switching)
                    </p>
                  </div>
                  <div className="erp-type-caption flex flex-wrap gap-x-3 gap-y-1 text-[var(--text-secondary)] tabular-nums">
                    <span>Headings MY: 1.45</span>
                    <span>Buttons/Controls MY: 1.55</span>
                    <span>Body MY: 1.6</span>
                    <span>Myanmar Tracking: 0px</span>
                  </div>
                </div>

                <div
                  data-testid="ds-v351-button-alignment-contract"
                  className="erp-surface-subtle min-w-0 space-y-2.5 rounded-[var(--radius-control)] border border-[var(--border-subtle)] p-3 lg:col-span-7"
                >
                  <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                    <p className="erp-type-subsection-title text-[var(--text-primary)]">
                      v3.5.1 Button &amp; Icon Alignment Contract
                    </p>
                    <code className="erp-type-caption min-w-0 break-words font-mono text-[var(--accent-interactive)]">
                      min-block-size · whitespace-normal
                    </code>
                  </div>
                  <p className="erp-type-helper-text text-[var(--text-secondary)]">
                    Every <code className="font-mono">Button</code> uses{" "}
                    <code className="font-mono">inline-flex items-center justify-center</code>,{" "}
                    <code className="font-mono">min-block-size</code> (never fixed{" "}
                    <code className="font-mono">height</code>),{" "}
                    <code className="font-mono">whitespace-normal</code> wrapping, and{" "}
                    <code className="font-mono">shrink-0</code> centered Lucide icons so EN, MY, and
                    multi-line labels never clip or misalign.
                  </p>
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                    {V351_BUTTON_ALIGNMENT_TIERS.map((tier) => (
                      <div
                        key={tier.size}
                        data-testid={`ds-v351-btn-tier-${tier.size}`}
                        className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2"
                      >
                        <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-1">
                          <span className="erp-type-body-strong font-mono text-[var(--text-primary)]">
                            {tier.size}
                            {tier.variantProp === "default" ? " (default)" : ""}
                          </span>
                          <span className="erp-type-label font-mono text-[var(--accent-interactive)] tabular-nums">
                            {tier.minHeightPx}px
                          </span>
                        </div>
                        <p className="erp-type-caption mt-0.5 truncate font-mono text-[var(--text-muted)]">
                          {tier.heightToken}
                        </p>
                        <p className="erp-type-caption mt-1 text-[var(--text-secondary)] tabular-nums">
                          Pad {tier.paddingBlockPx}×{tier.paddingInlinePx}px · Icon{" "}
                          {tier.iconSizePx}px · Gap {tier.iconGapPx}px
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          <div className="grid gap-3.5 lg:grid-cols-12">
            <Card variant="surface" className="lg:col-span-5">
              <CardHeader>
                <CardTitle>
                  {isMy
                    ? "4px အကွာအဝေးစနစ် (space-0..16)၊ ထောင့်အဝိုင်းနှင့် Touch Targets"
                    : "4px Spatial Grid (space-0..space-16), Radii, Motion & Touch Floors"}
                </CardTitle>
                <CardDescription>
                  Liquid Mist v3.5.1 canonical 4px spacing scale (0px–64px) plus semantic spacing
                  categories, from {touchTargets.webFinePx}px fine desktop pointer to{" "}
                  {touchTargets.webCoarsePx}px coarse touch targets.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="space-y-1.5" data-testid="ds-v351-spacing-scale">
                  <div className="flex min-w-0 flex-wrap items-center justify-between gap-1">
                    <p className="erp-type-label text-[var(--text-secondary)]">
                      Canonical 4px Scale (--space-0 .. --space-16 · 0px–64px)
                    </p>
                    <span className="erp-type-caption font-mono text-[var(--text-muted)]">
                      {V351_SPACING_SCALE.length} steps
                    </span>
                  </div>
                  {V351_SPACING_SCALE.map((step) => (
                    <div key={step.token} className="flex min-w-0 items-center gap-2">
                      <span className="erp-type-caption w-16 shrink-0 font-mono text-[var(--text-secondary)]">
                        {step.token}
                      </span>
                      <span className="erp-type-caption w-10 shrink-0 font-mono text-[var(--text-muted)] tabular-nums">
                        {step.px}px
                      </span>
                      <div className="min-w-0 flex-1">
                        <div
                          className="h-2.5 max-w-full rounded-[var(--radius-xs)] bg-[var(--accent-primary)]"
                          style={{
                            width: step.px === 0 ? "2px" : `${step.px * 2}px`,
                            opacity: step.px === 0 ? 0.35 : 1,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                  <div className="grid gap-1.5 pt-1.5 sm:grid-cols-2">
                    {V351_SEMANTIC_SPACING_TOKENS.map((item) => (
                      <div
                        key={item.cssVar}
                        className="erp-surface-subtle rounded-[var(--radius-control-web)] px-2 py-1.5"
                      >
                        <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-1">
                          <code className="erp-type-caption truncate font-mono text-[var(--accent-interactive)]">
                            {item.cssVar}
                          </code>
                          <span className="erp-type-caption shrink-0 font-mono text-[var(--text-primary)] tabular-nums">
                            {item.value}
                          </span>
                        </div>
                        <p className="erp-type-caption text-[var(--text-muted)]">{item.role}</p>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="space-y-1.5 border-t border-[var(--border-subtle)] pt-2.5">
                  <p className="erp-type-label text-[var(--text-secondary)]">
                    Design-Token Aliases (packages/design-tokens)
                  </p>
                  {Object.entries(spacing).map(([key, px]) => (
                    <div key={key} className="flex min-w-0 items-center gap-2">
                      <span className="erp-type-caption w-12 shrink-0 font-mono text-[var(--text-secondary)]">
                        {key}
                      </span>
                      <span className="erp-type-caption w-10 shrink-0 font-mono text-[var(--text-muted)] tabular-nums">
                        {px}px
                      </span>
                      <div className="min-w-0 flex-1">
                        <div
                          className="h-2.5 max-w-full rounded-[var(--radius-xs)] bg-[var(--accent-interactive)]/75"
                          style={{ width: `${px * 4}px` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
                <div
                  data-testid="ds-micro-spacing-tokens"
                  className="space-y-1.5 border-t border-[var(--border-subtle)] pt-2.5"
                >
                  <p className="erp-type-label text-[var(--text-secondary)]">
                    {isMy ? "အသေးစိတ် Optical Micro-Spacers" : "Optical Micro-Spacers (2 / 6 / 10px)"}
                  </p>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { key: "px2", cssVar: "--space-2xs", px: microSpacing.px2 },
                        { key: "px6", cssVar: "--space-1-5", px: microSpacing.px6 },
                        { key: "px10", cssVar: "--space-2-5", px: microSpacing.px10 },
                      ] as const
                    ).map((item) => (
                      <div
                        key={item.key}
                        className="erp-surface-subtle min-w-0 rounded-[var(--radius-control-web)] p-2"
                      >
                        <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-1">
                          <span className="erp-type-body-strong font-mono text-[var(--text-primary)] tabular-nums">
                            {item.px}px
                          </span>
                          <span className="erp-type-caption font-mono text-[var(--text-muted)]">
                            {item.key}
                          </span>
                        </div>
                        <p className="erp-type-caption mt-0.5 truncate font-mono text-[var(--accent-interactive)]">
                          {item.cssVar}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <div className="erp-surface-subtle rounded-[var(--radius-control)] p-2.5">
                    <p className="erp-type-body-strong text-[var(--text-primary)]">Radii</p>
                    <p className="erp-type-caption mt-1 font-mono text-[var(--text-secondary)]">
                      Scale: {radii.xs}–{radii["2xl"]}px · pill
                      <br />
                      Card {radii.card}px · Dialog {radii.dialog}px · Sheet {radii.sheet}px
                    </p>
                  </div>
                  <div className="erp-surface-subtle rounded-[var(--radius-control)] p-2.5">
                    <p className="erp-type-body-strong text-[var(--text-primary)]">
                      Motion &amp; Targets
                    </p>
                    <p className="erp-type-caption mt-1 font-mono text-[var(--text-secondary)]">
                      {motion.instantMs}/{motion.microMs}/{motion.fastMs}/{motion.feedbackMs}/
                      {motion.normalMs}/{motion.moderateMs}/{motion.pageMs}ms · 4 curves
                      <br />
                      Pointer: {touchTargets.webFinePx}px fine · {touchTargets.webCoarsePx}px coarse
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* 5-Tier Responsive Breakpoint Showcase */}
            <Card variant="surface" className="lg:col-span-7" data-testid="ds-responsive-tiers">
              <CardHeader>
                <CardTitle>
                  {isMy
                    ? "Responsive Breakpoint အဆင့် ၅ ဆင့် (<640px မှ 1440px+)"
                    : "5-Tier Responsive Breakpoint Contract"}
                </CardTitle>
                <CardDescription>
                  Canonical layout tiers from{" "}
                  <code className="font-mono">@retail-erp/design-tokens</code> including{" "}
                  <code className="font-mono">wide:</code> ({breakpoints.wide}px+).
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="divide-y divide-[var(--border-subtle)] rounded-[var(--radius-card)] border border-[var(--border-subtle)]">
                  {breakpointTiers.map((tier) => (
                    <div
                      key={tier.id}
                      data-testid={`ds-breakpoint-tier-${tier.id}`}
                      className="flex flex-col gap-1 px-3 py-2 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="erp-type-body-strong text-[var(--text-primary)]">
                            {tier.label}
                          </span>
                          <code className="erp-type-caption rounded-[var(--radius-xs)] bg-[var(--bg-surface-muted)] px-1.5 py-0.5 font-mono text-[var(--accent-interactive)]">
                            {tier.key} ({tier.id})
                          </code>
                        </div>
                        <p className="erp-type-helper-text text-[var(--text-secondary)]">
                          {tier.usage}
                        </p>
                      </div>
                      <span className="erp-type-caption shrink-0 font-mono text-[var(--text-muted)] tabular-nums">
                        {tier.maxWidthPx === null
                          ? `>= ${tier.minWidthPx}px`
                          : `${tier.minWidthPx}–${tier.maxWidthPx}px`}
                      </span>
                    </div>
                  ))}
                </div>

                <div>
                  <p className="erp-type-label mb-1.5 text-[var(--text-secondary)]">
                    Live Responsive Grid (1 → 2 → 3 → 4 → 5 columns via{" "}
                    <code className="font-mono">wide:grid-cols-5</code>)
                  </p>
                  <div
                    data-testid="ds-responsive-live-grid"
                    className="grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 wide:grid-cols-5"
                  >
                    {breakpointTiers.map((tier) => (
                      <div
                        key={tier.id}
                        className="erp-surface-subtle rounded-[var(--radius-control-web)] border border-[var(--border-subtle)] p-2"
                      >
                        <p className="erp-type-label text-[var(--accent-interactive)]">
                          {tier.key}
                        </p>
                        <p className="erp-type-caption text-[var(--text-primary)]">{tier.label}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Iconography Scale, Alignment & 24-Column Responsive Grid */}
          <div className="grid gap-3.5 lg:grid-cols-12">
            <Card variant="surface" className="lg:col-span-6" data-testid="ds-iconography-showcase">
              <CardHeader>
                <CardTitle>
                  {isMy
                    ? "အိုင်ကွန် အရွယ်အစားစနစ်နှင့် တန်းညှိမှု စည်းမျဉ်း"
                    : "Iconography Scale & Optical Alignment"}
                </CardTitle>
                <CardDescription>
                  {isMy
                    ? "Lucide အိုင်ကွန် ၅ ဆင့် (12–20px)၊ အကွာအဝေး၊ well အရွယ်အစားနှင့် shrink-0 တန်းညှိမှု စံနှုန်းများ။"
                    : `Standardized 5-step icon scale (${iconography.size.xs}–${iconography.size.xl}px), wells (${iconography.well.sm}/${iconography.well.md}/${iconography.well.lg}px), and stroke ${iconography.stroke.default}/${iconography.stroke.emphasis}.`}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                  {(
                    [
                      { key: "xs", px: iconography.size.xs, iconClass: "size-3" },
                      { key: "sm", px: iconography.size.sm, iconClass: "size-3.5" },
                      { key: "md", px: iconography.size.md, iconClass: "size-4" },
                      { key: "lg", px: iconography.size.lg, iconClass: "size-[18px]" },
                      { key: "xl", px: iconography.size.xl, iconClass: "size-5" },
                    ] as const
                  ).map((step) => (
                    <div
                      key={step.key}
                      className="erp-surface-subtle flex flex-col items-center justify-between gap-1.5 rounded-[var(--radius-control-web)] p-2.5 text-center"
                    >
                      <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--accent-interactive)]">
                        <Layers className={`${step.iconClass} shrink-0`} aria-hidden="true" />
                      </span>
                      <div>
                        <p className="erp-type-label font-mono text-[var(--text-primary)]">
                          {step.key}
                        </p>
                        <p className="erp-type-caption font-mono text-[var(--text-muted)] tabular-nums">
                          {step.px}px
                        </p>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="grid gap-2 sm:grid-cols-2">
                  <div className="erp-surface-subtle space-y-1.5 rounded-[var(--radius-control)] p-2.5">
                    <p className="erp-type-body-strong text-[var(--text-primary)]">
                      {isMy ? "Gaps, Wells နှင့် Stroke" : "Gaps, Wells & Stroke"}
                    </p>
                    <p className="erp-type-caption font-mono text-[var(--text-secondary)] tabular-nums">
                      Gap: {iconography.gap.tight}/{iconography.gap.compact}/
                      {iconography.gap.default}/{iconography.gap.relaxed}px
                      <br />
                      Well: {iconography.well.sm}/{iconography.well.md}/{iconography.well.lg}px ·
                      Stroke: {iconography.stroke.default}/{iconography.stroke.emphasis}
                    </p>
                  </div>
                  <div className="erp-surface-subtle space-y-1.5 rounded-[var(--radius-control)] p-2.5">
                    <p className="erp-type-body-strong text-[var(--text-primary)]">
                      {isMy ? "တန်းညှိမှု စည်းမျဉ်း" : "Alignment Utilities"}
                    </p>
                    <div className="space-y-1">
                      <p className="erp-icon-text erp-type-caption text-[var(--text-secondary)]">
                        <CheckCircle2
                          className="size-3.5 text-[var(--status-success-fg)]"
                          aria-hidden="true"
                        />
                        <span>
                          <code className="font-mono">.erp-icon-text</code> single-line center
                        </span>
                      </p>
                      <p className="erp-icon-text-start erp-type-caption text-[var(--text-secondary)]">
                        <CheckCircle2
                          className="size-3.5 text-[var(--accent-interactive)]"
                          aria-hidden="true"
                        />
                        <span>
                          <code className="font-mono">.erp-icon-text-start</code> top-anchored
                          multi-line + <code className="font-mono">shrink-0</code>
                        </span>
                      </p>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card variant="surface" className="lg:col-span-6" data-testid="ds-layout-grid-showcase">
              <CardHeader>
                <CardTitle>
                  {isMy
                    ? "၂၄ ကော်လံ အကွက်ချစနစ်နှင့် Gutter အကွာအဝေး"
                    : `${layoutGrid.columns}-Column Layout Grid & Gutters`}
                </CardTitle>
                <CardDescription>
                  {isMy
                    ? ".erp-grid-24 ဖြင့် 1 → 12 → 24 ကော်လံသို့ မျက်နှာပြင်အလိုက် အလိုအလျောက် ပြောင်းလဲသည်။"
                    : "Adaptive .erp-grid-24 canvas scaling from 1 col (<768px) to 12 cols (md) and 24 cols (lg+)."}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="grid grid-cols-3 gap-2">
                  <div className="erp-surface-subtle rounded-[var(--radius-control-web)] p-2.5">
                    <p className="erp-type-label text-[var(--text-secondary)]">Columns</p>
                    <p className="erp-type-body-strong mt-0.5 font-mono text-[var(--text-primary)] tabular-nums">
                      {layoutGrid.columns} cols
                    </p>
                    <p className="erp-type-caption font-mono text-[var(--text-muted)]">
                      --grid-columns
                    </p>
                  </div>
                  <div className="erp-surface-subtle rounded-[var(--radius-control-web)] p-2.5">
                    <p className="erp-type-label text-[var(--text-secondary)]">Gutters</p>
                    <p className="erp-type-body-strong mt-0.5 font-mono text-[var(--text-primary)] tabular-nums">
                      {layoutGrid.guttersPx.compact}/{layoutGrid.guttersPx.standard}/
                      {layoutGrid.guttersPx.wide}px
                    </p>
                    <p className="erp-type-caption font-mono text-[var(--text-muted)]">
                      compact / std / wide
                    </p>
                  </div>
                  <div className="erp-surface-subtle rounded-[var(--radius-control-web)] p-2.5">
                    <p className="erp-type-label text-[var(--text-secondary)]">Max Width</p>
                    <p className="erp-type-body-strong mt-0.5 font-mono text-[var(--text-primary)] tabular-nums">
                      {layoutGrid.maxWidthPx.workspace}/{layoutGrid.maxWidthPx.console}
                    </p>
                    <p className="erp-type-caption font-mono text-[var(--text-muted)]">
                      ERP / Console px
                    </p>
                  </div>
                </div>

                <div className="space-y-2">
                  <p className="erp-type-label text-[var(--text-secondary)]">
                    Live <code className="font-mono">.erp-grid-24</code> Splits (14+10 &amp; 8+8+8)
                  </p>
                  <div className="erp-grid-24">
                    <div className="erp-surface-subtle col-span-1 min-w-0 rounded-[var(--radius-control-web)] border border-[var(--border-subtle)] px-2.5 py-2 md:col-span-7 lg:col-span-14">
                      <p className="erp-type-caption font-mono text-[var(--accent-interactive)]">
                        14 / 24 · Primary Worklist
                      </p>
                    </div>
                    <div className="erp-surface-subtle col-span-1 min-w-0 rounded-[var(--radius-control-web)] border border-[var(--border-subtle)] px-2.5 py-2 md:col-span-5 lg:col-span-10">
                      <p className="erp-type-caption font-mono text-[var(--text-secondary)]">
                        10 / 24 · Summary Rail
                      </p>
                    </div>
                    <div className="erp-surface-subtle col-span-1 min-w-0 rounded-[var(--radius-control-web)] border border-[var(--border-subtle)] px-2.5 py-2 md:col-span-4 lg:col-span-8">
                      <p className="erp-type-caption font-mono text-[var(--text-secondary)]">
                        8 / 24
                      </p>
                    </div>
                    <div className="erp-surface-subtle col-span-1 min-w-0 rounded-[var(--radius-control-web)] border border-[var(--border-subtle)] px-2.5 py-2 md:col-span-4 lg:col-span-8">
                      <p className="erp-type-caption font-mono text-[var(--text-secondary)]">
                        8 / 24
                      </p>
                    </div>
                    <div className="erp-surface-subtle col-span-1 min-w-0 rounded-[var(--radius-control-web)] border border-[var(--border-subtle)] px-2.5 py-2 md:col-span-4 lg:col-span-8">
                      <p className="erp-type-caption font-mono text-[var(--text-secondary)]">
                        8 / 24
                      </p>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Dedicated Accessibility Specimens */}
          <Card variant="surface" data-testid="ds-accessibility-specimens">
            <CardHeader>
              <CardTitle>
                {isMy
                  ? "Accessibility စံနှုန်း နမူနာများ (Focus, Touch Targets, Fallbacks & Myanmar)"
                  : "Accessibility Specimens: Focus Rings, Touch Floors, Fallbacks & Myanmar Clearance"}
              </CardTitle>
              <CardDescription>
                Interactive verification for keyboard focus visibility, coarse/fine touch targets,
                transparency/contrast fallbacks, and Myanmar stacked diacritic clearance.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3 md:grid-cols-2">
              <div
                data-testid="ds-a11y-focus-ring"
                className="erp-surface-subtle space-y-2 rounded-[var(--radius-control)] p-3"
              >
                <p className="erp-type-subsection-title text-[var(--text-primary)]">
                  Keyboard :focus-visible Ring (--focus-ring)
                </p>
                <p className="erp-type-helper-text text-[var(--text-secondary)]">
                  Tab across interactive controls to verify high-contrast 2px outline with 2px
                  offset in both Light and Dark themes.
                </p>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <Button type="button" size="sm">
                    Tab Focus Target
                  </Button>
                  <Input
                    aria-label="Focus ring specimen input"
                    defaultValue="Focus Ring Check"
                    className="w-full max-w-44"
                  />
                </div>
              </div>

              <div
                data-testid="ds-a11y-touch-targets"
                className="erp-surface-subtle space-y-2 rounded-[var(--radius-control)] p-3"
              >
                <p className="erp-type-subsection-title text-[var(--text-primary)]">
                  Pointer &amp; Touch Target Floors
                </p>
                <p className="erp-type-helper-text text-[var(--text-secondary)]">
                  WCAG 2.2 fine desktop pointer floor {touchTargets.webFinePx}px and coarse touch
                  viewport floor {touchTargets.webCoarsePx}px (tablet/phone Web POS).
                </p>
                <div className="flex flex-wrap items-end gap-3 pt-1">
                  <div className="flex flex-col items-center gap-1">
                    <span className="erp-type-caption inline-flex size-6 items-center justify-center rounded-[var(--radius-xs)] border border-[var(--accent-interactive)] bg-[var(--accent-soft-bg)] font-mono text-[var(--accent-interactive)]">
                      {touchTargets.webFinePx}
                    </span>
                    <span className="erp-type-caption text-[var(--text-muted)]">Fine px</span>
                  </div>
                  <div className="flex flex-col items-center gap-1">
                    <span className="erp-type-caption inline-flex size-11 items-center justify-center rounded-[var(--radius-sm)] border border-[var(--accent-interactive)] bg-[var(--accent-soft-bg)] font-mono text-[var(--accent-interactive)]">
                      {touchTargets.webCoarsePx}
                    </span>
                    <span className="erp-type-caption text-[var(--text-muted)]">Coarse px</span>
                  </div>
                </div>
              </div>

              <div
                data-testid="ds-a11y-reduced-motion"
                className="erp-surface-subtle space-y-1.5 rounded-[var(--radius-control)] p-3"
              >
                <p className="erp-type-subsection-title text-[var(--text-primary)]">
                  Reduced Motion, Reduced Transparency, High Contrast &amp; Forced Colors
                </p>
                <p className="erp-type-helper-text text-[var(--text-secondary)]">
                  <code className="font-mono">prefers-reduced-motion: reduce</code> collapses{" "}
                  <code className="font-mono">--lg-seg-duration</code>,{" "}
                  <code className="font-mono">--lg-popup-open</code>,{" "}
                  <code className="font-mono">--lg-popup-close</code>, Switch stretch, and WebGL2
                  pointer catchlight tracking; mist surfaces switch to solid{" "}
                  <code className="font-mono">--bg-surface-solid</code> under{" "}
                  <code className="font-mono">prefers-reduced-transparency</code>,{" "}
                  <code className="font-mono">prefers-contrast: more</code>, and{" "}
                  <code className="font-mono">forced-colors: active</code>.
                </p>
              </div>

              <div
                data-testid="ds-a11y-myanmar-clearance"
                className="erp-surface-subtle space-y-2 rounded-[var(--radius-control)] p-3"
              >
                <p className="erp-type-subsection-title text-[var(--text-primary)]">
                  Myanmar Stacked Diacritic Clearance
                </p>
                <div className="grid gap-2 sm:grid-cols-2">
                  <div className="rounded-[var(--radius-sm)] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] p-2">
                    <p className="erp-type-label text-[var(--status-danger-fg)]">
                      Avoid: line-height 1.0
                    </p>
                    <p
                      className="font-myanmar mt-1 overflow-hidden text-[var(--text-primary)]"
                      style={{ fontSize: "15px", lineHeight: 1.0 }}
                    >
                      ကြေးနီဝါယာကြိုး · ဓူ၀ံကြယ်
                    </p>
                  </div>
                  <div className="rounded-[var(--radius-sm)] border border-[var(--status-success-border)] bg-[var(--status-success-bg)] p-2">
                    <p className="erp-type-label text-[var(--status-success-fg)]">
                      Safe: 1.45 Heading / 1.6 Body
                    </p>
                    <p className="erp-type-section-title font-myanmar mt-1 text-[var(--text-primary)]">
                      ကြေးနီဝါယာကြိုး · ဓူ၀ံကြယ်
                    </p>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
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

      {/* TAB 1C: Motion System */}
      {activeTab === "motion" ? (
        <section
          id="ds-panel-motion"
          role="tabpanel"
          aria-labelledby="ds-tab-motion"
          data-theme-preview={schemeMode}
          className="space-y-3.5 rounded-[var(--radius-xl)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-[var(--text-primary)] sm:p-4"
          data-testid="ds-panel-motion"
        >
          <MotionShowcase isMy={isMy} />
        </section>
      ) : null}

      {/* TAB 2: Live Components */}
      {activeTab === "components" ? (
        <section
          id="ds-panel-components"
          role="tabpanel"
          aria-labelledby="ds-tab-components"
          data-theme-preview={schemeMode}
          className="space-y-3.5 rounded-[var(--radius-xl)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-[var(--text-primary)] sm:p-4"
          data-testid="ds-panel-components"
        >
          <div className="grid gap-3.5 lg:grid-cols-2">
            <Card variant="surface">
              <CardHeader>
                <CardTitle>Button Hierarchy, Loading &amp; Overlay Triggers</CardTitle>
                <CardDescription>
                  Bound to <code className="erp-type-caption font-mono">--accent-primary</code>,{" "}
                  <code className="erp-type-caption font-mono">--status-danger-solid</code>,{" "}
                  <code className="erp-type-caption font-mono">--border-default</code>, and{" "}
                  <code className="erp-type-caption font-mono">--focus-ring</code>.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Button type="button">Primary</Button>
                  <Button type="button" variant="glass" data-testid="ds-preview-glass-btn">
                    Clear Glass
                  </Button>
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
                  <GlassActionButton
                    label="Post Invoice"
                    pendingLabel="Posting..."
                    doneLabel="Posted"
                    resetAfter={2600}
                    testId="ds-preview-glass-action-btn"
                    onAction={async () => {
                      await new Promise((resolve) => window.setTimeout(resolve, 650));
                    }}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    loading={previewButtonLoading}
                    data-testid="ds-preview-loading-btn"
                    onClick={() => setPreviewButtonLoading((prev) => !prev)}
                  >
                    {previewButtonLoading ? "Saving..." : "Toggle Loading"}
                  </Button>
                  <Button type="button" disabled>
                    Disabled
                  </Button>
                </div>
                <div
                  data-testid="ds-floating-pill-hierarchy"
                  className="flex flex-wrap items-center gap-2 border-t border-[var(--border-subtle)] pt-2.5"
                >
                  <Button type="button" variant="floating" size="sm" className="gap-1.5">
                    <AppleBarcodeFillIcon className="size-3.5 text-[var(--icon-signal-success)]" />
                    <span>Floating (Scan)</span>
                  </Button>
                  <Button type="button" variant="floating" size="sm" className="gap-1.5">
                    <ApplePrinterFillIcon className="size-3.5 text-[var(--icon-signal-info)]" />
                    <span>Floating (Print)</span>
                  </Button>
                  <Button type="button" variant="floatingGlass" size="sm" className="gap-1.5">
                    <AppleDotsFillIcon className="size-3.5" />
                    <span>Floating Glass</span>
                  </Button>
                  <Button type="button" variant="floatingDanger" size="sm" className="gap-1.5">
                    <X className="size-3.5" aria-hidden="true" />
                    <span>Floating Danger</span>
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
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    data-testid="ds-trigger-toast-success-btn"
                    onClick={() =>
                      pushToast({
                        title: "Invoice Finalized",
                        description: "Branch stock updated in base units on YGN-MAIN cash drawer.",
                        variant: "success",
                      })
                    }
                  >
                    Success Toast
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    data-testid="ds-trigger-toast-warning-btn"
                    onClick={() =>
                      pushToast({
                        title: "Low Stock Threshold Reached",
                        description: "2.5mm Pure Copper Cable dropped to 8.0 PCS at Yangon Main.",
                        variant: "warning",
                      })
                    }
                  >
                    Warning Toast
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    data-testid="ds-trigger-toast-error-btn"
                    onClick={() =>
                      pushToast({
                        title: "Cash Drawer Closed",
                        description:
                          "Open a register cash drawer session before finalizing counter sales.",
                        variant: "error",
                        durationMs: 5000,
                      })
                    }
                  >
                    Error Toast
                  </Button>
                </div>
                <div
                  ref={mistPopoverRef}
                  id="ds-preview-mist-popover"
                  popover="auto"
                  data-erp-popover="true"
                  style={mistPopoverStyle}
                  data-testid="ds-mist-popover"
                  className="erp-mist-overlay erp-lg-host w-64 max-w-[calc(100vw-2rem)] space-y-1.5 overflow-hidden p-3"
                >
                  <GlassSurface kind="frosted" radius={18} />
                  <p className="erp-type-body-strong text-[var(--text-primary)]">
                    Native HTML Mist Popover
                  </p>
                  <p className="erp-type-helper-text text-[var(--text-secondary)]">
                    Uses top-layer{" "}
                    <code className="erp-type-caption font-mono">[popover=&quot;auto&quot;]</code>{" "}
                    with <code className="erp-type-caption font-mono">.erp-mist-overlay</code> blur
                    ({materials[schemeMode].overlay.webBlurPx}px) and Escape dismissal.
                  </p>
                </div>
              </CardContent>
            </Card>

            <Card variant="surface" data-testid="ds-status-badge-showcase">
              <CardHeader>
                <CardTitle>{t("designSystem.statusSectionTitle")}</CardTitle>
                <CardDescription>{t("designSystem.statusSectionDesc")}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {/* 1. All 5 Semantic Tones (sm) with realistic Duwun Star statuses */}
                <div className="space-y-2">
                  <p className="erp-type-label text-[var(--text-secondary)]">
                    {t("designSystem.statusTonesHeading")}
                  </p>
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusBadge status="FINALIZED" />
                      <StatusBadge status="POSTED" />
                      <StatusBadge status="ACTIVE" />
                      <StatusBadge status="LIVE" />
                      <StatusBadge status="UAT" />
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusBadge status="LOW_STOCK" />
                      <StatusBadge status="PENDING" />
                      <StatusBadge status="DEMO" />
                      <StatusBadge status="VOIDED" />
                      <StatusBadge status="OVERDUE" />
                      <StatusBadge status="FAILED" />
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusBadge status="DRAFT" />
                      <StatusBadge status="ARCHIVED" />
                      <StatusBadge status="INACTIVE" />
                    </div>
                  </div>
                </div>

                {/* 2. Size Comparison (sm vs md) & Light / Dark Border Parity */}
                <div
                  data-testid="ds-status-badge-sizes"
                  className="space-y-2 border-t border-[var(--border-subtle)] pt-2.5"
                >
                  <p className="erp-type-label text-[var(--text-secondary)]">
                    {t("designSystem.statusSizesHeading")}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge status="FINALIZED" size="sm" />
                    <StatusBadge status="FINALIZED" size="md" />
                    <StatusBadge status="LOW_STOCK" size="sm" />
                    <StatusBadge status="LOW_STOCK" size="md" />
                    <StatusBadge status="OVERDUE" size="sm" />
                    <StatusBadge status="OVERDUE" size="md" />
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <div
                      data-theme-preview="light"
                      className="rounded-[var(--radius-control-web)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2"
                    >
                      <p className="erp-type-caption mb-1.5 font-mono text-[var(--text-muted)]">
                        Light · Neutral pill + filled glyph
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <StatusBadge status="ACTIVE" />
                        <StatusBadge status="UAT" />
                        <StatusBadge status="PENDING" />
                        <StatusBadge status="FAILED" />
                        <StatusBadge status="DRAFT" />
                      </div>
                    </div>
                    <div
                      data-theme-preview="dark"
                      className="rounded-[var(--radius-control-web)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2"
                    >
                      <p className="erp-type-caption mb-1.5 font-mono text-[var(--text-muted)]">
                        Dark · Neutral pill + filled glyph
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <StatusBadge status="ACTIVE" />
                        <StatusBadge status="UAT" />
                        <StatusBadge status="PENDING" />
                        <StatusBadge status="FAILED" />
                        <StatusBadge status="DRAFT" />
                      </div>
                    </div>
                  </div>
                </div>

                {/* 3. Bilingual EN / MY Comparison & Long-Label Responsive Wrapping */}
                <div
                  data-testid="ds-status-badge-bilingual"
                  className="grid gap-2 border-t border-[var(--border-subtle)] pt-2.5 sm:grid-cols-2"
                >
                  <div className="erp-surface-subtle space-y-1.5 rounded-[var(--radius-control-web)] p-2.5">
                    <p className="erp-type-label text-[var(--text-secondary)]">
                      {t("designSystem.statusBilingualHeading")}
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusBadge status="FINALIZED" label={localizeStatus("FINALIZED", "EN")} />
                      <StatusBadge
                        status="FINALIZED"
                        label={localizeStatus("FINALIZED", "MY")}
                        lang="my"
                        className="font-myanmar"
                      />
                      <StatusBadge
                        status="LOW_STOCK"
                        label={localizeStatus("LOW_STOCK", "MY")}
                        lang="my"
                        className="font-myanmar"
                      />
                      <StatusBadge
                        status="ARCHIVED"
                        label={localizeStatus("ARCHIVED", "MY")}
                        lang="my"
                        className="font-myanmar"
                      />
                    </div>
                  </div>
                  <div
                    data-testid="ds-status-badge-wrapping"
                    className="erp-surface-subtle space-y-1.5 rounded-[var(--radius-control-web)] p-2.5"
                  >
                    <p className="erp-type-label text-[var(--text-secondary)]">
                      {t("designSystem.statusWrappingHeading")}
                    </p>
                    <div className="flex max-w-full flex-wrap items-center gap-1.5">
                      <StatusBadge
                        status="PENDING_VARIANCE_REVIEW"
                        className="max-w-full whitespace-normal"
                      />
                      <StatusBadge
                        status="BANK_TRANSFER"
                        className="max-w-full whitespace-normal"
                      />
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Comprehensive Bilingual EN / MY / Mixed Component Validation Lab (v3.5.1) */}
          <BilingualValidationLab isMy={isMy} />

          {/* Full-Page Navigation, Breadcrumbs, Create/Edit & Lightweight Overlays */}
          <Card variant="surface" data-testid="ds-full-page-navigation-showcase">
            <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <CardTitle>{t("designSystem.navSectionTitle")}</CardTitle>
                <CardDescription>{t("designSystem.navSectionDesc")}</CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <SegmentedControl
                  size="sm"
                  ariaLabel="Full-page navigation pattern preview"
                  value={previewNavMode}
                  onChange={setPreviewNavMode}
                  options={[
                    {
                      value: "detail",
                      label: t("detailNav.productDetails"),
                      testId: "ds-nav-mode-detail",
                    },
                    {
                      value: "edit",
                      label: t("detailNav.editRecord"),
                      testId: "ds-nav-mode-edit",
                    },
                  ]}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  data-testid="ds-open-confirm-dialog-btn"
                  onClick={() => setConfirmDialogOpen(true)}
                >
                  {t("designSystem.navConfirmTrigger")}
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid gap-3 lg:grid-cols-12">
                {/* Live Full-Page Detail / Create-Edit Preview */}
                <div className="erp-surface-subtle space-y-3 rounded-[var(--radius-card)] border border-[var(--border-subtle)] p-3 lg:col-span-8">
                  <p className="erp-type-label text-[var(--accent-interactive)]">
                    {previewNavMode === "detail"
                      ? t("designSystem.navDetailPreviewHeading")
                      : t("designSystem.navFormPreviewHeading")}
                  </p>
                  <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
                    <PageHeader
                      compact
                      headerBreakpoint="none"
                      backHref="/admin/catalog"
                      backLabel={t("detailNav.backToList")}
                      breadcrumbs={
                        previewNavMode === "detail"
                          ? [
                              { label: t("nav.catalog"), href: "/admin/catalog" },
                              { label: "DW-CBL-25" },
                            ]
                          : [
                              { label: t("nav.catalog"), href: "/admin/catalog" },
                              { label: "DW-CBL-25", href: "/admin/catalog" },
                              { label: t("actions.edit") },
                            ]
                      }
                      title={
                        previewNavMode === "detail"
                          ? "2.5mm Pure Copper Cable"
                          : `${t("actions.edit")} — DW-CBL-25`
                      }
                      subtitle={
                        previewNavMode === "detail"
                          ? "SKU DW-CBL-25 · ၂.၅ မီလီမီတာ ကြေးနီဝါယာကြိုး · Base unit: MTR"
                          : t("detailNav.unsavedChangesWarning")
                      }
                      badge={
                        previewNavMode === "detail" ? (
                          <StatusBadge status="ACTIVE" size="md" />
                        ) : (
                          <StatusBadge status="DRAFT" size="sm" />
                        )
                      }
                      actions={
                        previewNavMode === "detail" ? (
                          <Button type="button" size="sm" onClick={() => setPreviewNavMode("edit")}>
                            {t("detailNav.editRecord")}
                          </Button>
                        ) : (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => setPreviewNavMode("detail")}
                            >
                              {t("common.cancel")}
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              onClick={() => {
                                setPreviewNavMode("detail");
                                pushToast({
                                  title: t("settings.savedTitle"),
                                  description: "Returned cleanly to record detail view.",
                                  variant: "success",
                                });
                              }}
                            >
                              {t("actions.saveChanges")}
                            </Button>
                          </div>
                        )
                      }
                    />
                    {previewNavMode === "detail" ? (
                      <div className="mt-2.5 grid gap-2 border-t border-[var(--border-subtle)] pt-2.5 sm:grid-cols-3">
                        <div className="erp-surface-subtle rounded-[var(--radius-control-web)] p-2">
                          <p className="erp-type-label text-[var(--text-muted)]">
                            {t("detailNav.pricingSummary")}
                          </p>
                          <p className="erp-type-body-strong mt-0.5 tabular-nums">1,200.00 MMK</p>
                        </div>
                        <div className="erp-surface-subtle rounded-[var(--radius-control-web)] p-2">
                          <p className="erp-type-label text-[var(--text-muted)]">
                            {t("detailNav.inventoryAvailability")}
                          </p>
                          <p className="erp-type-body-strong mt-0.5 tabular-nums">148.0 MTR</p>
                        </div>
                        <div className="erp-surface-subtle rounded-[var(--radius-control-web)] p-2">
                          <p className="erp-type-label text-[var(--text-muted)]">
                            {t("detailNav.linkedSuppliers")}
                          </p>
                          <p className="erp-type-body-strong mt-0.5">2 Preferred</p>
                        </div>
                      </div>
                    ) : (
                      <div className="mt-2.5 flex min-w-0 flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2.5">
                        <p className="erp-type-helper-text text-[var(--text-secondary)]">
                          Full-page forms preserve browser Back/Forward history, deep-link URLs, and
                          unconstrained multi-column editing without drawer crowding.
                        </p>
                      </div>
                    )}
                  </div>
                </div>

                {/* Valid Remaining Overlays Contract */}
                <div className="erp-surface-subtle flex flex-col justify-between gap-2.5 rounded-[var(--radius-card)] border border-[var(--border-subtle)] p-3 lg:col-span-4">
                  <div className="space-y-2">
                    <p className="erp-type-subsection-title text-[var(--text-primary)]">
                      {t("designSystem.navAllowedOverlaysHeading")}
                    </p>
                    <p className="erp-type-helper-text text-[var(--text-secondary)]">
                      {t("designSystem.navAllowedOverlaysSummary")}
                    </p>
                    <ul className="erp-type-caption space-y-1 text-[var(--text-secondary)]">
                      <li className="flex items-start gap-1.5">
                        <CheckCircle2
                          className="mt-0.5 size-3.5 shrink-0 text-[var(--status-success-fg)]"
                          aria-hidden="true"
                        />
                        <span>
                          <strong className="text-[var(--text-primary)]">ModalDialog</strong>:
                          Confirmations, void/reverse prompts, 2-field quick actions
                        </span>
                      </li>
                      <li className="flex items-start gap-1.5">
                        <CheckCircle2
                          className="mt-0.5 size-3.5 shrink-0 text-[var(--status-success-fg)]"
                          aria-hidden="true"
                        />
                        <span>
                          <strong className="text-[var(--text-primary)]">Popovers</strong>: User
                          menu, quick filters, command palette (⌘K)
                        </span>
                      </li>
                      <li className="flex items-start gap-1.5">
                        <CheckCircle2
                          className="mt-0.5 size-3.5 shrink-0 text-[var(--status-success-fg)]"
                          aria-hidden="true"
                        />
                        <span>
                          <strong className="text-[var(--text-primary)]">Specialized Sheets</strong>
                          : BarcodeScannerModal, PosCartSheet, MobileNavDrawer
                        </span>
                      </li>
                    </ul>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Navigation, SegmentedControl, FilterChips & MetricStrip */}
          <div className="grid gap-3.5 lg:grid-cols-12">
            <Card variant="surface" className="lg:col-span-5" data-testid="ds-live-navigation-card">
              <CardHeader>
                <CardTitle>SegmentedControl, Tabs &amp; FilterChips</CardTitle>
                <CardDescription>
                  Interactive view toggles, capsule tabs, and filter chips from{" "}
                  <code className="erp-type-caption font-mono">ui/segmented-control.tsx</code> and{" "}
                  <code className="erp-type-caption font-mono">globals.css</code>.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="space-y-1.5" data-testid="ds-live-segmented-demo">
                  <p className="erp-type-label text-[var(--text-secondary)]">
                    SegmentedControl ({previewSegmentedScope})
                  </p>
                  <SegmentedControl
                    ariaLabel="Live period scope"
                    value={previewSegmentedScope}
                    onChange={setPreviewSegmentedScope}
                    options={[
                      { value: "7d", label: "7 Days", testId: "ds-live-seg-7d" },
                      { value: "30d", label: "30 Days", testId: "ds-live-seg-30d" },
                      { value: "90d", label: "90 Days", testId: "ds-live-seg-90d" },
                    ]}
                  />
                </div>

                <div className="space-y-1.5 border-t border-[var(--border-subtle)] pt-2.5">
                  <p className="erp-type-label text-[var(--text-secondary)]">
                    Interactive Tabs (.erp-tablist + .erp-tab)
                  </p>
                  <div
                    role="tablist"
                    aria-label="Live component preview tabs"
                    className="erp-tablist erp-tablist--wrap gap-y-1"
                    data-testid="ds-live-tabs-demo"
                  >
                    {(
                      [
                        { id: "overview", label: "Overview" },
                        { id: "ledger", label: "Ledger Lines" },
                        { id: "audit", label: "Audit Trail" },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={previewLiveTab === tab.id}
                        data-testid={`ds-live-tab-${tab.id}`}
                        className="erp-tab"
                        onClick={() => setPreviewLiveTab(tab.id)}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5 border-t border-[var(--border-subtle)] pt-2.5">
                  <p className="erp-type-label text-[var(--text-secondary)]">
                    Interactive FilterChips (.erp-chip)
                  </p>
                  <div
                    role="group"
                    aria-label="Live filter chips"
                    className="flex flex-wrap items-center gap-1.5"
                    data-testid="ds-live-chips-demo"
                  >
                    {(
                      [
                        { id: "low-stock", label: "Low Stock" },
                        { id: "credit-hold", label: "Credit Due" },
                        { id: "myanmar-sku", label: "Myanmar SKU" },
                      ] as const
                    ).map((chip) => {
                      const active = previewFilterChips.includes(chip.id);
                      return (
                        <button
                          key={chip.id}
                          type="button"
                          aria-pressed={active}
                          data-testid={`ds-live-chip-${chip.id}`}
                          className="erp-chip"
                          onClick={() =>
                            setPreviewFilterChips((prev) =>
                              prev.includes(chip.id)
                                ? prev.filter((item) => item !== chip.id)
                                : [...prev, chip.id],
                            )
                          }
                        >
                          {chip.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </CardContent>
            </Card>

            <div className="space-y-2.5 lg:col-span-7" data-testid="ds-live-metric-strip-card">
              <MetricStrip
                ariaLabel="Live KPI summary strip"
                items={[
                  {
                    id: "revenue",
                    label: "Net Sales Today",
                    value: "1,250,000.00 MMK",
                    detail: `Scope: ${previewSegmentedScope} · ${previewBranch}`,
                    tone: "accent",
                    testId: "ds-live-metric-revenue",
                  },
                  {
                    id: "paid",
                    label: "Settled Payments",
                    value: "980,500.00 MMK",
                    detail: "18 finalized receipts",
                    tone: "success",
                    testId: "ds-live-metric-paid",
                  },
                  {
                    id: "low-stock",
                    label: "Low-Stock SKUs",
                    value: "4 Items",
                    detail: "Below reorder point",
                    tone: "warning",
                    testId: "ds-live-metric-warning",
                  },
                  {
                    id: "voids",
                    label: "Overdue Credit",
                    value: "12,450.50 MMK",
                    detail: "2 customer balances",
                    tone: "danger",
                    testId: "ds-live-metric-danger",
                  },
                ]}
              />

              {/* ResponsiveTableWrapper + QuantityDisplay + TableSkeleton */}
              <Card variant="worklist" data-testid="ds-live-table-card">
                <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <CardTitle>ResponsiveTable, QuantityDisplay &amp; TableSkeleton</CardTitle>
                    <CardDescription>
                      Toggle <code className="erp-type-caption font-mono">stack</code> vs{" "}
                      <code className="erp-type-caption font-mono">scroll</code> mode and inspect
                      fractional precision.
                    </CardDescription>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <SegmentedControl
                      size="sm"
                      ariaLabel="Table responsive mode"
                      value={previewTableMode}
                      onChange={setPreviewTableMode}
                      options={[
                        { value: "stack", label: "Stack Mode", testId: "ds-live-table-mode-stack" },
                        {
                          value: "scroll",
                          label: "Scroll Mode",
                          testId: "ds-live-table-mode-scroll",
                        },
                      ]}
                    />
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      data-testid="ds-live-skeleton-toggle"
                      onClick={() => setPreviewShowSkeleton((prev) => !prev)}
                    >
                      {previewShowSkeleton ? "Show Rows" : "Preview Skeleton"}
                    </Button>
                  </div>
                </CardHeader>
                <CardContent>
                  {previewShowSkeleton ? (
                    <TableSkeleton rows={2} columns={4} label="Loading sample inventory rows" />
                  ) : (
                    <ResponsiveTableWrapper
                      headingId="ds-live-table-caption"
                      mode={previewTableMode}
                    >
                      <table className="responsive-table" aria-label="Live component table sample">
                        <caption id="ds-live-table-caption" className="sr-only">
                          Live component ResponsiveTableWrapper demonstration
                        </caption>
                        <thead>
                          <tr>
                            <th>SKU / Item</th>
                            <th>Quantity</th>
                            <th>Total (MMK)</th>
                            <th>Status</th>
                          </tr>
                        </thead>
                        <tbody>
                          {LIVE_TABLE_PREVIEW_ROWS.map((row) => (
                            <tr key={row.sku}>
                              <td data-label="SKU / Item">
                                <p className="erp-type-body-strong text-[var(--text-primary)]">
                                  {row.nameEn}
                                </p>
                                <p className="erp-type-caption font-myanmar text-[var(--text-secondary)]">
                                  <span className="font-mono">{row.sku}</span> · {row.nameMy}
                                </p>
                              </td>
                              <td data-label="Quantity">
                                <QuantityDisplay
                                  value={row.qty}
                                  unitCode={row.unitCode}
                                  className="erp-type-table-cell text-[var(--text-primary)]"
                                />
                              </td>
                              <td
                                data-label="Total (MMK)"
                                className="erp-type-table-cell font-semibold text-[var(--text-primary)]"
                              >
                                {row.total}
                              </td>
                              <td data-label="Status">
                                <StatusBadge
                                  status={row.status}
                                  label={row.statusLabel}
                                  tone={row.tone}
                                />
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </ResponsiveTableWrapper>
                  )}
                </CardContent>
              </Card>
            </div>
          </div>

          <div className="grid gap-3.5 lg:grid-cols-2">
            <Card variant="surface">
              <CardHeader>
                <CardTitle>Inline Alerts &amp; Recovery Feedback</CardTitle>
                <CardDescription>
                  Signature sculpted opaque chamber with uniform perimeter hairline, localized
                  corner aura, and a crisp porcelain white circular floating disc holding solid{" "}
                  <code className="erp-type-caption font-mono">.fill</code> Apple glyphs across{" "}
                  <code className="erp-type-caption font-mono">info</code>,{" "}
                  <code className="erp-type-caption font-mono">success</code>,{" "}
                  <code className="erp-type-caption font-mono">warning</code>, and{" "}
                  <code className="erp-type-caption font-mono">destructive</code>.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2.5">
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
                <Alert
                  variant={previewAlertApproved ? "success" : "warning"}
                  action={
                    <Button
                      type="button"
                      variant="floating"
                      size="xs"
                      data-testid="ds-alert-recovery-demo-btn"
                      onClick={() => setPreviewAlertApproved((prev) => !prev)}
                    >
                      {previewAlertApproved ? "Approved ✓ (Reset)" : "Request Approval"}
                    </Button>
                  }
                >
                  <AlertTitle>{previewAlertApproved ? "Override Approved" : "Warning"}</AlertTitle>
                  <AlertDescription>
                    {previewAlertApproved
                      ? "Manager PIN verified. 8.00% cashier discount authorized for draft invoice."
                      : "Cashier discount exceeds 5.00% role cap. Manager approval required."}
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
                <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <CardTitle>Search, Form Validation &amp; EmptyState</CardTitle>
                    <CardDescription>
                      100% opaque controls using v3.3{" "}
                      <code className="erp-type-caption font-mono">helperText</code>,{" "}
                      <code className="erp-type-caption font-mono">errorText</code>, and{" "}
                      <code className="erp-type-caption font-mono">invalid</code> props.
                    </CardDescription>
                  </div>
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    data-testid="ds-preview-input-error-toggle"
                    onClick={() => setPreviewInputInvalid((prev) => !prev)}
                  >
                    {previewInputInvalid ? "Clear Error State" : "Simulate Validation Error"}
                  </Button>
                </div>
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
                      data-testid="ds-preview-sku"
                      value={previewInputValue}
                      invalid={previewInputInvalid}
                      helperText="Enter exact SKU prefix or Burmese product name."
                      errorText={
                        previewInputInvalid
                          ? "SKU must match registered catalog pattern (e.g. DW-CBL-25)."
                          : undefined
                      }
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
                      helperText="Filters branch stock levels and sales registers."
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
                  <Label htmlFor="ds-preview-payment-date">Payment Date (GlassDatePicker)</Label>
                  <GlassDatePicker
                    id="ds-preview-payment-date"
                    testId="ds-preview-payment-date"
                    ariaLabel="Payment Date"
                    value={previewPaymentDate}
                    onChange={setPreviewPaymentDate}
                    helperText="Quick-tempo frosted calendar popover submitting strict ISO YYYY-MM-DD."
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="ds-preview-textarea">Textarea Notes (14px)</Label>
                  <Textarea
                    id="ds-preview-textarea"
                    data-testid="ds-preview-textarea"
                    rows={2}
                    value={previewTextareaValue}
                    helperText="Auditable closing note attached to shift ledger."
                    onChange={(event) => setPreviewTextareaValue(event.target.value)}
                  />
                </div>
                <div className="flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-[var(--radius-control-web)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-3 py-2">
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
                        className="erp-type-body cursor-pointer font-medium text-[var(--text-primary)]"
                      >
                        Low-stock only ({previewBranch})
                      </label>
                    </div>
                    <label className="erp-type-body inline-flex cursor-pointer items-center gap-1.5 text-[var(--text-primary)]">
                      <Radio
                        data-testid="ds-preview-radio-cash"
                        name="ds-preview-method"
                        checked={previewPaymentMethod === "cash"}
                        onChange={() => setPreviewPaymentMethod("cash")}
                      />
                      <span>Cash</span>
                    </label>
                    <label className="erp-type-body inline-flex cursor-pointer items-center gap-1.5 text-[var(--text-primary)]">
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
                      className="erp-type-body cursor-pointer font-medium text-[var(--text-primary)]"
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
                    setPreviewInputInvalid(false);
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
                Shared search, Liquid Glass FilterDropdown pills, structured View GlassMenu, and
                overflow actions with uniform row height and Quick tempo across POS, Stock,
                Invoices, and Payments worklists.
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
                  <>
                    <FilterDropdown<"YGN-MAIN" | "MDY-01" | "NPT-02">
                      ariaLabel="Toolbar branch filter"
                      value={previewBranch}
                      defaultValue="YGN-MAIN"
                      icon={<Building2 />}
                      onChange={setPreviewBranch}
                      options={[
                        { value: "YGN-MAIN", label: "Yangon Main" },
                        { value: "MDY-01", label: "Mandalay" },
                        { value: "NPT-02", label: "Naypyidaw" },
                      ]}
                    />
                    <FilterDropdown<"ALL" | "PAID" | "UNPAID" | "OVERDUE">
                      ariaLabel="Toolbar payment status filter"
                      value={previewStatusFilter}
                      defaultValue="ALL"
                      onChange={setPreviewStatusFilter}
                      options={[
                        { value: "ALL", label: "All Statuses" },
                        { value: "PAID", label: "Paid" },
                        { value: "UNPAID", label: "Unpaid" },
                        { value: "OVERDUE", label: "Overdue" },
                      ]}
                    />
                    <GlassDateRangePicker
                      ariaLabel="Toolbar date range filter"
                      testId="ds-toolbar-date-range"
                      fromDate={previewDateFrom}
                      toDate={previewDateTo}
                      onChange={({ fromDate: nextFrom, toDate: nextTo }) => {
                        setPreviewDateFrom(nextFrom);
                        setPreviewDateTo(nextTo);
                      }}
                    />
                    <GlassMenu>
                      <GlassMenuTrigger data-testid="ds-toolbar-view-menu-trigger">
                        <SlidersHorizontal aria-hidden="true" />
                        <span>View</span>
                      </GlassMenuTrigger>
                      <GlassMenuContent align="start">
                        <GlassMenuGroup>
                          <GlassMenuLabel>Display</GlassMenuLabel>
                          <GlassMenuCheckboxItem
                            checked={previewLowStockOnly}
                            onCheckedChange={setPreviewLowStockOnly}
                            index={0}
                          >
                            Low-stock only
                          </GlassMenuCheckboxItem>
                          <GlassMenuCheckboxItem
                            checked={previewShowMyanmarSub}
                            onCheckedChange={setPreviewShowMyanmarSub}
                            index={1}
                          >
                            Myanmar subtitles
                          </GlassMenuCheckboxItem>
                        </GlassMenuGroup>
                        <GlassMenuSeparator />
                        <GlassMenuGroup>
                          <GlassMenuLabel>Sort By</GlassMenuLabel>
                          <GlassMenuRadioGroup
                            value={previewMenuSort}
                            onValueChange={(next) =>
                              setPreviewMenuSort(next as "newest" | "amount")
                            }
                          >
                            <GlassMenuRadioItem value="newest" index={2}>
                              Newest invoice #
                            </GlassMenuRadioItem>
                            <GlassMenuRadioItem value="amount" index={3}>
                              Grand total (High → Low)
                            </GlassMenuRadioItem>
                          </GlassMenuRadioGroup>
                        </GlassMenuGroup>
                        <GlassMenuSeparator />
                        <GlassMenuSub>
                          <GlassMenuSubTrigger index={4}>Export Format</GlassMenuSubTrigger>
                          <GlassMenuSubContent>
                            <GlassMenuItem
                              index={0}
                              onSelect={() =>
                                pushToast({
                                  variant: "info",
                                  title: "CSV Export Ready",
                                  description: `Queued filtered ${previewBranch} ledger export.`,
                                })
                              }
                            >
                              CSV Spreadsheet
                            </GlassMenuItem>
                            <GlassMenuItem
                              index={1}
                              onSelect={() =>
                                pushToast({
                                  variant: "info",
                                  title: "PDF Preview Ready",
                                  description: "Prepared A4 ledger print layout.",
                                })
                              }
                            >
                              A4 Ledger PDF
                            </GlassMenuItem>
                          </GlassMenuSubContent>
                        </GlassMenuSub>
                      </GlassMenuContent>
                    </GlassMenu>
                  </>
                }
                actions={
                  <GlassDropdownMenu>
                    <GlassDropdownMenuTrigger
                      aria-label="Toolbar overflow actions"
                      className="w-8 px-0"
                    >
                      <Ellipsis className="size-4" aria-hidden="true" />
                    </GlassDropdownMenuTrigger>
                    <GlassDropdownMenuContent align="end">
                      <GlassDropdownMenuItem
                        icon={<Download />}
                        shortcut="⌘E"
                        index={0}
                        onSelect={() =>
                          pushToast({
                            variant: "info",
                            title: "Exported CSV",
                            description: `Exported ${previewBranch} worklist.`,
                          })
                        }
                      >
                        Export CSV
                      </GlassDropdownMenuItem>
                      <GlassDropdownMenuItem
                        icon={<Printer />}
                        index={1}
                        onSelect={() =>
                          pushToast({
                            variant: "info",
                            title: "Batch Print Ready",
                            description: "Sent summary to receipt preview.",
                          })
                        }
                      >
                        Print Summary
                      </GlassDropdownMenuItem>
                      <GlassDropdownMenuSeparator />
                      <GlassDropdownMenuItem
                        index={2}
                        onSelect={() => {
                          setPreviewToolbarQuery("");
                          setPreviewBranch("YGN-MAIN");
                          setPreviewStatusFilter("ALL");
                        }}
                      >
                        Reset All Filters
                      </GlassDropdownMenuItem>
                    </GlassDropdownMenuContent>
                  </GlassDropdownMenu>
                }
              />
            </CardContent>
          </Card>

          <Card variant="surface" data-testid="ds-glass-menus-and-card-preview">
            <CardHeader>
              <CardTitle>Liquid Glass Menus &amp; Optical GlassCard (Quick Tempo)</CardTitle>
              <CardDescription>
                Quick-tempo GlassDropdownMenu (unfold &amp; Button Group overflow), structured
                GlassMenu, and radial rim-pull GlassCard reserved for KPI spotlights over
                atmospheric backdrops (operational ledgers stay 100% opaque Layer A).
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap items-center gap-3">
                <GlassDropdownMenu over="center">
                  <GlassDropdownMenuTrigger data-testid="ds-glass-dropdown-trigger">
                    <span>Actions</span>
                    <ChevronDown className="size-3.5 opacity-75" aria-hidden="true" />
                  </GlassDropdownMenuTrigger>
                  <GlassDropdownMenuContent align="center">
                    <GlassDropdownMenuItem
                      icon={<Pencil />}
                      index={0}
                      onSelect={() =>
                        pushToast({
                          variant: "info",
                          title: "Editing Draft",
                          description: "Opened invoice draft.",
                        })
                      }
                    >
                      Edit Draft
                    </GlassDropdownMenuItem>
                    <GlassDropdownMenuItem
                      icon={<Copy />}
                      index={1}
                      onSelect={() =>
                        pushToast({
                          variant: "info",
                          title: "Duplicated",
                          description: "Cloned line items.",
                        })
                      }
                    >
                      Duplicate
                    </GlassDropdownMenuItem>
                    <GlassDropdownMenuItem
                      icon={<Share2 />}
                      index={2}
                      onSelect={() =>
                        pushToast({
                          variant: "success",
                          title: "Link Copied",
                          description: "Customer receipt link ready.",
                        })
                      }
                    >
                      Share Receipt
                    </GlassDropdownMenuItem>
                    <GlassDropdownMenuSeparator />
                    <GlassDropdownMenuItem
                      icon={<Trash2 />}
                      destructive
                      index={3}
                      onSelect={() =>
                        pushToast({
                          variant: "warning",
                          title: "Void Guard",
                          description: "Manager reversal required.",
                        })
                      }
                    >
                      Void Invoice
                    </GlassDropdownMenuItem>
                  </GlassDropdownMenuContent>
                </GlassDropdownMenu>

                <GlassButtonGroup aria-label="Invoice batch actions">
                  <GlassButtonGroupItem
                    onClick={() =>
                      pushToast({
                        variant: "info",
                        title: "Print Preview",
                        description: "80mm thermal layout ready.",
                      })
                    }
                  >
                    <Printer aria-hidden="true" />
                    <span>Print</span>
                  </GlassButtonGroupItem>
                  <GlassButtonGroupSeparator />
                  <GlassDropdownMenu>
                    <GlassDropdownMenuTrigger asChild>
                      <GlassButtonGroupItem aria-label="More invoice actions" className="w-8 px-0">
                        <Ellipsis aria-hidden="true" />
                      </GlassButtonGroupItem>
                    </GlassDropdownMenuTrigger>
                    <GlassDropdownMenuContent align="end">
                      <GlassDropdownMenuItem icon={<Download />} index={0}>
                        Download A4 PDF
                      </GlassDropdownMenuItem>
                      <GlassDropdownMenuItem icon={<Copy />} index={1}>
                        Copy Reference #
                      </GlassDropdownMenuItem>
                      <GlassDropdownMenuSeparator />
                      <GlassDropdownMenuItem icon={<Trash2 />} destructive index={2}>
                        Issue Credit Note
                      </GlassDropdownMenuItem>
                    </GlassDropdownMenuContent>
                  </GlassDropdownMenu>
                </GlassButtonGroup>
              </div>

              <div className="erp-mist-stage-backdrop relative overflow-hidden rounded-[var(--radius-xl)] border border-[var(--border-subtle)] p-4 sm:p-5">
                <div className="grid gap-3 sm:grid-cols-3">
                  <GlassCard className="flex flex-col justify-between gap-3 p-4">
                    <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                      <span className="erp-type-caption font-semibold text-[var(--text-secondary)]">
                        Today Net Sales
                      </span>
                      <StatusBadge label="+18.4%" tone="success" />
                    </div>
                    <p className="erp-type-financial-amount tabular-nums text-[var(--text-primary)]">
                      12,480,500
                    </p>
                    <p className="erp-type-caption text-[var(--text-secondary)]">
                      MMK · {previewBranch} · 84 receipts
                    </p>
                  </GlassCard>

                  <GlassCard className="flex flex-col justify-between gap-3 p-4">
                    <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                      <span className="erp-type-caption font-semibold text-[var(--text-secondary)]">
                        Low-Stock Alerts
                      </span>
                      <StatusBadge label="Attention" tone="warning" />
                    </div>
                    <p className="erp-type-financial-amount tabular-nums text-[var(--text-primary)]">
                      14 SKUs
                    </p>
                    <p className="erp-type-caption text-[var(--text-secondary)]">
                      Below branch reorder level
                    </p>
                  </GlassCard>

                  <GlassCard className="flex flex-col justify-between gap-3 p-4">
                    <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                      <span className="erp-type-caption font-semibold text-[var(--text-secondary)]">
                        Open Receivables
                      </span>
                      <StatusBadge label="3 Overdue" tone="danger" />
                    </div>
                    <p className="erp-type-financial-amount tabular-nums text-[var(--text-primary)]">
                      3,552,500
                    </p>
                    <p className="erp-type-caption text-[var(--text-secondary)]">
                      MMK · 96.2% collected this week
                    </p>
                  </GlassCard>
                </div>
              </div>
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
                  <CardContent className="erp-type-helper-text text-[var(--text-secondary)]">
                    Distinguishes purpose cleanly without identical generic card grids.
                  </CardContent>
                </Card>
              ),
            )}
          </div>
        </section>
      ) : null}

      {/* TAB 3: Patterns & Web Component Governance Catalog */}
      {activeTab === "patterns" ? (
        <section
          id="ds-panel-patterns"
          role="tabpanel"
          aria-labelledby="ds-tab-patterns"
          data-theme-preview={schemeMode}
          className="space-y-3.5 rounded-[var(--radius-xl)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-[var(--text-primary)] sm:p-4"
          data-testid="ds-panel-patterns"
        >
          <Card variant="surface" data-testid="ds-web-component-catalog">
            <CardHeader>
              <CardTitle className="flex items-center gap-1.5">
                <LayoutGrid
                  className="size-4 shrink-0 text-[var(--accent-interactive)]"
                  aria-hidden="true"
                />
                <span>
                  {isMy
                    ? `Liquid Mist v${DESIGN_SYSTEM_VERSION} Web UI အစိတ်အပိုင်း ထိန်းသိမ်းမှုဇယား`
                    : `Web Component Governance Catalog (Liquid Mist v${DESIGN_SYSTEM_VERSION})`}
                </span>
              </CardTitle>
              <CardDescription>
                {isMy
                  ? "Staff Admin ERP Web Portal (apps/web) အတွက် စံသတ်မှတ်ထားသော UI အစိတ်အပိုင်းများ၊ အခြေအနေများနှင့် Accessibility စံနှုန်းများ။"
                  : "Canonical Staff Admin ERP Web Portal component primitives in apps/web — mapping implementation paths, variants & states, and accessibility requirements."}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ResponsiveTableWrapper headingId="ds-component-catalog-heading" mode="scroll">
                <table className="responsive-table" aria-label="Web component governance catalog">
                  <caption id="ds-component-catalog-heading" className="sr-only">
                    Web Liquid Mist Component Governance Catalog
                  </caption>
                  <thead>
                    <tr>
                      <th>Component</th>
                      <th>
                        Web Implementation (
                        <code className="erp-type-caption font-mono">apps/web</code>)
                      </th>
                      <th>Variants &amp; States</th>
                      <th>Purpose &amp; A11y Requirements</th>
                    </tr>
                  </thead>
                  <tbody>
                    {componentSpecs.map((spec) => (
                      <tr key={spec.id}>
                        <td className="erp-type-table-cell font-semibold text-[var(--text-primary)]">
                          {spec.name}
                        </td>
                        <td className="erp-type-table-cell font-mono text-[var(--text-secondary)]">
                          {spec.webSymbol}
                        </td>
                        <td className="erp-type-table-cell text-[var(--text-secondary)]">
                          {spec.variants.join(", ")}
                        </td>
                        <td className="erp-type-table-cell space-y-1 text-[var(--text-secondary)]">
                          <p className="text-[var(--text-primary)]">{spec.purpose}</p>
                          <p className="erp-type-caption text-[var(--text-muted)]">
                            A11y: {spec.a11yRequirements.join(" · ")}
                          </p>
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
              <CardTitle>
                {isMy
                  ? "မဖြစ်မနေ ထည့်သွင်းရမည့် Web လုပ်ငန်းအခြေအနေ ၆ မျိုး"
                  : "Mandatory Operational State Matrix"}
              </CardTitle>
              <CardDescription>
                Every Staff Admin ERP Web workflow must handle all 6 operational lifecycle states
                before release.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid gap-2.5 md:grid-cols-2 lg:grid-cols-3">
                {STATE_MATRIX_ROWS.map((row) => (
                  <div
                    key={row.state}
                    className="erp-surface-subtle rounded-[var(--radius-control)] p-3"
                  >
                    <p className="erp-type-body-strong text-[var(--text-primary)]">{row.state}</p>
                    <p className="erp-type-body mt-1 text-[var(--text-secondary)]">
                      <span className="font-semibold text-[var(--text-primary)]">
                        Web Primitive:
                      </span>{" "}
                      {row.web}
                    </p>
                    <p className="erp-type-helper-text mt-1 text-[var(--accent-interactive)]">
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
          data-theme-preview={schemeMode}
          className="space-y-3.5 rounded-[var(--radius-xl)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-[var(--text-primary)] sm:p-4"
          data-testid="ds-panel-governance"
        >
          <Card variant="surface">
            <CardHeader>
              <CardTitle className="flex items-center gap-1.5">
                <Compass
                  className="size-4 shrink-0 text-[var(--text-secondary)]"
                  aria-hidden="true"
                />
                <span>Core Product-Design Principles</span>
              </CardTitle>
              <CardDescription>
                Design systems encode shared engineering &amp; product decisions—not just visual
                kits.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid gap-2.5 md:grid-cols-2">
                {designPrinciples.map((principle) => (
                  <div
                    key={principle.id}
                    className="erp-surface-subtle rounded-[var(--radius-control)] p-3"
                  >
                    <p className="erp-type-body-strong text-[var(--text-primary)]">
                      {principle.title}
                    </p>
                    <p className="erp-type-body mt-1 text-[var(--text-secondary)]">
                      {principle.summary}
                    </p>
                    <p className="erp-type-helper-text mt-1.5 border-t border-[var(--border-subtle)] pt-1.5 font-medium text-[var(--accent-interactive)]">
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
                <Layers
                  className="size-4 shrink-0 text-[var(--text-secondary)]"
                  aria-hidden="true"
                />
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
                    className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3"
                  >
                    <p className="erp-type-subsection-title text-[var(--text-primary)]">
                      {spec.name}
                    </p>
                    <p className="erp-type-body mt-1 text-[var(--text-secondary)]">
                      {spec.purpose}
                    </p>
                    <p className="erp-type-body mt-1.5 text-[var(--status-success-fg)]">
                      <strong>Do:</strong> {spec.whenToUse}
                    </p>
                    <p className="erp-type-body mt-1 text-[var(--status-danger-fg)]">
                      <strong>Avoid:</strong> {spec.whenToAvoid}
                    </p>
                    <ul className="erp-type-helper-text mt-1.5 space-y-0.5 border-t border-[var(--border-subtle)] pt-1.5 text-[var(--text-muted)]">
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

          <Card variant="inspector" data-testid="ds-governance-release-checklist">
            <CardHeader>
              <CardTitle className="flex items-center gap-1.5">
                <ShieldCheck
                  className="size-4 shrink-0 text-[var(--text-secondary)]"
                  aria-hidden="true"
                />
                <span>
                  {isMy
                    ? "Token ထိန်းသိမ်းမှု၊ Platform နယ်နိမိတ်နှင့် ထုတ်ဝေရေး စစ်ဆေးချက်"
                    : "Token Contribution, Platform Boundary & Release Checklist"}
                </span>
              </CardTitle>
              <CardDescription>
                Required CI gates keeping{" "}
                <code className="erp-type-caption font-mono">packages/design-tokens</code> and{" "}
                <code className="erp-type-caption font-mono">apps/web</code> in lockstep (
                <code className="erp-type-caption font-mono">ADR-0010</code>,{" "}
                <code className="erp-type-caption font-mono">ADR-0011</code> Scoped Material
                Contract &amp; <code className="erp-type-caption font-mono">ADR-0023</code> Web-Only
                Liquid Mist).
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div
                data-testid="ds-platform-boundary-note"
                className="erp-surface-subtle rounded-[var(--radius-control)] border border-[var(--border-subtle)] p-3"
              >
                <p className="erp-type-body-strong text-[var(--text-primary)]">
                  {isMy
                    ? "Platform နယ်နိမိတ် (ADR-0023)"
                    : `Platform Boundary (Liquid Mist v${DESIGN_SYSTEM_VERSION} · ADR-0023)`}
                </p>
                <p className="erp-type-helper-text mt-1 text-[var(--text-secondary)]">
                  {isMy
                    ? `Liquid Mist v${DESIGN_SYSTEM_VERSION} သည် Staff Admin ERP Web Portal (apps/web) အတွက်သာ သီးသန့်ဖြစ်ပြီး (ADR-0023)၊ Flutter Mobile (apps/mobile) သည် ကိုယ်ပိုင် Native Mobile Design System (apps/mobile/DESIGN.md) ကို သီးခြားထိန်းသိမ်းထားကာ Duwun Star Royal Indigo (#2D43D6) နှင့် WCAG AA / မြန်မာစာ / tabular numeral စံနှုန်းများကိုသာ တူညီစွာ မျှဝေသုံးစွဲသည်။`
                    : `Liquid Mist v${DESIGN_SYSTEM_VERSION} governs the Staff Admin ERP Web Portal (apps/web) exclusively (ADR-0023); Flutter Mobile (apps/mobile) maintains a separate native mobile design system (apps/mobile/DESIGN.md) sharing only Duwun Star Royal Indigo (#2D43D6) and core WCAG AA / Myanmar / tabular numeral guardrails.`}
                </p>
              </div>
              <div className="erp-type-caption space-y-1.5 font-mono text-[var(--text-secondary)]">
                <p>1. Edit canonical Web values in packages/design-tokens/src/tokens.ts</p>
                <p>
                  2. Run pnpm --filter @retail-erp/design-tokens generate (updates
                  generated/tokens.css)
                </p>
                <p>
                  3. Enforce Scoped Material Contract: opaque operational ledgers, &le;{" "}
                  {materials.maxActiveBlurRegions} active blur layers/viewport, max blur &le;{" "}
                  {materials.webMaxBlurPx}px
                </p>
                <p>
                  4. Run pnpm --filter @retail-erp/design-tokens check:sync &amp; pnpm turbo run
                  test (opaque + alpha-composited WCAG AA gate)
                </p>
                <p>5. Run pnpm --filter @retail-erp/web typecheck, lint, i18n:check, and test</p>
                <p>
                  6. Enforce Global Rounded Geometry: use canonical --radius-* CSS tokens (0 sharp
                  square corners or hardcoded border-radius)
                </p>
              </div>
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
        <div className="space-y-3">
          <p className="erp-type-body text-[var(--text-secondary)]">
            Dialogs trap focus naturally in the browser top-layer without brittle third-party portal
            hacks and inherit semantic elevation tokens (
            <code className="erp-type-caption font-mono">--bg-surface-elevated</code>).
          </p>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setModalOpen(false)}>
              {t("common.close")}
            </Button>
          </div>
        </div>
      </ModalDialog>

      <ModalDialog
        open={confirmDialogOpen}
        onClose={() => setConfirmDialogOpen(false)}
        title={t("designSystem.navConfirmTitle")}
        description={t("designSystem.navConfirmDesc")}
        maxWidthClassName="max-w-md"
        testId="ds-preview-confirm-dialog"
      >
        <div className="space-y-3">
          <p className="erp-type-body text-[var(--text-secondary)]">
            {t("designSystem.navConfirmBody")}
          </p>
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setConfirmDialogOpen(false)}
            >
              {t("common.cancel")}
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => {
                setConfirmDialogOpen(false);
                pushToast({
                  title: t("designSystem.navConfirmTitle"),
                  description: t("settings.savedTitle"),
                  variant: "success",
                });
              }}
            >
              {t("actions.confirm")}
            </Button>
          </div>
        </div>
      </ModalDialog>
    </div>
  );
}
