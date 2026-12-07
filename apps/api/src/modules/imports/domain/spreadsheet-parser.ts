import { extname } from "node:path";
import { promisify } from "node:util";
import { inflateRaw, inflateRawSync } from "node:zlib";
import { ValidationDomainError } from "../../../common/domain/domain-error.js";

const inflateRawAsync = promisify(inflateRaw);

export const MAX_IMPORT_FILE_BYTES = 10 * 1024 * 1024; // 10 MB compressed / raw CSV
export const MAX_ZIP_ENTRIES = 100;
export const MAX_ZIP_INFLATED_BYTES = 25 * 1024 * 1024; // 25 MB inflated cap
export const MAX_ZIP_COMPRESSION_RATIO = 100;
export const MAX_IMPORT_ROWS = 5000;
export const MAX_IMPORT_COLUMNS = 128;

const FORMULA_INJECTION_PREFIX_PATTERN = /^[=+\-@\t\r]/;
const DISALLOWED_EXCEL_EXTENSIONS = new Set([".xlsm", ".xlsb", ".xltm"]);

export interface ParsedSpreadsheet {
  readonly format: "xlsx" | "csv";
  readonly headers: readonly string[];
  readonly rows: ReadonlyArray<{
    readonly rowNumber: number; // 1-based sheet row number (data starts at 2)
    readonly cells: Readonly<Record<string, string>>;
  }>;
}

interface ZipCentralEntry {
  readonly fileName: string;
  readonly compressionMethod: number;
  readonly compressedSize: number;
  readonly uncompressedSize: number;
  readonly localHeaderOffset: number;
}

export function hasFormulaPrefix(value: string): boolean {
  return FORMULA_INJECTION_PREFIX_PATTERN.test(value.trim());
}

export function sanitizeTextCell(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) {
    return "";
  }
  if (FORMULA_INJECTION_PREFIX_PATTERN.test(trimmed)) {
    return `'${trimmed}`;
  }
  return trimmed;
}

function safeFromCodePoint(codePoint: number): string {
  if (!Number.isInteger(codePoint) || codePoint < 0 || codePoint > 0x10ffff) {
    throw new ValidationDomainError(
      "Spreadsheet contains an invalid numeric XML entity.",
      "INVALID_XLSX_XML",
    );
  }
  return String.fromCodePoint(codePoint);
}

function decodeXmlEntities(text: string): string {
  return text.replace(/&(lt|gt|amp|quot|apos|#x[0-9a-fA-F]+|#\d+);/g, (_m, entity: string) => {
    if (entity === "lt") return "<";
    if (entity === "gt") return ">";
    if (entity === "amp") return "&";
    if (entity === "quot") return '"';
    if (entity === "apos") return "'";
    if (entity.startsWith("#x")) {
      return safeFromCodePoint(Number.parseInt(entity.slice(2), 16));
    }
    return safeFromCodePoint(Number.parseInt(entity.slice(1), 10));
  });
}

function assertXmlSafe(xmlText: string): void {
  const lower = xmlText.toLowerCase();
  if (lower.includes("<!doctype") || lower.includes("<!entity")) {
    throw new ValidationDomainError(
      "XML DOCTYPE/ENTITY declarations are forbidden in import files.",
      "XML_ENTITY_NOT_ALLOWED",
    );
  }
}

function isXmlWhitespaceOrEnd(ch: string | undefined): boolean {
  return ch === ">" || ch === "/" || ch === " " || ch === "\t" || ch === "\r" || ch === "\n";
}

function findTagEnd(xml: string, startAfterName: number): number {
  let quote: '"' | "'" | null = null;
  for (let i = startAfterName; i < xml.length; i += 1) {
    const ch = xml[i];
    if (quote !== null) {
      if (ch === quote) {
        quote = null;
      }
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === ">") {
      return i;
    }
  }
  return -1;
}

