import { NextResponse, type NextRequest } from "next/server";

function parseOrigin(raw: string | undefined): string | null {
  const trimmed = raw?.trim();
  if (!trimmed || trimmed === "/") {
    return null;
  }
  try {
    return new URL(trimmed).origin;
  } catch {
    return null;
  }
}

function parseOriginList(raw: string | undefined): string[] {
  if (!raw) {
    return [];
  }
  const origins: string[] = [];
  for (const part of raw.split(",")) {
    const origin = parseOrigin(part);
    if (origin && !origins.includes(origin)) {
      origins.push(origin);
    }
  }
  return origins;
}

const isProd = process.env["NODE_ENV"] === "production";
const publicApiRaw = process.env["NEXT_PUBLIC_API_BASE_URL"];
const isExplicitSameOrigin =
  publicApiRaw !== undefined &&
  (publicApiRaw.trim() === "" || publicApiRaw.trim() === "/" || publicApiRaw.trim() === "/api/v1");
const apiOrigin = isExplicitSameOrigin
  ? ""
  : (parseOrigin(publicApiRaw) ?? "http://localhost:4000");
const storageOrigins = parseOriginList(process.env["NEXT_PUBLIC_STORAGE_ORIGIN"]);
const storageSrcSuffix = storageOrigins.length > 0 ? ` ${storageOrigins.join(" ")}` : "";

function buildContentSecurityPolicy(nonce: string): string {
  const scriptSrc = `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isProd ? "" : " 'unsafe-eval'"}`;
  const imgSrc = `img-src 'self' data: blob:${apiOrigin ? ` ${apiOrigin}` : ""}${storageSrcSuffix}`;
  const connectSrc = `connect-src 'self'${apiOrigin ? ` ${apiOrigin}` : ""}${storageSrcSuffix}${
    isProd ? "" : " http://*:4000 https://*:4000 http://*:3000 https://*:3000 ws: wss:"
  }`;

  return [
    "default-src 'self'",
    scriptSrc,
    "style-src 'self' 'unsafe-inline'",
    imgSrc,
    "media-src 'self' blob:",
    "worker-src 'self' blob:",
    "font-src 'self' data:",
    connectSrc,
    "object-src 'none'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");
}

export function proxy(request: NextRequest): NextResponse {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const cspHeaderValue = buildContentSecurityPolicy(nonce);

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  // Forward CSP on request headers so Next.js 16 extracts and applies the nonce to hydration scripts.
  requestHeaders.set("Content-Security-Policy", cspHeaderValue);

  const response = NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  });
  response.headers.set("Content-Security-Policy", cspHeaderValue);
  return response;
}

export const config = {
  matcher: [
    "/((?!api|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|map|woff2?)$).*)",
  ],
};
