import type { Messages } from "./messages";

export const authEn = {
  brandMonogram: "DU",
  brandBadge: "Duwun Star",
  localeOptionEn: "EN",
  localeOptionMy: "မြန်မာ",
  counterLockLinkLabel: "{link} — {terminalName}",
  homeKicker: "Duwun Star Shop ERP · ဓူဝံကြယ် ဆိုင်စီမံခန့်ခွဲမှု စနစ်",
  homeHeadline: "Electrical & Electronics Retail & Wholesale ERP",
  homeDescription:
    "Manage branches, inventory, suppliers, POS counter sales, invoices, KBZPay/WavePay receipts, expenses, and financial reports across your retail and wholesale branches.",
  homePortalTitle: "Shop Management & POS Web Portal",
  homePortalDesc:
    "Choose Owner / Manager sign in for back-office controls or Staff / Cashier sign in for counter POS.",
  homeAdminLogin: "Admin / Owner Login",
  homeStaffLogin: "Staff / Cashier Login",
  homeOpenWorkspace: "Open Workspace",
} as const;

export type AuthMessages = Messages<typeof authEn>;

export const authMy: AuthMessages = {
  brandMonogram: "DU",
  brandBadge: "ဓူဝံကြယ်",
  localeOptionEn: "EN",
  localeOptionMy: "မြန်မာ",
  counterLockLinkLabel: "{link} — {terminalName}",
  homeKicker: "Duwun Star Shop ERP · ဓူဝံကြယ် ဆိုင်စီမံခန့်ခွဲမှု စနစ်",
  homeHeadline: "လျှပ်စစ်နှင့် အီလက်ထရောနစ် လက်လီ/လက်ကား စီမံခန့်ခွဲမှု စနစ်",
  homeDescription:
    "ဆိုင်ခွဲများ၊ ကုန်လက်ကျန်၊ ပေးသွင်းသူများ၊ POS ကောင်တာအရောင်း၊ ဘောင်ချာများ၊ KBZPay/WavePay ငွေလက်ခံမှုများ၊ အသုံးစရိတ်နှင့် ဘဏ္ဍာရေးအစီရင်ခံစာများကို တစ်နေရာတည်းတွင် စီမံခန့်ခွဲပါ။",
  homePortalTitle: "ဆိုင်စီမံခန့်ခွဲမှုနှင့် POS ဝဘ်ပေါ်တယ်",
  homePortalDesc:
    "စီမံခန့်ခွဲမှုစနစ်အတွက် ဆိုင်ရှင် / မန်နေဂျာ ဝင်ရောက်ရန် သို့မဟုတ် ကောင်တာအရောင်းအတွက် ဝန်ထမ်း / ငွေကိုင် ဝင်ရောက်ရန် ရွေးချယ်ပါ။",
  homeAdminLogin: "ဆိုင်ရှင် / စီမံခန့်ခွဲသူ ဝင်ရန်",
  homeStaffLogin: "ဝန်ထမ်း / ငွေကိုင် ဝင်ရန်",
  homeOpenWorkspace: "လုပ်ငန်းခွင် ဖွင့်မည်",
};
