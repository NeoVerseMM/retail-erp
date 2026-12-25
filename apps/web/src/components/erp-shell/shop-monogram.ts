import { containsMyanmarScript } from "@/i18n/helpers";

const COMBINING_MARK_ONLY_PATTERN = /^\p{M}+$/u;

function extractOrthographicClusters(word: string, isMyanmarWord: boolean): readonly string[] {
  if (!word) {
    return [];
  }

  if (typeof Intl !== "undefined" && typeof Intl.Segmenter === "function") {
    const segmenter = new Intl.Segmenter(isMyanmarWord ? "my" : "en", {
      granularity: "grapheme",
    });
    const segments = Array.from(segmenter.segment(word), (entry) => entry.segment);
    if (!isMyanmarWord) {
      return segments;
    }

    // UAX #29 breaks certain Myanmar spacing combining marks (e.g. U+1038 visarga `း`,
    // U+102C `ာ`, U+102B `ါ`) into separate grapheme segments. Merge immediate trailing
    // pure-mark segments so orthographic initials like `ဦး`, `အော`, and `ဒေါ်` stay intact.
    const clusters: string[] = [];
    for (const segment of segments) {
      if (clusters.length > 0 && COMBINING_MARK_ONLY_PATTERN.test(segment)) {
        clusters[clusters.length - 1] = `${clusters[clusters.length - 1]}${segment}`;
      } else {
        clusters.push(segment);
      }
    }
    return clusters;
  }

  return Array.from(word);
}

/**
 * Derives a compact 1–2 grapheme monogram for shop avatars using `Intl.Segmenter`,
 * preserving Myanmar orthographic clusters without mid-grapheme splitting.
 */
export function getShopMonogram(name: string): string {
  const cleaned = name.trim();
  const words = cleaned.split(/\s+/).filter((word) => word.length > 0);
  if (words.length === 0) {
    return "ER";
  }

  if (containsMyanmarScript(cleaned)) {
    const clusters = words
      .slice(0, 2)
      .map((word) => {
        const wordHasMyanmar = containsMyanmarScript(word);
        const first = extractOrthographicClusters(word, wordHasMyanmar)[0] ?? "";
        return wordHasMyanmar ? first : first.toUpperCase();
      })
      .filter(Boolean);
    const firstCluster = clusters[0];
    if (firstCluster) {
      const combined = clusters.join("");
      return combined.length <= 4 ? combined : firstCluster;
    }
    return "ER";
  }

  if (words.length >= 2) {
    const first = extractOrthographicClusters(words[0] ?? "", false)[0] ?? "";
    const second = extractOrthographicClusters(words[1] ?? "", false)[0] ?? "";
    const combined = `${first}${second}`.toUpperCase();
    return combined || "ER";
  }

  const singleClusters = extractOrthographicClusters(words[0] ?? "", false);
  const singleMonogram = singleClusters.slice(0, 2).join("").toUpperCase();
  return singleMonogram || "ER";
}
