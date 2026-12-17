import { describe, expect, it } from "vitest";
import enMessages from "./en.json";
import {
  areEquivalentBilingualLabels,
  formatBilingualName,
  formatMessage,
  localizeStatus,
  translate,
} from "./helpers";
import myMessages from "./my.json";
import type { DomainKey, ModuleKey, TranslationKey } from "./types";

/**
 * Explicit allowlist for EN strings that intentionally exist under multiple keys:
 * 1) True Myanmar context-different homographs where MY wording differs by context
 *    (e.g. "System" theme vs built-in role badge vs inventory system qty).
 * 2) Structural dynamic-lookup-group overlaps where callers index distinct key prefixes
 *    (e.g. `nav.<ModuleKey>` vs `pages.<ModuleKey>.title` vs `domains.<DomainKey>`).
 */
export const ALLOWED_DUPLICATE_EN_VALUES = new Set<string>([
  // True Myanmar homographs / context-different labels
  "System",
  "Delete",
  "Clear",
  "Branch scope",
  "Out",
  "Diff",
  "Error",
  "Light",
  "Dark",
  // Structural dynamic-lookup-group overlaps
  "Shop Overview",
  "POS Counter",
  "Cash Drawer & Sessions",
  "Suppliers & Purchases",
  "Sales & Profit Reports",
  "Design System",
  // Structural `status.*` dynamic-lookup-group overlaps (localizeStatus)
  "Archived",
  "Blind Count",
  "Customers",
  "Monthly",
  "Opening Stock",
  "Pending",
  "Products",
  "Settled",
  "Void",
]);

function extractPlaceholders(value: string): string[] {
  const matches = value.match(/\{([a-zA-Z0-9_]+)\}/g) ?? [];
  return [...new Set(matches)].sort();
}