function findClosingTag(
  lowerXml: string,
  tagLower: string,
  fromIndex: number,
): { readonly closeStart: number; readonly closeEnd: number } | null {
  const prefix = `</${tagLower}`;
  let searchPos = fromIndex;
  while (searchPos < lowerXml.length) {
    const idx = lowerXml.indexOf(prefix, searchPos);
    if (idx < 0) {
      return null;
    }
    let after = idx + prefix.length;
    while (
      after < lowerXml.length &&
      (lowerXml[after] === " " ||
        lowerXml[after] === "\t" ||
        lowerXml[after] === "\r" ||
        lowerXml[after] === "\n")
    ) {
      after += 1;
    }
    if (lowerXml[after] === ">") {
      return { closeStart: idx, closeEnd: after };
    }
    searchPos = idx + 1;
  }
  return null;
}

function iterateXmlElements(
  xml: string,
  tagName: string,
): ReadonlyArray<{ readonly attrs: string; readonly body: string }> {
  const tagLower = tagName.toLowerCase();
  const lowerXml = xml.toLowerCase();
  const results: Array<{ readonly attrs: string; readonly body: string }> = [];
  let pos = 0;

  while (pos < xml.length) {
    const lt = lowerXml.indexOf(`<${tagLower}`, pos);
    if (lt < 0) {
      break;
    }
    const afterName = lt + 1 + tagLower.length;
    if (!isXmlWhitespaceOrEnd(xml[afterName])) {
      pos = lt + 1;
      continue;
    }
    const gt = findTagEnd(xml, afterName);
    if (gt < 0) {
      break;
    }
    const selfClosing = xml[gt - 1] === "/";
    const attrs = xml.slice(afterName, selfClosing ? gt - 1 : gt);
    if (selfClosing) {
      results.push({ attrs, body: "" });
      pos = gt + 1;
      continue;
    }
    const close = findClosingTag(lowerXml, tagLower, gt + 1);
    if (!close) {
      break;
    }
    results.push({ attrs, body: xml.slice(gt + 1, close.closeStart) });
    pos = close.closeEnd + 1;
  }

  return results;
}

function parseXmlAttr(attrs: string, attrName: string): string | null {
  const needle = attrName.toLowerCase();
  let i = 0;
  while (i < attrs.length) {
    while (i < attrs.length && /\s/.test(attrs[i] ?? "")) {
      i += 1;
    }
    const nameStart = i;
    while (i < attrs.length && !/[\s=/>]/.test(attrs[i] ?? "")) {
      i += 1;
    }
    const name = attrs.slice(nameStart, i).toLowerCase();
    while (i < attrs.length && /\s/.test(attrs[i] ?? "")) {
      i += 1;
    }
    if (attrs[i] !== "=") {
      i += 1;
      continue;
    }
    i += 1;
    while (i < attrs.length && /\s/.test(attrs[i] ?? "")) {
      i += 1;
    }
    const quote = attrs[i];
    if (quote !== '"' && quote !== "'") {
      continue;
    }
    i += 1;
    const valStart = i;
    const valEnd = attrs.indexOf(quote, valStart);
    if (valEnd < 0) {
      break;
    }
    const val = attrs.slice(valStart, valEnd);
    i = valEnd + 1;
    if (name === needle) {
      return val;
    }
  }
  return null;
}

function hasFormulaTag(xmlText: string): boolean {
  const lower = xmlText.toLowerCase();
  let pos = 0;
  while (pos < lower.length) {
    const idx = lower.indexOf("<f", pos);
    if (idx < 0) {
      return false;
    }
    if (isXmlWhitespaceOrEnd(lower[idx + 2])) {
      return true;
    }
    pos = idx + 2;
  }
  return false;
}

