import type { components } from "@retail-erp/api-client";

export type CsvCellValue = string | number | boolean | null | undefined;
export type InventoryValuationItem = components["schemas"]["InventoryValuationItemDto"];
export type InventoryValuationResponse =
  components["schemas"]["InventoryValuationReportResponseDto"];

export interface InventoryValuationExportFilters {
  readonly branchId?: string;
  readonly categoryId?: string;
  readonly lowStockOnly?: boolean;
  readonly search?: string;
  readonly sortOrder?: "asc" | "desc";
}

export interface InventoryValuationPageRequest {
  readonly page: number;
  readonly limit: number;
  readonly sortOrder: "asc" | "desc";
  readonly branchId?: string;
  readonly categoryId?: string;
  readonly lowStockOnly?: boolean;
  readonly search?: string;
  readonly signal?: AbortSignal;
}

export interface FetchAllInventoryValuationOptions {
  readonly filters: InventoryValuationExportFilters;
  readonly fetchPage: (
    request: InventoryValuationPageRequest,
  ) => Promise<InventoryValuationResponse>;
  readonly initialPageData?: InventoryValuationResponse | null;
  readonly pageSize?: number;
  readonly maxPages?: number;
  readonly signal?: AbortSignal;
}

export interface InventoryValuationExportResult {
  readonly items: readonly InventoryValuationItem[];
  readonly totalItems: number;
  readonly truncated: boolean;
}

export const INVENTORY_EXPORT_PAGE_SIZE = 100;
export const INVENTORY_EXPORT_MAX_PAGES = 100;

const FORMULA_INJECTION_PATTERN = /^\s*[=+\-@\t\r]/;
const NEEDS_QUOTING_PATTERN = /[",\n\r]/;

function throwIfAborted(signal?: AbortSignal): void {
  if (!signal?.aborted) {
    return;
  }
  if (signal.reason instanceof Error) {
    throw signal.reason;
  }
  const abortError = new Error("Inventory CSV export aborted.");
  abortError.name = "AbortError";
  throw abortError;
}

export function mapInventoryValuationCsvRows(
  items: readonly InventoryValuationItem[],
): ReadonlyArray<ReadonlyArray<CsvCellValue>> {
  return items.map((row) => [
    row.branchCode,
    row.sku,
    row.productName,
    row.categoryName ?? "",
    row.quantityOnHand,
    row.availableQuantity,
    row.baseUnitCode,
    row.averageCost,
    row.stockValue,
    row.reorderLevel,
  ]);
}

/**
 * Fetches every matching page of the Inventory Valuation report (`limit: 100`, bounded by
 * `maxPages`, default 100 pages / 10,000 rows) so CSV exports never silently truncate at
 * the 20-row UI table page size. Reuses `initialPageData` with zero extra network calls
 * when page 1 already contains the entire dataset.
 */
export async function fetchAllInventoryValuationItems(
  options: FetchAllInventoryValuationOptions,
): Promise<InventoryValuationExportResult> {
  const { filters, fetchPage, initialPageData, signal } = options;
  throwIfAborted(signal);

  if (
    initialPageData &&
    initialPageData.meta.page === 1 &&
    initialPageData.meta.totalPages <= 1 &&
    initialPageData.meta.totalItems <= initialPageData.data.length
  ) {
    return {
      items: initialPageData.data,
      totalItems: initialPageData.meta.totalItems,
      truncated: false,
    };
  }

  const limit = Math.min(Math.max(options.pageSize ?? INVENTORY_EXPORT_PAGE_SIZE, 1), 100);
  const maxPages = Math.max(options.maxPages ?? INVENTORY_EXPORT_MAX_PAGES, 1);
  const sortOrder = filters.sortOrder ?? "asc";
  const branchId = filters.branchId?.trim() || undefined;
  const categoryId = filters.categoryId?.trim() || undefined;
  const search = filters.search?.trim() || undefined;
  const lowStockOnly = filters.lowStockOnly;

  const firstPage = await fetchPage({
    page: 1,
    limit,
    sortOrder,
    branchId,
    categoryId,
    lowStockOnly,
    search,
    signal,
  });
  throwIfAborted(signal);

  const totalPages = Math.max(firstPage.meta.totalPages, 1);
  const boundedPages = Math.min(totalPages, maxPages);
  const items: InventoryValuationItem[] = [...firstPage.data];

  for (let page = 2; page <= boundedPages; page += 1) {
    throwIfAborted(signal);
    const nextPage = await fetchPage({
      page,
      limit,
      sortOrder,
      branchId,
      categoryId,
      lowStockOnly,
      search,
      signal,
    });
    if (nextPage.data.length === 0) {
      break;
    }
    items.push(...nextPage.data);
  }

  return {
    items,
    totalItems: firstPage.meta.totalItems,
    truncated: totalPages > maxPages,
  };
}

export function sanitizeCsvCell(value: CsvCellValue): string {
  if (value === null || value === undefined) {
    return "";
  }
  const raw = String(value);
  const neutralized = FORMULA_INJECTION_PATTERN.test(raw) ? `'${raw}` : raw;
  if (!NEEDS_QUOTING_PATTERN.test(neutralized)) {
    return neutralized;
  }
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export function buildCsvContent(
  headers: readonly string[],
  rows: ReadonlyArray<ReadonlyArray<CsvCellValue>>,
): string {
  const lines = [
    headers.map((header) => sanitizeCsvCell(header)).join(","),
    ...rows.map((row) => row.map((cell) => sanitizeCsvCell(cell)).join(",")),
  ];
  return `\uFEFF${lines.join("\r\n")}`;
}

export function downloadCsv(
  filename: string,
  headers: readonly string[],
  rows: ReadonlyArray<ReadonlyArray<CsvCellValue>>,
): void {
  const content = buildCsvContent(headers, rows);
  const blob = new Blob([content], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename.endsWith(".csv") ? filename : `${filename}.csv`;
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
