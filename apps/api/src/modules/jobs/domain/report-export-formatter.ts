import type { ReportExportFormat, ReportExportKind } from "./background-job.entity.js";

const SIGNED_DECIMAL_PATTERN = /^-?\d+(?:\.\d+)?$/;
const CSV_FORMULA_PREFIX_PATTERN = /^[=+\-@\t\r]/;

function sanitizeCsvCell(value: unknown): string {
  if (value === null || value === undefined) {
    return "";
  }
  const raw = typeof value === "object" ? JSON.stringify(value) : String(value);
  const needsFormulaGuard =
    CSV_FORMULA_PREFIX_PATTERN.test(raw) && !SIGNED_DECIMAL_PATTERN.test(raw);
  const safe = needsFormulaGuard ? `'${raw}` : raw;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replaceAll('"', '""')}"`;
  }
  return safe;
}

function serializeRowsToCsv(rows: ReadonlyArray<Readonly<Record<string, unknown>>>): string {
  if (rows.length === 0) {
    return "";
  }
  const columnSet = new Set<string>();
  for (const row of rows) {
    for (const key of Object.keys(row)) {
      columnSet.add(key);
    }
  }
  const columns = [...columnSet];
  const headerLine = columns.map(sanitizeCsvCell).join(",");
  const dataLines = rows.map((row) => columns.map((col) => sanitizeCsvCell(row[col])).join(","));
  return [headerLine, ...dataLines].join("\n");
}

function asRecord(value: unknown): Readonly<Record<string, unknown>> {
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    return value as Readonly<Record<string, unknown>>;
  }
  return {};
}

function asRecordArray(value: unknown): ReadonlyArray<Readonly<Record<string, unknown>>> {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter(
    (item): item is Readonly<Record<string, unknown>> =>
      typeof item === "object" && item !== null && !Array.isArray(item),
  );
}

function extractPrimaryRows(
  reportType: ReportExportKind,
  reportData: Readonly<Record<string, unknown>>,
): ReadonlyArray<Readonly<Record<string, unknown>>> {
  switch (reportType) {
    case "sales-summary":
      return asRecordArray(reportData["dailySeries"]);
    case "inventory-valuation":
      return asRecordArray(reportData["data"]);
    case "ar-aging":
      return asRecordArray(reportData["customers"]);
    case "ap-aging":
      return asRecordArray(reportData["suppliers"]);
    case "expense-summary":
      return asRecordArray(reportData["byCategory"]);
    case "supplier-dues":
      return asRecordArray(reportData["items"]);
    case "loyalty":
      return asRecordArray(reportData["topAccounts"]);
    case "profit-loss":
      return asRecordArray(reportData["monthlySeries"]);
    case "purchases-summary":
      return asRecordArray(reportData["bySupplier"]);
    case "cash-flow":
      return asRecordArray(reportData["sessions"]);
    case "stock-movements":
      return asRecordArray(reportData["topMovedProducts"]);
  }
}

export interface FormattedReportExportResult {
  readonly reportType: ReportExportKind;
  readonly format: ReportExportFormat;
  readonly generatedAt: string;
  readonly rowCount: number;
  readonly summary: Readonly<Record<string, unknown>> | null;
  readonly data?: Readonly<Record<string, unknown>>;
  readonly csv?: string;
}

export function formatReportExportResult(
  reportType: ReportExportKind,
  format: ReportExportFormat,
  rawReport: unknown,
  generatedAt: Date = new Date(),
): FormattedReportExportResult {
  const record = asRecord(rawReport);
  const rows = extractPrimaryRows(reportType, record);
  const summaryCandidate = record["summary"];
  const summary =
    typeof summaryCandidate === "object" &&
    summaryCandidate !== null &&
    !Array.isArray(summaryCandidate)
      ? (summaryCandidate as Readonly<Record<string, unknown>>)
      : null;

  if (format === "CSV") {
    const csvRows = rows.length > 0 ? rows : summary ? [summary] : [];
    return {
      reportType,
      format,
      generatedAt: generatedAt.toISOString(),
      rowCount: rows.length,
      summary,
      csv: serializeRowsToCsv(csvRows),
    };
  }

  return {
    reportType,
    format,
    generatedAt: generatedAt.toISOString(),
    rowCount: rows.length,
    summary,
    data: record,
  };
}
