import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TenantPaymentMethodsProvider } from "@/features/settings/payment-methods-context";
import type { AppLocale } from "@/providers/preferences-helpers";

let currentLocale: AppLocale = "EN";

vi.mock("@/i18n/i18n-provider", () => ({
  useOptionalLocale: () => currentLocale,
}));

import {
  STATUS_REGISTRY,
  StatusBadge,
  formatStatusFallbackLabel,
  resolveStatusBadge,
  type StatusTone,
} from "./status-badge";

describe("StatusBadge", () => {
  beforeEach(() => {
    currentLocale = "EN";
  });

  it("maps all 5 semantic tones with Option A2 neutral pill surface and semantic filled micro-glyphs", () => {
    const cases: ReadonlyArray<{
      readonly status: string;
      readonly expectedTone: StatusTone;
      readonly expectedIconClass: string;
      readonly expectedLabel: string;
    }> = [
      {
        status: "FINALIZED",
        expectedTone: "success",
        expectedIconClass: "text-[var(--icon-signal-success)]",
        expectedLabel: "Finalized",
      },
      {
        status: "LIVE",
        expectedTone: "info",
        expectedIconClass: "text-[var(--icon-signal-info)]",
        expectedLabel: "Production (Live)",
      },
      {
        status: "LOW_STOCK",
        expectedTone: "warning",
        expectedIconClass: "text-[var(--icon-signal-warning)]",
        expectedLabel: "Low Stock",
      },
      {
        status: "VOIDED",
        expectedTone: "danger",
        expectedIconClass: "text-[var(--icon-signal-danger)]",
        expectedLabel: "Voided",
      },
      {
        status: "DRAFT",
        expectedTone: "neutral",
        expectedIconClass: "text-[var(--text-muted)]",
        expectedLabel: "Draft",
      },
    ];

    for (const item of cases) {
      const html = renderToStaticMarkup(createElement(StatusBadge, { status: item.status }));
      expect(html).toContain(`data-status-tone="${item.expectedTone}"`);
      expect(html).toContain("border-[var(--border-subtle)]");
      expect(html).toContain("bg-[var(--bg-surface-muted)]");
      expect(html).toContain("text-[var(--text-primary)]");
      expect(html).toContain(item.expectedIconClass);
      expect(html).toContain("erp-status-badge");
      expect(html).toContain("erp-type-label");
      expect(html).toContain("rounded-[var(--radius-badge)]");
      expect(html).toContain("whitespace-nowrap");
      expect(html).not.toContain("border-transparent");
      expect(html).not.toContain("overflow-hidden");
      expect(html).toContain(`<span>${item.expectedLabel}</span>`);
      expect(html).toContain("<svg");
      expect(html).toContain('fill-rule="evenodd"');
    }
  });

  it("supports sm (default) and md size geometry with matching icon sizes", () => {
    const smHtml = renderToStaticMarkup(createElement(StatusBadge, { status: "ACTIVE" }));
    expect(smHtml).toContain('data-status-size="sm"');
    expect(smHtml).toContain("px-1.5 py-0.5 font-medium");
    expect(smHtml).toContain("size-3 shrink-0");

    const mdHtml = renderToStaticMarkup(
      createElement(StatusBadge, { status: "ACTIVE", size: "md" }),
    );
    expect(mdHtml).toContain('data-status-size="md"');
    expect(mdHtml).toContain("erp-type-navigation-label gap-1.5 px-2 py-0.5 font-medium");
    expect(mdHtml).toContain("size-3.5 shrink-0");
  });

  it("auto-localizes known statuses in both EN and MY without raw enum leaks", () => {
    expect(resolveStatusBadge({ status: "FINALIZED", locale: "EN" })).toEqual({
      tone: "success",
      iconKind: "check",
      label: "Finalized",
    });
    expect(resolveStatusBadge({ status: "FINALIZED", locale: "MY" })).toEqual({
      tone: "success",
      iconKind: "check",
      label: "အတည်ပြုပြီး",
    });
    expect(resolveStatusBadge({ status: "LIVE_SALE", locale: "EN" })).toEqual({
      tone: "success",
      iconKind: "check",
      label: "Live Sale",
    });
    expect(resolveStatusBadge({ status: "LIVE_SALE", locale: "MY" })).toEqual({
      tone: "success",
      iconKind: "check",
      label: "တိုက်ရိုက်အရောင်း",
    });
    expect(resolveStatusBadge({ status: "EARN", locale: "MY" }).label).toBe("ရရှိအမှတ်");
    expect(resolveStatusBadge({ status: "REDEEM", locale: "MY" }).label).toBe("အသုံးပြုအမှတ်");
    expect(resolveStatusBadge({ status: "REVERSE", locale: "EN" })).toEqual({
      tone: "danger",
      iconKind: "x",
      label: "Reversal",
    });
    expect(resolveStatusBadge({ status: "ARCHIVED", locale: "MY" })).toEqual({
      tone: "neutral",
      iconKind: "minus",
      label: "သိမ်းဆည်းပြီး",
    });

    currentLocale = "MY";
    const myHtml = renderToStaticMarkup(createElement(StatusBadge, { status: "LOW_STOCK" }));
    expect(myHtml).toContain("<span>စတော့နည်း</span>");
    expect(myHtml).toContain('data-status-tone="warning"');
  });

  it("covers all previously missing ERP registry enums with explicit semantic tones", () => {
    const requiredEnums = [
      "PREVIEWED",
      "INVITED",
      "UNPAID",
      "DAMAGE",
      "SHRINKAGE",
      "COUNT_CORRECTION",
      "OPENING",
      "CLOSING",
      "CLOSING_CORRECTION",
      "CASH",
      "BANK_TRANSFER",
      "CARD",
      "CREDIT_NOTE",
      "LOYALTY",
      "OTHER",
      "IN",
      "OUT",
      "TRIAL",
      "PAST_DUE",
      "PROVISIONING",
      "READ_ONLY",
      "LIVE_SALE",
      "HISTORICAL_MANUAL",
      "HISTORICAL_IMPORT",
      "EARN",
      "REDEEM",
      "EXPIRE",
      "REVERSE",
      "ADJUST",
      "POS_PIN",
      "OUT_OF_STOCK",
      "OVERSOLD_OFFLINE",
      "LATE_OFFLINE_SYNC",
      "RESOLVED",
      "BLIND_COUNT",
      "INFO",
      "SUCCESS",
      "WARNING",
      "DANGER",
      "NEUTRAL",
    ] as const;

    for (const code of requiredEnums) {
      expect(STATUS_REGISTRY[code], `Missing STATUS_REGISTRY entry for ${code}`).toBeDefined();
    }
  });

  it("converts unknown UPPER_SNAKE_CASE enums to Title Case and never leaks raw enums", () => {
    expect(formatStatusFallbackLabel("CUSTOM_APPROVAL_STATE")).toBe("Custom Approval State");
    expect(formatStatusFallbackLabel("UNKNOWN_CODE")).toBe("Unknown Code");
    expect(formatStatusFallbackLabel("Ready to Ship")).toBe("Ready to Ship");

    const html = renderToStaticMarkup(
      createElement(StatusBadge, { status: "CUSTOM_WORKFLOW_STATE" }),
    );
    expect(html).toContain("<span>Custom Workflow State</span>");
    expect(html).not.toContain("CUSTOM_WORKFLOW_STATE");
    expect(html).toContain('data-status-tone="neutral"');
  });

  it("supports explicit tone, label, custom icon, icon=false, and HTML attribute forwarding", () => {
    const overriddenHtml = renderToStaticMarkup(
      createElement(StatusBadge, {
        status: "ACTIVE",
        tone: "info",
        label: "v3.3.0 · WCAG AA",
        icon: false,
        "data-testid": "custom-status-badge",
        title: "Version badge",
      }),
    );
    expect(overriddenHtml).toContain('data-testid="custom-status-badge"');
    expect(overriddenHtml).toContain('title="Version badge"');
    expect(overriddenHtml).toContain('data-status-tone="info"');
    expect(overriddenHtml).toContain("<span>v3.3.0 · WCAG AA</span>");
    expect(overriddenHtml).not.toContain("<svg");

    const customIconHtml = renderToStaticMarkup(
      createElement(StatusBadge, {
        tone: "warning",
        label: "Pending Sync",
        icon: createElement("i", { "data-testid": "custom-icon" }),
      }),
    );
    expect(customIconHtml).toContain('data-testid="custom-icon"');
    expect(customIconHtml).toContain("<span>Pending Sync</span>");
    expect(customIconHtml).toContain('data-status-tone="warning"');
  });

  it("propagates tenant custom payment method labels to payment StatusBadges without affecting workflow statuses", () => {
    const html = renderToStaticMarkup(
      createElement(
        TenantPaymentMethodsProvider,
        {
          paymentMethods: [
            { method: "BANK_TRANSFER", enabled: true, label: "AYA Pay" },
            { method: "KPAY", enabled: true, label: "" },
          ],
        },
        createElement(
          "div",
          null,
          createElement(StatusBadge, { status: "BANK_TRANSFER" }),
          createElement(StatusBadge, { status: "KPAY" }),
          createElement(StatusBadge, { status: "FINALIZED" }),
          createElement(StatusBadge, { status: "BANK_TRANSFER", label: "Explicit Override" }),
        ),
      ),
    );

    expect(html).toContain("<span>AYA Pay</span>");
    expect(html).toContain("<span>KBZPay (KPay)</span>");
    expect(html).toContain("<span>Finalized</span>");
    expect(html).toContain("<span>Explicit Override</span>");
  });
});
