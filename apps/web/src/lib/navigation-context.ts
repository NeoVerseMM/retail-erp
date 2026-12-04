const DUMMY_ORIGIN = "https://erp.local";
const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;
const ENCODED_DOT_SEGMENT_RE = /(?:^|\/)(?:\.\.|%2e%2e)(?:\/|$)/i;

type SearchParamsInput = { toString(): string } | string | null | undefined;

/**
 * Builds a clean same-origin path + query string representing the current listing
 * state so full-page detail/create/edit routes can return to the exact filtered view.
 */
export function buildReturnTo(pathname: string, searchParams?: SearchParamsInput): string {
  const cleanPath = pathname.trim() || "/admin";
  const rawSearch =
    typeof searchParams === "string"
      ? searchParams.trim().replace(/^\?/, "")
      : (searchParams?.toString() ?? "").trim().replace(/^\?/, "");
  return rawSearch ? `${cleanPath}?${rawSearch}` : cleanPath;
}

/**
 * Validates that `returnTo` is a safe same-origin `/admin` path (preventing open
 * redirects, scheme injection, protocol-relative URLs, and path traversal).
 */
export function resolveSafeReturnTo(returnTo: string | null | undefined, fallback: string): string {
  if (!returnTo) {
    return fallback;
  }
  const trimmed = returnTo.trim();
  if (
    !trimmed.startsWith("/admin") ||
    trimmed.startsWith("//") ||
    trimmed.includes("\\") ||
    CONTROL_CHAR_RE.test(trimmed)
  ) {
    return fallback;
  }
  const boundaryChar = trimmed.charAt(6);
  if (boundaryChar !== "" && boundaryChar !== "/" && boundaryChar !== "?" && boundaryChar !== "#") {
    return fallback;
  }
  if (ENCODED_DOT_SEGMENT_RE.test(trimmed.split(/[?#]/, 1)[0] ?? "")) {
    return fallback;
  }

  try {
    const parsed = new URL(trimmed, DUMMY_ORIGIN);
    if (parsed.origin !== DUMMY_ORIGIN) {
      return fallback;
    }
    if (parsed.pathname !== "/admin" && !parsed.pathname.startsWith("/admin/")) {
      return fallback;
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return fallback;
  }
}

/**
 * Appends a validated `returnTo` query parameter onto `href`, preserving any
 * existing query parameters and hash fragment on `href`.
 */
export function appendReturnTo(href: string, returnTo?: string | null): string {
  const safeReturnTo = resolveSafeReturnTo(returnTo, "");
  if (!safeReturnTo) {
    return href;
  }
  try {
    const parsed = new URL(href, DUMMY_ORIGIN);
    if (parsed.origin !== DUMMY_ORIGIN) {
      return href;
    }
    parsed.searchParams.set("returnTo", safeReturnTo);
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return href;
  }
}
