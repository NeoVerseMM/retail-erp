import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const certDir = path.join(rootDir, ".certs");
const certPath = path.join(certDir, "dev-lan.pem");
const keyPath = path.join(certDir, "dev-lan-key.pem");
const metaPath = path.join(certDir, "dev-lan-meta.json");

const HTTPS_PORT = Number(process.env["HTTPS_PORT"] ?? "3443");
const WEB_PORT = Number(process.env["WEB_PORT"] ?? "3000");
const API_PORT = Number(process.env["API_PORT"] ?? "4000");

function getLocalIpv4Addresses() {
  const interfaces = os.networkInterfaces();
  const ips = new Set(["127.0.0.1"]);
  for (const entries of Object.values(interfaces)) {
    if (!entries) continue;
    for (const entry of entries) {
      if (entry.family === "IPv4" && !entry.internal && entry.address) {
        ips.add(entry.address);
      }
    }
  }
  return [...ips].sort();
}

function ensureDevTlsCertificate() {
  mkdirSync(certDir, { recursive: true });
  const ips = getLocalIpv4Addresses();
  const sanEntries = ["DNS:localhost", ...ips.map((ip) => `IP:${ip}`)].join(",");

  let needsRegen = !existsSync(certPath) || !existsSync(keyPath);
  if (!needsRegen && existsSync(metaPath)) {
    try {
      const prev = JSON.parse(readFileSync(metaPath, "utf8"));
      if (prev.sanEntries !== sanEntries) {
        needsRegen = true;
      }
    } catch {
      needsRegen = true;
    }
  } else {
    needsRegen = true;
  }

  if (needsRegen) {
    execFileSync(
      "openssl",
      [
        "req",
        "-x509",
        "-newkey",
        "rsa:2048",
        "-nodes",
        "-sha256",
        "-days",
        "365",
        "-subj",
        "/CN=DuwunStar-Local-Dev",
        "-addext",
        `subjectAltName=${sanEntries}`,
        "-keyout",
        keyPath,
        "-out",
        certPath,
      ],
      { stdio: "ignore" },
    );
    writeFileSync(metaPath, JSON.stringify({ sanEntries, generatedAt: new Date().toISOString() }));
  }

  return {
    cert: readFileSync(certPath),
    key: readFileSync(keyPath),
    ips,
  };
}

const { cert, key, ips } = ensureDevTlsCertificate();

const server = https.createServer({ cert, key }, (clientReq, clientRes) => {
  const url = clientReq.url ?? "/";
  const isApi = url === "/api" || url.startsWith("/api/");
  const targetPort = isApi ? API_PORT : WEB_PORT;

  const upstreamHeaders = {
    ...clientReq.headers,
    "x-forwarded-proto": "https",
    "x-forwarded-host": clientReq.headers.host ?? `localhost:${HTTPS_PORT}`,
  };

  const proxyReq = http.request(
    {
      hostname: "127.0.0.1",
      port: targetPort,
      path: url,
      method: clientReq.method,
      headers: upstreamHeaders,
    },
    (proxyRes) => {
      clientRes.writeHead(proxyRes.statusCode ?? 502, proxyRes.headers);
      proxyRes.pipe(clientRes);
    },
  );

  proxyReq.on("error", (err) => {
    if (!clientRes.headersSent) {
      clientRes.writeHead(502, { "content-type": "text/plain; charset=utf-8" });
    }
    clientRes.end(`Upstream dev server (${targetPort}) unavailable: ${err.message}`);
  });

  clientReq.pipe(proxyReq);
});

server.on("upgrade", (req, clientSocket, head) => {
  const url = req.url ?? "/";
  const targetPort = url.startsWith("/api/") ? API_PORT : WEB_PORT;
  const upstreamSocket = net.connect(targetPort, "127.0.0.1", () => {
    const reqLine = `${req.method ?? "GET"} ${url} HTTP/${req.httpVersion}\r\n`;
    const headerLines = Object.entries(req.headers)
      .map(([k, v]) =>
        Array.isArray(v) ? v.map((item) => `${k}: ${item}`).join("\r\n") : `${k}: ${v ?? ""}`,
      )
      .join("\r\n");
    upstreamSocket.write(`${reqLine}${headerLines}\r\n\r\n`);
    if (head && head.length > 0) {
      upstreamSocket.write(head);
    }
    upstreamSocket.pipe(clientSocket);
    clientSocket.pipe(upstreamSocket);
  });

  upstreamSocket.on("error", () => clientSocket.destroy());
  clientSocket.on("error", () => upstreamSocket.destroy());
});

server.listen(HTTPS_PORT, "0.0.0.0", () => {
  const lanUrls = ips
    .filter((ip) => ip !== "127.0.0.1")
    .map((ip) => `https://${ip}:${HTTPS_PORT}`)
    .join(", ");
  console.log(
    `[dev-https-proxy] Ready on https://localhost:${HTTPS_PORT}${lanUrls ? ` and ${lanUrls}` : ""} (-> web:${WEB_PORT}, api:${API_PORT})`,
  );
});
