export type CsvCellValue = string | number | boolean | null | undefined;

const FORMULA_INJECTION_PATTERN = /^\s*[=+\-@\t\r]/;
const NEEDS_QUOTING_PATTERN = /[",\n\r]/;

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
