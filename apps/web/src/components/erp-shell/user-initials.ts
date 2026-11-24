export interface UserInitialsResult {
  readonly initials: string;
  readonly isMyanmar: boolean;
}

const MYANMAR_SCRIPT_PATTERN = /\p{Script=Myanmar}/u;
const COMBINING_MARK_ONLY_PATTERN = /^\p{M}+$/u;

function extractFirstOrthographicCluster(word: string, isMyanmarWord: boolean): string {
  if (!word) {
    return "";
  }

  if (typeof Intl !== "undefined" && typeof Intl.Segmenter === "function") {
    const segmenter = new Intl.Segmenter(isMyanmarWord ? "my" : "en", {
      granularity: "grapheme",
    });
    const segments = Array.from(segmenter.segment(word), (entry) => entry.segment);
    const first = segments[0];
    if (!first) {
      return "";
    }

    if (!isMyanmarWord) {
      return first;
    }

    // UAX #29 breaks certain Myanmar spacing combining marks (e.g. U+1038 visarga `း`,
    // U+102C `ာ`, U+102B `ါ`) into separate grapheme segments. Merge immediate trailing
    // pure-mark segments so orthographic initials like `ဦး`, `အော`, and `ဒေါ်` stay intact.
    let cluster = first;
    for (let index = 1; index < segments.length; index += 1) {
      const nextSegment = segments[index];
      if (nextSegment && COMBINING_MARK_ONLY_PATTERN.test(nextSegment)) {
        cluster += nextSegment;
      } else {
        break;
      }
    }
    return cluster;
  }

  return Array.from(word)[0] ?? "";
}

/**
 * Derives compact 1–2 token avatar initials from a staff user's display name or email.
 * Strips parenthetical role suffixes (e.g. `(Duwun Star Owner)`), preserves Myanmar
 * orthographic clusters without mid-grapheme splitting, and bounds UTF-16 length so
 * initials fit comfortably inside a `32px` circular avatar.
 */
export function getUserInitials(
  fullName?: string | null,
  email?: string | null,
): UserInitialsResult {
  const cleanedName = (fullName ?? "").replace(/\([^)]*\)/g, " ").trim();
  const nameWords = cleanedName ? cleanedName.split(/\s+/).filter(Boolean) : [];

  if (nameWords.length > 0) {
    const isMyanmar = MYANMAR_SCRIPT_PATTERN.test(cleanedName);
    if (isMyanmar) {
      const clusters = nameWords
        .slice(0, 2)
        .map((word) => extractFirstOrthographicCluster(word, true))
        .filter(Boolean);
      const firstCluster = clusters[0];
      if (firstCluster) {
        const combined = clusters.join("");
        return {
          initials: combined.length <= 4 ? combined : firstCluster,
          isMyanmar: true,
        };
      }
    } else {
      const latinInitials = nameWords
        .slice(0, 2)
        .map((word) => extractFirstOrthographicCluster(word, false).toUpperCase())
        .filter(Boolean)
        .join("");
      if (latinInitials) {
        return {
          initials: latinInitials,
          isMyanmar: false,
        };
      }
    }
  }

  const emailLocalPart = (email ?? "").split("@")[0]?.trim() ?? "";
  if (emailLocalPart) {
    const emailParts = emailLocalPart.split(/[\s._+-]+/).filter(Boolean);
    const emailInitials = emailParts
      .slice(0, 2)
      .map((part) => extractFirstOrthographicCluster(part, false).toUpperCase())
      .filter(Boolean)
      .join("");
    if (emailInitials) {
      return {
        initials: emailInitials,
        isMyanmar: MYANMAR_SCRIPT_PATTERN.test(emailInitials),
      };
    }
  }

  return {
    initials: "U",
    isMyanmar: false,
  };
}

/**
 * Formats a compact workspace option label for the user menu workspace `<Select>`.
 */
export function formatWorkspaceOptionLabel(tenantName: string, workspaceMode: string): string {
  const compactName = tenantName.replace(/\s*[—-]\s*(Demo Workspace|UAT Sandbox)$/i, "").trim();
  return `${compactName || tenantName} (${workspaceMode})`;
}