function parseZipCentralDirectory(zipBuffer: Buffer): readonly ZipCentralEntry[] {
  const minEocdOffset = Math.max(0, zipBuffer.length - 65557);
  let eocdOffset = -1;
  for (let offset = zipBuffer.length - 22; offset >= minEocdOffset; offset -= 1) {
    if (zipBuffer.readUInt32LE(offset) === 0x06054b50) {
      eocdOffset = offset;
      break;
    }
  }

  if (eocdOffset < 0) {
    throw new ValidationDomainError(
      "Invalid XLSX archive (missing central directory).",
      "INVALID_XLSX_ARCHIVE",
    );
  }

  const totalEntries = zipBuffer.readUInt16LE(eocdOffset + 10);
  const centralDirSize = zipBuffer.readUInt32LE(eocdOffset + 12);
  const centralDirOffset = zipBuffer.readUInt32LE(eocdOffset + 16);

  if (totalEntries > MAX_ZIP_ENTRIES) {
    throw new ValidationDomainError(
      `XLSX archive exceeds maximum entry count (${MAX_ZIP_ENTRIES}).`,
      "ZIP_ENTRY_LIMIT_EXCEEDED",
    );
  }

  if (centralDirOffset + centralDirSize > eocdOffset || centralDirOffset < 0) {
    throw new ValidationDomainError("Corrupted XLSX central directory.", "INVALID_XLSX_ARCHIVE");
  }

  const entries: ZipCentralEntry[] = [];
  let cursor = centralDirOffset;
  for (let i = 0; i < totalEntries; i += 1) {
    if (cursor + 46 > centralDirOffset + centralDirSize) {
      throw new ValidationDomainError(
        "Truncated XLSX central directory entry.",
        "INVALID_XLSX_ARCHIVE",
      );
    }
    if (zipBuffer.readUInt32LE(cursor) !== 0x02014b50) {
      throw new ValidationDomainError(
        "Invalid XLSX central directory signature.",
        "INVALID_XLSX_ARCHIVE",
      );
    }

    const compressionMethod = zipBuffer.readUInt16LE(cursor + 10);
    const compressedSize = zipBuffer.readUInt32LE(cursor + 20);
    const uncompressedSize = zipBuffer.readUInt32LE(cursor + 24);
    const fileNameLen = zipBuffer.readUInt16LE(cursor + 28);
    const extraLen = zipBuffer.readUInt16LE(cursor + 30);
    const commentLen = zipBuffer.readUInt16LE(cursor + 32);
    const localHeaderOffset = zipBuffer.readUInt32LE(cursor + 42);

    const nameEnd = cursor + 46 + fileNameLen;
    if (nameEnd > zipBuffer.length) {
      throw new ValidationDomainError("Malformed XLSX entry name.", "INVALID_XLSX_ARCHIVE");
    }

    const fileName = zipBuffer.subarray(cursor + 46, nameEnd).toString("utf8");
    const hasUnsafeControlChar = [...fileName].some((ch) => ch.charCodeAt(0) < 32);
    if (
      fileName.includes("..") ||
      fileName.startsWith("/") ||
      fileName.includes("\\") ||
      hasUnsafeControlChar
    ) {
      throw new ValidationDomainError(
        `Unsafe archive entry path "${fileName}".`,
        "ZIP_PATH_TRAVERSAL",
      );
    }

    const lowerFileName = fileName.toLowerCase();
    if (lowerFileName.includes("vbaproject") || lowerFileName.includes("macrosheets/")) {
      throw new ValidationDomainError(
        "Macro-enabled workbooks (vbaProject / XLM macrosheets) are forbidden.",
        "MACRO_WORKBOOK_REJECTED",
      );
    }

    entries.push({
      fileName,
      compressionMethod,
      compressedSize,
      uncompressedSize,
      localHeaderOffset,
    });

    cursor = nameEnd + extraLen + commentLen;
  }

  return entries;
}

function inflateZipEntry(
  zipBuffer: Buffer,
  entry: ZipCentralEntry,
  remainingBudget: number,
): Buffer {
  if (entry.localHeaderOffset + 30 > zipBuffer.length) {
    throw new ValidationDomainError("Invalid XLSX local header offset.", "INVALID_XLSX_ARCHIVE");
  }
  if (zipBuffer.readUInt32LE(entry.localHeaderOffset) !== 0x04034b50) {
    throw new ValidationDomainError("Invalid XLSX local file header.", "INVALID_XLSX_ARCHIVE");
  }

  const nameLen = zipBuffer.readUInt16LE(entry.localHeaderOffset + 26);
  const extraLen = zipBuffer.readUInt16LE(entry.localHeaderOffset + 28);
  const dataStart = entry.localHeaderOffset + 30 + nameLen + extraLen;
  const dataEnd = dataStart + entry.compressedSize;

  if (dataEnd > zipBuffer.length) {
    throw new ValidationDomainError("Corrupted XLSX entry bounds.", "INVALID_XLSX_ARCHIVE");
  }

  const compressedSlice = zipBuffer.subarray(dataStart, dataEnd);
  let output: Buffer;

  if (entry.compressionMethod === 0) {
    if (compressedSlice.length > remainingBudget) {
      throw new ValidationDomainError(
        `XLSX inflated content exceeds ${MAX_ZIP_INFLATED_BYTES} bytes.`,
        "ZIP_BOMB_DETECTED",
      );
    }
    output = Buffer.from(compressedSlice);
  } else if (entry.compressionMethod === 8) {
    try {
      output = inflateRawSync(compressedSlice, {
        maxOutputLength: Math.max(1, remainingBudget),
      });
    } catch {
      throw new ValidationDomainError(
        `XLSX archive failed bounded decompression (possible ZIP bomb).`,
        "ZIP_BOMB_DETECTED",
      );
    }
  } else {
    throw new ValidationDomainError(
      `Unsupported ZIP compression method (${entry.compressionMethod}).`,
      "UNSUPPORTED_ZIP_COMPRESSION",
    );
  }

  if (
    output.length > 32 * 1024 &&
    output.length / Math.max(1, compressedSlice.length) > MAX_ZIP_COMPRESSION_RATIO
  ) {
    throw new ValidationDomainError(
      `XLSX compression ratio exceeds ${MAX_ZIP_COMPRESSION_RATIO}:1 limit.`,
      "ZIP_BOMB_DETECTED",
    );
  }

  return output;
}

