import { normalizeOptionalBilingualText } from "@retail-erp/shared-utils";
import type { AppLocale } from "@/providers/preferences-helpers";
import { enDictionary } from "./en";
import { myDictionary } from "./my";
import type { ErpDictionary } from "./types";

const STATUS_LABELS: Record<string, { readonly EN: string; readonly MY: string }> = {
  DRAFT: { EN: "Draft", MY: "မူကြမ်း" },
  FINALIZED: { EN: "Finalized", MY: "အတည်ပြုပြီး" },
  MIGRATED: { EN: "Historical Migrated", MY: "ယခင်စာရင်းဟောင်း" },
  VOIDED: { EN: "Voided", MY: "ပယ်ဖျက်ပြီး" },
  POSTED: { EN: "Posted", MY: "စာရင်းသွင်းပြီး" },
  REVERSED: { EN: "Reversed", MY: "ပြန်လည်ပယ်ဖျက်ပြီး" },
  PARTIALLY_RECEIVED: { EN: "Partially Received", MY: "တစ်စိတ်တစ်ပိုင်း လက်ခံပြီး" },
  RECEIVED: { EN: "Received", MY: "အပြည့်လက်ခံပြီး" },
  CANCELLED: { EN: "Cancelled", MY: "ပယ်ဖျက်ပြီး" },
  ACTIVE: { EN: "Active", MY: "အသုံးပြုနေဆဲ" },
  INVITED: { EN: "Invited", MY: "ဖိတ်ကြားထားသည်" },
  SUSPENDED: { EN: "Suspended", MY: "ရပ်ဆိုင်းထားသည်" },
  PREVIEWED: { EN: "Previewed", MY: "စစ်ဆေးပြီး" },
  COMMITTED: { EN: "Committed", MY: "ထည့်သွင်းပြီး" },
  LIVE: { EN: "Production (Live)", MY: "ပင်မလုပ်ငန်းခွင် (Live)" },
  UAT: { EN: "UAT Sandbox", MY: "UAT စမ်းသပ်ခန်း" },
  DEMO: { EN: "Demo Data", MY: "နမူနာဒေတာ (Demo)" },
  CASH: { EN: "Cash", MY: "ငွေသား" },
  MMQR: { EN: "MMQR", MY: "MMQR" },
  KPAY: { EN: "KBZPay (KPay)", MY: "KBZPay (KPay)" },
  BANK_TRANSFER: { EN: "KBZPay / WavePay / Bank Transfer", MY: "KBZPay / WavePay / ဘဏ်လွှဲ" },
  CARD: { EN: "Card", MY: "ဘဏ်ကတ်" },
  CREDIT_NOTE: { EN: "Shop Credit / Store Credit", MY: "ဆိုင်ခရက်ဒစ် (စာရင်းမှတ်)" },
  LOYALTY: { EN: "Loyalty Points", MY: "ဖောက်သည်အမှတ်" },
  OTHER: { EN: "Other", MY: "အခြား" },
  PAID: { EN: "Paid", MY: "ပေးချေပြီး" },
  PARTIALLY_PAID: { EN: "Partially Paid", MY: "တစ်စိတ်တစ်ပိုင်း ပေးချေပြီး" },
  UNPAID: { EN: "Unpaid", MY: "မပေးချေရသေးပါ" },
  OVERDUE: { EN: "Overdue", MY: "ရက်လွန်" },
  ORDERED: { EN: "Ordered", MY: "မှာယူပြီး" },
  COMPLETED: { EN: "Completed", MY: "ပြီးမြောက်ပြီး" },
  OPEN: { EN: "Open", MY: "ဖွင့်ထားသည်" },
  CLOSED: { EN: "Closed (Pending Review)", MY: "ပိတ်ပြီး (စစ်ဆေးရန်)" },
  REVIEWED: { EN: "Reviewed", MY: "စစ်ဆေးအတည်ပြုပြီး" },
  CONFIRMED: { EN: "Confirmed & Locked", MY: "အတည်ပြုပိတ်သိမ်းပြီး" },
  REOPENED: { EN: "Reopened", MY: "ပြန်လည်ဖွင့်လှစ်ထားသည်" },
  HANDOVER: { EN: "Shift Handover", MY: "အဆိုင်းလွှဲပြောင်းခြင်း" },
  END_OF_DAY: { EN: "End of Day", MY: "တစ်နေ့တာ ပိတ်သိမ်းခြင်း" },
  CASH_SALE: { EN: "Cash Sale", MY: "ငွေသားအရောင်း" },
  CUSTOMER_COLLECTION: { EN: "Customer Collection", MY: "ဖောက်သည် အကြွေးလက်ခံ" },
  OTHER_CASH_IN: { EN: "Other Cash In", MY: "အံဆွဲသို့ ငွေသားဝင်" },
  CASH_REFUND: { EN: "Cash Refund", MY: "ငွေသား ပြန်အမ်း" },
  CASH_EXPENSE: { EN: "Cash Expense", MY: "ငွေသား အသုံးစရိတ်" },
  SUPPLIER_PAYMENT: { EN: "Supplier Cash Payment", MY: "ပေးသွင်းသူ ငွေသားပေးချေ" },
  CASH_DROP: { EN: "Cash Drop / Safe", MY: "အံဆွဲမှ ငွေသားထုတ်" },
  CASH_PAYMENT_REVERSAL: { EN: "Cash Payment Reversal", MY: "ငွေသားလက်ခံ ပယ်ဖျက်" },
  OPENING: { EN: "Opening Count", MY: "အစဖွင့် ရေတွက်မှု" },
  CLOSING: { EN: "Closing Count", MY: "အပိတ် ရေတွက်မှု" },
  CLOSING_CORRECTION: { EN: "Closing Correction", MY: "အပိတ် ပြင်ဆင်ချက်" },
  POS_PIN: { EN: "POS PIN", MY: "POS PIN" },
  PASSWORD: { EN: "Password", MY: "စကားဝှက်" },
  REVOKED: { EN: "Revoked", MY: "ပယ်ဖျက်ပြီး" },
  PARKED: { EN: "Parked", MY: "ခေတ္တသိမ်းထားသည်" },
  INACTIVE: { EN: "Inactive", MY: "အသုံးမပြုပါ" },
  LOW_STOCK: { EN: "Low Stock", MY: "လက်ကျန်နည်း" },
  OUT_OF_STOCK: { EN: "Out of Stock", MY: "လက်ကျန်ပြတ်" },
  FAILED: { EN: "Failed", MY: "မအောင်မြင်ပါ" },
  PENDING_APPROVAL: { EN: "Pending Approval", MY: "အတည်ပြုရန် စောင့်ဆိုင်း" },
  APPROVED: { EN: "Approved", MY: "အတည်ပြုပြီး" },
  REJECTED: { EN: "Rejected", MY: "ငြင်းပယ်ပြီး" },
  NO_SESSIONS: { EN: "No Sessions", MY: "အဆိုင်းမရှိပါ" },
  NOT_CLOSED: { EN: "Not Closed", MY: "မပိတ်သိမ်းရသေးပါ" },
  PARTIAL: { EN: "Partially Closed", MY: "တစ်စိတ်တစ်ပိုင်း ပိတ်သိမ်းပြီး" },
  ALL_APPROVED: { EN: "All Reviewed", MY: "အားလုံး စစ်ဆေးအတည်ပြုပြီး" },
  PENDING_REVIEW: { EN: "Pending Review", MY: "စစ်ဆေးရန် ကျန်ရှိသည်" },
  PENDING_VARIANCE_REVIEW: { EN: "Variance Review Pending", MY: "ကွာဟချက် စစ်ဆေးရန် ကျန်ရှိသည်" },
  PURCHASE_IN: { EN: "Purchase In", MY: "အဝယ်သွင်း" },
  PURCHASE_RETURN: { EN: "Purchase Return", MY: "အဝယ်ပြန်ပို့" },
  SALE_OUT: { EN: "Sale Out", MY: "အရောင်းထုတ်" },
  RETURN_IN: { EN: "Return In", MY: "အရောင်းပြန်ဝင်" },
  ADJUSTMENT: { EN: "Stock Adjustment", MY: "လက်ကျန်ညှိနှိုင်း" },
  OPENING_BALANCE: { EN: "Opening Balance", MY: "အဖွင့်လက်ကျန်" },
  TRANSFER_IN: { EN: "Transfer In", MY: "အပြောင်းအရွှေ့ ဝင်" },
  TRANSFER_OUT: { EN: "Transfer Out", MY: "အပြောင်းအရွှေ့ ထွက်" },
  HISTORICAL_INVOICE: { EN: "Historical Invoice", MY: "ယခင်ဘောင်ချာဟောင်း" },
  MIGRATED_PAYMENT: { EN: "Migrated Payment", MY: "ယခင်ငွေပေးချေမှုဟောင်း" },
  SALES_RETURN_CREDIT: { EN: "Sales Return Credit", MY: "ပြန်အမ်းခရက်ဒစ်" },
  CREDIT_NOTE_APPLIED: { EN: "Credit Applied", MY: "ခရက်ဒစ် အသုံးပြု" },
  SUPPLIER_INVOICE: { EN: "Supplier Invoice", MY: "ပေးသွင်းသူဘောင်ချာ" },
  PURCHASE: { EN: "Purchase Order", MY: "အဝယ်အော်ဒါ" },
  PURCHASE_PAYMENT: { EN: "Supplier Payment", MY: "ပေးသွင်းသူ ငွေပေးချေ" },
  IN_PROGRESS: { EN: "In Progress", MY: "ရေတွက်နေဆဲ" },
  SUBMITTED: { EN: "Submitted for Review", MY: "စစ်ဆေးရန် တင်ပြပြီး" },
  COUNTED: { EN: "Counted", MY: "ရေတွက်ပြီး" },
  RECOUNT_REQUIRED: { EN: "Recount Required", MY: "ပြန်လည်ရေတွက်ရန်" },
  ADJUSTED: { EN: "Adjusted", MY: "ညှိနှိုင်းပြီး" },
  SKIPPED: { EN: "Skipped", MY: "ကျော်လွှားထားသည်" },
  FULL: { EN: "Full Count", MY: "ဆိုင်လုံးကျွတ် ရေတွက်" },
  CYCLE: { EN: "Cycle Count", MY: "အလှည့်ကျ ရေတွက်" },
  CATEGORY: { EN: "Category Count", MY: "အမျိုးအစားအလိုက်" },
  SPOT: { EN: "Spot Count", MY: "ကွက်ကြား ရေတွက်" },
  COUNT_CORRECTION: { EN: "Count Correction", MY: "ရေတွက်မှု ပြင်ဆင်ချက်" },
  DAMAGE: { EN: "Damage", MY: "ပျက်စီး" },
  SHRINKAGE: { EN: "Shrinkage", MY: "ပျောက်ဆုံး / လျော့နည်း" },
  AWAITING_APPROVAL: { EN: "Awaiting Approval", MY: "အတည်ပြုရန် စောင့်ဆိုင်း" },
  DUE_7: { EN: "Due ≤ 7 Days", MY: "၇ ရက်အတွင်း ပေးရန်" },
  DUE_30: { EN: "Due ≤ 30 Days", MY: "၃၀ ရက်အတွင်း ပေးရန်" },
  DUE_60: { EN: "Due ≤ 60 Days", MY: "၆၀ ရက်အတွင်း ပေးရန်" },
  FUTURE: { EN: "Due Later", MY: "နောင်ရက်များ" },
  NO_DUE_DATE: { EN: "No Due Date", MY: "ရက်သတ်မှတ်မရှိ" },
  INVOICE: { EN: "Invoice", MY: "ဘောင်ချာ" },
  PAYMENT: { EN: "Payment", MY: "ငွေပေးချေမှု" },
};

