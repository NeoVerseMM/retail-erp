"use client";

import {
  motion,
  motionDistanceCatalog,
  motionDurationCatalog,
  motionEasingCatalog,
  type MotionEasingTokenSpec,
} from "@retail-erp/design-tokens";
import {
  Activity,
  CheckCircle2,
  ChevronRight,
  Layers,
  Play,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
} from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { StatusBadge, TableSkeleton } from "@/components/erp-ui";
import { ResponsiveTableWrapper } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { Radio } from "@/components/ui/radio";
import { SearchInput } from "@/components/ui/search-input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Switch } from "@/components/ui/switch";
import { usePreferences } from "@/providers/preferences-provider";
import { useToast } from "@/providers/toast-provider";

interface MotionShowcaseProps {
  readonly isMy: boolean;
}

type AnchorButtonStyle = CSSProperties & { anchorName?: string };
type AnchorPopoverStyle = CSSProperties & { positionAnchor?: string };

const MOTION_PRINCIPLES = [
  {
    id: "feedback",
    titleEn: "Feedback",
    titleMy: "တုံ့ပြန်မှု",
    summary: "Confirms press, toggle, save, and error states immediately without blocking input.",
  },
  {
    id: "orientation",
    titleEn: "Orientation",
    titleMy: "လမ်းညွှန်မှု",
    summary: "Clarifies where overlays and detail pages arrive from while keeping chrome anchored.",
  },
  {
    id: "continuity",
    titleEn: "Continuity",
    titleMy: "ဆက်စပ်မှု",
    summary:
      "Bridges state transitions calmly (e.g., StatusBadge tone updates, route content swap).",
  },
  {
    id: "hierarchy",
    titleEn: "Hierarchy",
    titleMy: "အဆင့်အတန်း",
    summary: "Guides focus toward dialogs and toasts while keeping dense tables and KPIs static.",
  },
  {
    id: "status",
    titleEn: "Status",
    titleMy: "အခြေအနေ",
    summary:
      "Signals lifecycle progress and saving states clearly under both full and reduced motion.",
  },
] as const;

const STATUS_CYCLE = [
  { status: "DRAFT", label: "Draft Invoice" },
  { status: "PENDING", label: "Pending Approval" },
  { status: "ACTIVE", label: "Active Order" },
  { status: "COMPLETED", label: "Finalized Sale" },
  { status: "VOIDED", label: "Voided Reversal" },
] as const;

const MINI_ROUTES = [
  {
    id: "overview",
    label: "Sales Overview",
    code: "/admin/sales",
    summary: "14 finalized invoices today · 1,842,500.00 MMK collected across Main Counter.",
    badgeStatus: "ACTIVE",
  },
  {
    id: "invoice",
    label: "Invoice #INV-0412",
    code: "/admin/sales/inv-0412",
    summary:
      "Dedicated full-page detail view (replaces legacy SlideOverDrawer) with immutable line totals.",
    badgeStatus: "FINALIZED",
  },
  {
    id: "ledger",
    label: "Stock Movements",
    code: "/admin/inventory/ledger",
    summary:
      "Append-only ledger stays crisp and static during rapid barcode scanning and row inspection.",
    badgeStatus: "POSTED",
  },
] as const;

const CROSS_PLATFORM_PARITY_ROWS = [
  {
    category: "Instant / Reduced",
    webToken: "--motion-instant (0ms)",
    flutterToken: "AppMotion.instant (0ms)",
    role: "Reduced motion & immediate state updates",
  },
  {
    category: "Micro",
    webToken: "--motion-micro (120ms)",
    flutterToken: "AppMotion.micro (120ms)",
    role: "Button press, focus rings, clear icon swap",
  },
  {
    category: "Fast",
    webToken: "--motion-fast (160ms)",
    flutterToken: "AppMotion.fast (160ms)",
    role: "Hover, switches, tabs, overlay exit",
  },
  {
    category: "Feedback",
    webToken: "--motion-feedback (180ms)",
    flutterToken: "AppMotion.feedback (180ms)",
    role: "StatusBadge transitions, toasts, alerts",
  },
  {
    category: "Normal",
    webToken: "--motion-normal (200ms)",
    flutterToken: "AppMotion.normal (200ms)",
    role: "Dialogs, segmented controls, theme cross-fade",
  },
  {
    category: "Moderate",
    webToken: "--motion-moderate (240ms)",
    flutterToken: "AppMotion.moderate (240ms)",
    role: "Popovers, dropdowns, modal bottom sheets",
  },
  {
    category: "Page",
    webToken: "--motion-page (260ms)",
    flutterToken: "AppMotion.page (260ms)",
    role: "SPA content settle & push route transitions",
  },
  {
    category: "Easings (4 curves)",
    webToken: "--ease-standard / --ease-enter / --ease-exit / --ease-linear",
    flutterToken: "AppMotion.curveStandard / curveEnter / curveExit / curveLinear",
    role: "Emphasized consolidated into Standard cubic-bezier(0.2, 0, 0, 1)",
  },
  {
    category: "Distances & Scales",
    webToken: "--motion-distance-{micro,sm,md} (2/4/8px) · --motion-scale-{press,enter}",
    flutterToken: "AppMotion.distance{Micro,Sm,Md} · AppMotion.scale{Press,Enter}",
    role: "Subtle compositor-only offsets; no bounce or large zoom",
  },
  {
    category: "Reduced Motion API",
    webToken: "prefers-reduced-motion: reduce + [data-reduced-motion='true']",
    flutterToken: "MediaQuery.disableAnimationsOf(context) + AppMotion.duration/curve",
    role: "OS preference always wins; WCAG 2.2 AA & SC 2.3.3 AAA",
  },
] as const;