async function inflateZipEntryAsync(
  zipBuffer: Buffer,
  entry: ZipCentralEntry,
  remainingBudget: number,
): Promise<Buffer> {
  if (entry.localHeaderOffset + 30 > zipBuffer.length) {
    throw new ValidationDomainError("Invalid XLSX local header offset.", "INVALID_XLSX_ARCHIVE");
  }
  if (zipBuffer.readUInt32LE(entry.localHeaderOffset) !== 0x04034b50) {
    throw new ValidationDomainError("Invalid XLSX local file header.", "INVALID_XLSX_ARCHIVE");
  }

  const nameLen = zipBuffer.readUInt16LE(entry.localHeaderOffset + 26);
  const extraLen = zipBuffer.readUInt16LE(entry.localHeaderOffset + 28);
  const dataStart = entry.localHeaderOffset + 30 + nameLen + extraLen;
  const dataEnd = dataStart + entry.compressedSize;

  if (dataEnd > zipBuffer.length) {
    throw new ValidationDomainError("Corrupted XLSX entry bounds.", "INVALID_XLSX_ARCHIVE");
  }

  const compressedSlice = zipBuffer.subarray(dataStart, dataEnd);
  let output: Buffer;

  if (entry.compressionMethod === 0) {
    if (compressedSlice.length > remainingBudget) {
      throw new ValidationDomainError(
        `XLSX inflated content exceeds ${MAX_ZIP_INFLATED_BYTES} bytes.`,
        "ZIP_BOMB_DETECTED",
      );
    }
    output = Buffer.from(compressedSlice);
  } else if (entry.compressionMethod === 8) {
    try {
      output = await inflateRawAsync(compressedSlice, {
        maxOutputLength: Math.max(1, remainingBudget),
      });
    } catch {
      throw new ValidationDomainError(
        `XLSX archive failed bounded decompression (possible ZIP bomb).`,
        "ZIP_BOMB_DETECTED",
      );
    }
  } else {
    throw new ValidationDomainError(
      `Unsupported ZIP compression method (${entry.compressionMethod}).`,
      "UNSUPPORTED_ZIP_COMPRESSION",
    );
  }

  if (
    output.length > 32 * 1024 &&
    output.length / Math.max(1, compressedSlice.length) > MAX_ZIP_COMPRESSION_RATIO
  ) {
    throw new ValidationDomainError(
      `XLSX compression ratio exceeds ${MAX_ZIP_COMPRESSION_RATIO}:1 limit.`,
      "ZIP_BOMB_DETECTED",
    );
  }

  return output;
}

function colLettersToIndex(letters: string): number {
  let index = 0;
  for (let i = 0; i < letters.length; i += 1) {
    index = index * 26 + (letters.charCodeAt(i) - 64);
  }
  return index - 1;
}

