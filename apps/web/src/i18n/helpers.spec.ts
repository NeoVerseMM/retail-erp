import { describe, expect, it } from "vitest";
import { enDictionary } from "./en";
import { formatBilingualName, getDictionary, localizeStatus } from "./helpers";
import { myDictionary } from "./my";
import type { ModuleKey } from "./types";

describe("ERP I18n dictionaries and bilingual helpers", () => {
  it("contains exact canonical navigation and page h1 labels across all 16 modules in EN and MY", () => {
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
        navMy: "ဒက်ရှ်ဘုတ်",
        h1En: "Executive Dashboard",
        h1My: "အမှုဆောင် ဒက်ရှ်ဘုတ်",
      },
      {
        key: "pos",
        navEn: "Point of Sale",
        navMy: "အရောင်းကောင်တာ (POS)",
        h1En: "Point of Sale (POS)",
        h1My: "အရောင်းကောင်တာ (POS)",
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
        navEn: "Receipts & AR",
        navMy: "ငွေလက်ခံဖြတ်ပိုင်းများ",
        h1En: "Customer Receipts & Payments",
        h1My: "ဖောက်သည် ငွေလက်ခံဖြတ်ပိုင်းများ",
      },
      {
        key: "catalog",
        navEn: "Item Master",
        navMy: "ကုန်ပစ္စည်း စာရင်း",
        h1En: "Product Master & Units",
        h1My: "ကုန်ပစ္စည်း စာရင်းနှင့် ယူနစ်များ",
      },
      {
        key: "inventory",
        navEn: "Inventory Control",
        navMy: "ကုန်လက်ကျန် စာရင်း",
        h1En: "Inventory Control & Stock Ledger",
        h1My: "ကုန်လက်ကျန် ထိန်းချုပ်မှုနှင့် စတော့စာရင်း",
      },
      {
        key: "purchases",
        navEn: "Purchasing & AP",
        navMy: "ဝယ်ယူမှုနှင့် ပေးရန်ရှိ",
        h1En: "Procurement, Goods Receipts & Suppliers",
        h1My: "ဝယ်ယူမှု၊ ကုန်လက်ခံမှုနှင့် ပေးသွင်းသူများ",
      },
      {
        key: "customers",
        navEn: "Customers",
        navMy: "ဖောက်သည်များ",
        h1En: "Customer Directory & Credit",
        h1My: "ဖောက်သည် စာရင်းနှင့် အကြွေးကန့်သတ်ချက်",
      },
      {
        key: "loyalty",
        navEn: "Loyalty & Rewards",
        navMy: "သစ္စာရှိ အမှတ်စနစ်",
        h1En: "Loyalty Programs & Point Ledger",
        h1My: "သစ္စာရှိ အမှတ်စနစ်နှင့် အမှတ်စာရင်း",
      },
      {
        key: "expenses",
        navEn: "Operating Expenses",
        navMy: "လုပ်ငန်းသုံး ကုန်ကျစရိတ်",
        h1En: "Operating Expenses",
        h1My: "လုပ်ငန်းသုံး ကုန်ကျစရိတ်များ",
      },
      {
        key: "reports",
        navEn: "Financial Reports",
        navMy: "ဘဏ္ဍာရေး အစီရင်ခံစာ",
        h1En: "Financial & Operational Reports",
        h1My: "ဘဏ္ဍာရေးနှင့် လုပ်ငန်းအစီရင်ခံစာများ",
      },
      {
        key: "branches",
        navEn: "Branches & Locations",
        navMy: "ဆိုင်ခွဲနှင့် ဂိုဒေါင်များ",
        h1En: "Branches & Warehouses",
        h1My: "ဆိုင်ခွဲများနှင့် ဂိုဒေါင်များ",
      },
      {
        key: "users",
        navEn: "Users & Access",
        navMy: "ဝန်ထမ်းနှင့် လုပ်ပိုင်ခွင့်",
        h1En: "Users, Roles & Access Control",
        h1My: "ဝန်ထမ်းများနှင့် လုပ်ပိုင်ခွင့် စီမံခန့်ခွဲမှု",
      },
      {
        key: "imports",
        navEn: "Data Migration",
        navMy: "ဒေတာ ပြောင်းရွှေ့မှု",
        h1En: "Data Migration & Bulk Imports",
        h1My: "ဒေတာ ပြောင်းရွှေ့မှုနှင့် Excel သွင်းခြင်း",
      },
      {
        key: "settings",
        navEn: "System Settings",
        navMy: "စနစ် ဆက်တင်များ",
        h1En: "System Configuration & Workspaces",
        h1My: "စနစ် ဆက်တင်နှင့် လုပ်ငန်းခွင်များ",
      },
      {
        key: "auditLogs",
        navEn: "Audit Trail",
        navMy: "စစ်ဆေးမှု မှတ်တမ်း",
        h1En: "Security Audit Trail",
        h1My: "လုံခြုံရေး စစ်ဆေးမှု မှတ်တမ်း",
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

  it("localizes ERP document and workspace statuses cleanly", () => {
    expect(localizeStatus("FINALIZED", "EN")).toBe("Finalized");
    expect(localizeStatus("FINALIZED", "MY")).toBe("အတည်ပြုပြီး");
    expect(localizeStatus("DEMO", "EN")).toBe("Demo Data");
    expect(localizeStatus("DEMO", "MY")).toBe("နမူနာဒေတာ (Demo)");
    expect(localizeStatus("PAID", "EN")).toBe("Paid");
    expect(localizeStatus("OVERDUE", "MY")).toBe("ရက်လွန်");
    expect(localizeStatus("PARKED", "EN")).toBe("Parked");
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
});
