export const ALLOWED_LOGO_MIME_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
export const MAX_LOGO_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_LOGO_DIMENSION = 256;
export const MAX_LOGO_DATA_URL_LENGTH = 136_000;

const DATA_URL_RE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/;

export type LogoValidationErrorCode = "invalid-type" | "too-large" | "process-error";

export function isValidShopLogoDataUrl(url: string | null | undefined): url is string {
  if (typeof url !== "string") {
    return false;
  }
  const trimmed = url.trim();
  return (
    trimmed.length > 0 && trimmed.length <= MAX_LOGO_DATA_URL_LENGTH && DATA_URL_RE.test(trimmed)
  );
}

export function validateLogoFile(
  file: Pick<File, "type" | "size">,
): "invalid-type" | "too-large" | null {
  if (!(ALLOWED_LOGO_MIME_TYPES as readonly string[]).includes(file.type)) {
    return "invalid-type";
  }
  if (file.size <= 0) {
    return "invalid-type";
  }
  if (file.size > MAX_LOGO_FILE_BYTES) {
    return "too-large";
  }
  return null;
}

export function computeScaledDimensions(
  width: number,
  height: number,
  maxDimension: number = MAX_LOGO_DIMENSION,
): { readonly width: number; readonly height: number } {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new Error("Invalid image dimensions.");
  }
  if (width <= maxDimension && height <= maxDimension) {
    return {
      width: Math.max(1, Math.round(width)),
      height: Math.max(1, Math.round(height)),
    };
  }
  const scale = maxDimension / Math.max(width, height);
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

interface LoadedImageSource {
  readonly source: CanvasImageSource;
  readonly width: number;
  readonly height: number;
  readonly cleanup: () => void;
}

async function loadImageSource(file: File): Promise<LoadedImageSource> {
  if (typeof createImageBitmap === "function") {
    const bitmap = await createImageBitmap(file);
    return {
      source: bitmap,
      width: bitmap.width,
      height: bitmap.height,
      cleanup: () => {
        if (typeof bitmap.close === "function") {
          bitmap.close();
        }
      },
    };
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error("Failed to decode image."));
      element.src = objectUrl;
    });
    return {
      source: img,
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      cleanup: () => URL.revokeObjectURL(objectUrl),
    };
  } catch (error) {
    URL.revokeObjectURL(objectUrl);
    throw error;
  }
}

export async function resizeImageFileToLogoDataUrl(file: File): Promise<string> {
  const validationError = validateLogoFile(file);
  if (validationError) {
    throw new Error(validationError);
  }

  const loaded = await loadImageSource(file);
  try {
    const { width, height } = computeScaledDimensions(loaded.width, loaded.height);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) {
      throw new Error("Canvas 2D context unavailable.");
    }
    context.clearRect(0, 0, width, height);
    context.drawImage(loaded.source, 0, 0, width, height);

    const pngCandidate = canvas.toDataURL("image/png");
    if (isValidShopLogoDataUrl(pngCandidate)) {
      return pngCandidate;
    }

    for (const quality of [0.9, 0.8, 0.65] as const) {
      const webpCandidate = canvas.toDataURL("image/webp", quality);
      if (isValidShopLogoDataUrl(webpCandidate)) {
        return webpCandidate;
      }
    }

    for (const quality of [0.88, 0.75, 0.6] as const) {
      const jpegCandidate = canvas.toDataURL("image/jpeg", quality);
      if (isValidShopLogoDataUrl(jpegCandidate)) {
        return jpegCandidate;
      }
    }

    throw new Error("Processed logo exceeds maximum size.");
  } finally {
    loaded.cleanup();
  }
}