describe("ERP flat i18n messages, parity, and helpers", () => {
  it("maintains strict EN/MY key parity, non-empty MY translations, and placeholder parity", () => {
    const enRecord = enMessages as Record<string, string>;
    const myRecord = myMessages as Record<string, string>;

    const enKeys = Object.keys(enRecord).sort();
    const myKeys = Object.keys(myRecord).sort();

    expect(myKeys).toEqual(enKeys);
    expect(Object.keys(enRecord)).toEqual(enKeys);
    expect(Object.keys(myRecord)).toEqual(myKeys);

    for (const key of enKeys) {
      const enValue = enRecord[key] ?? "";
      const myValue = myRecord[key] ?? "";
      expect(enValue.trim().length, `Empty EN translation at ${key}`).toBeGreaterThan(0);
      expect(myValue.trim().length, `Empty MY translation at ${key}`).toBeGreaterThan(0);
      expect(extractPlaceholders(myValue), `Placeholder mismatch at ${key}`).toEqual(
        extractPlaceholders(enValue),
      );
    }
  });

  it("contains zero unintended duplicate EN values outside ALLOWED_DUPLICATE_EN_VALUES", () => {
    const byEnValue = new Map<string, string[]>();
    for (const [key, enValue] of Object.entries(enMessages)) {
      const keys = byEnValue.get(enValue) ?? [];
      keys.push(key);
      byEnValue.set(enValue, keys);
    }

    const unintendedDuplicates: Array<{ enValue: string; keys: string[] }> = [];
    for (const [enValue, keys] of byEnValue) {
      if (keys.length > 1 && !ALLOWED_DUPLICATE_EN_VALUES.has(enValue)) {
        unintendedDuplicates.push({ enValue, keys });
      }
    }

    expect(unintendedDuplicates).toEqual([]);

    for (const allowed of ALLOWED_DUPLICATE_EN_VALUES) {
      expect(
        (byEnValue.get(allowed) ?? []).length,
        `Stale ALLOWED_DUPLICATE_EN_VALUES entry: "${allowed}"`,
      ).toBeGreaterThan(1);
    }
  });

  it("supports all dynamic lookup prefixes (nav, pages, domains, options, domainGroups)", () => {
    const moduleKeys: readonly ModuleKey[] = [
      "dashboard",
      "pos",
      "cash",
      "invoices",
      "payments",
      "catalog",
      "inventory",
      "purchases",
      "customers",
      "loyalty",
      "expenses",
      "reports",
      "branches",
      "users",
      "imports",
      "settings",
      "designSystem",
      "profile",
      "auditLogs",
    ];
    const domainKeys: readonly DomainKey[] = [
      "executive",
      "sales",
      "supplyChain",
      "crm",
      "finance",
      "admin",
    ];

    for (const mod of moduleKeys) {
      expect(translate("EN", `nav.${mod}` as TranslationKey).length).toBeGreaterThan(0);
      expect(translate("EN", `pages.${mod}.title` as TranslationKey).length).toBeGreaterThan(0);
      expect(translate("EN", `pages.${mod}.subtitle` as TranslationKey).length).toBeGreaterThan(0);
    }

    for (const domain of domainKeys) {
      expect(translate("EN", `domains.${domain}` as TranslationKey).length).toBeGreaterThan(0);
    }

    for (const layout of ["DRAWER", "TOP_MENU"] as const) {
      expect(translate("EN", `shell.layoutOptions.${layout}`)).toBeTruthy();
    }
    for (const theme of ["LIGHT", "DARK", "SYSTEM"] as const) {
      expect(translate("EN", `shell.themeOptions.${theme}`)).toBeTruthy();
    }
    for (const density of ["COMFORTABLE", "COMPACT"] as const) {
      expect(translate("EN", `settings.densityOptions.${density}`)).toBeTruthy();
    }
    for (const group of [
      "sales",
      "catalog",
      "procurement",
      "customers",
      "finance",
      "admin",
      "other",
    ] as const) {
      expect(translate("EN", `staffPermissions.domainGroups.${group}`)).toBeTruthy();
    }
  });

  it("contains natural retail navigation and page h1 labels across all 19 modules in EN and MY", () => {
    const expectedModules: ReadonlyArray<{
      readonly key: ModuleKey;
      readonly navEn: string;
      readonly navMy: string;
      readonly h1En: string;
      readonly h1My: string;
    }> = [
      {
        key: "dashboard",
        navEn: "Dashboard",
        navMy: "ပင်မစာမျက်နှာ",
        h1En: "Shop Overview",
        h1My: "ဆိုင်ခြုံငုံသုံးသပ်ချက်",
      },
      {
        key: "pos",
        navEn: "POS Counter",
        navMy: "အရောင်းကောင်တာ (POS)",
        h1En: "POS Counter",
        h1My: "အရောင်းကောင်တာ (POS)",
      },
      {
        key: "cash",
        navEn: "Cash Drawer & Sessions",
        navMy: "ငွေသေတ္တာနှင့် အဆိုင်းစာရင်း",
        h1En: "Cash Drawer & Sessions",
        h1My: "ငွေသေတ္တာနှင့် အဆိုင်းစာရင်း",
      },
      {
        key: "invoices",
        navEn: "Sales Invoices",
        navMy: "အရောင်းဘောင်ချာများ",
        h1En: "Sales Invoices & Returns",
        h1My: "အရောင်းဘောင်ချာနှင့် ကုန်ပြန်သွင်းမှု",
      },
      {
        key: "payments",
        navEn: "Customer Receipts",
        navMy: "ငွေလက်ခံဖြတ်ပိုင်းများ",
        h1En: "Customer Receipts & Collections",
        h1My: "ဖောက်သည် ငွေလက်ခံဖြတ်ပိုင်းများ",
      },
      {
        key: "catalog",
        navEn: "Products & Prices",
        navMy: "ကုန်ပစ္စည်းနှင့် ဈေးနှုန်း",
        h1En: "Products, Units & Prices",
        h1My: "ကုန်ပစ္စည်း စာရင်းနှင့် ဈေးနှုန်းများ",
      },
      {
        key: "inventory",
        navEn: "Stock & Inventory",
        navMy: "ကုန်လက်ကျန် စာရင်း",
        h1En: "Stock & Inventory Control",
        h1My: "ကုန်လက်ကျန် စာရင်းနှင့် စတော့ထိန်းချုပ်မှု",
      },
      {
        key: "purchases",
        navEn: "Suppliers & Purchases",
        navMy: "အဝယ်စာရင်းနှင့် ပေးရန်ရှိ",
        h1En: "Suppliers & Purchases",
        h1My: "အဝယ်စာရင်းနှင့် ပေးသွင်းသူများ",
      },
      {
        key: "customers",
        navEn: "Customers & Credit",
        navMy: "ဖောက်သည်နှင့် အကြွေးစာရင်း",
        h1En: "Customers & Credit Balances",
        h1My: "ဖောက်သည် စာရင်းနှင့် အကြွေးကန့်သတ်ချက်",
      },
      {
        key: "loyalty",
        navEn: "Customer Points",
        navMy: "ဖောက်သည်အမှတ် စနစ်",
        h1En: "Customer Points & Rewards",
        h1My: "ဖောက်သည်အမှတ် စနစ်",
      },
      {
        key: "expenses",
        navEn: "Shop Expenses",
        navMy: "ဆိုင်အသုံးစရိတ်",
        h1En: "Shop Operating Expenses",
        h1My: "ဆိုင်လုပ်ငန်းသုံး ကုန်ကျစရိတ်များ",
      },
      {
        key: "reports",
        navEn: "Sales & Profit Reports",
        navMy: "အရောင်းနှင့် အရှုံးအမြတ်စာရင်း",
        h1En: "Sales & Profit Reports",
        h1My: "အရောင်းနှင့် အရှုံးအမြတ် အစီရင်ခံစာများ",
      },
      {
        key: "branches",
        navEn: "Shop Branches",
        navMy: "ဆိုင်ခွဲများ",
        h1En: "Shop Branches & Warehouses",
        h1My: "ဆိုင်ခွဲများနှင့် ဂိုဒေါင်များ",
      },
      {
        key: "users",
        navEn: "Staff & Permissions",
        navMy: "ဝန်ထမ်းနှင့် လုပ်ပိုင်ခွင့်",
        h1En: "Staff Accounts & Permissions",
        h1My: "ဝန်ထမ်းများနှင့် လုပ်ပိုင်ခွင့် စီမံခန့်ခွဲမှု",
      },
      {
        key: "imports",
        navEn: "Excel / CSV Import",
        navMy: "Excel စာရင်းသွင်းခြင်း",
        h1En: "Excel / CSV Data Import",
        h1My: "Excel / CSV ဖြင့် စာရင်းသွင်းခြင်း",
      },
      {
        key: "settings",
        navEn: "Shop Settings",
        navMy: "ဆိုင်ဆက်တင်များ",
        h1En: "Shop Profile & System Settings",
        h1My: "ဆိုင်အချက်အလက်နှင့် စနစ်ဆက်တင်များ",
      },
      {
        key: "designSystem",
        navEn: "Design System",
        navMy: "ဒီဇိုင်းစနစ်",
        h1En: "Design System",
        h1My: "ဒီဇိုင်းစနစ် (Design System)",
      },
      {
        key: "profile",
        navEn: "My Profile & Password",
        navMy: "ကိုယ်ရေးအချက်အလက်နှင့် စကားဝှက်",
        h1En: "My Profile & Security",
        h1My: "ကိုယ်ရေးအချက်အလက်နှင့် စကားဝှက်",
      },
      {
        key: "auditLogs",
        navEn: "Activity Log",
        navMy: "လုပ်ဆောင်ချက် မှတ်တမ်း",
        h1En: "Security Activity Log",
        h1My: "လုံခြုံရေး လုပ်ဆောင်ချက် မှတ်တမ်း",
      },
    ];

    for (const item of expectedModules) {
      expect(translate("EN", `nav.${item.key}`)).toBe(item.navEn);
      expect(translate("MY", `nav.${item.key}`)).toBe(item.navMy);
      expect(translate("EN", `pages.${item.key}.title`)).toBe(item.h1En);
      expect(translate("MY", `pages.${item.key}.title`)).toBe(item.h1My);
    }
  });

  it("translates keys with parameter interpolation in EN and MY", () => {
    expect(translate("EN", "shell.viewDisplayButton")).toBe("View & Display");
    expect(translate("EN", "actions.newProduct")).toBe("New Product");
    expect(translate("EN", "table.sku")).toBe("SKU");
    expect(translate("MY", "pos.completeCheckout").length).toBeGreaterThan(0);
    expect(translate("EN", "actions.removeLine", { index: 2 })).toBe("Remove line 2");
    expect(translate("MY", "actions.removeLine", { index: 2 })).toBe("စာကြောင်း 2 ဖယ်ရှားမည်");
    expect(translate("EN", "common.invoicesCount", { count: 4 })).toBe("4 invoices");
    expect(translate("MY", "common.invoicesCount", { count: 4 })).toBe("ဘောင်ချာ 4 စောင်");
  });

  it("localizes ERP document, payment method, and workspace statuses from status.* keys", () => {
    expect(localizeStatus("FINALIZED", "EN")).toBe("Finalized");
    expect(localizeStatus("FINALIZED", "MY")).toBe("အတည်ပြုပြီး");
    expect(localizeStatus(" finalized ", "EN")).toBe("Finalized");
    expect(localizeStatus("BANK_TRANSFER", "EN")).toBe("KBZPay / WavePay / Bank Transfer");
    expect(localizeStatus("BANK_TRANSFER", "MY")).toBe("KBZPay / WavePay / ဘဏ်လွှဲ");
    expect(localizeStatus("CASH", "MY")).toBe("ငွေသား");
    expect(localizeStatus("CREDIT_NOTE", "EN")).toBe("Shop Credit / Store Credit");
    expect(localizeStatus("CREDIT_NOTE", "MY")).toBe("ဆိုင်ခရက်ဒစ် (စာရင်းမှတ်)");
    expect(localizeStatus("DEMO", "EN")).toBe("Demo Data");
    expect(localizeStatus("DEMO", "MY")).toBe("နမူနာဒေတာ (Demo)");
    expect(localizeStatus("PAID", "EN")).toBe("Paid");
    expect(localizeStatus("OVERDUE", "MY")).toBe("ရက်လွန်");
    expect(localizeStatus("PARKED", "EN")).toBe("Parked");
    expect(localizeStatus("MMQR", "EN")).toBe("MMQR");
    expect(localizeStatus("KPAY", "MY")).toBe("KBZPay (KPay)");
    expect(localizeStatus("CLOSED", "EN")).toBe("Closed (Pending Review)");
    expect(localizeStatus("REVIEWED", "MY")).toBe("စစ်ဆေးအတည်ပြုပြီး");
    expect(localizeStatus("NOT_CLOSED", "EN")).toBe("Not Closed");
    expect(localizeStatus("PARTIAL", "EN")).toBe("Partially Closed");
    expect(localizeStatus("PURCHASE_IN", "EN")).toBe("Purchase In");
    expect(localizeStatus("HISTORICAL_INVOICE", "EN")).toBe("Historical Invoice");
    expect(localizeStatus("SUPPLIER_INVOICE", "EN")).toBe("Supplier Invoice");
    expect(localizeStatus("PENDING", "EN")).toBe("Pending");
    expect(localizeStatus("ARCHIVED", "MY")).toBe("သိမ်းဆည်းပြီး");
    expect(localizeStatus("LIVE_SALE", "EN")).toBe("Live Sale");
    expect(localizeStatus("HISTORICAL_MANUAL", "EN")).toBe("Historical Manual");
    expect(localizeStatus("HISTORICAL_IMPORT", "EN")).toBe("Historical Import");
    expect(localizeStatus("EARN", "EN")).toBe("Earned");
    expect(localizeStatus("REDEEM", "MY")).toBe("အသုံးပြုအမှတ်");
    expect(localizeStatus("REVERSE", "EN")).toBe("Reversal");
    expect(localizeStatus("PAYMENT_ALLOCATION", "EN")).toBe("Payment Allocation");
    expect(localizeStatus("UNKNOWN_CODE", "MY")).toBe("UNKNOWN_CODE");
    expect(localizeStatus("toString", "EN")).toBe("toString");
  });

  it("formats bilingual primary and secondary names without duplicating identical labels", () => {
    const distinct = formatBilingualName("ကြေးကြိုး ၂.၅ မီလီ", "2.5mm Pure Copper Cable");
    expect(distinct.primary).toBe("ကြေးကြိုး ၂.၅ မီလီ");
    expect(distinct.secondary).toBe("2.5mm Pure Copper Cable");
    expect(distinct.combined).toBe("ကြေးကြိုး ၂.၅ မီလီ (2.5mm Pure Copper Cable)");

    const duplicate = formatBilingualName("Copper Cable", "  Copper Cable  ");
    expect(duplicate.secondary).toBeNull();
    expect(duplicate.combined).toBe("Copper Cable");

    const emptySecondary = formatBilingualName("Copper Cable", "   ");
    expect(emptySecondary.secondary).toBeNull();
    expect(emptySecondary.combined).toBe("Copper Cable");
  });

  it("treats Myanmar dot-below/asat ordering variants as equivalent when deduplicating labels", () => {
    expect(
      areEquivalentBilingualLabels(
        "ဓူဝံကြယ် လျှပ်စစ်နှင့် အီလက်ထရောနစ် ပစ္စည်းဆိုင်",
        "ဓူ၀ံကြယ် လျှပ်စစ်နှင့် အီလက်ထရောနစ် ပစ္စည်းဆိုင်",
      ),
    ).toBe(true);
    expect(
      areEquivalentBilingualLabels(
        "Electrical & Electronics Retail & Wholesale",
        "ဓူဝံကြယ် လျှပ်စစ်နှင့် အီလက်ထရောနစ် ပစ္စည်းဆိုင်",
      ),
    ).toBe(false);
    expect(areEquivalentBilingualLabels("", "")).toBe(false);
  });

  it("formats template strings with named placeholders cleanly", () => {
    expect(formatMessage("Remove line {n}", { n: 2 })).toBe("Remove line 2");
    expect(
      formatMessage("{count} overdue · {amount} due", { count: 3, amount: "10,000.00 MMK" }),
    ).toBe("3 overdue · 10,000.00 MMK due");
    expect(formatMessage("Keep {unknown} intact", { known: "x" })).toBe("Keep {unknown} intact");
  });
});
