import type { NextConfig } from "next";

function resolveApiOrigin(): string {
  const raw = process.env["NEXT_PUBLIC_API_BASE_URL"] ?? "http://localhost:4000";
  try {
    return new URL(raw).origin;
  } catch {
    return "http://localhost:4000";
  }
}

const isProd = process.env["NODE_ENV"] === "production";
const apiOrigin = resolveApiOrigin();

// Note on deployment topology: in production behind a reverse proxy or Next.js rewrite,
// serve `/api/*` from the same origin as the web portal so `__Host-staff_rt` and
// `__Host-csrf_token` remain strictly host-locked and readable from `document.cookie`.
const cspDirectives = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isProd ? "" : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "media-src 'self' blob:",
  "worker-src 'self' blob:",
  "font-src 'self' data:",
  `connect-src 'self' ${apiOrigin}${isProd ? "" : " http://*:4000 https://*:4000 http://*:3000 https://*:3000 ws: wss:"}`,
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
        destination: "http://localhost:4000/api/:path*",
      },
    ];
  },
};

export default nextConfig;
