import {
  BarcodeFormat,
  BinaryBitmap,
  DecodeHintType,
  GlobalHistogramBinarizer,
  HTMLCanvasElementLuminanceSource,
  HybridBinarizer,
  MultiFormatReader,
  type LuminanceSource,
} from "@zxing/library";

export interface BrowserDetectedBarcode {
  readonly rawValue?: string;
}

export interface BrowserBarcodeDetector {
  detect(
    source: HTMLVideoElement | HTMLCanvasElement | ImageBitmap,
  ): Promise<readonly BrowserDetectedBarcode[]>;
}

export interface BrowserBarcodeDetectorConstructor {
  new (options?: { readonly formats?: readonly string[] }): BrowserBarcodeDetector;
  getSupportedFormats?: () => Promise<readonly string[]>;
}

export const PREFERRED_NATIVE_BARCODE_FORMATS = [
  "ean_13",
  "ean_8",
  "upc_a",
  "upc_e",
  "code_128",
  "code_39",
  "code_93",
  "itf",
  "codabar",
  "qr_code",
] as const;

const ZXING_FORMATS: readonly BarcodeFormat[] = [
  BarcodeFormat.EAN_13,
  BarcodeFormat.EAN_8,
  BarcodeFormat.UPC_A,
  BarcodeFormat.UPC_E,
  BarcodeFormat.CODE_128,
  BarcodeFormat.CODE_39,
  BarcodeFormat.CODE_93,
  BarcodeFormat.ITF,
  BarcodeFormat.CODABAR,
  BarcodeFormat.QR_CODE,
];

export function getBarcodeDetectorCtor(): BrowserBarcodeDetectorConstructor | null {
  if (typeof window === "undefined") {
    return null;
  }
  const win = window as Window & { BarcodeDetector?: BrowserBarcodeDetectorConstructor };
  return typeof win.BarcodeDetector === "function" ? win.BarcodeDetector : null;
}

export async function createNativeBarcodeDetector(): Promise<BrowserBarcodeDetector | null> {
  const DetectorCtor = getBarcodeDetectorCtor();
  if (!DetectorCtor) {
    return null;
  }
  try {
    let formats: readonly string[] = PREFERRED_NATIVE_BARCODE_FORMATS;
    if (typeof DetectorCtor.getSupportedFormats === "function") {
      const browserFormats = await DetectorCtor.getSupportedFormats();
      const filtered = PREFERRED_NATIVE_BARCODE_FORMATS.filter((fmt) =>
        browserFormats.includes(fmt),
      );
      if (filtered.length > 0) {
        formats = filtered;
      }
    }
    return new DetectorCtor({ formats });
  } catch {
    return null;
  }
}

export function createZxingBarcodeReader(): MultiFormatReader {
  const reader = new MultiFormatReader();
  const hints = new Map<DecodeHintType, unknown>();
  hints.set(DecodeHintType.POSSIBLE_FORMATS, [...ZXING_FORMATS]);
  hints.set(DecodeHintType.TRY_HARDER, true);
  reader.setHints(hints);
  return reader;
}

export function decodeFromLuminanceSource(
  source: LuminanceSource,
  reader: MultiFormatReader = createZxingBarcodeReader(),
): string | null {
  const binarizers = [new HybridBinarizer(source), new GlobalHistogramBinarizer(source)];
  for (const binarizer of binarizers) {
    try {
      const result = reader.decodeWithState(new BinaryBitmap(binarizer));
      const text = result.getText().trim();
      if (text.length > 0) {
        return text;
      }
    } catch {
      // Continue trying alternate binarizer.
    } finally {
      reader.reset();
    }
  }
  return null;
}

export function decodeBarcodeFromCanvas(
  canvas: HTMLCanvasElement,
  reader: MultiFormatReader = createZxingBarcodeReader(),
): string | null {
  if (canvas.width <= 0 || canvas.height <= 0) {
    return null;
  }
  const normalHit = decodeFromLuminanceSource(new HTMLCanvasElementLuminanceSource(canvas), reader);
  if (normalHit) {
    return normalHit;
  }
  return decodeFromLuminanceSource(new HTMLCanvasElementLuminanceSource(canvas, true), reader);
}

export async function decodeBarcodeFromVideoFrame(
  video: HTMLVideoElement,
  scratchCanvas: HTMLCanvasElement,
  rotatedCanvas: HTMLCanvasElement,
  nativeDetector: BrowserBarcodeDetector | null,
  zxingReader: MultiFormatReader,
  checkVerticalOrientation: boolean = false,
): Promise<string | null> {
  if (video.videoWidth <= 0 || video.videoHeight <= 0) {
    return null;
  }

  if (nativeDetector) {
    const nativeHits = await nativeDetector.detect(video).catch(() => []);
    const raw = nativeHits.find((item) => Boolean(item.rawValue?.trim()))?.rawValue?.trim();
    if (raw) {
      return raw;
    }
  }

  // Extract center scan-guide region at sharp 1:1 camera pixels (capped at 1280px)
  // so thin 1D EAN/UPC/Code-128 bars are never blurred by full-frame downscaling.
  const srcCropW = Math.max(1, Math.round(video.videoWidth * 0.84));
  const srcCropH = Math.max(1, Math.round(video.videoHeight * 0.56));
  const srcStartX = Math.floor((video.videoWidth - srcCropW) / 2);
  const srcStartY = Math.floor((video.videoHeight - srcCropH) / 2);

  const scale = Math.min(1, 1280 / Math.max(srcCropW, srcCropH, 1));
  const targetW = Math.max(1, Math.round(srcCropW * scale));
  const targetH = Math.max(1, Math.round(srcCropH * scale));

  if (scratchCanvas.width !== targetW || scratchCanvas.height !== targetH) {
    scratchCanvas.width = targetW;
    scratchCanvas.height = targetH;
  }
  const ctx = scratchCanvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) {
    return null;
  }
  ctx.drawImage(video, srcStartX, srcStartY, srcCropW, srcCropH, 0, 0, targetW, targetH);

  const horizontalHit = decodeBarcodeFromCanvas(scratchCanvas, zxingReader);
  if (horizontalHit) {
    return horizontalHit;
  }

  if (checkVerticalOrientation) {
    if (rotatedCanvas.width !== targetH || rotatedCanvas.height !== targetW) {
      rotatedCanvas.width = targetH;
      rotatedCanvas.height = targetW;
    }
    const rotCtx = rotatedCanvas.getContext("2d", { willReadFrequently: true });
    if (rotCtx) {
      rotCtx.save();
      rotCtx.translate(rotatedCanvas.width, 0);
      rotCtx.rotate(Math.PI / 2);
      rotCtx.drawImage(scratchCanvas, 0, 0);
      rotCtx.restore();
      const verticalHit = decodeBarcodeFromCanvas(rotatedCanvas, zxingReader);
      if (verticalHit) {
        return verticalHit;
      }
    }
  }

  return null;
}