function parseSharedStrings(xmlText: string): readonly string[] {
  assertXmlSafe(xmlText);
  const strings: string[] = [];
  for (const siEl of iterateXmlElements(xmlText, "si")) {
    const parts: string[] = [];
    for (const tEl of iterateXmlElements(siEl.body, "t")) {
      parts.push(decodeXmlEntities(tEl.body));
    }
    strings.push(parts.join(""));
  }
  return strings;
}

function resolveFirstWorksheetPath(
  entries: readonly ZipCentralEntry[],
  readEntryText: (name: string) => string | null,
): string {
  const entryNames = new Set(entries.map((e) => e.fileName));
  const workbookXml = readEntryText("xl/workbook.xml");
  const relsXml = readEntryText("xl/_rels/workbook.xml.rels");

  if (workbookXml && relsXml) {
    assertXmlSafe(workbookXml);
    assertXmlSafe(relsXml);
    const sheets = iterateXmlElements(workbookXml, "sheet");
    const relId = sheets[0] ? parseXmlAttr(sheets[0].attrs, "r:id") : null;
    if (relId) {
      const relationships = iterateXmlElements(relsXml, "Relationship");
      const matchRel = relationships.find((rel) => parseXmlAttr(rel.attrs, "Id") === relId);
      const target = matchRel ? parseXmlAttr(matchRel.attrs, "Target") : null;
      if (target) {
        const rawTarget = target.replace(/^\/+/, "");
        const candidate = rawTarget.startsWith("xl/") ? rawTarget : `xl/${rawTarget}`;
        if (entryNames.has(candidate)) {
          return candidate;
        }
      }
    }
  }

  if (entryNames.has("xl/worksheets/sheet1.xml")) {
    return "xl/worksheets/sheet1.xml";
  }

  const anySheet = entries.find((e) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(e.fileName));
  if (!anySheet) {
    throw new ValidationDomainError(
      "XLSX workbook does not contain a readable worksheet.",
      "WORKSHEET_NOT_FOUND",
    );
  }
  return anySheet.fileName;
}

function parseWorksheetXml(worksheetXml: string, sharedStrings: readonly string[]): string[][] {
  assertXmlSafe(worksheetXml);
  if (hasFormulaTag(worksheetXml)) {
    throw new ValidationDomainError(
      "Excel formulas (<f>) are strictly forbidden in import files. Paste values only.",
      "EXCEL_FORMULA_NOT_ALLOWED",
    );
  }

  const rawRows: string[][] = [];
  for (const rowEl of iterateXmlElements(worksheetXml, "row")) {
    const rowCells: string[] = [];
    let sequentialCol = 0;

    for (const cellEl of iterateXmlElements(rowEl.body, "c")) {
      const cellRef = parseXmlAttr(cellEl.attrs, "r");
      const colMatch = cellRef ? /^([A-Z]+)\d+$/i.exec(cellRef) : null;
      const colIdx = colMatch?.[1] ? colLettersToIndex(colMatch[1].toUpperCase()) : sequentialCol;
      if (!Number.isSafeInteger(colIdx) || colIdx < 0 || colIdx >= MAX_IMPORT_COLUMNS) {
        throw new ValidationDomainError(
          `Spreadsheet column count exceeds the maximum limit of ${MAX_IMPORT_COLUMNS} columns.`,
          "IMPORT_COLUMN_LIMIT_EXCEEDED",
        );
      }
      sequentialCol = colIdx + 1;

      const cellType = parseXmlAttr(cellEl.attrs, "t") ?? "n";

      let value = "";
      if (cellType === "inlineStr") {
        const parts: string[] = [];
        for (const tEl of iterateXmlElements(cellEl.body, "t")) {
          parts.push(decodeXmlEntities(tEl.body));
        }
        value = parts.join("");
      } else {
        const vEls = iterateXmlElements(cellEl.body, "v");
        const rawV = vEls[0] ? decodeXmlEntities(vEls[0].body) : "";
        if (cellType === "s") {
          const idx = Number.parseInt(rawV, 10);
          value = Number.isInteger(idx) && idx >= 0 ? (sharedStrings[idx] ?? "") : "";
        } else if (cellType === "b") {
          value = rawV === "1" ? "true" : "false";
        } else {
          value = rawV;
        }
      }

      while (rowCells.length <= colIdx) {
        rowCells.push("");
      }
      rowCells[colIdx] = value;
    }

    if (rowCells.some((cell) => cell.trim().length > 0)) {
      rawRows.push(rowCells);
      if (rawRows.length > MAX_IMPORT_ROWS + 1) {
        throw new ValidationDomainError(
          `Import row count exceeds the maximum limit of ${MAX_IMPORT_ROWS} rows per batch.`,
          "IMPORT_ROW_LIMIT_EXCEEDED",
        );
      }
    }
  }

  return rawRows;
}