export function getDictionary(locale: AppLocale): ErpDictionary {
  return locale === "MY" ? myDictionary : enDictionary;
}

export function formatMessage(template: string, params: Record<string, string | number>): string {
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (match, key: string) => {
    return Object.prototype.hasOwnProperty.call(params, key) ? String(params[key]) : match;
  });
}

export function localizeStatus(status: string, locale: AppLocale): string {
  const key = status.trim().toUpperCase();
  const matched = STATUS_LABELS[key];
  if (!matched) {
    return status;
  }
  return locale === "MY" ? matched.MY : matched.EN;
}

export interface BilingualNameDisplay {
  readonly primary: string;
  readonly secondary: string | null;
  readonly combined: string;
}

export function areEquivalentBilingualLabels(
  first?: string | null,
  second?: string | null,
): boolean {
  const canonicalize = (value?: string | null): string =>
    (normalizeOptionalBilingualText(value) ?? "")
      .replace(/\u1040/g, "\u101d")
      .replace(/\u1037\u103a/g, "\u103a\u1037")
      .replace(/\s+/g, " ")
      .trim();

  const normalizedFirst = canonicalize(first);
  const normalizedSecond = canonicalize(second);
  return (
    normalizedFirst.length > 0 &&
    normalizedSecond.length > 0 &&
    normalizedFirst === normalizedSecond
  );
}

export function formatBilingualName(
  primary: string,
  secondary?: string | null,
): BilingualNameDisplay {
  const cleanPrimary = primary.trim().normalize("NFC");
  const cleanSecondary = normalizeOptionalBilingualText(secondary) ?? null;
  const distinctSecondary =
    cleanSecondary && cleanSecondary !== cleanPrimary ? cleanSecondary : null;

  return {
    primary: cleanPrimary,
    secondary: distinctSecondary,
    combined: distinctSecondary ? `${cleanPrimary} (${distinctSecondary})` : cleanPrimary,
  };
}
