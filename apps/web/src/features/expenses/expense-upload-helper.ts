import type { TranslateFn } from "@/i18n/types";
import { uploadPresignedAttachment } from "@/lib/presigned-upload";

export function currentLocalDateTimeInputValue(): string {
  const now = new Date();
  const offsetMs = now.getTimezoneOffset() * 60_000;
  return new Date(now.getTime() - offsetMs).toISOString().slice(0, 16);
}

export async function uploadAndVerifyExpenseReceipt(
  file: File,
  t: TranslateFn,
  options?: {
    readonly onProgress?: (percent: number) => void;
    readonly signal?: AbortSignal;
  },
): Promise<{ readonly id: string; readonly filename: string }> {
  const confirmed = await uploadPresignedAttachment({
    file,
    purpose: "EXPENSE",
    onProgress: options?.onProgress,
    signal: options?.signal,
    messages: {
      presignFailed: t("expenses.presignReceiptError"),
      uploadStatusFailed: (status) => t("expenses.storageUploadError", { status }),
      confirmFailed: t("expenses.verifyReceiptError"),
    },
  });
  return { id: confirmed.id, filename: confirmed.filename };
}
