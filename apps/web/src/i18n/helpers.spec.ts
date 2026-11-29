import { describe, expect, it } from "vitest";
import { enDictionary } from "./en";
import {
  areEquivalentBilingualLabels,
  formatBilingualName,
  formatMessage,
  getDictionary,
  localizeStatus,
} from "./helpers";
import { myDictionary } from "./my";
import type { ModuleKey } from "./types";

describe("ERP I18n dictionaries and bilingual helpers", () => {
  it("contains natural retail navigation and page h1 labels across all 17 modules in EN and MY", () => {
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

    const en = getDictionary("EN");
    const my = getDictionary("MY");

    expect(en).toBe(enDictionary);
    expect(my).toBe(myDictionary);

    for (const item of expectedModules) {
      expect(en.nav[item.key]).toBe(item.navEn);
      expect(my.nav[item.key]).toBe(item.navMy);
      expect(en.pages[item.key].title).toBe(item.h1En);
      expect(my.pages[item.key].title).toBe(item.h1My);
    }
  });

  it("localizes ERP document, payment method, and workspace statuses cleanly", () => {
    expect(localizeStatus("FINALIZED", "EN")).toBe("Finalized");
    expect(localizeStatus("FINALIZED", "MY")).toBe("အတည်ပြုပြီး");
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
    expect(localizeStatus("UNKNOWN_CODE", "MY")).toBe("UNKNOWN_CODE");

    expect(getDictionary("EN").shell.viewDisplayButton).toBe("View & Display");
    expect(getDictionary("MY").pos.completeCheckout.length).toBeGreaterThan(0);
    expect(getDictionary("EN").actions.newProduct).toBe("New Product");
    expect(getDictionary("EN").table.sku).toBe("SKU");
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
