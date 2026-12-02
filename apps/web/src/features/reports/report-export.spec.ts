import { describe, expect, it, vi } from "vitest";
import { buildCsvContent, downloadCsv, sanitizeCsvCell } from "./report-export";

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
