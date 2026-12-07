import { describe, expect, it, vi } from "vitest";
import {
  buildCsvContent,
  downloadCsv,
  fetchAllInventoryValuationItems,
  mapInventoryValuationCsvRows,
  sanitizeCsvCell,
  type InventoryValuationItem,
  type InventoryValuationResponse,
} from "./report-export";

describe("report-export CSV utilities", () => {
  it("converts null and undefined to empty strings", () => {
    expect(sanitizeCsvCell(null)).toBe("");
    expect(sanitizeCsvCell(undefined)).toBe("");
    expect(sanitizeCsvCell(0)).toBe("0");
    expect(sanitizeCsvCell(false)).toBe("false");
  });

  it("neutralizes formula-injection prefixes including leading whitespace", () => {
    expect(sanitizeCsvCell("=SUM(A1:A5)")).toBe("'=SUM(A1:A5)");
    expect(sanitizeCsvCell("+1+2")).toBe("'+1+2");
    expect(sanitizeCsvCell("-2")).toBe("'-2");
    expect(sanitizeCsvCell("@cmd")).toBe("'@cmd");
    expect(sanitizeCsvCell('  =HYPERLINK("http://evil")')).toBe(
      '"\'  =HYPERLINK(""http://evil"")"',
    );
    expect(sanitizeCsvCell("\t=1")).toBe("'\t=1");
    expect(sanitizeCsvCell("\r=1")).toBe('"\'\\r=1"'.replace("\\r", "\r"));
  });

  it("applies RFC-4180 quoting and escapes embedded double quotes", () => {
    expect(sanitizeCsvCell("plain")).toBe("plain");
    expect(sanitizeCsvCell("Yangon, Branch A")).toBe('"Yangon, Branch A"');
    expect(sanitizeCsvCell('Cable "Heavy Duty"')).toBe('"Cable ""Heavy Duty"""');
    expect(sanitizeCsvCell("Line 1\nLine 2")).toBe('"Line 1\nLine 2"');
    expect(sanitizeCsvCell("Line 1\r\nLine 2")).toBe('"Line 1\r\nLine 2"');
  });

  it("builds UTF-8 BOM + CRLF CSV content preserving Myanmar Unicode text", () => {
    const csv = buildCsvContent(
      ["SKU", "ပစ္စည်းအမည်", "Amount"],
      [
        ["SKU-001", "မီးကြိုး 2.5mm, အဖြူ", "45000.00"],
        ["SKU-002", "=1+1", "-500.00"],
      ],
    );

    expect(csv.startsWith("\uFEFF")).toBe(true);
    const lines = csv.slice(1).split("\r\n");
    expect(lines).toEqual([
      "SKU,ပစ္စည်းအမည်,Amount",
      'SKU-001,"မီးကြိုး 2.5mm, အဖြူ",45000.00',
      "SKU-002,'=1+1,'-500.00",
    ]);
  });

  it("triggers browser download and revokes object URL", () => {
    const createObjectURL = vi.fn(() => "blob:mock-url");
    const revokeObjectURL = vi.fn();
    const click = vi.fn();
    const appendChild = vi.fn();
    const removeChild = vi.fn();
    const fakeAnchor = {
      href: "",
      download: "",
      style: { display: "" },
      click,
    };

    vi.stubGlobal("URL", { createObjectURL, revokeObjectURL });
    vi.stubGlobal("document", {
      createElement: vi.fn(() => fakeAnchor),
      body: { appendChild, removeChild },
    });

    try {
      downloadCsv("sales-report", ["Col"], [["Val"]]);

      expect(createObjectURL).toHaveBeenCalledTimes(1);
      expect(fakeAnchor.href).toBe("blob:mock-url");
      expect(fakeAnchor.download).toBe("sales-report.csv");
      expect(appendChild).toHaveBeenCalledWith(fakeAnchor);
      expect(click).toHaveBeenCalledTimes(1);
      expect(removeChild).toHaveBeenCalledWith(fakeAnchor);
      expect(revokeObjectURL).toHaveBeenCalledWith("blob:mock-url");
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

function makeValuationItem(index: number): InventoryValuationItem {
  const padded = String(index).padStart(4, "0");
  return {
    branchId: "branch-1",
    branchCode: "MAIN",
    branchName: "Main Branch",
    productId: `prod-${padded}`,
    sku: `SKU-${padded}`,
    productName: `Product ${padded}`,
    categoryName: index % 2 === 0 ? "Cables" : null,
    baseUnitCode: "PCS",
    quantityOnHand: "10.0",
    reservedQuantity: "1.0",
    availableQuantity: "9.0",
    averageCost: "1500.0000",
    stockValue: "15000.00",
    reorderLevel: "5.0",
    isLowStock: false,
  };
}

function makeValuationPage(
  items: readonly InventoryValuationItem[],
  page: number,
  limit: number,
  totalItems: number,
): InventoryValuationResponse {
  const totalPages = Math.max(Math.ceil(totalItems / limit), 1);
  return {
    currency: "MMK",
    currencyScale: 0,
    summary: {
      totalSkus: totalItems,
      totalQuantityOnHand: "2350.0",
      totalInventoryValue: "3525000.00",
      lowStockCount: 0,
    },
    data: [...items],
    meta: {
      page,
      limit,
      totalItems,
      totalPages,
      hasNextPage: page < totalPages,
      hasPreviousPage: page > 1,
    },
  };
}

describe("fetchAllInventoryValuationItems", () => {
  it("reuses initialPageData without extra requests when page 1 already holds all items", async () => {
    const items = Array.from({ length: 12 }, (_, idx) => makeValuationItem(idx + 1));
    const initialPageData = makeValuationPage(items, 1, 20, 12);
    const fetchPage = vi.fn();

    const result = await fetchAllInventoryValuationItems({
      filters: { branchId: "branch-1", lowStockOnly: false },
      initialPageData,
      fetchPage,
    });

    expect(fetchPage).not.toHaveBeenCalled();
    expect(result.items).toHaveLength(12);
    expect(result.totalItems).toBe(12);
    expect(result.truncated).toBe(false);
  });

  it("aggregates >20 inventory valuation items across all pages and forwards trimmed filters", async () => {
    const allDataset = Array.from({ length: 235 }, (_, idx) => makeValuationItem(idx + 1));
    // UI table query only loaded page 1 with limit: 20
    const partialUiPage = makeValuationPage(allDataset.slice(0, 20), 1, 20, 235);

    const fetchPage = vi.fn(async (req) => {
      const start = (req.page - 1) * req.limit;
      const slice = allDataset.slice(start, start + req.limit);
      return makeValuationPage(slice, req.page, req.limit, allDataset.length);
    });

    const result = await fetchAllInventoryValuationItems({
      filters: {
        branchId: "branch-1",
        categoryId: "cat-cables",
        lowStockOnly: true,
        search: "  2.5mm cable  ",
        sortOrder: "asc",
      },
      initialPageData: partialUiPage,
      fetchPage,
    });

    expect(fetchPage).toHaveBeenCalledTimes(3);
    expect(fetchPage.mock.calls.map(([req]) => req.page)).toEqual([1, 2, 3]);
    expect(fetchPage.mock.calls[0]?.[0]).toMatchObject({
      page: 1,
      limit: 100,
      sortOrder: "asc",
      branchId: "branch-1",
      categoryId: "cat-cables",
      lowStockOnly: true,
      search: "2.5mm cable",
    });

    expect(result.items).toHaveLength(235);
    expect(result.totalItems).toBe(235);
    expect(result.truncated).toBe(false);

    const rows = mapInventoryValuationCsvRows(result.items);
    expect(rows).toHaveLength(235);
    expect(rows[0]?.[1]).toBe("SKU-0001");
    expect(rows[234]?.[1]).toBe("SKU-0235");
  });

  it("caps pagination at maxPages and marks truncated when dataset exceeds safety limit", async () => {
    const allDataset = Array.from({ length: 250 }, (_, idx) => makeValuationItem(idx + 1));
    const fetchPage = vi.fn(async (req) => {
      const start = (req.page - 1) * req.limit;
      return makeValuationPage(
        allDataset.slice(start, start + req.limit),
        req.page,
        req.limit,
        250,
      );
    });

    const result = await fetchAllInventoryValuationItems({
      filters: {},
      pageSize: 100,
      maxPages: 2,
      fetchPage,
    });

    expect(fetchPage).toHaveBeenCalledTimes(2);
    expect(result.items).toHaveLength(200);
    expect(result.totalItems).toBe(250);
    expect(result.truncated).toBe(true);
  });

  it("propagates API errors from subsequent pages without silently returning partial data", async () => {
    const page1 = Array.from({ length: 100 }, (_, idx) => makeValuationItem(idx + 1));
    const fetchPage = vi.fn(async (req) => {
      if (req.page === 2) {
        throw new Error("Database statement timeout on page 2");
      }
      return makeValuationPage(page1, 1, 100, 140);
    });

    await expect(
      fetchAllInventoryValuationItems({
        filters: { lowStockOnly: false },
        fetchPage,
      }),
    ).rejects.toThrow("Database statement timeout on page 2");
  });

  it("aborts cleanly when AbortSignal is triggered mid-export", async () => {
    const controller = new AbortController();
    const page1 = Array.from({ length: 100 }, (_, idx) => makeValuationItem(idx + 1));
    const fetchPage = vi.fn(async (req) => {
      if (req.page === 1) {
        controller.abort(new Error("Unmounted reports view"));
        return makeValuationPage(page1, 1, 100, 200);
      }
      return makeValuationPage([], req.page, 100, 200);
    });

    await expect(
      fetchAllInventoryValuationItems({
        filters: {},
        signal: controller.signal,
        fetchPage,
      }),
    ).rejects.toThrow("Unmounted reports view");
    expect(fetchPage).toHaveBeenCalledTimes(1);
  });
});