function EasingCurveSvg({ spec }: { readonly spec: MotionEasingTokenSpec }) {
  const [x1, y1, x2, y2] = spec.cubicBezier ?? [0, 0, 1, 1];
  // Map mathematical (0..1, 0..1) into SVG viewBox (10..90, 90..10)
  const sx = (v: number) => 10 + v * 80;
  const sy = (v: number) => 90 - v * 80;
  const path = `M 10 90 C ${sx(x1)} ${sy(y1)}, ${sx(x2)} ${sy(y2)}, 90 10`;

  return (
    <svg
      viewBox="0 0 100 100"
      className="size-16 shrink-0 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)]"
      aria-hidden="true"
    >
      <line
        x1="10"
        y1="90"
        x2="90"
        y2="10"
        stroke="var(--border-default)"
        strokeWidth="1"
        strokeDasharray="3 3"
      />
      <line
        x1="10"
        y1="90"
        x2={sx(x1)}
        y2={sy(y1)}
        stroke="var(--text-muted)"
        strokeWidth="1"
        opacity="0.45"
      />
      <line
        x1="90"
        y1="10"
        x2={sx(x2)}
        y2={sy(y2)}
        stroke="var(--text-muted)"
        strokeWidth="1"
        opacity="0.45"
      />
      <path d={path} fill="none" stroke="var(--accent-interactive)" strokeWidth="2.5" />
      <circle cx={sx(x1)} cy={sy(y1)} r="2.75" fill="var(--accent-interactive)" />
      <circle cx={sx(x2)} cy={sy(y2)} r="2.75" fill="var(--accent-interactive)" />
    </svg>
  );
}

