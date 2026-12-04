import type { components } from "@retail-erp/api-client";
import { compareDecimal, subtractMoney, toDecimal } from "@retail-erp/shared-utils";
import type { TranslateFn } from "@/i18n/types";
import { API_BASE_URL, apiClient, extractApiErrorMessage } from "@/lib/api";
import { formatEditableDecimal } from "@/lib/money";

export type ProductSummaryRow = components["schemas"]["ProductSummaryDto"];
export type ProductDetailRow = components["schemas"]["ProductDetailDto"];

export class HttpStatusError extends Error {
  readonly status: number | undefined;

  constructor(message: string, status?: number) {
    super(message);
    this.name = "HttpStatusError";
    this.status = status;
  }
}

export function isNotFoundError(error: unknown): boolean {
  return error instanceof HttpStatusError && error.status === 404;
}

export interface ProductFormDraft {
  readonly sku: string;
  readonly name: string;
  readonly nameSecondary: string;
  readonly barcode: string;
  readonly categoryId: string;
  readonly brandId: string;
  readonly baseUnitId: string;
  readonly defaultSellingPrice: string;
  readonly taxRate: string;
  readonly isTaxExempt: boolean;
  readonly reorderLevel: string;
  readonly isActive: boolean;
}

export function buildProductEditDraft(detail: ProductDetailRow): ProductFormDraft {
  return {
    sku: detail.sku,
    name: detail.name,
    nameSecondary: detail.nameSecondary ?? "",
    barcode: detail.barcode ?? "",
    categoryId: detail.categoryId ?? "",
    brandId: detail.brandId ?? "",
    baseUnitId: detail.baseUnitId,
    defaultSellingPrice: formatEditableDecimal(detail.defaultSellingPrice),
    taxRate: formatEditableDecimal(detail.taxRate),
    isTaxExempt: detail.isTaxExempt,
    reorderLevel: formatEditableDecimal(detail.reorderLevel),
    isActive: detail.isActive,
  };
}

export function isProductEditDirty(
  draft: ProductFormDraft,
  detail: ProductDetailRow,
  pendingAttachmentId: string | null | undefined,
): boolean {
  const base = buildProductEditDraft(detail);
  const attachmentChanged =
    pendingAttachmentId !== undefined && pendingAttachmentId !== (detail.attachmentId ?? null);
  return (
    attachmentChanged ||
    draft.sku.trim() !== base.sku.trim() ||
    draft.name.trim() !== base.name.trim() ||
    draft.nameSecondary.trim() !== base.nameSecondary.trim() ||
    draft.barcode.trim() !== base.barcode.trim() ||
    draft.categoryId !== base.categoryId ||
    draft.brandId !== base.brandId ||
    draft.baseUnitId !== base.baseUnitId ||
    draft.defaultSellingPrice.trim() !== base.defaultSellingPrice.trim() ||
    draft.taxRate.trim() !== base.taxRate.trim() ||
    draft.isTaxExempt !== base.isTaxExempt ||
    draft.reorderLevel.trim() !== base.reorderLevel.trim() ||
    draft.isActive !== base.isActive
  );
}

export function computeGrossMarginPercent(
  sellingPrice: string,
  averageCost: string,
): string | null {
  try {
    const sell = toDecimal(sellingPrice);
    const cost = toDecimal(averageCost);
    if (!sell.gt(0) || !cost.gt(0)) {
      return null;
    }
    const margin = toDecimal(subtractMoney(sell, cost, 4))
      .div(sell)
      .mul(100);
    return margin.toDecimalPlaces(1).toFixed(1);
  } catch {
    return null;
  }
}

export function computeBranchStockStatus(
  quantityOnHand: string,
  reorderLevel: string,
): "OUT_OF_STOCK" | "LOW_STOCK" | "ACTIVE" {
  try {
    if (compareDecimal(quantityOnHand, "0") <= 0) {
      return "OUT_OF_STOCK";
    }
    if (compareDecimal(quantityOnHand, reorderLevel) <= 0) {
      return "LOW_STOCK";
    }
    return "ACTIVE";
  } catch {
    return "ACTIVE";
  }
}

export function computeAvailableQuantity(quantityOnHand: string, reservedQuantity: string): string {
  try {
    return toDecimal(quantityOnHand).minus(toDecimal(reservedQuantity)).toString();
  } catch {
    return quantityOnHand;
  }
}

export function computeProductAvailability(detail: ProductDetailRow): {
  readonly status: "ACTIVE" | "LOW_STOCK" | "OUT_OF_STOCK" | "NEUTRAL";
  readonly totalOnHand: string;
  readonly hasBalances: boolean;
} {
  if (detail.branchBalances.length === 0) {
    return { status: "NEUTRAL", totalOnHand: "0", hasBalances: false };
  }
  try {
    let total = toDecimal("0");
    for (const bal of detail.branchBalances) {
      total = total.plus(toDecimal(bal.quantityOnHand));
    }
    const totalStr = total.toString();
    const status = computeBranchStockStatus(totalStr, detail.reorderLevel);
    return { status, totalOnHand: totalStr, hasBalances: true };
  } catch {
    return { status: "NEUTRAL", totalOnHand: "0", hasBalances: true };
  }
}

export function isImageMimeType(mimeType: string | null | undefined): boolean {
  return Boolean(mimeType && mimeType.toLowerCase().startsWith("image/"));
}

export async function uploadAndVerifyProductAttachment(
  file: File,
  t: TranslateFn,
): Promise<{ id: string; filename: string }> {
  const { data: presigned, error: presignErr } = await apiClient.POST(
    "/api/v1/attachments/presign",
    {
      body: {
        purpose: "PRODUCT",
        filename: file.name,
        mimeType: file.type || "image/png",
        byteSize: file.size,
      },
    },
  );
  if (presignErr || !presigned) {
    throw new Error(extractApiErrorMessage(presignErr, t("catalog.errors.presignFailed")));
  }

  const formData = new FormData();
  for (const [key, value] of Object.entries(presigned.upload.fields)) {
    formData.append(key, value);
  }
  formData.append("file", file);

  const uploadTarget = presigned.upload.uploadUrl.startsWith("/")
    ? `${API_BASE_URL}${presigned.upload.uploadUrl}`
    : presigned.upload.uploadUrl;

  const uploadRes = await fetch(uploadTarget, {
    method: presigned.upload.method,
    body: formData,
  });
  if (!uploadRes.ok) {
    throw new Error(t("catalog.errors.uploadStatusFailed", { status: uploadRes.status }));
  }

  const { data: confirmed, error: confirmErr } = await apiClient.POST(
    "/api/v1/attachments/confirm",
    {
      body: { attachmentId: presigned.attachment.id },
    },
  );
  if (confirmErr || !confirmed) {
    throw new Error(extractApiErrorMessage(confirmErr, t("catalog.errors.verifyFailed")));
  }
  return { id: confirmed.id, filename: confirmed.filename };
}

export async function fetchAttachmentDownloadUrl(
  attachmentId: string,
  t: TranslateFn,
): Promise<string> {
  const { data, error } = await apiClient.GET("/api/v1/attachments/{id}/download", {
    params: { path: { id: attachmentId } },
  });
  if (error || !data) {
    throw new Error(extractApiErrorMessage(error, t("catalog.errors.downloadUrl")));
  }
  return data.downloadUrl.startsWith("/") ? `${API_BASE_URL}${data.downloadUrl}` : data.downloadUrl;
}
