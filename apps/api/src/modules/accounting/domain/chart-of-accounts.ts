import { ValidationDomainError } from "../../../common/domain/domain-error.js";

export type GlAccountTypeValue = "ASSET" | "LIABILITY" | "EQUITY" | "REVENUE" | "EXPENSE";
export type GlNormalBalanceValue = "DEBIT" | "CREDIT";
export type GlCashFlowCategoryValue =
  "NONE" | "OPERATING" | "INVESTING" | "FINANCING" | "CASH_EQUIVALENT";
export type JournalEntryStatusValue = "POSTED" | "REVERSED";
export type JournalSourceTypeValue =
  | "MANUAL"
  | "INVOICE"
  | "INVOICE_VOID"
  | "SALES_RETURN"
  | "CUSTOMER_PAYMENT"
  | "CUSTOMER_PAYMENT_REVERSAL"
  | "GOODS_RECEIPT"
  | "PURCHASE_PAYMENT"
  | "SUPPLIER_PAYMENT"
  | "PURCHASE_RETURN"
  | "EXPENSE"
  | "EXPENSE_VOID"
  | "STOCK_ADJUSTMENT"
  | "CASH_MOVEMENT"
  | "CASH_VARIANCE"
  | "REVERSAL";

export const GL_ACCOUNT_TYPES: readonly GlAccountTypeValue[] = [
  "ASSET",
  "LIABILITY",
  "EQUITY",
  "REVENUE",
  "EXPENSE",
];

export const GL_NORMAL_BALANCES: readonly GlNormalBalanceValue[] = ["DEBIT", "CREDIT"];

export const GL_CASH_FLOW_CATEGORIES: readonly GlCashFlowCategoryValue[] = [
  "NONE",
  "OPERATING",
  "INVESTING",
  "FINANCING",
  "CASH_EQUIVALENT",
];

export const JOURNAL_ENTRY_STATUSES: readonly JournalEntryStatusValue[] = ["POSTED", "REVERSED"];

export const JOURNAL_SOURCE_TYPES: readonly JournalSourceTypeValue[] = [
  "MANUAL",
  "INVOICE",
  "INVOICE_VOID",
  "SALES_RETURN",
  "CUSTOMER_PAYMENT",
  "CUSTOMER_PAYMENT_REVERSAL",
  "GOODS_RECEIPT",
  "PURCHASE_PAYMENT",
  "SUPPLIER_PAYMENT",
  "PURCHASE_RETURN",
  "EXPENSE",
  "EXPENSE_VOID",
  "STOCK_ADJUSTMENT",
  "CASH_MOVEMENT",
  "CASH_VARIANCE",
  "REVERSAL",
];

export type SystemAccountRole =
  | "CASH_ON_HAND"
  | "BANK_AND_WALLET"
  | "ACCOUNTS_RECEIVABLE"
  | "INVENTORY_ASSET"
  | "ACCOUNTS_PAYABLE"
  | "SALES_TAX_PAYABLE"
  | "CUSTOMER_CREDITS_LIABILITY"
  | "LOYALTY_LIABILITY"
  | "OWNER_EQUITY"
  | "RETAINED_EARNINGS"
  | "SALES_REVENUE"
  | "SALES_RETURNS_DISCOUNTS"
  | "COGS"
  | "INVENTORY_SHRINKAGE"
  | "CASH_OVER_SHORT"
  | "OPERATING_EXPENSES";

export interface DefaultGlAccountTemplate {
  readonly code: string;
  readonly systemRole: SystemAccountRole;
  readonly name: string;
  readonly nameSecondary: string;
  readonly accountType: GlAccountTypeValue;
  readonly normalBalance: GlNormalBalanceValue;
  readonly cashFlowCategory: GlCashFlowCategoryValue;
  readonly description: string;
}

