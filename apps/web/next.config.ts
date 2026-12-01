import type { NextConfig } from "next";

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
const internalApiBaseUrl =
  parseOrigin(process.env["INTERNAL_API_BASE_URL"]) ?? (apiOrigin || "http://localhost:4000");
const storageOrigins = parseOriginList(process.env["NEXT_PUBLIC_STORAGE_ORIGIN"]);
const storageSrcSuffix = storageOrigins.length > 0 ? ` ${storageOrigins.join(" ")}` : "";

// Note on deployment topology: in production behind a reverse proxy or Next.js rewrite,
// serve `/api/*` from the same origin as the web portal so `__Host-staff_rt` and
// `__Host-csrf_token` remain strictly host-locked and readable from `document.cookie`.
const cspDirectives = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isProd ? "" : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob:${storageSrcSuffix}`,
  "media-src 'self' blob:",
  "worker-src 'self' blob:",
  "font-src 'self' data:",
  `connect-src 'self'${apiOrigin ? ` ${apiOrigin}` : ""}${storageSrcSuffix}${isProd ? "" : " http://*:4000 https://*:4000 http://*:3000 https://*:3000 ws: wss:"}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  agentRules: false,
  allowedDevOrigins: [
    "192.168.100.29",
    "192.168.100.123",
    "192.168.100.*",
    "192.168.*.*",
    "10.*.*.*",
    "172.*.*.*",
    "100.64.100.6",
    "100.*.*.*",
    "*.local",
  ],
  async headers() {
    const securityHeaders = [
      { key: "Content-Security-Policy", value: cspDirectives },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      {
        key: "Permissions-Policy",
        value: isProd
          ? "camera=(self), microphone=(), geolocation=()"
          : "camera=*, microphone=(), geolocation=()",
      },
      ...(isProd
        ? [
            {
              key: "Strict-Transport-Security",
              value: "max-age=31536000; includeSubDomains",
            },
          ]
        : []),
    ];

    return [
      {
        source: "/(.*)",
        headers: securityHeaders,
      },
    ];
  },
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: `${internalApiBaseUrl}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;
