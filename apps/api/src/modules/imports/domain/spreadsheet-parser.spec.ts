import { deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import {
  MAX_IMPORT_ROWS,
  parseSpreadsheetBuffer,
  parseSpreadsheetBufferAsync,
  sanitizeTextCell,
} from "./spreadsheet-parser.js";

function buildStoredZip(
  files: ReadonlyArray<{ readonly name: string; readonly content: string }>,
): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBuf = Buffer.from(file.name, "utf8");
    const rawBuf = Buffer.from(file.content, "utf8");
    const compressed = deflateRawSync(rawBuf);

    const localHeader = Buffer.alloc(30 + nameBuf.length);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0, 6);
    localHeader.writeUInt16LE(8, 8); // deflate
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0, 12);
    localHeader.writeUInt32LE(0, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(rawBuf.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);
    nameBuf.copy(localHeader, 30);

    localParts.push(localHeader, compressed);

    const centralHeader = Buffer.alloc(46 + nameBuf.length);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0, 8);
    centralHeader.writeUInt16LE(8, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(0, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(rawBuf.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);
    nameBuf.copy(centralHeader, 46);
    centralParts.push(centralHeader);

    offset += localHeader.length + compressed.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDir, eocd]);
}

describe("spreadsheet-parser", () => {
  it("parses RFC-4180 UTF-8 CSV with BOM and quoted commas cleanly", () => {
    const csv = Buffer.from(
      '\uFEFFcode,name,phone\r\nCUST-10,"Alpha, Co.",09250000111\r\n',
      "utf8",
    );
    const parsed = parseSpreadsheetBuffer({ filename: "customers.csv", buffer: csv });
    expect(parsed.format).toBe("csv");
    expect(parsed.headers).toEqual(["code", "name", "phone"]);
    expect(parsed.rows).toEqual([
      { rowNumber: 2, cells: { code: "CUST-10", name: "Alpha, Co.", phone: "09250000111" } },
    ]);
  });

  it("parses bounded .xlsx workbooks using sharedStrings + sheet1", () => {
    const zip = buildStoredZip([
      {
        name: "xl/sharedStrings.xml",
        content: `<sst><si><t>sku</t></si><si><t>name</t></si><si><t>LED-9W</t></si><si><t>9W LED Bulb</t></si></sst>`,
      },
      {
        name: "xl/worksheets/sheet1.xml",
        content: `<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row><row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2" t="s"><v>3</v></c></row></sheetData></worksheet>`,
      },
    ]);

    const parsed = parseSpreadsheetBuffer({ filename: "products.xlsx", buffer: zip });
    expect(parsed.format).toBe("xlsx");
    expect(parsed.rows).toEqual([{ rowNumber: 2, cells: { sku: "LED-9W", name: "9W LED Bulb" } }]);
  });

  it("rejects macro .xlsm, vbaProject.bin, XML <f> formulas, XXE <!ENTITY, and >5,000 rows", () => {
    expect(() =>
      parseSpreadsheetBuffer({ filename: "evil.xlsm", buffer: Buffer.from("a,b\n1,2\n") }),
    ).toThrow(/not permitted/i);

    const vbaZip = buildStoredZip([
      { name: "xl/vbaProject.bin", content: "binary" },
      { name: "xl/worksheets/sheet1.xml", content: "<worksheet><sheetData/></worksheet>" },
    ]);
    expect(() => parseSpreadsheetBuffer({ filename: "macros.xlsx", buffer: vbaZip })).toThrow(
      /vbaProject/i,
    );

    const formulaZip = buildStoredZip([
      {
        name: "xl/worksheets/sheet1.xml",
        content: `<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>sku</t></is></c></row><row r="2"><c r="A2"><f>1+1</f><v>2</v></c></row></sheetData></worksheet>`,
      },
    ]);
    expect(() => parseSpreadsheetBuffer({ filename: "formula.xlsx", buffer: formulaZip })).toThrow(
      /formulas/i,
    );

    const xxeZip = buildStoredZip([
      {
        name: "xl/worksheets/sheet1.xml",
        content: `<!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><worksheet/>`,
      },
    ]);
    expect(() => parseSpreadsheetBuffer({ filename: "xxe.xlsx", buffer: xxeZip })).toThrow(
      /DOCTYPE\/ENTITY/i,
    );

    const manyRows = [
      "code,name",
      ...Array.from({ length: MAX_IMPORT_ROWS + 1 }, (_, i) => `C${i},N${i}`),
    ].join("\n");
    expect(() =>
      parseSpreadsheetBuffer({ filename: "big.csv", buffer: Buffer.from(manyRows) }),
    ).toThrow(/maximum limit/i);
  });

  it("neutralizes dangerous leading formula characters in free-text cells", () => {
    expect(sanitizeTextCell("=CMD|'/C calc'!A0")).toBe("'=CMD|'/C calc'!A0");
    expect(sanitizeTextCell("+1234")).toBe("'+1234");
    expect(sanitizeTextCell("Normal Electrical Wire")).toBe("Normal Electrical Wire");
  });

  it("rejects out-of-range XML entities, XLM macrosheets, mismatched MIME extensions, and unclosed tags cleanly in linear time", () => {
    const xlmZip = buildStoredZip([
      { name: "xl/macrosheets/sheet1.xml", content: "<worksheet/>" },
      { name: "xl/worksheets/sheet1.xml", content: "<worksheet><sheetData/></worksheet>" },
    ]);
    expect(() => parseSpreadsheetBuffer({ filename: "xlm.xlsx", buffer: xlmZip })).toThrow(
      /macrosheets/i,
    );

    const badEntityZip = buildStoredZip([
      {
        name: "xl/worksheets/sheet1.xml",
        content: `<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>&#xFFFFFF;</t></is></c></row></sheetData></worksheet>`,
      },
    ]);
    expect(() => parseSpreadsheetBuffer({ filename: "entity.xlsx", buffer: badEntityZip })).toThrow(
      /invalid numeric XML entity/i,
    );

    expect(() =>
      parseSpreadsheetBuffer({
        filename: "payload.html",
        mimeType: "text/csv",
        buffer: Buffer.from("a,b\n1,2\n"),
      }),
    ).toThrow(/Only .xlsx and UTF-8 .csv/i);

    const unclosedPayload = `<worksheet><sheetData>${Array.from({ length: 1200 }, (_, i) => `<row r="${i}" k="${i % 97}">`).join("")}</sheetData></worksheet>`;
    const unclosedZip = buildStoredZip([
      { name: "xl/worksheets/sheet1.xml", content: unclosedPayload },
    ]);
    const startedAt = Date.now();
    expect(() =>
      parseSpreadsheetBuffer({ filename: "unclosed.xlsx", buffer: unclosedZip }),
    ).toThrow(/header row/i);
    expect(Date.now() - startedAt).toBeLessThan(500);
  });

  it("rejects extreme XLSX column references (ZZZZZZ1) without OOM and aborts early on >5,000 rows in XLSX and CSV", () => {
    const colBombZip = buildStoredZip([
      {
        name: "xl/worksheets/sheet1.xml",
        content: `<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>sku</t></is></c><c r="ZZZZZZ1" t="inlineStr"><is><t>boom</t></is></c></row></sheetData></worksheet>`,
      },
    ]);
    expect(() => parseSpreadsheetBuffer({ filename: "colbomb.xlsx", buffer: colBombZip })).toThrow(
      /column/i,
    );

    const manyXlsxRows = [
      `<row r="1"><c r="A1" t="inlineStr"><is><t>sku</t></is></c></row>`,
      ...Array.from(
        { length: MAX_IMPORT_ROWS + 1 },
        (_, i) =>
          `<row r="${i + 2}"><c r="A${i + 2}" t="inlineStr"><is><t>S${i}</t></is></c></row>`,
      ),
    ].join("");
    const rowBombZip = buildStoredZip([
      {
        name: "xl/worksheets/sheet1.xml",
        content: `<worksheet><sheetData>${manyXlsxRows}</sheetData></worksheet>`,
      },
    ]);
    expect(() => parseSpreadsheetBuffer({ filename: "rowbomb.xlsx", buffer: rowBombZip })).toThrow(
      /maximum limit/i,
    );

    const manyCsvRows = [
      "code,name",
      ...Array.from({ length: MAX_IMPORT_ROWS + 50 }, (_, i) => `C${i},N${i}`),
    ].join("\n");
    expect(() =>
      parseSpreadsheetBuffer({ filename: "rowbomb.csv", buffer: Buffer.from(manyCsvRows) }),
    ).toThrow(/maximum limit/i);
  });

  it("parseSpreadsheetBufferAsync matches synchronous parser for both CSV and XLSX", async () => {
    const csv = Buffer.from("sku,name\nSKU-01,Item One\n", "utf8");
    await expect(
      parseSpreadsheetBufferAsync({ filename: "products.csv", buffer: csv }),
    ).resolves.toEqual(parseSpreadsheetBuffer({ filename: "products.csv", buffer: csv }));

    const zip = buildStoredZip([
      {
        name: "xl/sharedStrings.xml",
        content: `<sst><si><t>sku</t></si><si><t>name</t></si><si><t>LED-9W</t></si><si><t>9W LED Bulb</t></si></sst>`,
      },
      {
        name: "xl/worksheets/sheet1.xml",
        content: `<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row><row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2" t="s"><v>3</v></c></row></sheetData></worksheet>`,
      },
    ]);
    await expect(
      parseSpreadsheetBufferAsync({ filename: "products.xlsx", buffer: zip }),
    ).resolves.toEqual(parseSpreadsheetBuffer({ filename: "products.xlsx", buffer: zip }));
  });
});
