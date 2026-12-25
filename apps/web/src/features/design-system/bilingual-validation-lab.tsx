"use client";

import {
  CheckCircle2,
  CreditCard,
  FileText,
  Package,
  Pencil,
  Printer,
  ShoppingCart,
  Trash2,
  Wallet,
} from "lucide-react";
import { useState } from "react";
import { StatusBadge } from "@/components/erp-ui";
import { GlassSelect } from "@/components/liquid-glass";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchInput } from "@/components/ui/search-input";
import { Select } from "@/components/ui/select";
import { myanmarScriptClassName } from "@/i18n/helpers";
import { cn } from "@/lib/utils";
import { BILINGUAL_VALIDATION_STRINGS } from "./design-system-helpers";

interface BilingualValidationLabProps {
  readonly isMy: boolean;
}

const ENGLISH_PAYMENT_OPTIONS = [
  { value: "CASH", label: "Cash" },
  { value: "KBZPAY", label: "KBZPay" },
  { value: "BANK_TRANSFER", label: "Bank Transfer" },
] as const;

const MYANMAR_PAYMENT_OPTIONS = [
  { value: "CASH", label: "ငွေသား (Cash)" },
  { value: "KBZPAY", label: "KBZPay" },
  { value: "BANK_TRANSFER", label: "ဘဏ်ငွေလွှဲ" },
] as const;

const GLASS_MODULE_OPTIONS_EN = [
  { value: "pos", label: "POS ကောင်တာ" },
  { value: "inventory", label: "Inventory Management" },
  { value: "invoice", label: "Invoice INV-2026-00056" },
  { value: "sku", label: "SKU 033957" },
] as const;

const GLASS_MODULE_OPTIONS_MY = [
  { value: "sales", label: "အရောင်းစာရင်းများ" },
  { value: "cash", label: "ငွေသားဝင်/ထွက်" },
  { value: "catalog", label: "ကုန်ပစ္စည်းနှင့် ဈေးနှုန်း" },
  { value: "payment", label: "ငွေပေးချေမှုနည်းလမ်း" },
] as const;

