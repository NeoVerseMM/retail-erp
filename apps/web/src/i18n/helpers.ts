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
  PARKED: { EN: "Parked", MY: "ခေတ္တသိမ်းထားသည်" },
  INACTIVE: { EN: "Inactive", MY: "အသုံးမပြုပါ" },
  LOW_STOCK: { EN: "Low Stock", MY: "လက်ကျန်နည်း" },
  OUT_OF_STOCK: { EN: "Out of Stock", MY: "လက်ကျန်ပြတ်" },
  FAILED: { EN: "Failed", MY: "မအောင်မြင်ပါ" },
};

export function getDictionary(locale: AppLocale): ErpDictionary {
  return locale === "MY" ? myDictionary : enDictionary;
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
