import { Noto_Sans, Noto_Sans_Myanmar } from "next/font/google";

/**
 * Single unified Noto Sans font family across English and Myanmar (`Liquid Mist v3.5.1`).
 *
 * Google Fonts publishes Latin/digits (`Noto_Sans`, variable `100..900`, normal + italic)
 * and Myanmar Unicode (`Noto_Sans_Myanmar`, variable `100..900`, `U+1000–109F` + Extended)
 * as separate subset artifacts. Both variables compose into `--font-family-base` so every
 * element uses one identical font declaration with zero language-based family switching
 * and zero synthetic bold/italic distortion.
 */
export const notoSans = Noto_Sans({
  subsets: ["latin"],
  style: ["normal", "italic"],
  display: "swap",
  variable: "--font-noto-sans",
});

export const notoSansMyanmar = Noto_Sans_Myanmar({
  subsets: ["myanmar"],
  display: "swap",
  variable: "--font-noto-sans-myanmar",
  adjustFontFallback: false,
});

export const webFontVariablesClassName = `${notoSans.variable} ${notoSansMyanmar.variable}`;
