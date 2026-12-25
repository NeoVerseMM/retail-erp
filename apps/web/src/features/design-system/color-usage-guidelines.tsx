"use client";

import { AlertTriangle, Check, CheckCircle2, Sparkles, Wallet, X, XCircle } from "lucide-react";
import { StatusBadge } from "@/components/erp-ui";
import {
  AppleBarcodeFillIcon,
  AppleDotsFillIcon,
  ApplePauseFillIcon,
  ApplePrinterFillIcon,
} from "@/components/ui/apple-fill-icons";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface ColorUsageGuidelinesProps {
  readonly isMy: boolean;
}

const RESPONSIBILITY_ROWS = [
  {
    role: "Neutral Surfaces & Ink",
    foundation: "Canvas / Surface / Charcoal / Cool Mist",
    tokens: "--bg-canvas, --bg-surface, --text-primary, --border-subtle",
    useFor:
      "Default cards, POS tiles, KPI values, tables, form inputs, unselected chips, inactive navigation, and static labels.",
    avoid:
      "Adding colored outlines, tinted card fills, or accent text solely for visual decoration.",
    swatchStyle: {
      backgroundColor: "var(--bg-surface-muted)",
      borderColor: "var(--border-default)",
    },
  },
  {
    role: "Royal Indigo (Primary Brand)",
    foundation: "#2D43D6",
    tokens: "--accent-primary, --accent-primary-hover",
    useFor:
      "Primary CTAs, key brand actions, compact selected quantity counters (×2), and brand identity marks.",
    avoid:
      "Permanent bright blue outlines on unselected product cards, full decorative backgrounds, or every icon.",
    swatchStyle: { backgroundColor: "#2D43D6", borderColor: "#2D43D6" },
  },
  {
    role: "Periwinkle Sky (Interactive)",
    foundation: "#8AB4FF (Dark) · #2D43D6 (Light)",
    tokens: "--accent-interactive, --focus-ring, --accent-soft-bg",
    useFor:
      "Interactive links (e.g. Invoice #), keyboard focus rings, active navigation icons/labels, and selected Dark Mode chips.",
    avoid:
      "Ordinary non-interactive text, static hero financial totals, subtitles, or passive metadata.",
    swatchStyle: { backgroundColor: "#8AB4FF", borderColor: "#8AB4FF" },
  },
  {
    role: "Ocean Teal (Supporting Data)",
    foundation: "#2A97A6",
    tokens: "--accent-teal",
    useFor:
      "Secondary chart series (e.g. Collected Receipts vs. Net Sales, Quantity vs. Revenue) and defined supporting metrics.",
    avoid:
      "General-purpose secondary buttons, decorative icons, or duplicating the green semantic success palette.",
    swatchStyle: { backgroundColor: "#2A97A6", borderColor: "#2A97A6" },
  },
  {
    role: "Cool Mist & Deep Slate",
    foundation: "#DADDE8 · #283347",
    tokens: "Light --border-subtle, --text-secondary (Light Mode only)",
    useFor:
      "Calm Light Mode hairlines, structural depth, and readable secondary ink. True Dark uses neutral charcoal steps instead.",
    avoid: "Introducing blue-grey Cool Mist or Deep Slate tints as arbitrary Dark Mode accents.",
    swatchStyle: { backgroundColor: "#283347", borderColor: "#DADDE8" },
  },
  {
    role: "4-Color Apple System Signals & AA Status",
    foundation: "Apple Green #34C759 · Orange #FF9500 · Red #FF3B30 · Blue #007AFF",
    tokens: "--icon-signal-{success,warning,danger,info}, --status-*-{fg,bg,border,solid}",
    useFor:
      "StatusBadge micro-glyphs, Alert/Toast squircle icon wells, floating camera/print/POS pills, white-ink Destructive CTAs (#D70015), and >= 4.5:1 AA status text.",
    avoid:
      "Introducing extra purple/mint hue sprawl, black text on dark-mode destructive buttons, or full-chroma icon green/orange directly on 12-13px body text.",
    swatchStyle: {
      backgroundColor: "var(--icon-signal-success)",
      borderColor: "var(--icon-signal-success)",
    },
  },
] as const;