export const DEFAULT_CHART_OF_ACCOUNTS: readonly DefaultGlAccountTemplate[] = [
  {
    code: "1010",
    systemRole: "CASH_ON_HAND",
    name: "Cash on Hand",
    nameSecondary: "လက်ဝယ်ငွေသား (ငွေအံဆွဲ)",
    accountType: "ASSET",
    normalBalance: "DEBIT",
    cashFlowCategory: "CASH_EQUIVALENT",
    description: "Physical cash held in shop cashier drawers and petty cash.",
  },
  {
    code: "1020",
    systemRole: "BANK_AND_WALLET",
    name: "Bank & Mobile Wallets",
    nameSecondary: "ဘဏ်နှင့် မိုဘိုင်းပိုက်ဆံအိတ်",
    accountType: "ASSET",
    normalBalance: "DEBIT",
    cashFlowCategory: "CASH_EQUIVALENT",
    description: "Bank accounts, KBZPay, WavePay, MMQR, and card settlements.",
  },
  {
    code: "1100",
    systemRole: "ACCOUNTS_RECEIVABLE",
    name: "Accounts Receivable",
    nameSecondary: "ဖောက်သည် ရရန်ရှိငွေ (AR)",
    accountType: "ASSET",
    normalBalance: "DEBIT",
    cashFlowCategory: "OPERATING",
    description: "Unpaid credit balances owed by customers on finalized invoices.",
  },
  {
    code: "1200",
    systemRole: "INVENTORY_ASSET",
    name: "Merchandise Inventory",
    nameSecondary: "ကုန်ပစ္စည်း လက်ကျန် (Inventory)",
    accountType: "ASSET",
    normalBalance: "DEBIT",
    cashFlowCategory: "OPERATING",
    description: "Perpetual stock valued at weighted average cost (WAC).",
  },
  {
    code: "2000",
    systemRole: "ACCOUNTS_PAYABLE",
    name: "Accounts Payable",
    nameSecondary: "ပေးသွင်းသူ ပေးရန်ရှိငွေ (AP)",
    accountType: "LIABILITY",
    normalBalance: "CREDIT",
    cashFlowCategory: "OPERATING",
    description: "Amounts owed to suppliers for received merchandise.",
  },
  {
    code: "2100",
    systemRole: "SALES_TAX_PAYABLE",
    name: "Sales Tax Payable",
    nameSecondary: "ပေးဆောင်ရန် အရောင်းအခွန်",
    accountType: "LIABILITY",
    normalBalance: "CREDIT",
    cashFlowCategory: "OPERATING",
    description: "Commercial and sales taxes collected from customers awaiting remittance.",
  },
  {
    code: "2200",
    systemRole: "CUSTOMER_CREDITS_LIABILITY",
    name: "Customer Store Credits & Advances",
    nameSecondary: "ဖောက်သည် ခရက်ဒစ်နှင့် ကြိုတင်ငွေ",
    accountType: "LIABILITY",
    normalBalance: "CREDIT",
    cashFlowCategory: "OPERATING",
    description: "Unused customer store credit notes and payment overpayments.",
  },
  {
    code: "2300",
    systemRole: "LOYALTY_LIABILITY",
    name: "Loyalty Points Liability",
    nameSecondary: "ဖောက်သည်အမှတ် ပေးရန်တာဝန်",
    accountType: "LIABILITY",
    normalBalance: "CREDIT",
    cashFlowCategory: "OPERATING",
    description: "Redeemable customer loyalty point obligations.",
  },
  {
    code: "3000",
    systemRole: "OWNER_EQUITY",
    name: "Owner's Capital & Opening Balances",
    nameSecondary: "ပိုင်ရှင်အရင်းအနှီးနှင့် အဖွင့်လက်ကျန်",
    accountType: "EQUITY",
    normalBalance: "CREDIT",
    cashFlowCategory: "FINANCING",
    description: "Owner capital contributions, drawings, and opening stock equity offsets.",
  },
  {
    code: "3100",
    systemRole: "RETAINED_EARNINGS",
    name: "Retained Earnings",
    nameSecondary: "စုဆောင်းအမြတ်ငွေ",
    accountType: "EQUITY",
    normalBalance: "CREDIT",
    cashFlowCategory: "NONE",
    description: "Accumulated net earnings retained from prior fiscal periods.",
  },
  {
    code: "4000",
    systemRole: "SALES_REVENUE",
    name: "Sales Revenue",
    nameSecondary: "အရောင်းဝင်ငွေ",
    accountType: "REVENUE",
    normalBalance: "CREDIT",
    cashFlowCategory: "OPERATING",
    description: "Gross merchandise revenue from POS and backoffice invoices.",
  },
  {
    code: "4100",
    systemRole: "SALES_RETURNS_DISCOUNTS",
    name: "Sales Returns & Discounts",
    nameSecondary: "အရောင်းပြန်သွင်းနှင့် လျှော့ဈေး",
    accountType: "REVENUE",
    normalBalance: "DEBIT",
    cashFlowCategory: "OPERATING",
    description: "Contra-revenue account for invoice discounts and customer sales returns.",
  },
  {
    code: "5000",
    systemRole: "COGS",
    name: "Cost of Goods Sold",
    nameSecondary: "ရောင်းချကုန်ပစ္စည်း ကုန်ကျစရိတ် (COGS)",
    accountType: "EXPENSE",
    normalBalance: "DEBIT",
    cashFlowCategory: "OPERATING",
    description: "Direct inventory cost of goods sold recognized upon invoice finalization.",
  },
  {
    code: "5100",
    systemRole: "INVENTORY_SHRINKAGE",
    name: "Inventory Adjustments & Shrinkage",
    nameSecondary: "စတော့ပြင်ဆင်မှုနှင့် ပျောက်ဆုံးလျော့နည်း",
    accountType: "EXPENSE",
    normalBalance: "DEBIT",
    cashFlowCategory: "OPERATING",
    description: "Stock count variances, damage write-offs, and shrinkage adjustments.",
  },
  {
    code: "5300",
    systemRole: "CASH_OVER_SHORT",
    name: "Cash Over & Short",
    nameSecondary: "ငွေပို/ငွေလို ကွာခြားချက်",
    accountType: "EXPENSE",
    normalBalance: "DEBIT",
    cashFlowCategory: "OPERATING",
    description: "Approved cashier drawer overages and shortages reconciled on shift close.",
  },
  {
    code: "6000",
    systemRole: "OPERATING_EXPENSES",
    name: "General Operating Expenses",
    nameSecondary: "လုပ်ငန်းလည်ပတ်မှု အသုံးစရိတ်များ",
    accountType: "EXPENSE",
    normalBalance: "DEBIT",
    cashFlowCategory: "OPERATING",
    description: "Rent, utilities, staff expenses, and general shop operating costs.",
  },
] as const;

export function defaultNormalBalanceForAccountType(
  accountType: GlAccountTypeValue,
): GlNormalBalanceValue {
  return accountType === "ASSET" || accountType === "EXPENSE" ? "DEBIT" : "CREDIT";
}

export function defaultCashFlowCategoryForAccountType(
  accountType: GlAccountTypeValue,
): GlCashFlowCategoryValue {
  switch (accountType) {
    case "REVENUE":
    case "EXPENSE":
    case "LIABILITY":
      return "OPERATING";
    case "EQUITY":
      return "FINANCING";
    case "ASSET":
      return "OPERATING";
  }
}

export function normalizeGlAccountCode(raw: string): string {
  const normalized = raw.trim().toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9._-]{1,23}$/.test(normalized)) {
    throw new ValidationDomainError(
      "Account code must be 2–24 alphanumeric characters (letters, digits, '.', '-', '_').",
      "INVALID_GL_ACCOUNT_CODE",
    );
  }
  return normalized;
}
