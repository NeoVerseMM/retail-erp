"use client";

import { radii, radiusTokenCatalog, type RadiusTokenSpec } from "@retail-erp/design-tokens";
import {
  Home,
  Package,
  Plus,
  Receipt,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
} from "lucide-react";
import { useState } from "react";
import { StatusBadge } from "@/components/erp-ui";
import { ResponsiveTableWrapper } from "@/components/responsive-table";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Radio } from "@/components/ui/radio";
import { SearchInput } from "@/components/ui/search-input";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import type { PaletteSchemeMode } from "./design-system-helpers";

interface RoundedGeometryShowcaseProps {
  readonly isMy: boolean;
  readonly onOpenModal: () => void;
}

const GEOMETRY_RULES = [
  {
    id: "no-sharp-corners",
    title: "Zero Sharp Square Corners",
    summary:
      "Every interactive control, container, table frame, and overlay adopts a canonical radius token (--radius-* / AppRadius.*).",
  },
  {
    id: "no-excessive-nesting",
    title: "Avoid Excessive Nested Rounding",
    summary:
      "Do not wrap individual form fields in rounded cards or stack nested boxes that compound visual bezels.",
  },
  {
    id: "avoid-pill-bloat",
    title: "Preserve Information Density",
    summary:
      "Reserve 9999px capsules for buttons, search, chips, tabs, segmented controls, and floating bars—not dense table cells.",
  },
  {
    id: "cross-platform-parity",
    title: "Web <-> Flutter Parity & Platform A11y",
    summary:
      "Keep identical visual geometry across Web CSS vars and Flutter Material 3 themes while respecting platform semantics and reduced transparency.",
  },
] as const;

function RadiusTokenTile({ token }: { readonly token: RadiusTokenSpec }) {
  const previewRadius = token.id === "circle" ? "50%" : `${token.numericPx}px`;

  return (
    <div
      data-testid={`ds-radius-token-${token.id}`}
      className="flex items-start gap-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3"
    >
      <div
        className="flex size-12 shrink-0 items-center justify-center border-2 border-[var(--accent-interactive)] bg-[var(--accent-soft-bg)] font-mono text-[11px] font-bold text-[var(--accent-interactive)]"
        style={{ borderRadius: previewRadius }}
        aria-hidden="true"
      >
        {token.id}
      </div>
      <div className="min-w-0 flex-1 space-y-0.5">
        <div className="flex flex-wrap items-center justify-between gap-1">
          <span className="text-xs font-semibold text-[var(--text-primary)]">{token.name}</span>
          <code className="font-mono text-[11px] font-semibold text-[var(--accent-interactive)] tabular-nums">
            {token.valueDisplay}
          </code>
        </div>
        <p className="truncate font-mono text-[10px] text-[var(--text-secondary)]">
          {token.cssVar} · {token.dartConst}
        </p>
        <p className="text-[11px] leading-snug text-[var(--text-muted)]">{token.usage}</p>
      </div>
    </div>
  );
}

interface SpecimenStageProps {
  readonly scheme: PaletteSchemeMode;
  readonly isMistActive: boolean;
  readonly onActivateMist: () => void;
  readonly onOpenModal: () => void;
}