const STATE_EXAMPLES = [
  {
    name: "Rest",
    rule: "Neutral surface & subtle border",
    sampleClass:
      "border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)]",
    label: "Standard Control",
  },
  {
    name: "Hover",
    rule: "Subtle neutral surface & border shift",
    sampleClass:
      "border border-[var(--border-default)] bg-[var(--bg-surface-muted)] text-[var(--text-primary)]",
    label: "Pointer Hover",
  },
  {
    name: "Selected",
    rule: "Restrained indigo surface + Periwinkle ink (Dark) / calm ink (Light)",
    sampleClass:
      "border border-[var(--accent-soft-border)] bg-[var(--accent-soft-bg)] text-[var(--accent-interactive)] font-semibold",
    label: "Active Filter · Cash",
  },
  {
    name: "Focus",
    rule: "2px accessible focus outline (--focus-ring)",
    sampleClass:
      "border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)] outline-2 outline-offset-2 outline-[var(--focus-ring)]",
    label: "Keyboard Focus",
  },
  {
    name: "Disabled",
    rule: "Muted surface & reduced opacity, zero accent",
    sampleClass:
      "border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] text-[var(--text-muted)] opacity-60",
    label: "Unavailable",
  },
  {
    name: "Invalid",
    rule: "Semantic danger border & ink with text explanation",
    sampleClass:
      "border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger-fg)]",
    label: "Invalid Quantity",
  },
] as const;

