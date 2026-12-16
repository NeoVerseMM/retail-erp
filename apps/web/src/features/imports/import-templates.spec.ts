import { describe, expect, it } from "vitest";
import {
  buildImportSampleCsv,
  IMPORT_COLUMN_SPECS,
  type ImportBatchType,
} from "./import-templates";

const ALL_TYPES: readonly ImportBatchType[] = [
  "CUSTOMERS",
  "PRODUCTS",
  "OPENING_STOCK",
  "HISTORICAL_INVOICES",
];

const FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;

describe("IMPORT_COLUMN_SPECS & CSV template builder (P0-4)", () => {
  it("aligns OPENING_STOCK and HISTORICAL_INVOICES columns strictly with backend ImportsService", () => {
    expect(IMPORT_COLUMN_SPECS.OPENING_STOCK.requiredColumns).toEqual([
      "branch_code",
      "sku",
      "quantity",
      "unit_cost",
    ]);
    expect(IMPORT_COLUMN_SPECS.OPENING_STOCK.requiredColumns).not.toContain("quantity_on_hand");
    expect(IMPORT_COLUMN_SPECS.OPENING_STOCK.optionalColumns).toEqual([]);

    expect(IMPORT_COLUMN_SPECS.HISTORICAL_INVOICES.requiredColumns).toEqual([
      "original_invoice_number",
      "branch_code",
      "customer_code",
      "issued_at",
      "unit_code",
      "quantity",
      "unit_price",
    ]);
    expect(IMPORT_COLUMN_SPECS.HISTORICAL_INVOICES.requiredColumns).not.toContain("grand_total");
    expect(IMPORT_COLUMN_SPECS.HISTORICAL_INVOICES.optionalColumns).toEqual([
      "customer_phone",
      "due_at",
      "sku",
      "description",
      "paid_total",
      "tax_rate",
      "notes",
    ]);
  });

  it("includes all required columns in every generated UTF-8 BOM CSV template without formula prefixes", () => {
    for (const importType of ALL_TYPES) {
      const spec = IMPORT_COLUMN_SPECS[importType];
      const csv = buildImportSampleCsv(importType);

      expect(csv.startsWith("\uFEFF")).toBe(true);
      const lines = csv.slice(1).trim().split("\r\n");
      expect(lines.length).toBeGreaterThanOrEqual(2);

      const headers = lines[0]!.split(",");
      for (const required of spec.requiredColumns) {
        expect(headers).toContain(required);
      }

      for (const row of spec.sampleRows) {
        for (const [col, val] of Object.entries(row)) {
          expect(spec.templateHeaders).toContain(col);
          expect(FORMULA_PREFIX_RE.test(val)).toBe(false);
        }
        for (const required of spec.requiredColumns) {
          expect((row[required] ?? "").trim().length).toBeGreaterThan(0);
        }
      }
    }
  });
});