function RoundedGeometrySpecimenStage({
  scheme,
  isMistActive,
  onActivateMist,
  onOpenModal,
}: SpecimenStageProps) {
  const [searchQuery, setSearchQuery] = useState("Copper Cable");
  const [textValue, setTextValue] = useState("INV-2026-0412");
  const [branchCode, setBranchCode] = useState("YGN-MAIN");
  const [notesValue, setNotesValue] = useState("Cashier shift verified before close.");
  const [gstIncluded, setGstIncluded] = useState(true);
  const [paymentChannel, setPaymentChannel] = useState<"cash" | "kbzpay">("cash");
  const [autoPrintReceipt, setAutoPrintReceipt] = useState(true);
  const [viewMode, setViewMode] = useState<"retail" | "wholesale">("retail");
  const [selectedChip, setSelectedChip] = useState<"all" | "low" | "featured">("all");
  const [activeNavTab, setActiveNavTab] = useState<"summary" | "ledger" | "stock">("summary");
  const [activeFloatingNav, setActiveFloatingNav] = useState<"pos" | "stock" | "orders">("pos");

  const isDark = scheme === "dark";
  const prefix = `ds-geom-${scheme}`;

  return (
    <div
      data-theme-preview={scheme}
      data-testid={`ds-geometry-${scheme}-stage`}
      className="space-y-3 rounded-[var(--radius-xl)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 text-[var(--text-primary)]"
    >
      <div className="flex flex-col gap-2 border-b border-[var(--border-subtle)] pb-2.5 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold text-[var(--text-primary)]">
              {isDark ? "Dark Theme Specimens" : "Light Theme Specimens"}
            </span>
            <StatusBadge
              status="ACTIVE"
              label={isDark ? "Deep Slate #151C2C" : "Cool Canvas #F8F9FC"}
              tone={isDark ? "info" : "neutral"}
            />
          </div>
          <p className="text-[11px] text-[var(--text-secondary)]">
            Scoped via <code className="font-mono">[data-theme-preview=&quot;{scheme}&quot;]</code>{" "}
            using canonical tokens only.
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          className="shrink-0 whitespace-nowrap"
          variant={isMistActive ? "default" : "outline"}
          data-testid={`${prefix}-activate-mist`}
          onClick={onActivateMist}
        >
          {isMistActive ? "Live Mist Active" : "Preview Live Mist"}
        </Button>
      </div>

      {/* 1. Buttons: Primary, Secondary, Ghost, Icon, Circular FAB & Pill FAB */}
      <section className="space-y-1.5" aria-label={`${scheme} buttons`}>
        <p className="text-[11px] font-semibold tracking-wide text-[var(--text-muted)] uppercase">
          Buttons (Capsule 9999px &amp; Circle 50%)
        </p>
        <div
          data-testid={`${prefix}-buttons`}
          className="flex flex-wrap items-center gap-2 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3"
        >
          <Button type="button" size="sm" data-testid={`${prefix}-btn-primary`}>
            Primary
          </Button>
          <Button type="button" variant="outline" size="sm" data-testid={`${prefix}-btn-secondary`}>
            Secondary
          </Button>
          <Button type="button" variant="ghost" size="sm" data-testid={`${prefix}-btn-ghost`}>
            Ghost
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label={`${scheme} filter action`}
            data-testid={`${prefix}-btn-icon`}
          >
            <SlidersHorizontal className="size-4" aria-hidden="true" />
          </Button>
          <button
            type="button"
            aria-label={`${scheme} circular FAB`}
            data-testid={`${prefix}-fab-circle`}
            className="inline-flex size-10 items-center justify-center rounded-[var(--radius-circle)] bg-[var(--accent-primary)] text-[var(--accent-primary-ink)] shadow-[var(--elevation-floating)] transition-colors hover:bg-[var(--accent-primary-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
          >
            <Plus className="size-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            data-testid={`${prefix}-fab-pill`}
            className="inline-flex h-10 items-center gap-1.5 rounded-[var(--radius-pill)] bg-[var(--accent-primary)] px-4 text-xs font-semibold text-[var(--accent-primary-ink)] shadow-[var(--elevation-floating)] transition-colors hover:bg-[var(--accent-primary-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
          >
            <Sparkles className="size-3.5" aria-hidden="true" />
            <span>Quick Charge</span>
          </button>
        </div>
      </section>

      {/* 2. Floating Pills & Floating Action Bar (opaque elevated so <= 2 blur layers holds) */}
      <section className="space-y-1.5" aria-label={`${scheme} floating pills and action bar`}>
        <p className="text-[11px] font-semibold tracking-wide text-[var(--text-muted)] uppercase">
          Floating Pills &amp; Floating Action Bar (Capsule 9999px)
        </p>
        <div
          data-testid={`${prefix}-floating-bar`}
          className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-pill)] border border-[var(--accent-soft-border)] bg-[var(--bg-surface-elevated)] px-3.5 py-2 shadow-[var(--elevation-floating)]"
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              data-testid={`${prefix}-floating-pill`}
              className="inline-flex items-center gap-1 rounded-[var(--radius-pill)] bg-[var(--accent-soft-bg)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent-interactive)]"
            >
              <ShoppingBag className="size-3" aria-hidden="true" />
              <span className="tabular-nums">3 items</span>
            </span>
            <span className="font-mono text-xs font-bold text-[var(--text-primary)] tabular-nums">
              102,000 MMK
            </span>
          </div>
          <Button type="button" size="sm">
            Charge Cart
          </Button>
        </div>
      </section>

      {/* 3. Search Bar (Pill 9999px) */}
      <section className="space-y-1.5" aria-label={`${scheme} search bar`}>
        <p className="text-[11px] font-semibold tracking-wide text-[var(--text-muted)] uppercase">
          Search Bar (Pill 9999px)
        </p>
        <SearchInput
          id={`${prefix}-search`}
          data-testid={`${prefix}-search`}
          value={searchQuery}
          onChange={(event) => setSearchQuery(event.target.value)}
          onClear={() => setSearchQuery("")}
          clearLabel={`Clear ${scheme} search`}
          placeholder="Search SKU, barcode, or Burmese product name..."
        />
      </section>

      {/* 4. Form Controls + Segmented, Chips & Tabs (no card-per-field nesting) */}
      <section
        data-testid={`${prefix}-controls`}
        className="space-y-3 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5"
        aria-label={`${scheme} form controls and navigation`}
      >
        <p className="text-[11px] font-semibold tracking-wide text-[var(--text-muted)] uppercase">
          Form Controls &amp; Navigation Shapes (10px · 14px · 6px · 50% · Capsule)
        </p>
        <div className="grid gap-2.5 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor={`${prefix}-input`}>Invoice Reference (10px)</Label>
            <Input
              id={`${prefix}-input`}
              data-testid={`${prefix}-input`}
              value={textValue}
              onChange={(event) => setTextValue(event.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor={`${prefix}-select`}>Branch Select (10px)</Label>
            <Select
              id={`${prefix}-select`}
              data-testid={`${prefix}-select`}
              value={branchCode}
              onChange={(event) => setBranchCode(event.target.value)}
              className="w-full"
            >
              <option value="YGN-MAIN">Yangon Main</option>
              <option value="MDY-01">Mandalay Branch</option>
              <option value="NPT-02">Naypyidaw Depot</option>
            </Select>
          </div>
        </div>

        <div className="space-y-1">
          <Label htmlFor={`${prefix}-textarea`}>Shift Remarks (14px)</Label>
          <Textarea
            id={`${prefix}-textarea`}
            data-testid={`${prefix}-textarea`}
            rows={2}
            value={notesValue}
            onChange={(event) => setNotesValue(event.target.value)}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-2.5">
          <div className="flex flex-wrap items-center gap-3.5">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[var(--text-primary)]">
              <Checkbox
                data-testid={`${prefix}-checkbox`}
                checked={gstIncluded}
                onChange={(event) => setGstIncluded(event.target.checked)}
              />
              <span>Tax incl.</span>
            </label>

            <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-[var(--text-primary)]">
              <Radio
                data-testid={`${prefix}-radio-cash`}
                name={`${prefix}-channel`}
                checked={paymentChannel === "cash"}
                onChange={() => setPaymentChannel("cash")}
              />
              <span>Cash</span>
            </label>

            <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-[var(--text-primary)]">
              <Radio
                data-testid={`${prefix}-radio-kbzpay`}
                name={`${prefix}-channel`}
                checked={paymentChannel === "kbzpay"}
                onChange={() => setPaymentChannel("kbzpay")}
              />
              <span>KBZPay</span>
            </label>
          </div>

          <div className="inline-flex items-center gap-2 text-xs text-[var(--text-primary)]">
            <Switch
              id={`${prefix}-switch`}
              data-testid={`${prefix}-switch`}
              checked={autoPrintReceipt}
              aria-label={`Auto-print receipt (${scheme})`}
              onCheckedChange={setAutoPrintReceipt}
            />
            <label htmlFor={`${prefix}-switch`} className="cursor-pointer font-medium">
              Auto-print
            </label>
          </div>
        </div>

        {/* Segmented Control + Filter Chips + Understated Capsule Tabs */}
        <div className="space-y-2 border-t border-[var(--border-subtle)] pt-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div
              className="erp-segmented"
              role="group"
              aria-label={`${scheme} pricing tier`}
              data-testid={`${prefix}-segmented`}
            >
              <button
                type="button"
                aria-pressed={viewMode === "retail"}
                data-selected={viewMode === "retail"}
                className="rounded-[var(--radius-pill)] px-2.5 py-1 text-xs font-semibold transition-colors"
                style={{
                  backgroundColor: viewMode === "retail" ? "var(--accent-primary)" : "transparent",
                  color:
                    viewMode === "retail" ? "var(--accent-primary-ink)" : "var(--text-secondary)",
                }}
                onClick={() => setViewMode("retail")}
              >
                Retail
              </button>
              <button
                type="button"
                aria-pressed={viewMode === "wholesale"}
                data-selected={viewMode === "wholesale"}
                className="rounded-[var(--radius-pill)] px-2.5 py-1 text-xs font-semibold transition-colors"
                style={{
                  backgroundColor:
                    viewMode === "wholesale" ? "var(--accent-primary)" : "transparent",
                  color:
                    viewMode === "wholesale"
                      ? "var(--accent-primary-ink)"
                      : "var(--text-secondary)",
                }}
                onClick={() => setViewMode("wholesale")}
              >
                Wholesale
              </button>
            </div>

            <div
              className="flex flex-wrap items-center gap-1.5"
              role="group"
              aria-label={`${scheme} filter chips`}
            >
              {(
                [
                  { id: "all", label: "All SKUs" },
                  { id: "low", label: "Low Stock" },
                  { id: "featured", label: "Top Sellers" },
                ] as const
              ).map((chip) => {
                const active = selectedChip === chip.id;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    aria-pressed={active}
                    className="erp-chip"
                    style={{
                      backgroundColor: active ? "var(--accent-soft-bg)" : "var(--bg-surface)",
                      borderColor: active ? "var(--accent-interactive)" : "var(--border-subtle)",
                      color: active ? "var(--accent-interactive)" : "var(--text-secondary)",
                    }}
                    onClick={() => setSelectedChip(chip.id)}
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="erp-tablist" role="tablist" aria-label={`${scheme} detail view tabs`}>
            {(
              [
                { id: "summary", label: "Summary" },
                { id: "ledger", label: "Ledger" },
                { id: "stock", label: "Stock" },
              ] as const
            ).map((tab) => {
              const selected = activeNavTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  className="erp-tab"
                  style={{
                    backgroundColor: selected ? "var(--bg-surface)" : "transparent",
                    color: selected ? "var(--accent-interactive)" : "var(--text-secondary)",
                  }}
                  onClick={() => setActiveNavTab(tab.id)}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* 5. Product Card (18px, 100% Opaque) */}
      <section className="space-y-1.5" aria-label={`${scheme} product card`}>
        <p className="text-[11px] font-semibold tracking-wide text-[var(--text-muted)] uppercase">
          Product Card (18px · 100% Opaque)
        </p>
        <div
          data-testid={`${prefix}-product-card`}
          className="erp-surface-card rounded-[var(--radius-card)] p-3.5"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 space-y-0.5">
              <span className="inline-flex items-center rounded-[var(--radius-pill)] bg-[var(--bg-surface-muted)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--text-secondary)]">
                DW-CBL-25
              </span>
              <p className="text-xs font-semibold text-[var(--text-primary)]">
                2.5mm Pure Copper Cable
              </p>
              <p className="font-myanmar text-xs text-[var(--text-secondary)]">
                ၂.၅ မီလီမီတာ ကြေးနီဝါယာကြိုး
              </p>
            </div>
            <StatusBadge status="ACTIVE" label="In Stock · 148 MTR" tone="success" />
          </div>
          <div className="mt-2.5 flex items-center justify-between border-t border-[var(--border-subtle)] pt-2">
            <span className="font-mono text-sm font-bold text-[var(--text-primary)] tabular-nums">
              1,200 MMK / MTR
            </span>
            <Button type="button" size="sm">
              + Add
            </Button>
          </div>
        </div>
      </section>

      {/* 6. Financial Table (18px rounded outer frame with crisp hairline separators) */}
      <section className="space-y-1.5" aria-label={`${scheme} rounded table`}>
        <p className="text-[11px] font-semibold tracking-wide text-[var(--text-muted)] uppercase">
          Financial Table (18px Outer Frame · Clean Hairline Rows)
        </p>
        <div data-testid={`${prefix}-table`}>
          <ResponsiveTableWrapper headingId={`${prefix}-table-caption`} mode="scroll">
            <table className="responsive-table" aria-label={`${scheme} invoice geometry sample`}>
              <caption id={`${prefix}-table-caption`} className="sr-only">
                Sample rounded financial table in {scheme} mode
              </caption>
              <thead>
                <tr>
                  <th>Invoice #</th>
                  <th>Branch</th>
                  <th>Total</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="font-mono text-xs font-semibold text-[var(--text-primary)]">
                    INV-2026-0412
                  </td>
                  <td className="text-xs text-[var(--text-secondary)]">YGN-MAIN</td>
                  <td className="font-mono text-xs font-semibold text-[var(--text-primary)] tabular-nums">
                    48,000 MMK
                  </td>
                  <td>
                    <StatusBadge status="FINALIZED" label="Paid" tone="success" />
                  </td>
                </tr>
                <tr>
                  <td className="font-mono text-xs font-semibold text-[var(--text-primary)]">
                    INV-2026-0413
                  </td>
                  <td className="text-xs text-[var(--text-secondary)]">MDY-01</td>
                  <td className="font-mono text-xs font-semibold text-[var(--text-primary)] tabular-nums">
                    102,000 MMK
                  </td>
                  <td>
                    <StatusBadge status="PENDING" label="Partial" tone="warning" />
                  </td>
                </tr>
              </tbody>
            </table>
          </ResponsiveTableWrapper>
        </div>
      </section>

      {/* 7. Dialog (24px) & Bottom Sheet (28px top corners) Specimens */}
      <div className="grid gap-3 sm:grid-cols-2">
        <section className="space-y-1.5" aria-label={`${scheme} dialog specimen`}>
          <p className="text-[11px] font-semibold tracking-wide text-[var(--text-muted)] uppercase">
            Dialog (24px · xl)
          </p>
          <div
            data-testid={`${prefix}-dialog`}
            className="flex flex-col justify-between gap-2.5 rounded-[var(--radius-dialog)] border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] p-3.5 shadow-[var(--elevation-overlay)]"
          >
            <div>
              <p className="text-xs font-semibold text-[var(--text-primary)]">
                Confirm Void Invoice
              </p>
              <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                Creates an auditable reversal entry without deleting immutable ledger rows.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-1.5">
              <Button type="button" variant="outline" size="sm" onClick={onOpenModal}>
                Open Live Dialog
              </Button>
            </div>
          </div>
        </section>

        <section className="space-y-1.5" aria-label={`${scheme} bottom sheet specimen`}>
          <p className="text-[11px] font-semibold tracking-wide text-[var(--text-muted)] uppercase">
            Bottom Sheet (28px Top · 2xl)
          </p>
          <div
            data-testid={`${prefix}-sheet`}
            className="flex flex-col justify-between gap-2 rounded-t-[var(--radius-sheet)] rounded-b-none border border-b-0 border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3.5 pt-2.5 pb-3.5 shadow-[var(--elevation-overlay)]"
          >
            <div
              className="mx-auto h-1 w-9 rounded-[var(--radius-pill)] bg-[var(--border-default)]"
              aria-hidden="true"
            />
            <div>
              <p className="text-xs font-semibold text-[var(--text-primary)]">POS Tender Sheet</p>
              <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                Matches Flutter AppBottomSheetScaffold (28dp top corners, opaque body).
              </p>
            </div>
          </div>
        </section>
      </div>

      {/* 8. Floating Navigation (Liquid Mist capsule when activeMistStage === scheme) */}
      <section className="space-y-1.5" aria-label={`${scheme} floating navigation`}>
        <div className="flex flex-wrap items-center justify-between gap-1">
          <p className="text-[11px] font-semibold tracking-wide text-[var(--text-muted)] uppercase">
            Floating Navigation (Capsule 9999px)
          </p>
          <span className="font-mono text-[10px] text-[var(--text-muted)]">
            {isMistActive ? "erp-mist-floating (10px blur)" : "Opaque fallback (blur cap <= 2)"}
          </span>
        </div>
        <div
          className="relative overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border-subtle)] p-3"
          style={{
            backgroundImage:
              "linear-gradient(120deg, var(--accent-soft-bg), var(--bg-surface-muted), var(--accent-soft-bg))",
          }}
        >
          <nav
            aria-label={`${scheme} floating dock navigation`}
            data-testid={`${prefix}-floating-nav`}
            className={
              isMistActive
                ? "erp-mist-floating mx-auto flex max-w-sm items-center justify-between gap-1 rounded-[var(--radius-pill)] p-1.5"
                : "mx-auto flex max-w-sm items-center justify-between gap-1 rounded-[var(--radius-pill)] border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] p-1.5 shadow-[var(--elevation-floating)]"
            }
          >
            {(
              [
                { id: "pos", label: "POS", Icon: Home },
                { id: "stock", label: "Stock", Icon: Package },
                { id: "orders", label: "Receipts", Icon: Receipt },
              ] as const
            ).map(({ id, label, Icon }) => {
              const active = activeFloatingNav === id;
              return (
                <button
                  key={id}
                  type="button"
                  aria-current={active ? "page" : undefined}
                  onClick={() => setActiveFloatingNav(id)}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-[var(--radius-pill)] px-3 py-1.5 text-xs font-semibold transition-colors"
                  style={{
                    backgroundColor: active ? "var(--accent-primary)" : "transparent",
                    color: active ? "var(--accent-primary-ink)" : "var(--text-secondary)",
                  }}
                >
                  <Icon className="size-3.5" aria-hidden="true" />
                  <span>{label}</span>
                </button>
              );
            })}
          </nav>
        </div>
      </section>
    </div>
  );
}

export function RoundedGeometryShowcase({ isMy, onOpenModal }: RoundedGeometryShowcaseProps) {
  const [activeMistStage, setActiveMistStage] = useState<PaletteSchemeMode>("light");

  return (
    <div className="space-y-3.5" data-testid="ds-geometry-showcase">
      {/* Canonical Radius Scale Grid + Visual Rules */}
      <div className="grid gap-3.5 xl:grid-cols-12">
        <Card variant="surface" className="xl:col-span-8">
          <CardHeader>
            <CardTitle>
              <span>
                {isMy
                  ? "အခြေခံ Rounded Geometry Scale တိုကင် ၈ မျိုး"
                  : "Canonical Rounded Geometry Scale (8 Tokens)"}
              </span>
            </CardTitle>
            <CardDescription>
              {isMy
                ? "Apple Liquid Glass စတိုင် ထောင့်ဝိုင်းဒီဇိုင်းစနစ်အတွက် Web (--radius-*) နှင့် Flutter (AppRadius.*) တိုကင်များ။"
                : `Liquid Mist v3.1.0 iOS-inspired corner scale (${radii.xs}px -> ${radii["2xl"]}px, pill 9999px, circle 50%) eliminating sharp square corners.`}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div
              data-testid="ds-radius-tokens-grid"
              className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-2"
            >
              {radiusTokenCatalog.map((token) => (
                <RadiusTokenTile key={token.id} token={token} />
              ))}
            </div>
          </CardContent>
        </Card>

        <Card variant="inspector" className="xl:col-span-4">
          <CardHeader>
            <CardTitle>
              {isMy ? "Rounded Geometry စည်းမျဉ်းများ" : "Mandatory Geometry Rules"}
            </CardTitle>
            <CardDescription>
              Enforced across Web CSS tokens, Flutter Wave 3A, and UI code review.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {GEOMETRY_RULES.map((rule) => (
              <div
                key={rule.id}
                className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 text-xs"
              >
                <p className="font-semibold text-[var(--text-primary)]">{rule.title}</p>
                <p className="mt-0.5 leading-snug text-[var(--text-secondary)]">{rule.summary}</p>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      {/* Dual Light & Dark Stage Container with Single Active Blur Toggle */}
      <Card variant="surface">
        <CardHeader className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <CardTitle>
              {isMy
                ? "Light နှင့် Dark Mode ယှဉ်တွဲ Rounded Geometry နမူနာများ"
                : "Side-by-Side Light & Dark Rounded Geometry Specimens"}
            </CardTitle>
            <CardDescription>
              {isMy
                ? "ခလုတ်များ၊ ရှာဖွေရေးဘား၊ ဖောင်များ၊ ကတ်၊ ဇယား၊ Dialog နှင့် Bottom Sheet များကို Light/Dark နှစ်မျိုးစလုံးဖြင့် စစ်ဆေးနိုင်သည်။"
                : "Identical component shapes across Light and Dark themes. Only one Floating Navigation specimen activates backdrop-filter blur at a time to honor <= 2 active blur regions per viewport."}
            </CardDescription>
          </div>

          <div
            className="erp-segmented shrink-0 whitespace-nowrap"
            role="group"
            aria-label="Select live Liquid Mist preview stage"
          >
            <Button
              type="button"
              size="sm"
              variant={activeMistStage === "light" ? "default" : "ghost"}
              data-testid="ds-geometry-mist-light"
              onClick={() => setActiveMistStage("light")}
            >
              Light Live Mist
            </Button>
            <Button
              type="button"
              size="sm"
              variant={activeMistStage === "dark" ? "default" : "ghost"}
              data-testid="ds-geometry-mist-dark"
              onClick={() => setActiveMistStage("dark")}
            >
              Dark Live Mist
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 lg:grid-cols-2">
            <RoundedGeometrySpecimenStage
              scheme="light"
              isMistActive={activeMistStage === "light"}
              onActivateMist={() => setActiveMistStage("light")}
              onOpenModal={onOpenModal}
            />
            <RoundedGeometrySpecimenStage
              scheme="dark"
              isMistActive={activeMistStage === "dark"}
              onActivateMist={() => setActiveMistStage("dark")}
              onOpenModal={onOpenModal}
            />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