function parseCsvText(csvBuffer: Buffer): string[][] {
  if (csvBuffer.includes(0x00)) {
    throw new ValidationDomainError("Binary NUL byte detected in CSV file.", "INVALID_CSV_FILE");
  }
  let text = csvBuffer.toString("utf8");
  if (text.includes("\ufffd")) {
    throw new ValidationDomainError("CSV file must be valid UTF-8 text.", "INVALID_CSV_ENCODING");
  }
  if (text.charCodeAt(0) === 0xfeff) {
    text = text.slice(1);
  }

  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i] ?? "";

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          currentCell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        currentCell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      currentRow.push(currentCell);
      if (currentRow.length >= MAX_IMPORT_COLUMNS) {
        throw new ValidationDomainError(
          `Spreadsheet column count exceeds the maximum limit of ${MAX_IMPORT_COLUMNS} columns.`,
          "IMPORT_COLUMN_LIMIT_EXCEEDED",
        );
      }
      currentCell = "";
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && text[i + 1] === "\n") {
        i += 1;
      }
      currentRow.push(currentCell);
      if (currentRow.some((cell) => cell.trim().length > 0)) {
        rows.push(currentRow);
        if (rows.length > MAX_IMPORT_ROWS + 1) {
          throw new ValidationDomainError(
            `Import row count exceeds the maximum limit of ${MAX_IMPORT_ROWS} rows per batch.`,
            "IMPORT_ROW_LIMIT_EXCEEDED",
          );
        }
      }
      currentRow = [];
      currentCell = "";
    } else {
      currentCell += ch;
    }
  }

  if (inQuotes) {
    throw new ValidationDomainError(
      "Malformed CSV: unterminated quoted field.",
      "INVALID_CSV_FILE",
    );
  }

  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(currentCell);
    if (currentRow.some((cell) => cell.trim().length > 0)) {
      rows.push(currentRow);
      if (rows.length > MAX_IMPORT_ROWS + 1) {
        throw new ValidationDomainError(
          `Import row count exceeds the maximum limit of ${MAX_IMPORT_ROWS} rows per batch.`,
          "IMPORT_ROW_LIMIT_EXCEEDED",
        );
      }
    }
  }

  return rows;
}