export function MotionShowcase({ isMy }: MotionShowcaseProps) {
  const { isReducedMotion, systemPrefersReducedMotion, motionPreference } = usePreferences();
  const { pushToast } = useToast();

  // Item 10: Local reduced-motion preview (never overrides OS reduced motion)
  const [previewReduced, setPreviewReduced] = useState(false);
  const effectiveReducedPreview = isReducedMotion || previewReduced;

  // Item 1: Duration scale user-triggered track toggles (never auto-plays)
  const [durationToggled, setDurationToggled] = useState<Record<string, boolean>>({});
  // Item 2: Easing curve user-triggered comparison toggle
  const [easingToggled, setEasingToggled] = useState(false);

  // Item 3: Controls demo state
  const [controlLoading, setControlLoading] = useState(false);
  const [switchDemo, setSwitchDemo] = useState(true);
  const [checkboxDemo, setCheckboxDemo] = useState(true);
  const [radioDemo, setRadioDemo] = useState<"cash" | "bank">("cash");
  const [segmentDemo, setSegmentDemo] = useState<"day" | "week" | "month">("day");
  const [searchDemo, setSearchDemo] = useState("Copper Cable");

  // Item 4: Interactive row selection
  const [selectedRowSku, setSelectedRowSku] = useState<string>("DW-CBL-25");

  // Item 5 & 6: Popover + ModalDialog preview
  const popoverTriggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const popoverAnchorName = "--ds-motion-popover-trigger";
  const popoverTriggerStyle: AnchorButtonStyle = { anchorName: popoverAnchorName };
  const popoverStyle: AnchorPopoverStyle = { positionAnchor: popoverAnchorName };

  // Item 7: Mini SPA route transition demo
  const [activeRouteId, setActiveRouteId] =
    useState<(typeof MINI_ROUTES)[number]["id"]>("overview");
  const [routeTransitionTick, setRouteTransitionTick] = useState(0);

  // Item 8: StatusBadge state cycle
  const [statusIndex, setStatusIndex] = useState(0);

  // Item 9: Loading skeleton (off by default — never auto-pulses!) & save simulation
  const [showSkeleton, setShowSkeleton] = useState(false);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved">("idle");
  const saveTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
    };
  }, []);

  function syncPopoverFallback(): void {
    const trigger = popoverTriggerRef.current;
    const popover = popoverRef.current;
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

  function handlePlayAllDurations(): void {
    setDurationToggled((prev) => {
      const anyActive = motionDurationCatalog.some((token) => prev[token.id]);
      const nextValue = !anyActive;
      const next: Record<string, boolean> = {};
      for (const token of motionDurationCatalog) {
        next[token.id] = nextValue;
      }
      return next;
    });
  }

  function handleToggleSingleDuration(id: string): void {
    setDurationToggled((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  function handleSelectMiniRoute(nextId: (typeof MINI_ROUTES)[number]["id"]): void {
    if (nextId === activeRouteId) {
      return;
    }
    setActiveRouteId(nextId);
    setRouteTransitionTick((tick) => tick + 1);
  }

  function handleSimulateSave(): void {
    if (saveState === "saving") {
      return;
    }
    setSaveState("saving");
    const delayMs = effectiveReducedPreview ? 180 : 600;
    saveTimerRef.current = window.setTimeout(() => {
      setSaveState("saved");
      pushToast({
        title: isMy ? "မှတ်တမ်း သိမ်းဆည်းပြီးပါပြီ" : "Stock adjustment saved",
        description: isMy
          ? "အရေအတွက် ပြောင်းလဲမှုကို ချက်ချင်း မှတ်တမ်းတင်ပြီးပါပြီ။"
          : "Ledger updated with calm 180ms feedback transition.",
        variant: "success",
      });
    }, delayMs);
  }

  const activeStatus = STATUS_CYCLE[statusIndex] ?? STATUS_CYCLE[0];
  const activeRoute = MINI_ROUTES.find((item) => item.id === activeRouteId) ?? MINI_ROUTES[0];

  return (
    <div
      className="space-y-3.5"
      data-testid="ds-motion-showcase"
      data-reduced-motion={effectiveReducedPreview ? "true" : undefined}
    >
      {/* 0 & 10. Principles, Guardrails & Reduced Motion Preview Mode */}
      <Card variant="surface" data-testid="ds-motion-overview-card">
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1">
            <CardTitle className="flex items-center gap-2">
              <Activity className="size-4 text-[var(--accent-interactive)]" aria-hidden="true" />
              <span>
                {isMy
                  ? "Liquid Mist Motion စနစ် (ငြိမ်သက်၊ တိကျ၊ စွမ်းဆောင်ရည်ဦးစားပေး)"
                  : "Liquid Mist Motion System — Calm, Precise & Performance-First"}
              </span>
            </CardTitle>
            <CardDescription>
              {isMy
                ? "အသုံးပြုသူ နှိပ်မှသာ ပြသသော motion နမူနာများဖြစ်ပြီး စာမျက်နှာဖွင့်ချိန်တွင် အလိုအလျောက် မလှုပ်ရှားပါ။"
                : "Every demonstration below is strictly user-triggered (nothing auto-plays on load) and uses compositor-only properties (transform & opacity) without animating blur."}
            </CardDescription>
          </div>

          <div
            className="erp-surface-subtle flex shrink-0 flex-wrap items-center gap-2.5 rounded-[var(--radius-control)] border border-[var(--border-subtle)] px-3 py-2"
            data-testid="ds-motion-reduced-preview-box"
          >
            <div className="space-y-0.5">
              <Label
                htmlFor="ds-motion-reduced-preview-toggle"
                className="erp-type-body-strong text-[var(--text-primary)]"
              >
                {isMy ? "Reduced Motion နမူနာကြည့်ရန်" : "Reduced Motion Preview"}
              </Label>
              <p className="erp-type-caption font-mono text-[var(--text-secondary)]">
                OS: {systemPrefersReducedMotion ? "reduce" : "no-preference"} · App:{" "}
                {motionPreference.toLowerCase()}
              </p>
            </div>
            <Switch
              id="ds-motion-reduced-preview-toggle"
              data-testid="ds-motion-reduced-preview-toggle"
              checked={effectiveReducedPreview}
              disabled={isReducedMotion}
              onCheckedChange={setPreviewReduced}
              aria-label={isMy ? "Reduced Motion နမူနာဖွင့်/ပိတ်" : "Toggle Reduced Motion preview mode"}
            />
          </div>
        </CardHeader>

        <CardContent className="space-y-3">
          {effectiveReducedPreview ? (
            <Alert variant="default" data-testid="ds-motion-reduced-banner">
              <AlertTitle>
                {isReducedMotion
                  ? isMy
                    ? "Reduced Motion စနစ် ဖွင့်ထားပါသည်"
                    : "Reduced Motion Active (OS or User Preference)"
                  : isMy
                    ? "Reduced Motion နမူနာမုဒ် ဖွင့်ထားပါသည်"
                    : "Reduced Motion Preview Active"}
              </AlertTitle>
              <AlertDescription>
                All <code className="font-mono">--motion-*</code> durations collapse to{" "}
                <code className="font-mono">0ms</code>, distances to{" "}
                <code className="font-mono">0px</code>, scales to{" "}
                <code className="font-mono">1</code>, and pulsing/route keyframes are disabled (WCAG
                2.2 AA &amp; SC 2.3.3 AAA).
              </AlertDescription>
            </Alert>
          ) : null}

          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
            {MOTION_PRINCIPLES.map((principle) => (
              <div
                key={principle.id}
                className="erp-surface-subtle rounded-[var(--radius-control)] border border-[var(--border-subtle)] p-2.5"
              >
                <p className="erp-type-body-strong text-[var(--text-primary)]">
                  {isMy ? principle.titleMy : principle.titleEn}
                </p>
                <p className="erp-type-caption mt-1 text-[var(--text-secondary)]">
                  {principle.summary}
                </p>
              </div>
            ))}
          </div>

          <p className="erp-surface-subtle erp-type-caption rounded-[var(--radius-control-web)] px-3 py-2 font-mono text-[var(--text-secondary)]">
            Guardrails: Compositor-only transform/opacity · Max 260ms · Zero animated
            backdrop-filter · Zero bounce · Financial tables, KPIs &amp; POS barcode input stay
            visually static
          </p>
        </CardContent>
      </Card>

      {/* 1. Duration Scale Demonstration */}
      <div className="grid gap-3.5 lg:grid-cols-12">
        <Card variant="surface" className="lg:col-span-7" data-testid="ds-motion-durations-card">
          <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <CardTitle>
                {isMy ? "Duration Scale တိုကင် ၇ ဆင့်" : "1. Duration Scale (7 Canonical Tokens)"}
              </CardTitle>
              <CardDescription>
                Shared from <code className="font-mono">@retail-erp/design-tokens</code> across Web
                CSS and Flutter Dart. Click Play to compare response speeds side by side.
              </CardDescription>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="shrink-0"
              data-testid="ds-motion-play-durations"
              onClick={handlePlayAllDurations}
            >
              <Play className="size-3.5" aria-hidden="true" />
              <span>{isMy ? "အားလုံး စမ်းကြည့်ရန်" : "Play Scale"}</span>
            </Button>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {motionDurationCatalog.map((token) => {
              const isMoved = Boolean(durationToggled[token.id]);
              return (
                <div
                  key={token.id}
                  data-testid={`ds-motion-duration-${token.id}`}
                  className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/45 p-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                      <span className="erp-type-body-strong text-[var(--text-primary)]">
                        {token.name}
                      </span>
                      <code className="erp-type-caption font-mono text-[var(--accent-interactive)] tabular-nums">
                        {effectiveReducedPreview ? "0ms (reduced)" : `${token.ms}ms`}
                      </code>
                      <code className="erp-type-caption hidden font-mono text-[var(--text-muted)] sm:inline">
                        {token.cssVar}
                      </code>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="erp-type-label h-7 px-2"
                      onClick={() => handleToggleSingleDuration(token.id)}
                    >
                      <RotateCcw className="size-3" aria-hidden="true" />
                      <span>Test</span>
                    </Button>
                  </div>
                  <p className="erp-type-caption mt-0.5 text-[var(--text-secondary)]">
                    {token.intendedUse}
                  </p>
                  <div className="mt-2 h-2.5 w-full overflow-hidden rounded-[var(--radius-pill)] bg-[var(--border-subtle)]/70 p-0.5">
                    <div
                      className="h-full w-1/3 rounded-[var(--radius-pill)] bg-[var(--accent-primary)]"
                      style={{
                        transform: isMoved ? "translateX(200%)" : "translateX(0%)",
                        transitionProperty: "transform",
                        transitionDuration: `var(${token.cssVar})`,
                        transitionTimingFunction: "var(--ease-standard)",
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>

        {/* 2. Easing Curve Demonstration + Distance/Scale Reference */}
        <Card variant="surface" className="lg:col-span-5" data-testid="ds-motion-easings-card">
          <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <CardTitle>
                {isMy ? "Easing Curves (၄ မျိုး)" : "2. Easing Curves (Consolidated 4)"}
              </CardTitle>
              <CardDescription>
                Emphasized shares <code className="font-mono">cubic-bezier(0.2, 0, 0, 1)</code> with
                Standard — consolidated to keep tokens lean and unambiguous.
              </CardDescription>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="shrink-0"
              data-testid="ds-motion-play-easings"
              onClick={() => setEasingToggled((prev) => !prev)}
            >
              <Play className="size-3.5" aria-hidden="true" />
              <span>{isMy ? "နှိုင်းယှဉ်ရန်" : "Compare"}</span>
            </Button>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {motionEasingCatalog.map((spec) => (
              <div
                key={spec.id}
                data-testid={`ds-motion-easing-${spec.id}`}
                className="flex items-start gap-3 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/45 p-2.5"
              >
                <EasingCurveSvg spec={spec} />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span className="erp-type-body-strong text-[var(--text-primary)]">
                      {spec.name}
                    </span>
                    <code className="erp-type-caption font-mono text-[var(--accent-interactive)]">
                      {spec.cssVar}
                    </code>
                  </div>
                  <p className="erp-type-caption font-mono text-[var(--text-muted)]">
                    {spec.cssValue}
                  </p>
                  <p className="erp-type-caption text-[var(--text-secondary)]">
                    {spec.intendedUse}
                  </p>
                  <div className="h-2 w-full overflow-hidden rounded-[var(--radius-pill)] bg-[var(--border-subtle)]/70 p-0.5">
                    <div
                      className="h-full w-1/4 rounded-[var(--radius-pill)] bg-[var(--accent-interactive)]"
                      style={{
                        transform: easingToggled ? "translateX(300%)" : "translateX(0%)",
                        transitionProperty: "transform",
                        transitionDuration: effectiveReducedPreview ? "0ms" : "480ms",
                        transitionTimingFunction: `var(${spec.cssVar})`,
                      }}
                    />
                  </div>
                </div>
              </div>
            ))}

            {/* Distance & Scale reference strip */}
            <div className="erp-surface-subtle space-y-1.5 rounded-[var(--radius-control)] border border-[var(--border-subtle)] p-2.5">
              <p className="erp-type-label text-[var(--text-primary)]">
                Distance &amp; Subtle Scale Tokens
              </p>
              <div className="grid gap-1.5 sm:grid-cols-3">
                {motionDistanceCatalog.map((dist) => (
                  <div
                    key={dist.id}
                    className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1.5"
                  >
                    <p className="erp-type-caption font-mono text-[var(--accent-interactive)] tabular-nums">
                      {dist.name}: {dist.px}px
                    </p>
                    <p className="erp-type-caption text-[var(--text-muted)]">{dist.cssVar}</p>
                  </div>
                ))}
              </div>
              <p className="erp-type-caption font-mono text-[var(--text-secondary)] tabular-nums">
                Press scale: {motion.scales.press} (--motion-scale-press) · Dialog enter scale:{" "}
                {motion.scales.subtleEnter} (--motion-scale-enter)
              </p>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* 3 & 4. Controls Feedback + Interactive Cards & Table Rows */}
      <div className="grid gap-3.5 lg:grid-cols-2">
        <Card variant="surface" data-testid="ds-motion-controls-card">
          <CardHeader>
            <CardTitle className="flex items-center gap-1.5">
              <SlidersHorizontal
                className="size-4 text-[var(--accent-interactive)]"
                aria-hidden="true"
              />
              <span>{isMy ? "၃။ ခလုတ်နှင့် ထိန်းချုပ်ကိရိယာများ" : "3. Buttons & Controls Feedback"}</span>
            </CardTitle>
            <CardDescription>
              Press feedback uses <code className="font-mono">--motion-micro</code> (120ms) and{" "}
              <code className="font-mono">--motion-scale-press</code> (0.985); hover, switches, and
              segmented controls use <code className="font-mono">--motion-fast</code> (160ms).
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" size="sm">
                Primary
              </Button>
              <Button type="button" size="sm" variant="secondary">
                Secondary
              </Button>
              <Button type="button" size="sm" variant="outline">
                Outline
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                loading={controlLoading}
                data-testid="ds-motion-loading-btn"
                onClick={() => setControlLoading((prev) => !prev)}
              >
                {controlLoading ? "Saving…" : "Toggle Loading"}
              </Button>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2">
              <Input aria-label="Motion demo text input" defaultValue="INV-2026-0412" />
              <SearchInput
                aria-label="Motion demo search input"
                value={searchDemo}
                onChange={(event) => setSearchDemo(event.target.value)}
                onClear={() => setSearchDemo("")}
                placeholder="Search SKU..."
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/40 px-3 py-2">
              <div className="flex flex-wrap items-center gap-3">
                <label className="erp-type-body flex cursor-pointer items-center gap-1.5">
                  <Checkbox
                    checked={checkboxDemo}
                    onChange={(event) => setCheckboxDemo(event.target.checked)}
                  />
                  <span>Auto-print</span>
                </label>
                <label className="erp-type-body flex cursor-pointer items-center gap-1.5">
                  <Radio
                    name="ds-motion-payment"
                    checked={radioDemo === "cash"}
                    onChange={() => setRadioDemo("cash")}
                  />
                  <span>Cash</span>
                </label>
                <label className="erp-type-body flex cursor-pointer items-center gap-1.5">
                  <Radio
                    name="ds-motion-payment"
                    checked={radioDemo === "bank"}
                    onChange={() => setRadioDemo("bank")}
                  />
                  <span>Bank</span>
                </label>
              </div>
              <div className="flex items-center gap-2">
                <span className="erp-type-caption text-[var(--text-secondary)]">Switch</span>
                <Switch
                  checked={switchDemo}
                  onCheckedChange={setSwitchDemo}
                  aria-label="Motion demo switch"
                />
              </div>
            </div>

            <SegmentedControl
              size="sm"
              ariaLabel="Motion demo period selector"
              value={segmentDemo}
              onChange={setSegmentDemo}
              options={[
                { value: "day", label: "Daily" },
                { value: "week", label: "Weekly" },
                { value: "month", label: "Monthly" },
              ]}
            />
          </CardContent>
        </Card>

        <Card variant="surface" data-testid="ds-motion-cards-rows-card">
          <CardHeader>
            <CardTitle id="ds-motion-cards-rows-heading">
              {isMy
                ? "၄။ ကတ်များနှင့် ဇယားတန်း တုံ့ပြန်မှု"
                : "4. Interactive Cards vs Static KPIs & Table Rows"}
            </CardTitle>
            <CardDescription>
              Interactive cards elevate tint/border calmly (<code className="font-mono">160ms</code>
              ); KPI metric cards stay static; clickable rows never slide horizontally — only the
              chevron nudges <code className="font-mono">2px</code>.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid gap-2.5 sm:grid-cols-2">
              <Card
                variant="surface"
                interactive
                tabIndex={0}
                className="cursor-pointer p-3"
                data-testid="ds-motion-interactive-card"
              >
                <p className="erp-type-label text-[var(--accent-interactive)]">Interactive Card</p>
                <p className="erp-type-body-strong mt-1 text-[var(--text-primary)]">
                  Main Yangon Branch
                </p>
                <p className="erp-type-caption mt-0.5 text-[var(--text-secondary)]">
                  Hover or focus to feel subtle border + tint response without vertical jump.
                </p>
              </Card>

              <Card variant="metric" className="p-3" data-testid="ds-motion-static-metric-card">
                <p className="erp-type-label text-[var(--text-secondary)]">Static Metric KPI</p>
                <p className="erp-type-financial-amount mt-1 text-[var(--text-primary)]">
                  1,842,500 MMK
                </p>
                <p className="erp-type-caption mt-0.5 text-[var(--text-muted)]">
                  Zero hover lift or shadow animation on financial summaries.
                </p>
              </Card>
            </div>

            <ResponsiveTableWrapper headingId="ds-motion-cards-rows-heading">
              <table className="responsive-table text-left">
                <thead>
                  <tr>
                    <th>SKU</th>
                    <th>Item</th>
                    <th className="text-right">Stock</th>
                    <th className="w-8" aria-label="Open" />
                  </tr>
                </thead>
                <tbody>
                  {[
                    { sku: "DW-CBL-25", name: "2.5mm Copper Cable", stock: "148.0 MTR" },
                    { sku: "DW-SW-02G", name: "2-Gang Flush Switch", stock: "12.5 BOX" },
                  ].map((row) => (
                    <tr
                      key={row.sku}
                      className="erp-row-clickable cursor-pointer"
                      data-selected={selectedRowSku === row.sku ? "true" : "false"}
                      onClick={() => setSelectedRowSku(row.sku)}
                    >
                      <td className="erp-type-table-cell font-mono">{row.sku}</td>
                      <td>{row.name}</td>
                      <td className="erp-type-table-cell text-right tabular-nums">{row.stock}</td>
                      <td className="text-right">
                        <ChevronRight
                          className="erp-row-chevron inline-block size-4 text-[var(--text-muted)]"
                          aria-hidden="true"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </ResponsiveTableWrapper>
          </CardContent>
        </Card>
      </div>

      {/* 5, 6 & 7. Popover, ModalDialog & Subtle SPA Page Transition */}
      <div className="grid gap-3.5 lg:grid-cols-12">
        <Card variant="surface" className="lg:col-span-5" data-testid="ds-motion-overlays-card">
          <CardHeader>
            <CardTitle className="flex items-center gap-1.5">
              <Layers className="size-4 text-[var(--accent-interactive)]" aria-hidden="true" />
              <span>
                {isMy ? "၅ နှင့် ၆။ Popover နှင့် Dialog" : "5 & 6. Popover & Dialog Transitions"}
              </span>
            </CardTitle>
            <CardDescription>
              Native top-layer <code className="font-mono">@starting-style</code> transitions with{" "}
              <code className="font-mono">allow-discrete</code>, zero blur animation, and full{" "}
              <code className="font-mono">ModalStackManager</code> focus restoration.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                ref={popoverTriggerRef}
                type="button"
                variant="outline"
                size="sm"
                popoverTarget="ds-motion-demo-popover"
                style={popoverTriggerStyle}
                onClick={syncPopoverFallback}
                data-testid="ds-motion-popover-trigger"
              >
                Open Motion Popover
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                data-testid="ds-motion-dialog-trigger"
                onClick={() => setDialogOpen(true)}
              >
                Open ModalDialog
              </Button>
            </div>

            <div
              ref={popoverRef}
              id="ds-motion-demo-popover"
              popover="auto"
              data-erp-popover="true"
              style={popoverStyle}
              data-testid="ds-motion-popover"
              className="erp-mist-overlay w-64 max-w-[calc(100vw-2rem)] space-y-1.5 p-3"
            >
              <p className="erp-type-body-strong text-[var(--text-primary)]">
                Popover Motion (240ms in / 160ms out)
              </p>
              <p className="erp-type-helper-text text-[var(--text-secondary)]">
                Enters with <code className="font-mono">-4px</code> settle and opacity fade;
                backdrop blur stays constant (never animated).
              </p>
            </div>

            <div className="erp-surface-subtle space-y-1 rounded-[var(--radius-control)] border border-[var(--border-subtle)] p-2.5">
              <p className="erp-type-caption font-mono text-[var(--text-primary)]">
                Popover: 240ms (--ease-enter) / 160ms (--ease-exit) · -4px
              </p>
              <p className="erp-type-caption font-mono text-[var(--text-primary)]">
                Dialog: 200ms (--ease-enter) / 160ms (--ease-exit) · 8px + 0.98 scale
              </p>
            </div>
          </CardContent>
        </Card>

        <Card variant="surface" className="lg:col-span-7" data-testid="ds-motion-page-card">
          <CardHeader>
            <CardTitle>
              {isMy ? "၇။ စာမျက်နှာအကူးအပြောင်း နမူနာ" : "7. Subtle SPA Page Transition"}
            </CardTitle>
            <CardDescription>
              Sidebar and top utility bar stay visually anchored; only the inner content container
              settles cleanly (<code className="font-mono">260ms</code>,{" "}
              <code className="font-mono">4px</code> vertical, compositor-only). Dedicated detail
              pages replace legacy <code className="font-mono">SlideOverDrawer</code>.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div
              className="flex flex-wrap items-center gap-1.5"
              role="group"
              aria-label="Demo routes"
            >
              {MINI_ROUTES.map((route) => {
                const active = route.id === activeRouteId;
                return (
                  <Button
                    key={route.id}
                    type="button"
                    size="sm"
                    variant={active ? "default" : "outline"}
                    data-testid={`ds-motion-route-${route.id}`}
                    onClick={() => handleSelectMiniRoute(route.id)}
                  >
                    {route.label}
                  </Button>
                );
              })}
            </div>

            <div className="overflow-hidden rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
              <div className="flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2">
                <span className="erp-type-caption font-mono text-[var(--text-muted)]">
                  Static App Chrome · {activeRoute.code}
                </span>
                <span className="erp-type-caption text-[var(--text-muted)]">
                  {effectiveReducedPreview ? "Instant (0ms)" : "260ms --ease-enter"}
                </span>
              </div>
              <div
                key={`${activeRoute.id}-${routeTransitionTick}`}
                className={
                  routeTransitionTick > 0 && !effectiveReducedPreview
                    ? "erp-route-enter p-3.5"
                    : "p-3.5"
                }
                data-testid="ds-motion-route-stage"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="erp-type-subsection-title text-[var(--text-primary)]">
                    {activeRoute.label}
                  </p>
                  <StatusBadge status={activeRoute.badgeStatus} />
                </div>
                <p className="erp-type-helper-text mt-1.5 text-[var(--text-secondary)]">
                  {activeRoute.summary}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* 8 & 9. StatusBadge Transitions + Loading & Success Feedback */}
      <div className="grid gap-3.5 lg:grid-cols-2">
        <Card variant="surface" data-testid="ds-motion-status-card">
          <CardHeader>
            <CardTitle>
              {isMy ? "၈။ StatusBadge အခြေအနေ ပြောင်းလဲမှု" : "8. StatusBadge State Transitions"}
            </CardTitle>
            <CardDescription>
              Smooth <code className="font-mono">--motion-feedback</code> (180ms) color cross-fade
              with fixed height and zero bounce or dimension jitter.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/45 px-3.5 py-3">
              <div data-testid="ds-motion-status-badge-slot">
                <StatusBadge status={activeStatus.status} label={activeStatus.label} />
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                data-testid="ds-motion-cycle-badge"
                onClick={() => setStatusIndex((index) => (index + 1) % STATUS_CYCLE.length)}
              >
                <RotateCcw className="size-3.5" aria-hidden="true" />
                <span>{isMy ? "အခြေအနေ ပြောင်းရန်" : "Cycle Status"}</span>
              </Button>
            </div>
            <p className="erp-type-caption text-[var(--text-secondary)]">
              Transitions strictly <code className="font-mono">background-color</code>,{" "}
              <code className="font-mono">color</code>, and{" "}
              <code className="font-mono">border-color</code> — preserving semantic icon and WCAG AA
              contrast across all 5 Liquid Mist tones.
            </p>
          </CardContent>
        </Card>

        <Card variant="surface" data-testid="ds-motion-feedback-card">
          <CardHeader>
            <CardTitle className="flex items-center gap-1.5">
              <CheckCircle2 className="size-4 text-[var(--status-success-fg)]" aria-hidden="true" />
              <span>
                {isMy ? "၉။ Loading နှင့် အောင်မြင်မှု တုံ့ပြန်ချက်" : "9. Loading & Success Feedback"}
              </span>
            </CardTitle>
            <CardDescription>
              Skeleton pulse is on-demand (off on initial render) and collapses to static neutral
              bars under Reduced Motion. Save actions pair non-blocking spinners with calm 180ms
              inline alerts and toasts.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="default"
                loading={saveState === "saving"}
                data-testid="ds-motion-simulate-save"
                onClick={handleSimulateSave}
              >
                {saveState === "saving" ? "Saving Adjustment..." : "Simulate Save + Toast"}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                data-testid="ds-motion-toggle-skeleton"
                onClick={() => setShowSkeleton((prev) => !prev)}
              >
                {showSkeleton ? "Hide TableSkeleton" : "Preview TableSkeleton"}
              </Button>
            </div>

            {saveState === "saved" ? (
              <Alert variant="success" data-testid="ds-motion-save-alert">
                <AlertTitle>Adjustment Posted</AlertTitle>
                <AlertDescription>
                  Confirmed without layout shift or blocking dialogs.
                </AlertDescription>
              </Alert>
            ) : null}

            {showSkeleton ? (
              <div data-testid="ds-motion-skeleton-preview">
                <TableSkeleton rows={2} columns={4} />
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>

      {/* 11. Web & Flutter Motion Token Comparison Table */}
      <Card variant="surface" data-testid="ds-motion-parity-card">
        <CardHeader>
          <CardTitle id="ds-motion-parity-heading" className="flex items-center gap-1.5">
            <ShieldCheck className="size-4 text-[var(--accent-interactive)]" aria-hidden="true" />
            <span>
              {isMy
                ? "၁၁။ Web နှင့် Flutter Motion တိုကင် နှိုင်းယှဉ်ဇယား"
                : "11. Web & Flutter Motion Token Parity Matrix"}
            </span>
          </CardTitle>
          <CardDescription>
            Single source of truth in <code className="font-mono">packages/design-tokens</code>{" "}
            generated into <code className="font-mono">tokens.css</code> and{" "}
            <code className="font-mono">app_tokens.g.dart</code>.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ResponsiveTableWrapper headingId="ds-motion-parity-heading">
            <table className="responsive-table text-left">
              <thead>
                <tr>
                  <th>Token / Layer</th>
                  <th>Web (CSS / Next.js)</th>
                  <th>Mobile (Dart / Flutter)</th>
                  <th>Canonical Usage</th>
                </tr>
              </thead>
              <tbody>
                {CROSS_PLATFORM_PARITY_ROWS.map((row) => (
                  <tr key={row.category}>
                    <td className="font-medium text-[var(--text-primary)]">{row.category}</td>
                    <td className="erp-type-caption font-mono text-[var(--accent-interactive)]">
                      {row.webToken}
                    </td>
                    <td className="erp-type-caption font-mono text-[var(--text-secondary)]">
                      {row.flutterToken}
                    </td>
                    <td className="erp-type-caption text-[var(--text-secondary)]">{row.role}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ResponsiveTableWrapper>
        </CardContent>
      </Card>

      <ModalDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        title={isMy ? "ModalDialog Motion နမူနာ" : "ModalDialog Motion Preview"}
        description={
          isMy
            ? "200ms enter / 160ms exit နှင့် ModalStackManager focus ပြန်ပေးမှု စနစ်။"
            : "Enters in 200ms (--ease-enter, 8px + 0.98 scale) and exits in 160ms (--ease-exit) while preserving Escape close and focus restoration."
        }
        testId="ds-motion-dialog"
        maxWidthClassName="max-w-md"
      >
        <div className="space-y-4">
          <p className="erp-type-body text-[var(--text-secondary)]">
            Under Reduced Motion (<code className="font-mono">prefers-reduced-motion: reduce</code>{" "}
            or Settings preference), this dialog opens and closes instantly without translation or
            scaling.
          </p>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="ds-motion-dialog-close"
              onClick={() => setDialogOpen(false)}
            >
              Close Preview
            </Button>
          </div>
        </div>
      </ModalDialog>
    </div>
  );
}