function DualThemeOperationalSpecimen({
  mode,
  label,
}: {
  readonly mode: "light" | "dark";
  readonly label: string;
}) {
  return (
    <div
      data-theme-preview={mode}
      data-testid={`ds-color-usage-preview-${mode}`}
      className="space-y-3 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-[var(--text-primary)]"
    >
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2">
        <span className="erp-type-label text-[var(--text-secondary)]">{label}</span>
        <div className="flex items-center gap-1.5">
          <span aria-pressed="true" className="erp-chip pointer-events-none">
            Cash
          </span>
          <span aria-pressed="false" className="erp-chip pointer-events-none">
            KBZPay
          </span>
        </div>
      </div>

      {/* Neutral-first POS tiles: default + restrained selected */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div className="rounded-[var(--radius-md)] border border-[var(--accent-soft-border)] bg-[var(--accent-soft-bg)]/65 px-2.5 py-2">
          <div className="flex min-w-0 items-start justify-between gap-2">
            <span className="erp-type-table-cell min-w-0 font-semibold text-[var(--text-primary)]">
              2.5mm Copper Cable
            </span>
            <span className="erp-type-label inline-flex min-h-5 min-w-5 shrink-0 items-center justify-center rounded-[var(--radius-pill)] bg-[var(--accent-primary)] px-1.5 py-0.5 text-[var(--accent-primary-ink)] tabular-nums">
              ×2
            </span>
          </div>
          <p className="erp-type-caption mt-1 text-[var(--text-secondary)] tabular-nums">
            35,200.00 MMK · 117.0 MTR
          </p>
        </div>

        <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2">
          <p className="erp-type-table-cell font-semibold text-[var(--text-primary)]">
            Breaker Box 12-Way
          </p>
          <p className="erp-type-caption mt-1 flex items-center gap-1.5 text-[var(--status-warning-fg)] tabular-nums">
            <span
              className="size-1.5 rounded-full bg-[var(--status-warning-fg)]"
              aria-hidden="true"
            />
            <span>Low · 4.0 PCS</span>
          </p>
        </div>
      </div>

      {/* Calm invoice row + Primary CTA */}
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2">
        <div className="min-w-0">
          <span className="erp-type-table-cell font-mono font-semibold text-[var(--accent-interactive)] underline-offset-2">
            INV-2026-0412
          </span>
          <span className="erp-type-caption ms-2 text-[var(--text-muted)] tabular-nums">
            70,400.00 MMK
          </span>
        </div>
        <div className="flex items-center gap-2">
          <StatusBadge status="FINALIZED" label="Finalized" size="sm" />
          <span className="erp-type-label inline-flex items-center rounded-[var(--radius-button)] bg-[var(--accent-primary)] px-2.5 py-1 font-semibold text-[var(--accent-primary-ink)]">
            Checkout
          </span>
        </div>
      </div>
    </div>
  );
}

export function ColorUsageGuidelines({ isMy }: ColorUsageGuidelinesProps) {
  return (
    <Card variant="surface" id="ds-color-usage-guidelines" data-testid="ds-color-usage-guidelines">
      <CardHeader>
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
          <div className="min-w-0 space-y-0.5">
            <CardTitle>
              {isMy
                ? "အရောင်အသုံးပြုမှု စံနှုန်းများ (Neutral-First, Indigo-Led)"
                : "Color Usage Guidelines (Neutral-First, Indigo-Led)"}
            </CardTitle>
            <CardDescription>
              {isMy
                ? "အခြေခံအရောင် ၅ ရောင်ကို ထိန်းသိမ်းထားပြီး အရောင်တိုင်းကို အဓိပ္ပာယ်ရှိရှိသာ အသုံးပြုရန် လမ်းညွှန်ချက်။"
                : "Preserves all 5 approved Foundation Colors while optimizing component color restraint: neutral surfaces carry hierarchy, Royal Indigo leads primary actions, Periwinkle marks interaction, Ocean Teal supports secondary charts, and status colors signal real operational states."}
            </CardDescription>
          </div>
          <span className="erp-type-label rounded-[var(--radius-pill)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-2.5 py-0.5 text-[var(--text-secondary)]">
            Guideline: ~85 / 10 / 3 / 2
          </span>
        </div>
      </CardHeader>

      <CardContent className="space-y-5">
        {/* 1. Approximate Visual-Area Distribution Guideline */}
        <div className="erp-surface-subtle space-y-2 rounded-[var(--radius-md)] p-3">
          <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-2">
            <p className="erp-type-body-strong text-[var(--text-primary)]">
              Foundation Colors vs. Semantic Usage Balance
            </p>
            <p className="erp-type-caption text-[var(--text-muted)]">
              Approximate visual-area guideline — not a rigid formula; never make interfaces
              monochrome.
            </p>
          </div>
          <div
            className="flex h-2.5 w-full overflow-hidden rounded-[var(--radius-pill)] border border-[var(--border-subtle)]"
            role="img"
            aria-label="Approximate color balance: 85% neutral surfaces and ink, 10% brand interaction, 3% supporting chart data, 2% operational status"
          >
            <div className="h-full bg-[var(--bg-surface-elevated)]" style={{ width: "85%" }} />
            <div className="h-full bg-[var(--accent-primary)]" style={{ width: "10%" }} />
            <div className="h-full bg-[var(--accent-teal)]" style={{ width: "3%" }} />
            <div className="h-full bg-[var(--status-warning-fg)]" style={{ width: "2%" }} />
          </div>
          <div className="erp-type-caption flex flex-wrap gap-x-4 gap-y-1 text-[var(--text-secondary)] tabular-nums">
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface-elevated)]" />
              ~85% Neutral surfaces &amp; text
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-full bg-[var(--accent-primary)]" />
              ~10% Royal Indigo &amp; Periwinkle interaction
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-full bg-[var(--accent-teal)]" />
              ~3% Ocean Teal secondary data
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-full bg-[var(--status-warning-fg)]" />
              ~2% Operational status badges
            </span>
          </div>
        </div>

        {/* 2. Approved Semantic Color Responsibilities */}
        <div className="space-y-2">
          <h3 className="erp-type-subsection-title text-[var(--text-primary)]">
            Approved Semantic Color Responsibilities
          </h3>
          <div className="overflow-x-auto rounded-[var(--radius-md)] border border-[var(--border-subtle)]">
            <table className="w-full min-w-[640px] border-collapse text-start">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] bg-[var(--table-header-bg)]">
                  <th className="erp-type-table-header px-3 py-2 text-start">Color Role</th>
                  <th className="erp-type-table-header px-3 py-2 text-start">Semantic Tokens</th>
                  <th className="erp-type-table-header px-3 py-2 text-start">Use For</th>
                  <th className="erp-type-table-header px-3 py-2 text-start">Avoid</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {RESPONSIBILITY_ROWS.map((row) => (
                  <tr key={row.role} className="bg-[var(--bg-surface)]">
                    <td className="px-3 py-2.5 align-top">
                      <div className="flex items-start gap-2">
                        <span
                          aria-hidden="true"
                          className="mt-0.5 size-3 shrink-0 rounded-full border"
                          style={row.swatchStyle}
                        />
                        <div className="min-w-0">
                          <p className="erp-type-body-strong text-[var(--text-primary)]">
                            {row.role}
                          </p>
                          <p className="erp-type-caption font-mono text-[var(--text-muted)]">
                            {row.foundation}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="erp-type-caption px-3 py-2.5 align-top font-mono text-[var(--text-secondary)]">
                      {row.tokens}
                    </td>
                    <td className="erp-type-helper-text px-3 py-2.5 align-top text-[var(--text-primary)]">
                      {row.useFor}
                    </td>
                    <td className="erp-type-helper-text px-3 py-2.5 align-top text-[var(--text-secondary)]">
                      {row.avoid}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* 3. Correct vs. Incorrect Accent Usage */}
        <div className="space-y-2.5" data-testid="ds-color-usage-do-dont">
          <div>
            <h3 className="erp-type-subsection-title text-[var(--text-primary)]">
              Correct vs. Incorrect Accent Usage
            </h3>
            <p className="erp-type-helper-text text-[var(--text-secondary)]">
              Neutral is the default, one dominant accent per component, and typography/spacing
              establish hierarchy before color.
            </p>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            {/* Do / Avoid Pair 1: POS Selection & Chips */}
            <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
              <div className="mb-2.5 flex items-center gap-1.5 text-[var(--status-success-fg)]">
                <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
                <span className="erp-type-label text-inherit">
                  Do — Restrained POS Selection &amp; Calm Selected Chips
                </span>
              </div>
              <div className="space-y-2">
                <div className="flex flex-wrap gap-1.5">
                  <span aria-pressed="true" className="erp-chip pointer-events-none">
                    All Categories
                  </span>
                  <span aria-pressed="false" className="erp-chip pointer-events-none">
                    LED Lighting
                  </span>
                  <span aria-pressed="true" className="erp-chip pointer-events-none">
                    Cash
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-[var(--radius-md)] border border-[var(--accent-soft-border)] bg-[var(--accent-soft-bg)]/65 p-2">
                    <div className="flex min-w-0 items-center justify-between gap-1">
                      <span className="erp-type-caption min-w-0 font-semibold text-[var(--text-primary)]">
                        Copper Cable
                      </span>
                      <span className="erp-type-caption inline-flex min-h-5 shrink-0 items-center justify-center rounded-[var(--radius-pill)] bg-[var(--accent-primary)] px-1.5 py-0.5 font-semibold text-[var(--accent-primary-ink)] tabular-nums">
                        ×1
                      </span>
                    </div>
                    <p className="erp-type-caption mt-1 text-[var(--text-muted)]">35,200 MMK</p>
                  </div>
                  <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2">
                    <span className="erp-type-caption font-semibold text-[var(--text-primary)]">
                      Switch 2-Gang
                    </span>
                    <p className="erp-type-caption mt-1 text-[var(--status-warning-fg)]">
                      ● Low · 6 PCS
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
              <div className="mb-2.5 flex items-center gap-1.5 text-[var(--status-danger-fg)]">
                <XCircle className="size-4 shrink-0" aria-hidden="true" />
                <span className="erp-type-label text-inherit">
                  Avoid — Bright White Dark Chips &amp; Decorative Blue Card Borders
                </span>
              </div>
              <div className="space-y-2 opacity-90">
                <div className="flex flex-wrap gap-1.5">
                  <span className="erp-type-label inline-flex items-center rounded-[var(--radius-pill)] bg-[#FAFAFA] px-2.5 py-0.5 text-[#09090B]">
                    All Categories
                  </span>
                  <span className="erp-type-label inline-flex items-center rounded-[var(--radius-pill)] bg-[#FAFAFA] px-2.5 py-0.5 text-[#09090B]">
                    Cash
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-[var(--radius-md)] border-2 border-[var(--accent-primary)] bg-[var(--accent-soft-bg)] p-2">
                    <span className="erp-type-caption font-semibold text-[var(--accent-interactive)]">
                      Copper Cable
                    </span>
                    <p className="erp-type-caption mt-1 text-[var(--accent-interactive)]">
                      35,200 MMK
                    </p>
                  </div>
                  <div className="rounded-[var(--radius-md)] border border-[var(--accent-primary)] bg-[var(--bg-surface)] p-2">
                    <span className="erp-type-caption font-semibold text-[var(--text-primary)]">
                      Switch 2-Gang
                    </span>
                    <p className="erp-type-caption mt-1 text-[var(--text-muted)]">
                      Unselected blue rim
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Do / Avoid Pair 2: KPI Cards & Static Figures */}
            <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
              <div className="mb-2.5 flex items-center gap-1.5 text-[var(--status-success-fg)]">
                <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
                <span className="erp-type-label text-inherit">
                  Do — Neutral KPI Surfaces with Meaningful Exception Accents
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/40 p-2.5">
                  <div className="flex min-w-0 items-center justify-between gap-1">
                    <span className="erp-type-caption min-w-0 text-[var(--text-muted)]">
                      Stock Value
                    </span>
                    <Wallet
                      className="size-3.5 shrink-0 text-[var(--text-muted)]"
                      aria-hidden="true"
                    />
                  </div>
                  <p className="erp-type-body-strong mt-1 text-[var(--text-primary)] tabular-nums">
                    898,000 MMK
                  </p>
                </div>
                <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/40 p-2.5">
                  <div className="flex min-w-0 items-center justify-between gap-1">
                    <span className="erp-type-caption min-w-0 text-[var(--text-muted)]">
                      Low Stock
                    </span>
                    <AlertTriangle
                      className="size-3.5 shrink-0 text-[var(--icon-signal-warning)]"
                      aria-hidden="true"
                    />
                  </div>
                  <p className="erp-type-body-strong mt-1 text-[var(--status-warning-fg)] tabular-nums">
                    10 SKUs
                  </p>
                </div>
              </div>
            </div>

            <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
              <div className="mb-2.5 flex items-center gap-1.5 text-[var(--status-danger-fg)]">
                <XCircle className="size-4 shrink-0" aria-hidden="true" />
                <span className="erp-type-label text-inherit">
                  Avoid — Decorative Multicolor Icons &amp; Status-Colored Totals
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 opacity-90">
                <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/40 p-2.5">
                  <div className="flex min-w-0 items-center justify-between gap-1">
                    <span className="erp-type-caption min-w-0 text-[var(--text-muted)]">
                      Stock Value
                    </span>
                    <Wallet
                      className="size-3.5 shrink-0 text-[var(--accent-interactive)]"
                      aria-hidden="true"
                    />
                  </div>
                  <p className="erp-type-body-strong mt-1 text-[var(--status-success-fg)] tabular-nums">
                    898,000 MMK
                  </p>
                </div>
                <div className="rounded-[var(--radius-md)] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] p-2.5">
                  <span className="erp-type-caption text-[var(--status-danger-fg)]">
                    Red flood + blue CTA clash
                  </span>
                  <div className="mt-1.5">
                    <Button type="button" size="xs" className="pointer-events-none px-2.5">
                      Review
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* 4. Component State Color Examples */}
        <div className="space-y-2" data-testid="ds-color-usage-states">
          <h3 className="erp-type-subsection-title text-[var(--text-primary)]">
            Component State Color Examples
          </h3>
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {STATE_EXAMPLES.map((state) => (
              <div
                key={state.name}
                className="erp-surface-subtle space-y-2 rounded-[var(--radius-md)] p-2.5"
              >
                <div className="flex min-w-0 items-center justify-between gap-2">
                  <span className="erp-type-label min-w-0 text-[var(--text-primary)]">
                    {state.name}
                  </span>
                  {state.name === "Selected" ? (
                    <Check
                      className="size-3.5 shrink-0 text-[var(--accent-interactive)]"
                      aria-hidden="true"
                    />
                  ) : null}
                </div>
                <div
                  className={`erp-type-label inline-flex min-h-8 w-full items-center justify-center rounded-[var(--radius-control-web)] px-2.5 py-1 ${state.sampleClass}`}
                >
                  {state.label}
                </div>
                <p className="erp-type-caption text-[var(--text-muted)]">{state.rule}</p>
              </div>
            ))}
          </div>
        </div>

        {/* 5. Chart Color Rules */}
        <div
          className="erp-surface-subtle space-y-3 rounded-[var(--radius-md)] p-3"
          data-testid="ds-color-usage-chart-rules"
        >
          <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
            <div className="min-w-0 space-y-0.5">
              <h3 className="erp-type-subsection-title text-[var(--text-primary)]">
                Chart Color Rules
              </h3>
              <p className="erp-type-helper-text text-[var(--text-secondary)]">
                One primary brand series, Ocean Teal only when a second meaningful series exists,
                and muted neutral grey for supporting reference lines. Never use warning amber or
                status green for ordinary trend lines.
              </p>
            </div>
            <div className="erp-type-caption flex flex-wrap items-center gap-3 text-[var(--text-secondary)]">
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2 rounded-full bg-[var(--accent-interactive)]" />
                Primary: Net Sales
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2 rounded-full bg-[var(--accent-teal)]" />
                Secondary: Collected (Ocean Teal)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2 rounded-full bg-[var(--text-muted)]" />
                Supporting: Expenses (Neutral dashed)
              </span>
            </div>
          </div>

          <div className="h-24 w-full rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2">
            <svg
              viewBox="0 0 360 72"
              preserveAspectRatio="none"
              role="img"
              aria-label="Chart color hierarchy specimen: Net Sales in Indigo/Periwinkle, Collected Receipts in Ocean Teal, and Expenses in neutral dashed grey"
              className="h-full w-full"
            >
              <line x1="0" y1="64" x2="360" y2="64" stroke="var(--border-subtle)" strokeWidth="1" />
              <line
                x1="0"
                y1="34"
                x2="360"
                y2="34"
                stroke="var(--border-subtle)"
                strokeDasharray="3 3"
                strokeWidth="1"
              />
              <polyline
                fill="none"
                stroke="var(--text-muted)"
                strokeWidth="1.6"
                strokeDasharray="5 3"
                strokeLinecap="round"
                points="6,56 66,42 126,52 186,46 246,50 306,44 354,48"
              />
              <polyline
                fill="none"
                stroke="var(--accent-teal)"
                strokeWidth="1.8"
                strokeLinecap="round"
                points="6,48 66,38 126,44 186,30 246,36 306,24 354,28"
              />
              <polyline
                fill="none"
                stroke="var(--accent-interactive)"
                strokeWidth="2.2"
                strokeLinecap="round"
                points="6,42 66,26 126,34 186,16 246,24 306,12 354,18"
              />
            </svg>
          </div>
        </div>

        {/* 6. Dual-Tier Apple Signal Icons & Floating Control Pills */}
        <div
          className="erp-surface-subtle space-y-2.5 rounded-[var(--radius-md)] p-3"
          data-testid="ds-apple-signal-floating-controls"
        >
          <div className="space-y-0.5">
            <h3 className="erp-type-subsection-title text-[var(--text-primary)]">
              Dual-Tier Signal Icons &amp; Floating Utility Pills
            </h3>
            <p className="erp-type-helper-text text-[var(--text-secondary)]">
              Paired icons, tinted squircle wells, and floating utility pills use luminous Apple
              signals (`--icon-signal-*`), while standalone colored figures use hue-matched &ge;
              4.5:1 AA tokens (`--status-*-fg`).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="floating" size="sm" className="gap-1.5">
              <AppleBarcodeFillIcon className="size-3.5 text-[var(--icon-signal-success)]" />
              <span>Scan Barcode</span>
            </Button>
            <Button type="button" variant="floating" size="sm" className="gap-1.5">
              <ApplePauseFillIcon className="size-3.5 text-[var(--icon-signal-warning)]" />
              <span>Hold Cart</span>
            </Button>
            <Button type="button" variant="floating" size="sm" className="gap-1.5">
              <ApplePrinterFillIcon className="size-3.5 text-[var(--icon-signal-info)]" />
              <span>Print Receipt</span>
            </Button>
            <Button type="button" variant="floating" size="sm" className="gap-1.5">
              <Sparkles className="size-3.5 text-[var(--icon-signal-warning)]" aria-hidden="true" />
              <span>Loyalty +148 pts</span>
            </Button>
            <Button
              type="button"
              variant="floatingGlass"
              size="icon"
              aria-label="More actions"
              title="More actions"
            >
              <AppleDotsFillIcon className="size-4" />
            </Button>
            <Button
              type="button"
              variant="floatingDanger"
              size="icon"
              aria-label="Void cart"
              title="Void cart"
            >
              <X className="size-4" aria-hidden="true" />
            </Button>
          </div>
        </div>

        {/* 7. Dual Light & True Dark Theme Previews */}
        <div className="space-y-2" data-testid="ds-color-usage-dual-preview">
          <div>
            <h3 className="erp-type-subsection-title text-[var(--text-primary)]">
              Light Mode &amp; True Dark Previews
            </h3>
            <p className="erp-type-helper-text text-[var(--text-secondary)]">
              Side-by-side verification confirming Light Mode and True Dark both maintain
              neutral-first hierarchy with restrained soft-indigo active selection chips.
            </p>
          </div>
          <div className="grid gap-3 lg:grid-cols-2">
            <DualThemeOperationalSpecimen mode="light" label="Light Mode (Neutral-First)" />
            <DualThemeOperationalSpecimen mode="dark" label="True Dark (Neutral-First)" />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