export function parseSpreadsheetBuffer(input: {
  readonly filename: string;
  readonly mimeType?: string;
  readonly buffer: Buffer;
}): ParsedSpreadsheet {
  if (input.buffer.length === 0 || input.buffer.length > MAX_IMPORT_FILE_BYTES) {
    throw new ValidationDomainError(
      `Import file size must be between 1 byte and ${MAX_IMPORT_FILE_BYTES} bytes.`,
      "INVALID_IMPORT_FILE_SIZE",
    );
  }

  const extension = extname(input.filename.trim()).toLowerCase();
  if (DISALLOWED_EXCEL_EXTENSIONS.has(extension)) {
    throw new ValidationDomainError(
      `Macro-enabled spreadsheet "${extension}" is not permitted. Use .xlsx or .csv.`,
      "DISALLOWED_FILE_TYPE",
    );
  }

  if (extension !== ".xlsx" && extension !== ".csv") {
    throw new ValidationDomainError(
      "Only .xlsx and UTF-8 .csv spreadsheets are supported.",
      "DISALLOWED_FILE_TYPE",
    );
  }

  const isZipHeader =
    input.buffer.length >= 4 &&
    input.buffer[0] === 0x50 &&
    input.buffer[1] === 0x4b &&
    input.buffer[2] === 0x03 &&
    input.buffer[3] === 0x04;

  let format: "xlsx" | "csv";
  let rawMatrix: string[][];

  if (extension === ".xlsx") {
    if (input.mimeType === "text/csv" || input.mimeType === "application/csv") {
      throw new ValidationDomainError(
        "File extension .xlsx does not match CSV MIME type.",
        "DISALLOWED_FILE_TYPE",
      );
    }
    if (!isZipHeader) {
      throw new ValidationDomainError(
        "File content is not a valid .xlsx archive.",
        "INVALID_XLSX_ARCHIVE",
      );
    }
    format = "xlsx";
    const entries = parseZipCentralDirectory(input.buffer);
    let remainingBudget = MAX_ZIP_INFLATED_BYTES;
    const entryMap = new Map(entries.map((e) => [e.fileName, e]));

    const readEntryText = (entryName: string): string | null => {
      const entry = entryMap.get(entryName);
      if (!entry) {
        return null;
      }
      const inflated = inflateZipEntry(input.buffer, entry, remainingBudget);
      remainingBudget -= inflated.length;
      return inflated.toString("utf8");
    };

    const sharedStringsXml = readEntryText("xl/sharedStrings.xml");
    const sharedStrings = sharedStringsXml ? parseSharedStrings(sharedStringsXml) : [];
    const worksheetPath = resolveFirstWorksheetPath(entries, readEntryText);
    const worksheetXml = readEntryText(worksheetPath);
    if (!worksheetXml) {
      throw new ValidationDomainError(
        "Worksheet XML could not be extracted.",
        "WORKSHEET_NOT_FOUND",
      );
    }
    rawMatrix = parseWorksheetXml(worksheetXml, sharedStrings);
  } else {
    if (isZipHeader) {
      throw new ValidationDomainError(
        "Binary archive content cannot be uploaded as .csv.",
        "INVALID_CSV_FILE",
      );
    }
    format = "csv";
    rawMatrix = parseCsvText(input.buffer);
  }

  if (rawMatrix.length < 2) {
    throw new ValidationDomainError(
      "Spreadsheet must contain a header row and at least one data row.",
      "EMPTY_IMPORT_FILE",
    );
  }

  const dataRowCount = rawMatrix.length - 1;
  if (dataRowCount > MAX_IMPORT_ROWS) {
    throw new ValidationDomainError(
      `Import row count (${dataRowCount}) exceeds the maximum limit of ${MAX_IMPORT_ROWS} rows per batch.`,
      "IMPORT_ROW_LIMIT_EXCEEDED",
    );
  }

  const headerRow = rawMatrix[0] ?? [];
  const headers = headerRow.map((h) => h.trim().toLowerCase());
  const seenHeaders = new Set<string>();
  for (const h of headers) {
    if (!h) {
      throw new ValidationDomainError("Header columns cannot be blank.", "INVALID_IMPORT_HEADERS");
    }
    if (seenHeaders.has(h)) {
      throw new ValidationDomainError(
        `Duplicate column header "${h}" found.`,
        "DUPLICATE_IMPORT_HEADER",
      );
    }
    seenHeaders.add(h);
  }

  const rows = rawMatrix.slice(1).map((rowValues, idx) => {
    const cells: Record<string, string> = {};
    for (let col = 0; col < headers.length; col += 1) {
      const header = headers[col];
      if (!header) {
        continue;
      }
      const rawCell = rowValues[col] ?? "";
      cells[header] = rawCell.trim();
    }
    return {
      rowNumber: idx + 2,
      cells,
    };
  });

  return { format, headers, rows };
}