export function BilingualValidationLab({ isMy }: BilingualValidationLabProps) {
  const [showErrors, setShowErrors] = useState(true);
  const [loadingDemoActive, setLoadingDemoActive] = useState(true);

  const [customerInfoValue, setCustomerInfoValue] = useState("Invoice INV-2026-00056");
  const [productPriceMyValue, setProductPriceMyValue] = useState("15,000.00 MMK / PCS");
  const [paymentMethodEn, setPaymentMethodEn] = useState("CASH");
  const [paymentMethodMy, setPaymentMethodMy] = useState("KBZPAY");
  const [searchQuery, setSearchQuery] = useState("SKU 033957 · POS ကောင်တာ");
  const [glassModuleEn, setGlassModuleEn] = useState("pos");
  const [glassModuleMy, setGlassModuleMy] = useState("sales");

  return (
    <Card variant="surface" data-testid="ds-bilingual-component-validation">
      <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-0.5">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <CardTitle>
              {isMy
                ? "EN / MY / Mixed-Script UI အစိတ်အပိုင်း စစ်ဆေးခန်း (v3.5.1)"
                : "Bilingual EN / MY / Mixed Component Validation Lab (v3.5.1)"}
            </CardTitle>
            <StatusBadge status="ACTIVE" label="v3.5.1 Calibration" tone="info" size="sm" />
          </div>
          <CardDescription>
            {isMy
              ? "Liquid Mist v3.5.1 Single Unified Noto Sans Font Stack (--font-family-base)၊ 4px Spacing Scale နှင့် min-block-size Button/Icon တန်းညှိမှု စံနှုန်းများကို အင်္ဂလိပ်၊ မြန်မာနှင့် ရောနှောစာသားများဖြင့် တိုက်ရိုက်စစ်ဆေးနိုင်သည်။"
              : "Live validation of the Liquid Mist v3.5.1 Web Typography, Spacing & Alignment Refactor: unified --font-family-base (Noto Sans + Noto Sans Myanmar), content-driven min-block-size heights, centered shrink-0 icons, multi-line wrapping, and zero clipping across EN, MY, and Mixed strings."}
          </CardDescription>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            data-testid="ds-bilingual-toggle-errors"
            onClick={() => setShowErrors((prev) => !prev)}
          >
            {showErrors ? "Hide Field Errors" : "Show Field Errors"}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            data-testid="ds-bilingual-toggle-loading"
            onClick={() => setLoadingDemoActive((prev) => !prev)}
          >
            {loadingDemoActive ? "Stop Loading Demo" : "Show Loading Demo"}
          </Button>
        </div>
      </CardHeader>

      <CardContent className="space-y-5">
        {/* 1. Buttons: Sizes (sm/default/lg), Variants, States, Icon+EN/MY/Mixed & Constrained Multi-line Wrapping */}
        <section className="space-y-3" data-testid="ds-bilingual-buttons">
          <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-2 border-b border-[var(--border-subtle)] pb-2">
            <div className="min-w-0">
              <h3 className="erp-type-subsection-title text-[var(--text-primary)]">
                1. Buttons: Sizing Tiers (32px / 40px / 44px), Variants, States &amp; Wrapping
              </h3>
              <p className="erp-type-helper-text text-[var(--text-secondary)]">
                Every button uses <code className="font-mono">min-block-size</code> (never fixed{" "}
                <code className="font-mono">height</code>),{" "}
                <code className="font-mono">whitespace-normal</code>, and vertically centered{" "}
                <code className="font-mono">shrink-0</code> icons across EN, MY, and Mixed text.
              </p>
            </div>
            <code className="erp-type-caption shrink-0 font-mono text-[var(--accent-interactive)]">
              sm 32px · default 40px · lg 44px
            </code>
          </div>

          <div className="space-y-3">
            {/* Size sm (32px) */}
            <div className="erp-surface-subtle space-y-2 rounded-[var(--radius-control)] p-3">
              <p className="erp-type-label text-[var(--text-secondary)]">
                Size <code className="font-mono">sm</code> (--button-height-sm: 32px) · Icon + EN /
                MY / Mixed
              </p>
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <Button type="button" size="sm" data-testid="ds-bilingual-btn-sm-en">
                  <Printer aria-hidden="true" />
                  <span>Complete &amp; Print</span>
                </Button>
                <Button type="button" size="sm" variant="outline">
                  <Wallet aria-hidden="true" />
                  <span>Cash In/Out</span>
                </Button>
                <Button type="button" size="sm" variant="outline">
                  <Pencil aria-hidden="true" />
                  <span>Update Product</span>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  lang="my"
                  className="font-myanmar"
                  data-testid="ds-bilingual-btn-sm-my"
                >
                  <Wallet aria-hidden="true" />
                  <span>ငွေသားဝင်/ထွက်</span>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  lang="my"
                  className="font-myanmar"
                >
                  <CheckCircle2 aria-hidden="true" />
                  <span>စာရင်းသွင်းရန်</span>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  lang="my"
                  className="font-myanmar"
                >
                  <Pencil aria-hidden="true" />
                  <span>ပြင်ဆင်ရန်</span>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  lang="my"
                  className="font-myanmar"
                  data-testid="ds-bilingual-btn-sm-mixed"
                >
                  <ShoppingCart aria-hidden="true" />
                  <span>POS ကောင်တာ</span>
                </Button>
              </div>
            </div>

            {/* Size default (40px) & lg (44px) */}
            <div className="grid gap-3 lg:grid-cols-2">
              <div className="erp-surface-subtle space-y-2 rounded-[var(--radius-control)] p-3">
                <p className="erp-type-label text-[var(--text-secondary)]">
                  Size <code className="font-mono">default</code> (--button-height-md: 40px)
                </p>
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <Button type="button" size="default" data-testid="ds-bilingual-btn-md-en">
                    <Printer aria-hidden="true" />
                    <span>Complete &amp; Print</span>
                  </Button>
                  <Button
                    type="button"
                    size="default"
                    lang="my"
                    className="font-myanmar"
                    data-testid="ds-bilingual-btn-md-my"
                  >
                    <CheckCircle2 aria-hidden="true" />
                    <span>စာရင်းသွင်းရန်</span>
                  </Button>
                  <Button
                    type="button"
                    size="default"
                    variant="outline"
                    lang="my"
                    className="font-myanmar"
                    data-testid="ds-bilingual-btn-md-mixed"
                  >
                    <ShoppingCart aria-hidden="true" />
                    <span>POS ကောင်တာ</span>
                  </Button>
                </div>
              </div>

              <div className="erp-surface-subtle space-y-2 rounded-[var(--radius-control)] p-3">
                <p className="erp-type-label text-[var(--text-secondary)]">
                  Size <code className="font-mono">lg</code> (--button-height-lg: 44px)
                </p>
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <Button type="button" size="lg" data-testid="ds-bilingual-btn-lg-en">
                    <Printer aria-hidden="true" />
                    <span>Complete &amp; Print</span>
                  </Button>
                  <Button
                    type="button"
                    size="lg"
                    lang="my"
                    className="font-myanmar"
                    data-testid="ds-bilingual-btn-lg-my"
                  >
                    <Wallet aria-hidden="true" />
                    <span>ငွေသားဝင်/ထွက်</span>
                  </Button>
                </div>
              </div>
            </div>

            {/* Variants (outline, ghost, destructive) + States (loading, disabled) + Wrapping Specimen */}
            <div className="grid gap-3 lg:grid-cols-12">
              <div className="erp-surface-subtle space-y-2 rounded-[var(--radius-control)] p-3 lg:col-span-7">
                <p className="erp-type-label text-[var(--text-secondary)]">
                  Variants &amp; Interactive States (<code className="font-mono">outline</code> ·{" "}
                  <code className="font-mono">ghost</code> ·{" "}
                  <code className="font-mono">destructive</code> ·{" "}
                  <code className="font-mono">loading</code> ·{" "}
                  <code className="font-mono">disabled</code>)
                </p>
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <Button type="button" variant="outline" size="default">
                    <Pencil aria-hidden="true" />
                    <span>Update Product</span>
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="default"
                    lang="my"
                    className="font-myanmar"
                  >
                    <Pencil aria-hidden="true" />
                    <span>ပြင်ဆင်ရန်</span>
                  </Button>
                  <Button type="button" variant="ghost" size="default">
                    <Package aria-hidden="true" />
                    <span>Inventory Management</span>
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="default"
                    lang="my"
                    className="font-myanmar"
                  >
                    <FileText aria-hidden="true" />
                    <span>အရောင်းစာရင်းများ</span>
                  </Button>
                  <Button type="button" variant="destructive" size="default">
                    <Trash2 aria-hidden="true" />
                    <span>Cash In/Out</span>
                  </Button>
                  <Button
                    type="button"
                    size="default"
                    loading={loadingDemoActive}
                    lang="my"
                    className="font-myanmar"
                    data-testid="ds-bilingual-btn-loading"
                    onClick={() => setLoadingDemoActive((prev) => !prev)}
                  >
                    <span>စာရင်းသွင်းရန်</span>
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="default"
                    disabled
                    lang="my"
                    className="font-myanmar"
                    data-testid="ds-bilingual-btn-disabled"
                  >
                    <CreditCard aria-hidden="true" />
                    <span>ငွေပေးချေမှုနည်းလမ်း</span>
                  </Button>
                </div>
              </div>

              <div className="erp-surface-subtle space-y-2 rounded-[var(--radius-control)] p-3 lg:col-span-5">
                <p className="erp-type-label text-[var(--text-secondary)]">
                  Constrained-Width Multi-Line Wrapping Specimen (
                  <code className="font-mono">max-w-[200px]</code>)
                </p>
                <p className="erp-type-caption text-[var(--text-muted)]">
                  Proves long Myanmar button text expands vertically with symmetric padding-block
                  and zero clipping while keeping the icon centered.
                </p>
                <div className="max-w-[200px] rounded-[var(--radius-sm)] border border-dashed border-[var(--border-default)] bg-[var(--bg-surface)] p-2">
                  <Button
                    type="button"
                    size="default"
                    lang="my"
                    data-testid="ds-bilingual-wrapping-button"
                    className="font-myanmar w-full max-w-[200px]"
                  >
                    <CheckCircle2 aria-hidden="true" />
                    <span>{BILINGUAL_VALIDATION_STRINGS.wrappingMyanmarButton}</span>
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 2. Form Inputs, Select, SearchInput & GlassSelect (EN, MY, Mixed + Validation Errors) */}
        <section
          className="space-y-3 border-t border-[var(--border-subtle)] pt-4"
          data-testid="ds-bilingual-inputs"
        >
          <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-2">
            <div className="min-w-0">
              <h3 className="erp-type-subsection-title text-[var(--text-primary)]">
                2. Form Controls: Input, Select, SearchInput &amp; GlassSelect (EN / MY Validation)
              </h3>
              <p className="erp-type-helper-text text-[var(--text-secondary)]">
                Uses canonical <code className="font-mono">--space-label-gap</code> (6px) and{" "}
                <code className="font-mono">--space-field-gap</code> (16px) with unclipped Burmese
                labels, helper hints, and danger validation text.
              </p>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {/* English Input */}
            <div className="min-w-0 space-y-1.5">
              <Label htmlFor="ds-bilingual-input-en">Customer Information</Label>
              <Input
                id="ds-bilingual-input-en"
                data-testid="ds-bilingual-input-en"
                value={customerInfoValue}
                invalid={showErrors}
                helperText="Linked to Invoice INV-2026-00056 and SKU 033957."
                errorText={
                  showErrors
                    ? "Enter verified customer name or phone for Invoice INV-2026-00056."
                    : undefined
                }
                onChange={(event) => setCustomerInfoValue(event.target.value)}
                placeholder="Customer Information..."
              />
            </div>

            {/* Myanmar Input */}
            <div className="min-w-0 space-y-1.5">
              <Label htmlFor="ds-bilingual-input-my" lang="my" className="font-myanmar">
                ကုန်ပစ္စည်းနှင့် ဈေးနှုန်း
              </Label>
              <Input
                id="ds-bilingual-input-my"
                data-testid="ds-bilingual-input-my"
                lang="my"
                className="font-myanmar"
                value={productPriceMyValue}
                invalid={showErrors}
                helperText="ယူနစ်ဈေးနှုန်း နမူနာ — 15,000.00 MMK / PCS · ၂၃,၅၀၀ MMK"
                errorText={
                  showErrors ? "ဈေးနှုန်းတန်ဖိုး မပြည့်စုံပါ — 15,000.00 MMK / PCS ပုံစံဖြင့် စစ်ဆေးပါ။" : undefined
                }
                onChange={(event) => setProductPriceMyValue(event.target.value)}
                placeholder="ကုန်ပစ္စည်းနှင့် ဈေးနှုန်း ထည့်သွင်းပါ..."
              />
            </div>

            {/* English Select */}
            <div className="min-w-0 space-y-1.5">
              <Label htmlFor="ds-bilingual-select-en">Payment Method</Label>
              <Select
                id="ds-bilingual-select-en"
                data-testid="ds-bilingual-select-en"
                value={paymentMethodEn}
                helperText="Select settlement tender for POS counter checkout."
                onChange={(event) => setPaymentMethodEn(event.target.value)}
              >
                {ENGLISH_PAYMENT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </div>

            {/* Myanmar Select */}
            <div className="min-w-0 space-y-1.5">
              <Label htmlFor="ds-bilingual-select-my" lang="my" className="font-myanmar">
                ငွေပေးချေမှုနည်းလမ်း
              </Label>
              <Select
                id="ds-bilingual-select-my"
                data-testid="ds-bilingual-select-my"
                lang="my"
                className="font-myanmar"
                value={paymentMethodMy}
                invalid={showErrors}
                helperText="ငွေသားဝင်/ထွက် မှတ်တမ်းအတွက် ပေးချေမှုနည်းလမ်း ရွေးချယ်ပါ။"
                errorText={showErrors ? "ငွေပေးချေမှုနည်းလမ်း အတည်ပြုရန် လိုအပ်ပါသည်။" : undefined}
                onChange={(event) => setPaymentMethodMy(event.target.value)}
              >
                {MYANMAR_PAYMENT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </div>

            {/* Bilingual SearchInput */}
            <div className="min-w-0 space-y-1.5 md:col-span-2">
              <Label
                htmlFor="ds-bilingual-search"
                className={cn(myanmarScriptClassName("Inventory Management · အရောင်းစာရင်းများ"))}
              >
                Inventory Management · အရောင်းစာရင်းများ
              </Label>
              <SearchInput
                id="ds-bilingual-search"
                data-testid="ds-bilingual-search"
                value={searchQuery}
                className={cn(myanmarScriptClassName(searchQuery))}
                onChange={(event) => setSearchQuery(event.target.value)}
                onClear={() => setSearchQuery("")}
                clearLabel="Clear bilingual validation search"
                placeholder="Search SKU 033957, POS ကောင်တာ, or ကုန်ပစ္စည်းနှင့် ဈေးနှုန်း..."
              />
            </div>

            {/* GlassSelect EN / Mixed */}
            <div className="min-w-0">
              <GlassSelect
                id="ds-bilingual-glass-select-en"
                testId="ds-bilingual-glass-select-en"
                label="Inventory Management"
                value={glassModuleEn}
                options={GLASS_MODULE_OPTIONS_EN}
                onValueChange={setGlassModuleEn}
                helperText="Mixed EN + MY listbox labels align optically with trailing chevron."
              />
            </div>

            {/* GlassSelect MY */}
            <div className="min-w-0">
              <GlassSelect
                id="ds-bilingual-glass-select-my"
                testId="ds-bilingual-glass-select-my"
                label="အရောင်းစာရင်းများ"
                value={glassModuleMy}
                options={GLASS_MODULE_OPTIONS_MY}
                onValueChange={setGlassModuleMy}
                invalid={showErrors}
                helperText="မြန်မာစာ ရွေးချယ်မှုစာရင်းအတွက် GlassSelect နမူနာ။"
                errorText={
                  showErrors ? "အရောင်းစာရင်းများ အမျိုးအစား ရွေးချယ်မှုကို ပြန်လည်စစ်ဆေးပါ။" : undefined
                }
              />
            </div>
          </div>
        </section>

        {/* 3. Compact Responsive EN / MY / Mixed Product & Summary Cards */}
        <section
          className="space-y-3 border-t border-[var(--border-subtle)] pt-4"
          data-testid="ds-bilingual-cards"
        >
          <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-2">
            <div className="min-w-0">
              <h3 className="erp-type-subsection-title text-[var(--text-primary)]">
                3. Responsive Bilingual Cards (Zero Clipping · Zero Border-Touching · Tabular MMK)
              </h3>
              <p className="erp-type-helper-text text-[var(--text-secondary)]">
                Verifies EN, long Myanmar product names, and mixed POS/invoice summaries wrap
                cleanly at 320px, 390px, 768px, and 1440px.
              </p>
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {/* English Summary Card */}
            <Card variant="surface" data-testid="ds-bilingual-card-en">
              <CardHeader>
                <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 space-y-0.5">
                    <p className="erp-type-caption font-mono text-[var(--text-muted)]">
                      SKU 033957
                    </p>
                    <h4 className="erp-type-subsection-title text-[var(--text-primary)]">
                      Inventory Management
                    </h4>
                  </div>
                  <StatusBadge status="ACTIVE" label="In Stock" size="sm" />
                </div>
                <CardDescription>Customer Information · Payment Method</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="space-y-1 border-t border-[var(--border-subtle)] pt-2.5">
                  <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-2">
                    <span className="erp-type-caption text-[var(--text-secondary)]">
                      Unit Price
                    </span>
                    <span className="erp-type-financial-amount text-[var(--text-primary)]">
                      15,000.00 MMK / PCS
                    </span>
                  </div>
                  <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-2">
                    <span className="erp-type-caption text-[var(--text-secondary)]">
                      Payment Method
                    </span>
                    <span className="erp-type-body-strong text-[var(--text-primary)]">
                      Cash In/Out
                    </span>
                  </div>
                </div>
                <div className="flex min-w-0 flex-wrap items-center justify-end gap-2">
                  <Button type="button" size="sm" variant="outline">
                    <Pencil aria-hidden="true" />
                    <span>Update Product</span>
                  </Button>
                </div>
              </CardContent>
            </Card>

            {/* Myanmar Long Product & Price Card */}
            <Card variant="surface" lang="my" data-testid="ds-bilingual-card-my">
              <CardHeader>
                <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 space-y-0.5">
                    <p className="erp-type-caption font-myanmar text-[var(--text-muted)]">
                      အရောင်းစာရင်းများ
                    </p>
                    <h4 className="erp-type-subsection-title font-myanmar text-[var(--text-primary)]">
                      ကုန်ပစ္စည်းနှင့် ဈေးနှုန်း
                    </h4>
                  </div>
                  <StatusBadge
                    status="LOW_STOCK"
                    label="ငွေသားဝင်/ထွက်"
                    lang="my"
                    size="sm"
                    className="font-myanmar max-w-full whitespace-normal"
                  />
                </div>
                <CardDescription className="font-myanmar">
                  ၂.၅ မီလီမီတာ ကြေးနီဝါယာကြိုး — ဓူ၀ံကြယ် လျှပ်စစ်နှင့် အီလက်ထရောနစ် ပစ္စည်းဆိုင် (အထူးတန်းစား)
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="space-y-1 border-t border-[var(--border-subtle)] pt-2.5">
                  <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-2">
                    <span className="erp-type-caption font-myanmar text-[var(--text-secondary)]">
                      ငွေပေးချေမှုနည်းလမ်း
                    </span>
                    <span className="erp-type-financial-amount font-myanmar text-[var(--text-primary)]">
                      ၂၃,၅၀၀ MMK
                    </span>
                  </div>
                </div>
                <div className="flex min-w-0 flex-wrap items-center justify-end gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    lang="my"
                    className="font-myanmar"
                  >
                    <Pencil aria-hidden="true" />
                    <span>ပြင်ဆင်ရန်</span>
                  </Button>
                  <Button type="button" size="sm" lang="my" className="font-myanmar">
                    <CheckCircle2 aria-hidden="true" />
                    <span>စာရင်းသွင်းရန်</span>
                  </Button>
                </div>
              </CardContent>
            </Card>

            {/* Mixed EN + MY POS / Invoice Card */}
            <Card
              variant="surface"
              className="md:col-span-2 xl:col-span-1"
              data-testid="ds-bilingual-card-mixed"
            >
              <CardHeader>
                <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 space-y-0.5">
                    <p className="erp-type-caption font-mono text-[var(--accent-interactive)]">
                      Invoice INV-2026-00056
                    </p>
                    <h4
                      className="erp-type-subsection-title font-myanmar text-[var(--text-primary)]"
                      lang="my"
                    >
                      POS ကောင်တာ · SKU 033957
                    </h4>
                  </div>
                  <StatusBadge status="FINALIZED" label="Finalized" size="sm" />
                </div>
                <CardDescription className="font-myanmar" lang="my">
                  Customer Information · ငွေသားဝင်/ထွက် · ငွေပေးချေမှုနည်းလမ်း
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="space-y-1 border-t border-[var(--border-subtle)] pt-2.5">
                  <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-2">
                    <span className="erp-type-caption text-[var(--text-secondary)]">Line Rate</span>
                    <span className="erp-type-financial-amount text-[var(--text-primary)]">
                      15,000.00 MMK / PCS
                    </span>
                  </div>
                  <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-2">
                    <span className="erp-type-caption font-myanmar text-[var(--text-secondary)]">
                      စုစုပေါင်း ကျသင့်ငွေ
                    </span>
                    <span className="erp-type-financial-amount font-myanmar text-[var(--text-primary)]">
                      ၂၃,၅၀၀ MMK
                    </span>
                  </div>
                </div>
                <div className="flex min-w-0 flex-wrap items-center justify-end gap-2">
                  <Button type="button" size="sm">
                    <Printer aria-hidden="true" />
                    <span>Complete &amp; Print</span>
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>
        </section>
      </CardContent>
    </Card>
  );
}
