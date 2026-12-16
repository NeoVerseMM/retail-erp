import type { components } from "@retail-erp/api-client";

export type ImportBatchType = components["schemas"]["PreviewImportDto"]["importType"];

export interface ImportColumnSpec {
  readonly requiredColumns: readonly string[];
  readonly optionalColumns: readonly string[];
  readonly templateFilename: string;
  readonly templateHeaders: readonly string[];
  readonly sampleRows: readonly Readonly<Record<string, string>>[];
}

/**
 * Canonical column specifications aligned 1:1 with `ImportsService.validateRows`
 * in `apps/api/src/modules/imports/application/imports.service.ts`.
 */
export const IMPORT_COLUMN_SPECS: Record<ImportBatchType, ImportColumnSpec> = {
  CUSTOMERS: {
    requiredColumns: ["code", "name"],
    optionalColumns: [
      "name_secondary",
      "burmese_name",
      "phone",
      "email",
      "address",
      "credit_limit",
    ],
    templateFilename: "duwun-star-customers-template.csv",
    templateHeaders: [
      "code",
      "name",
      "name_secondary",
      "phone",
      "email",
      "address",
      "credit_limit",
    ],
    sampleRows: [
      {
        code: "CUST-001",
        name: "U Kyaw Min Electrical",
        name_secondary: "ဦးကျော်မင်း လျှပ်စစ်ပစ္စည်း",
        phone: "09250001122",
        email: "kyawmin@example.com",
        address: "No. 14, Lanmadaw Township, Yangon",
        credit_limit: "500000",
      },
      {
        code: "CUST-002",
        name: "Daw Hla Construction",
        name_secondary: "ဒေါ်လှ ဆောက်လုပ်ရေး",
        phone: "09400002233",
        email: "",
        address: "Hlaing Township, Yangon",
        credit_limit: "1000000",
      },
    ],
  },
  PRODUCTS: {
    requiredColumns: ["sku", "name", "base_unit_code", "default_selling_price"],
    optionalColumns: [
      "name_secondary",
      "burmese_name",
      "barcode",
      "category_name",
      "brand_name",
      "tax_rate",
      "is_tax_exempt",
      "reorder_level",
    ],
    templateFilename: "duwun-star-products-template.csv",
    templateHeaders: [
      "sku",
      "name",
      "name_secondary",
      "barcode",
      "base_unit_code",
      "category_name",
      "brand_name",
      "default_selling_price",
      "tax_rate",
      "is_tax_exempt",
      "reorder_level",
    ],
    sampleRows: [
      {
        sku: "LED-9W-DL",
        name: "LED Bulb 9W Daylight",
        name_secondary: "LED မီးသီး 9W အဖြူ",
        barcode: "8850000000011",
        base_unit_code: "PCS",
        category_name: "LED Lighting",
        brand_name: "Philips Lighting",
        default_selling_price: "3500",
        tax_rate: "0",
        is_tax_exempt: "true",
        reorder_level: "20",
      },
      {
        sku: "CBL-25MM-MTR",
        name: "Pure Copper Cable 2.5mm",
        name_secondary: "ကြေးကြိုး ၂.၅ မီလီ",
        barcode: "",
        base_unit_code: "MTR",
        category_name: "Wires & Cables",
        brand_name: "Duwun Copper",
        default_selling_price: "1200",
        tax_rate: "0",
        is_tax_exempt: "true",
        reorder_level: "180",
      },
    ],
  },
  OPENING_STOCK: {
    requiredColumns: ["branch_code", "sku", "quantity", "unit_cost"],
    optionalColumns: [],
    templateFilename: "duwun-star-opening-stock-template.csv",
    templateHeaders: ["branch_code", "sku", "quantity", "unit_cost"],
    sampleRows: [
      {
        branch_code: "MAIN",
        sku: "LED-9W-DL",
        quantity: "50",
        unit_cost: "2600",
      },
      {
        branch_code: "MAIN",
        sku: "CBL-25MM-MTR",
        quantity: "900",
        unit_cost: "950",
      },
    ],
  },
  HISTORICAL_INVOICES: {
    requiredColumns: [
      "original_invoice_number",
      "branch_code",
      "customer_code",
      "issued_at",
      "unit_code",
      "quantity",
      "unit_price",
    ],
    optionalColumns: [
      "customer_phone",
      "due_at",
      "sku",
      "description",
      "paid_total",
      "tax_rate",
      "notes",
    ],
    templateFilename: "duwun-star-historical-invoices-template.csv",
    templateHeaders: [
      "original_invoice_number",
      "branch_code",
      "customer_code",
      "customer_phone",
      "issued_at",
      "due_at",
      "sku",
      "description",
      "unit_code",
      "quantity",
      "unit_price",
      "paid_total",
      "tax_rate",
      "notes",
    ],
    sampleRows: [
      {
        original_invoice_number: "PAPER-2025-001",
        branch_code: "MAIN",
        customer_code: "CUST-001",
        customer_phone: "09250001122",
        issued_at: "2026-01-15",
        due_at: "2026-02-15",
        sku: "",
        description: "Legacy Copper Cable Roll",
        unit_code: "PCS",
        quantity: "2",
        unit_price: "50000",
        paid_total: "40000",
        tax_rate: "0",
        notes: "Carried forward from paper ledger",
      },
    ],
  },
};

function escapeCsvCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

/**
 * Generates a UTF-8 BOM CSV template that opens cleanly in Excel with Burmese Unicode text
 * and satisfies backend header + formula-injection validation rules.
 */
export function buildImportSampleCsv(importType: ImportBatchType): string {
  const spec = IMPORT_COLUMN_SPECS[importType];
  const headerLine = spec.templateHeaders.map(escapeCsvCell).join(",");
  const dataLines = spec.sampleRows.map((row) =>
    spec.templateHeaders.map((header) => escapeCsvCell(row[header] ?? "")).join(","),
  );
  return `\uFEFF${[headerLine, ...dataLines].join("\r\n")}\r\n`;
}

export function triggerImportTemplateDownload(importType: ImportBatchType): string {
  const spec = IMPORT_COLUMN_SPECS[importType];
  const csv = buildImportSampleCsv(importType);
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = spec.templateFilename;
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(objectUrl);
  return spec.templateFilename;
}
