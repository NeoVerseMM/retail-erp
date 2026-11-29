import {
  BarcodeFormat,
  type EncodeHintType,
  MultiFormatWriter,
  RGBLuminanceSource,
} from "@zxing/library";
import { describe, expect, it } from "vitest";
import { createZxingBarcodeReader, decodeFromLuminanceSource } from "./barcode-decoder";

const EAN_L_CODES = [
  "0001101",
  "0011001",
  "0010011",
  "0111101",
  "0100011",
  "0110001",
  "0101111",
  "0111011",
  "0110111",
  "0001011",
] as const;

function buildUpcEan13LuminanceSource(digits12WithLeadingZero: string): RGBLuminanceSource {
  // Leading digit 0 uses LLLLLL on left half and RRRRRR (bitwise complement of L) on right half.
  const left = digits12WithLeadingZero.slice(1, 7);
  const right = digits12WithLeadingZero.slice(7, 13);
  const leftBits = [...left].map((d) => EAN_L_CODES[Number(d)]!).join("");
  const rightBits = [...right]
    .map((d) => [...EAN_L_CODES[Number(d)]!].map((bit) => (bit === "1" ? "0" : "1")).join(""))
    .join("");
  const pattern = `${"0".repeat(12)}101${leftBits}01010${rightBits}101${"0".repeat(12)}`;
  const barScale = 3;
  const width = pattern.length * barScale;
  const height = 80;
  const luminances = new Uint8ClampedArray(width * height).fill(255);
  for (let i = 0; i < pattern.length; i += 1) {
    if (pattern[i] === "1") {
      for (let y = 10; y < height - 10; y += 1) {
        for (let dx = 0; dx < barScale; dx += 1) {
          luminances[y * width + i * barScale + dx] = 0;
        }
      }
    }
  }
  return new RGBLuminanceSource(luminances, width, height);
}

function buildQrLuminanceSource(contents: string, size: number): RGBLuminanceSource {
  const writer = new MultiFormatWriter();
  const matrix = writer.encode(
    contents,
    BarcodeFormat.QR_CODE,
    size,
    size,
    new Map<EncodeHintType, unknown>(),
  );
  const luminances = new Uint8ClampedArray(size * size);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      luminances[y * size + x] = matrix.get(x, y) ? 0 : 255;
    }
  }
  return new RGBLuminanceSource(luminances, size, size);
}

describe("barcode-decoder", () => {
  it("decodes 1D UPC-A/EAN and 2D QR barcodes purely in JS for HTTP/mobile camera fallback", () => {
    const reader = createZxingBarcodeReader();

    const upcSource = buildUpcEan13LuminanceSource("0123456789012");
    expect(decodeFromLuminanceSource(upcSource, reader)).toBe("123456789012");

    const qrSource = buildQrLuminanceSource("8859990001112", 240);
    expect(decodeFromLuminanceSource(qrSource, reader)).toBe("8859990001112");
  });
});
