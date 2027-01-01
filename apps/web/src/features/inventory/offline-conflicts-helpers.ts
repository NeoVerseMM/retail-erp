import type { components } from "@retail-erp/api-client";
import { compareDecimal } from "@retail-erp/shared-utils";
import { z } from "zod";
import type { StatusTone } from "@/components/erp-ui";
import { appendReturnTo } from "@/lib/navigation-context";

export type OfflineSyncConflictItem = components["schemas"]["OfflineSyncConflictItemDto"];
export type OfflineConflictStatusFilter = "" | "OPEN" | "RESOLVED";

export const OFFLINE_CONFLICT_NOTE_MIN_LENGTH = 3;
export const OFFLINE_CONFLICT_NOTE_MAX_LENGTH = 1000;

export interface ResolveConflictSchemaMessages {
  readonly noteMinError: string;
  readonly noteMaxError: string;
}

const DEFAULT_RESOLVE_CONFLICT_MESSAGES: ResolveConflictSchemaMessages = {
  noteMinError: "Enter at least 3 characters describing how this conflict was reviewed.",
  noteMaxError: "Resolution note must be 1,000 characters or fewer.",
};

export function createResolveConflictSchema(
  messages: ResolveConflictSchemaMessages = DEFAULT_RESOLVE_CONFLICT_MESSAGES,
) {
  return z.object({
    resolutionNote: z
      .string()
      .trim()
      .min(OFFLINE_CONFLICT_NOTE_MIN_LENGTH, messages.noteMinError)
      .max(OFFLINE_CONFLICT_NOTE_MAX_LENGTH, messages.noteMaxError),
  });
}

export const resolveConflictSchema = createResolveConflictSchema();

export type ResolveConflictFormValues = z.infer<typeof resolveConflictSchema>;

export function getConflictStatusTone(status: OfflineSyncConflictItem["status"]): StatusTone {
  return status === "OPEN" ? "warning" : "success";
}

export function isLateOfflineSyncConflict(conflictType: string): boolean {
  return conflictType.trim().toUpperCase() === "LATE_OFFLINE_SYNC";
}

export function formatConflictProductName(productName: string): string {
  return productName.trim().normalize("NFC");
}

export function isNegativeDecimalValue(rawValue: string): boolean {
  try {
    return compareDecimal(rawValue, "0") < 0;
  } catch {
    return false;
  }
}

export function resolveConflictInvoiceHref(
  conflict: Pick<OfflineSyncConflictItem, "invoiceId" | "invoiceNumber">,
  returnTo?: string,
): string | null {
  const invoiceId = conflict.invoiceId?.trim();
  if (invoiceId) {
    return appendReturnTo(`/admin/invoices/${encodeURIComponent(invoiceId)}`, returnTo);
  }
  const invoiceNumber = conflict.invoiceNumber?.trim();
  if (invoiceNumber) {
    return `/admin/invoices?search=${encodeURIComponent(invoiceNumber)}`;
  }
  return null;
}

export function buildStockCountQuickLink(branchId: string): string {
  return `/admin/inventory?tab=counts&branchId=${encodeURIComponent(branchId)}`;
}

export function buildStockAdjustmentQuickLink(
  conflict: Pick<OfflineSyncConflictItem, "branchId" | "productId">,
  returnTo: string,
  canAdjust: boolean,
): string {
  if (canAdjust) {
    return appendReturnTo(
      `/admin/inventory/adjustments/new?branchId=${encodeURIComponent(conflict.branchId)}&productId=${encodeURIComponent(conflict.productId)}`,
      returnTo,
    );
  }
  return `/admin/inventory?tab=adjustments&branchId=${encodeURIComponent(conflict.branchId)}`;
}
