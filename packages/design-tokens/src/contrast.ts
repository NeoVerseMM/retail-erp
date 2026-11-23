export interface RgbColor {
  readonly r: number;
  readonly g: number;
  readonly b: number;
}

const HEX_COLOR_RE = /^#([0-9a-fA-F]{6})$/;

/** Parses a 6-digit `#RRGGBB` hex color into 0-255 sRGB channel integers. */
export function hexToRgb(hex: string): RgbColor {
  const match = HEX_COLOR_RE.exec(hex.trim());
  if (!match || !match[1]) {
    throw new Error(`Invalid 6-digit hex color: "${hex}"`);
  }
  const value = Number.parseInt(match[1], 16);
  return {
    r: (value >> 16) & 0xff,
    g: (value >> 8) & 0xff,
    b: value & 0xff,
  };
}

function linearizeChannel(channel8Bit: number): number {
  const srgb = channel8Bit / 255;
  return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
}

/** Computes WCAG 2.1 relative luminance in `[0, 1]` from a `#RRGGBB` hex string. */
export function relativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  return 0.2126 * linearizeChannel(r) + 0.7152 * linearizeChannel(g) + 0.0722 * linearizeChannel(b);
}

/** Computes WCAG 2.1 contrast ratio (`1.0` to `21.0`) between foreground and background colors. */
export function contrastRatio(foregroundHex: string, backgroundHex: string): number {
  const lumA = relativeLuminance(foregroundHex);
  const lumB = relativeLuminance(backgroundHex);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

/** Formats a `#RRGGBB` color as space-separated RGB channels (`R G B`) for CSS `rgb()`. */
export function toRgbChannels(hex: string): string {
  const { r, g, b } = hexToRgb(hex);
  return `${r} ${g} ${b}`;
}

/** Formats a `#RRGGBB` color as uppercase Dart `Color(0xFFRRGGBB)` literal. */
export function toDartColorLiteral(hex: string): string {
  const match = HEX_COLOR_RE.exec(hex.trim());
  if (!match || !match[1]) {
    throw new Error(`Invalid 6-digit hex color: "${hex}"`);
  }
  return `Color(0xFF${match[1].toUpperCase()})`;
}