export async function parseSpreadsheetBufferAsync(input: {
  readonly filename: string;
  readonly mimeType?: string;
  readonly buffer: Buffer;
}): Promise<ParsedSpreadsheet> {
  if (input.buffer.length === 0 || input.buffer.length > MAX_IMPORT_FILE_BYTES) {
    throw new ValidationDomainError(
      `Import file size must be between 1 byte and ${MAX_IMPORT_FILE_BYTES} bytes.`,
      "INVALID_IMPORT_FILE_SIZE",
    );
  }

  const extension = extname(input.filename.trim()).toLowerCase();
  if (DISALLOWED_EXCEL_EXTENSIONS.has(extension)) {
    throw new ValidationDomainError(
      `Macro-enabled spreadsheet "${extension}" is not permitted. Use .xlsx or .csv.`,
      "DISALLOWED_FILE_TYPE",
    );
  }

  if (extension !== ".xlsx" && extension !== ".csv") {
    throw new ValidationDomainError(
      "Only .xlsx and UTF-8 .csv spreadsheets are supported.",
      "DISALLOWED_FILE_TYPE",
    );
  }

  const isZipHeader =
    input.buffer.length >= 4 &&
    input.buffer[0] === 0x50 &&
    input.buffer[1] === 0x4b &&
    input.buffer[2] === 0x03 &&
    input.buffer[3] === 0x04;

  let format: "xlsx" | "csv";
  let rawMatrix: string[][];

  if (extension === ".xlsx") {
    if (input.mimeType === "text/csv" || input.mimeType === "application/csv") {
      throw new ValidationDomainError(
        "File extension .xlsx does not match CSV MIME type.",
        "DISALLOWED_FILE_TYPE",
      );
    }
    if (!isZipHeader) {
      throw new ValidationDomainError(
        "File content is not a valid .xlsx archive.",
        "INVALID_XLSX_ARCHIVE",
      );
    }
    format = "xlsx";
    const entries = parseZipCentralDirectory(input.buffer);
    let remainingBudget = MAX_ZIP_INFLATED_BYTES;
    const entryMap = new Map(entries.map((e) => [e.fileName, e]));

    const readEntryTextAsync = async (entryName: string): Promise<string | null> => {
      const entry = entryMap.get(entryName);
      if (!entry) {
        return null;
      }
      const inflated = await inflateZipEntryAsync(input.buffer, entry, remainingBudget);
      remainingBudget -= inflated.length;
      return inflated.toString("utf8");
    };

    const sharedStringsXml = await readEntryTextAsync("xl/sharedStrings.xml");
    const sharedStrings = sharedStringsXml ? parseSharedStrings(sharedStringsXml) : [];
    const workbookXml = await readEntryTextAsync("xl/workbook.xml");
    const relsXml = await readEntryTextAsync("xl/_rels/workbook.xml.rels");
    const worksheetPath = resolveFirstWorksheetPath(entries, (name) => {
      if (name === "xl/workbook.xml") return workbookXml;
      if (name === "xl/_rels/workbook.xml.rels") return relsXml;
      return null;
    });
    const worksheetXml = await readEntryTextAsync(worksheetPath);
    if (!worksheetXml) {
      throw new ValidationDomainError(
        "Worksheet XML could not be extracted.",
        "WORKSHEET_NOT_FOUND",
      );
    }
    rawMatrix = parseWorksheetXml(worksheetXml, sharedStrings);
  } else {
    if (isZipHeader) {
      throw new ValidationDomainError(
        "Binary archive content cannot be uploaded as .csv.",
        "INVALID_CSV_FILE",
      );
    }
    format = "csv";
    rawMatrix = parseCsvText(input.buffer);
  }

  if (rawMatrix.length < 2) {
    throw new ValidationDomainError(
      "Spreadsheet must contain a header row and at least one data row.",
      "EMPTY_IMPORT_FILE",
    );
  }

  const dataRowCount = rawMatrix.length - 1;
  if (dataRowCount > MAX_IMPORT_ROWS) {
    throw new ValidationDomainError(
      `Import row count (${dataRowCount}) exceeds the maximum limit of ${MAX_IMPORT_ROWS} rows per batch.`,
      "IMPORT_ROW_LIMIT_EXCEEDED",
    );
  }

  const headerRow = rawMatrix[0] ?? [];
  const headers = headerRow.map((h) => h.trim().toLowerCase());
  const seenHeaders = new Set<string>();
  for (const h of headers) {
    if (!h) {
      throw new ValidationDomainError("Header columns cannot be blank.", "INVALID_IMPORT_HEADERS");
    }
    if (seenHeaders.has(h)) {
      throw new ValidationDomainError(
        `Duplicate column header "${h}" found.`,
        "DUPLICATE_IMPORT_HEADER",
      );
    }
    seenHeaders.add(h);
  }

  const rows = rawMatrix.slice(1).map((rowValues, idx) => {
    const cells: Record<string, string> = {};
    for (let col = 0; col < headers.length; col += 1) {
      const header = headers[col];
      if (!header) {
        continue;
      }
      const rawCell = rowValues[col] ?? "";
      cells[header] = rawCell.trim();
    }
    return {
      rowNumber: idx + 2,
      cells,
    };
  });

  return { format, headers, rows };
}
