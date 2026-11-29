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

function renderRotatedScaledCanvas(
  source: CanvasImageSource,
  srcWidth: number,
  srcHeight: number,
  maxDim: number,
  rotateQuarterTurns: 0 | 1,
): HTMLCanvasElement | null {
  if (typeof document === "undefined") {
    return null;
  }
  const scale = Math.min(1, maxDim / Math.max(srcWidth, srcHeight, 1));
  const drawW = Math.max(1, Math.round(srcWidth * scale));
  const drawH = Math.max(1, Math.round(srcHeight * scale));

  const canvas = document.createElement("canvas");
  canvas.width = rotateQuarterTurns === 1 ? drawH : drawW;
  canvas.height = rotateQuarterTurns === 1 ? drawW : drawH;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) {
    return null;
  }

  if (rotateQuarterTurns === 1) {
    ctx.translate(canvas.width, 0);
    ctx.rotate(Math.PI / 2);
  }
  ctx.drawImage(source, 0, 0, drawW, drawH);
  return canvas;
}

function renderCenterCropCanvas(sourceCanvas: HTMLCanvasElement): HTMLCanvasElement | null {
  if (typeof document === "undefined") {
    return null;
  }
  const cropW = Math.max(1, Math.round(sourceCanvas.width * 0.72));
  const cropH = Math.max(1, Math.round(sourceCanvas.height * 0.55));
  const startX = Math.floor((sourceCanvas.width - cropW) / 2);
  const startY = Math.floor((sourceCanvas.height - cropH) / 2);

  const cropped = document.createElement("canvas");
  cropped.width = cropW;
  cropped.height = cropH;
  const ctx = cropped.getContext("2d", { willReadFrequently: true });
  if (!ctx) {
    return null;
  }
  ctx.drawImage(sourceCanvas, startX, startY, cropW, cropH, 0, 0, cropW, cropH);
  return cropped;
}

/**
 * Decodes a 1D/2D barcode from an uploaded or phone-captured image (`File` / `Blob`)
 * entirely client-side — works on plain HTTP LAN IPs as well as HTTPS/localhost.
 */
export async function decodeBarcodeFromImageFile(file: File): Promise<string | null> {
  const nativeDetector = await createNativeBarcodeDetector();
  const zxingReader = createZxingBarcodeReader();

  let imageSource: CanvasImageSource | null = null;
  let width = 0;
  let height = 0;
  let objectUrl: string | null = null;
  let bitmapToClose: ImageBitmap | null = null;

  try {
    if (typeof createImageBitmap === "function") {
      try {
        const bitmap = await createImageBitmap(file);
        bitmapToClose = bitmap;
        imageSource = bitmap;
        width = bitmap.width;
        height = bitmap.height;

        if (nativeDetector) {
          const nativeHits = await nativeDetector.detect(bitmap).catch(() => []);
          const raw = nativeHits.find((item) => Boolean(item.rawValue?.trim()))?.rawValue?.trim();
          if (raw) {
            return raw;
          }
        }
      } catch {
        imageSource = null;
      }
    }

    if (!imageSource) {
      objectUrl = URL.createObjectURL(file);
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error("Image load failed"));
        el.src = objectUrl!;
      });
      imageSource = img;
      width = img.naturalWidth || img.width;
      height = img.naturalHeight || img.height;
    }

    if (width <= 0 || height <= 0) {
      return null;
    }

    const scales = [1600, 1024] as const;
    const rotations = [0, 1] as const;

    for (const maxDim of scales) {
      for (const rot of rotations) {
        const canvas = renderRotatedScaledCanvas(imageSource, width, height, maxDim, rot);
        if (!canvas) {
          continue;
        }
        if (nativeDetector) {
          const nativeHits = await nativeDetector.detect(canvas).catch(() => []);
          const raw = nativeHits.find((item) => Boolean(item.rawValue?.trim()))?.rawValue?.trim();
          if (raw) {
            return raw;
          }
        }
        const zxingHit = decodeBarcodeFromCanvas(canvas, zxingReader);
        if (zxingHit) {
          return zxingHit;
        }
        const cropped = renderCenterCropCanvas(canvas);
        if (cropped) {
          const cropHit = decodeBarcodeFromCanvas(cropped, zxingReader);
          if (cropHit) {
            return cropHit;
          }
        }
      }
    }

    return null;
  } finally {
    if (bitmapToClose && typeof bitmapToClose.close === "function") {
      bitmapToClose.close();
    }
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  }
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
