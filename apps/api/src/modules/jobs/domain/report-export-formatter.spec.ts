import { describe, expect, it } from "vitest";
import { formatReportExportResult } from "./report-export-formatter.js";

describe("formatReportExportResult", () => {
  const fixedNow = new Date("2026-12-14T10:00:00.000Z");

  it("formats JSON report export with summary, row count, and full report payload", () => {
    const rawReport = {
      currency: "MMK",
      currencyScale: 0,
      fromDate: "2026-11-01",
      toDate: "2026-11-30",
      summary: { netSalesTotal: "150000.00", invoiceCount: 12 },
      dailySeries: [
        { date: "2026-11-01", invoiceCount: 5, netSalesTotal: "50000.00" },
        { date: "2026-11-02", invoiceCount: 7, netSalesTotal: "100000.00" },
      ],
    };

    const formatted = formatReportExportResult("sales-summary", "JSON", rawReport, fixedNow);

    expect(formatted).toEqual({
      reportType: "sales-summary",
      format: "JSON",
      generatedAt: "2026-12-14T10:00:00.000Z",
      rowCount: 2,
      summary: { netSalesTotal: "150000.00", invoiceCount: 12 },
      data: rawReport,
    });
  });

  it("formats CSV export with RFC-4180 escaping and formula-injection guards while preserving signed decimals", () => {
    const rawReport = {
      summary: { totalOutstanding: "2500.00" },
      customers: [
        {
          customerCode: "C001",
          customerName: '=HYPERLINK("http://evil.example","Click")',
          totalOutstanding: "-1250.50",
          note: 'Has, "quotes" & comma',
        },
        {
          customerCode: "C002",
          customerName: "+cmd|' /C calc'!A0",
          totalOutstanding: "3750.50",
          note: "-nonNumericFormula",
        },
      ],
    };

    const formatted = formatReportExportResult("ar-aging", "CSV", rawReport, fixedNow);

    expect(formatted.format).toBe("CSV");
    expect(formatted.rowCount).toBe(2);
    expect(formatted.data).toBeUndefined();
    expect(formatted.csv).toBe(
      [
        "customerCode,customerName,totalOutstanding,note",
        `C001,"'=HYPERLINK(""http://evil.example"",""Click"")",-1250.50,"Has, ""quotes"" & comma"`,
        `C002,'+cmd|' /C calc'!A0,3750.50,'-nonNumericFormula`,
      ].join("\n"),
    );
  });
});
