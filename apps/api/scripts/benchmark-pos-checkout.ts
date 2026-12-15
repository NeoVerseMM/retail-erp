import { spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parse as parseDotEnv } from "dotenv";
import pg from "pg";
import {
  assertSafeTestDatabaseEnvironment,
  type ValidatedTestDatabaseEnvironment,
} from "../src/common/infrastructure/config/database-target-guard.js";
import { generateTotpCode } from "../src/common/infrastructure/security/totp-mfa.service.js";

const currentDir = dirname(fileURLToPath(import.meta.url));
const apiRootDir = resolve(currentDir, "..");

const BENCHMARK_SAFE_NON_DB_DOTENV_KEYS = [
  "JWT_ACCESS_SECRET",
  "MFA_ENCRYPTION_KEY",
  "JWT_ACCESS_TTL",
  "JWT_REFRESH_TTL",
  "JWT_POS_REFRESH_TTL",
  "SEED_ADMIN_PASSWORD",
  "SEED_SUPERADMIN_TOTP_SECRET",
  "SEED_CUSTOMER_PASSCODE",
  "CORS_ORIGIN",
  "TRUST_PROXY_HOPS",
] as const;

const BENCHMARK_STRIPPED_DB_KEYS = [
  "DIRECT_DATABASE_URL",
  "PLATFORM_DIRECT_DATABASE_URL",
  "BUSINESS_DIRECT_DATABASE_URL",
  "PLATFORM_SHADOW_DATABASE_URL",
  "BUSINESS_SHADOW_DATABASE_URL",
  "NEON_PLATFORM_ADMIN_URL",
  "NEON_BUSINESS_ADMIN_URL",
] as const;

export interface ResolvedBenchmarkDatabaseEnv {
  readonly env: Record<string, string | undefined>;
  readonly validated: ValidatedTestDatabaseEnvironment;
}

/**
 * Validates that POS benchmark targets strictly point to local `*_test`
 * databases (`localhost` / `127.0.0.1`, never Production, Neon, DEV, or UAT).
 *
 * Deliberately does NOT auto-load database URLs from `.env` so running
 * `benchmark:pos` with a DEV `.env` cannot mutate `duwunstardev`.
 */
export function resolveBenchmarkDatabaseEnv(
  shellEnv: Readonly<Record<string, string | undefined>>,
  dotEnvValues: Readonly<Record<string, string | undefined>>,
): ResolvedBenchmarkDatabaseEnv {
  const validated = assertSafeTestDatabaseEnvironment(shellEnv, {
    context: "POS benchmark (benchmark:pos)",
    rejectUnsafeDirectUrls: true,
  });

  const resolvedEnv: Record<string, string | undefined> = { ...shellEnv };
  for (const key of BENCHMARK_STRIPPED_DB_KEYS) {
    delete resolvedEnv[key];
  }

  for (const key of BENCHMARK_SAFE_NON_DB_DOTENV_KEYS) {
    if ((resolvedEnv[key] ?? "").trim().length === 0 && dotEnvValues[key]) {
      resolvedEnv[key] = dotEnvValues[key];
    }
  }

  resolvedEnv["NODE_ENV"] = "test";
  resolvedEnv["DEFAULT_BUSINESS_DB_KEY"] = validated.defaultBusinessDbKey;

  return { env: resolvedEnv, validated };
}

function readBenchmarkNonDbDotEnv(): Record<string, string> {
  const merged: Record<string, string> = {};
  for (const candidate of [resolve(currentDir, "../.env"), resolve(currentDir, "../../../.env")]) {
    if (!existsSync(candidate)) {
      continue;
    }
    const parsed = parseDotEnv(readFileSync(candidate, "utf8"));
    for (const [key, value] of Object.entries(parsed)) {
      if (merged[key] === undefined) {
        merged[key] = value;
      }
    }
  }
  return merged;
}

interface HttpCallResult<T> {
  readonly ok: boolean;
  readonly status: number;
  readonly latencyMs: number;
  readonly data: T;
}

interface TenantBenchmarkContext {
  readonly slug: string;
  readonly ownerToken: string;
  readonly branchId: string;
  readonly pcsUnitId: string;
  readonly productIds: readonly string[];
  readonly walkInCustomerId: string;
}

interface LatencySummary {
  readonly count: number;
  readonly p50: number;
  readonly p95: number;
  readonly p99: number;
  readonly max: number;
  readonly avgQueriesPerCheckout?: number;
}

async function allocateEphemeralPort(): Promise<number> {
  return new Promise<number>((resolvePort, reject) => {
    const server = createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address() as AddressInfo | null;
      if (!addr) {
        server.close(() => reject(new Error("Failed to allocate ephemeral port.")));
        return;
      }
      const { port } = addr;
      server.close((closeErr) => {
        if (closeErr) reject(closeErr);
        else resolvePort(port);
      });
    });
  });
}

async function waitForReady(
  baseUrl: string,
  child: ChildProcess,
  stderrBuffer: string[],
): Promise<void> {
  const deadline = Date.now() + 15_000;
  let lastDetail = "no response";
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`Compiled API exited early (${child.exitCode}): ${stderrBuffer.join("")}`);
    }
    try {
      const res = await fetch(`${baseUrl}/api/v1/health/ready`);
      if (res.ok) {
        return;
      }
      lastDetail = `HTTP ${res.status}`;
    } catch (err) {
      lastDetail = err instanceof Error ? err.message : String(err);
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(
    `Timed out waiting for ${baseUrl}/api/v1/health/ready (${lastDetail}); stderr=${stderrBuffer.join("")}`,
  );
}

async function stopProcess(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null) {
    return;
  }
  await new Promise<void>((resolveStop) => {
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      resolveStop();
    }, 5_000);
    child.once("exit", () => {
      clearTimeout(timer);
      resolveStop();
    });
    child.kill("SIGTERM");
  });
}

async function httpJson<T>(
  baseUrl: string,
  method: "GET" | "POST",
  path: string,
  options: {
    readonly token?: string;
    readonly idempotencyKey?: string;
    readonly body?: unknown;
  } = {},
): Promise<HttpCallResult<T>> {
  const headers: Record<string, string> = {};
  if (options.token) {
    headers["Authorization"] = `Bearer ${options.token}`;
  }
  if (options.idempotencyKey) {
    headers["Idempotency-Key"] = options.idempotencyKey;
  }
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  const startedAt = performance.now();
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  const text = await response.text();
  const latencyMs = performance.now() - startedAt;

  const data = (text ? JSON.parse(text) : null) as T;
  return {
    ok: response.ok,
    status: response.status,
    latencyMs,
    data,
  };
}

function summarizeLatencies(
  samples: readonly number[],
  avgQueriesPerCheckout?: number,
): LatencySummary {
  const sorted = [...samples].sort((a, b) => a - b);
  const pct = (p: number): number => {
    if (sorted.length === 0) return 0;
    const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
    return Number((sorted[idx] ?? 0).toFixed(2));
  };
  return {
    count: sorted.length,
    p50: pct(50),
    p95: pct(95),
    p99: pct(99),
    max: pct(100),
    ...(avgQueriesPerCheckout !== undefined
      ? { avgQueriesPerCheckout: Number(avgQueriesPerCheckout.toFixed(1)) }
      : {}),
  };
}

async function provisionBenchmarkTenant(
  baseUrl: string,
  platformToken: string,
  suffix: string,
  index: number,
): Promise<TenantBenchmarkContext> {
  const slug = `bench-${index}-${suffix}`;
  const ownerEmail = `bench-${index}-${suffix}@example.local`;

  const tenantCreate = await httpJson<{ id: string; domainCode: string }>(
    baseUrl,
    "POST",
    "/api/v1/platform/tenants",
    {
      token: platformToken,
      body: {
        slug,
        name: `Benchmark Shop ${index} ${suffix}`,
        defaultCurrency: "MMK",
        currencyScale: 2,
        timezone: "Asia/Yangon",
        status: "ACTIVE",
        planCode: "starter",
        mainBranchName: `Benchmark Main ${index}`,
        ownerEmail,
        ownerFullName: `Benchmark Owner ${index}`,
        ownerPassword: "TenantPassword#2026!",
      },
    },
  );
  if (!tenantCreate.ok) {
    throw new Error(
      `Tenant ${index} bootstrap failed (${tenantCreate.status}): ${JSON.stringify(tenantCreate.data)}`,
    );
  }

  const ownerLogin = await httpJson<{ accessToken: string }>(
    baseUrl,
    "POST",
    "/api/v1/auth/staff/login",
    {
      body: {
        domainCode: tenantCreate.data.domainCode,
        email: ownerEmail,
        password: "TenantPassword#2026!",
        surface: "staff",
      },
    },
  );
  if (!ownerLogin.ok) {
    throw new Error(`Owner ${index} login failed (${ownerLogin.status})`);
  }
  const ownerToken = ownerLogin.data.accessToken;

  const branchesRes = await httpJson<{ data: Array<{ id: string }> }>(
    baseUrl,
    "GET",
    "/api/v1/branches",
    { token: ownerToken },
  );
  const branchId = branchesRes.data.data[0]?.id;
  if (!branchId) {
    throw new Error(`Benchmark tenant ${index} branch missing.`);
  }

  const unitsRes = await httpJson<Array<{ id: string; code: string }>>(
    baseUrl,
    "GET",
    "/api/v1/units",
    { token: ownerToken },
  );
  const pcsUnitId = unitsRes.data.find((u) => u.code === "PCS")?.id;
  if (!pcsUnitId) {
    throw new Error(`PCS unit missing on tenant ${index}.`);
  }

  const productIds: string[] = [];
  for (let pIdx = 1; pIdx <= 10; pIdx += 1) {
    const productRes = await httpJson<{ id: string }>(baseUrl, "POST", "/api/v1/products", {
      token: ownerToken,
      body: {
        sku: `BENCH-${index}-${pIdx}-${suffix}`,
        name: `Benchmark LED 9W #${index}-${pIdx}`,
        baseUnitId: pcsUnitId,
        defaultSellingPrice: "1000.00",
        taxRate: "0.00",
      },
    });
    if (!productRes.ok) {
      throw new Error(
        `Create product ${index}-${pIdx} failed (${productRes.status}): ${JSON.stringify(productRes.data)}`,
      );
    }
    const productId = productRes.data.id;
    productIds.push(productId);

    const stockRes = await httpJson<unknown>(baseUrl, "POST", "/api/v1/stock-adjustments", {
      token: ownerToken,
      idempotencyKey: randomUUID(),
      body: {
        branchId,
        productId,
        reasonCode: "OPENING",
        quantityDelta: "1000.0",
        unitCost: "600.00",
      },
    });
    if (!stockRes.ok) {
      throw new Error(
        `Stock opening ${index}-${pIdx} failed (${stockRes.status}): ${JSON.stringify(stockRes.data)}`,
      );
    }
  }

  // Open a cash drawer and cashier session for today so POS CASH checkouts succeed
  const drawerRes = await httpJson<{ id: string }>(baseUrl, "POST", "/api/v1/cash/drawers", {
    token: ownerToken,
    body: {
      branchId,
      code: `BENCH-DRW-${index}`,
      name: `Benchmark Drawer ${index}`,
    },
  });
  if (!drawerRes.ok) {
    throw new Error(
      `Cash drawer creation ${index} failed (${drawerRes.status}): ${JSON.stringify(drawerRes.data)}`,
    );
  }

  const openSessionRes = await httpJson<{ id: string }>(
    baseUrl,
    "POST",
    "/api/v1/cashier-sessions/open",
    {
      token: ownerToken,
      idempotencyKey: randomUUID(),
      body: {
        branchId,
        cashDrawerId: drawerRes.data.id,
        openingFloatAmount: "0.00",
      },
    },
  );
  if (!openSessionRes.ok) {
    throw new Error(
      `Cashier session open ${index} failed (${openSessionRes.status}): ${JSON.stringify(openSessionRes.data)}`,
    );
  }

  const customersRes = await httpJson<{ data: Array<{ id: string; isWalkIn: boolean }> }>(
    baseUrl,
    "GET",
    "/api/v1/customers",
    { token: ownerToken },
  );
  const walkInCustomerId = customersRes.data.data.find((c) => c.isWalkIn)?.id;
  if (!walkInCustomerId) {
    throw new Error(`Walk-in customer missing on tenant ${index}.`);
  }

  return { slug, ownerToken, branchId, pcsUnitId, productIds, walkInCustomerId };
}

async function runPosCheckout(
  baseUrl: string,
  tenant: TenantBenchmarkContext,
  itemCount: number,
): Promise<HttpCallResult<unknown>> {
  const selectedProducts = tenant.productIds.slice(0, itemCount);
  const items = selectedProducts.map((productId) => ({
    productId,
    unitId: tenant.pcsUnitId,
    quantity: "1.0",
  }));
  const totalAmount = (selectedProducts.length * 1000).toFixed(2);

  return httpJson<unknown>(baseUrl, "POST", "/api/v1/sales/checkout", {
    token: tenant.ownerToken,
    idempotencyKey: randomUUID(),
    body: {
      branchId: tenant.branchId,
      customerId: tenant.walkInCustomerId,
      channel: "POS",
      items,
      payments: [{ paymentMethod: "CASH", amount: totalAmount }],
    },
  });
}

async function readPgQueryCount(metricsPort: number): Promise<number> {
  try {
    const res = await fetch(`http://127.0.0.1:${metricsPort}`);
    const raw = await res.text();
    const parsed = Number(raw.trim());
    return Number.isFinite(parsed) ? parsed : 0;
  } catch {
    return 0;
  }
}

async function runBenchmark(): Promise<void> {
  const { env: validatedEnv, validated } = resolveBenchmarkDatabaseEnv(
    process.env,
    readBenchmarkNonDbDotEnv(),
  );

  process.stdout.write(
    `[benchmark:pos] Verified local test targets: platform=${validated.platformTarget.safeTargetLabel} business=${validated.businessTarget.safeTargetLabel}\n`,
  );

  // Clear stale TOTP replay / lockout on seed superadmin before starting child server
  const setupPool = new pg.Pool({ connectionString: validatedEnv["PLATFORM_DATABASE_URL"] });
  try {
    await setupPool.query(
      "UPDATE platform.users SET failed_login_attempts = 0, locked_until = NULL, last_totp_counter = NULL WHERE email = $1",
      ["superadmin@retail-erp.local"],
    );
  } finally {
    await setupPool.end();
  }

  const tempDir = await mkdtemp(resolve(tmpdir(), "retail-erp-bench-"));
  const metricsPort = await allocateEphemeralPort();
  const preloadHookPath = join(tempDir, "pg-counter-hook.mjs");
  await writeFile(
    preloadHookPath,
    `
import { createServer } from "node:http";
import { createRequire } from "node:module";
const apiRequire = createRequire(${JSON.stringify(resolve(apiRootDir, "package.json"))});
let count = 0;
const patchedProtos = new Set();
const patchPg = (pgMod) => {
  const proto = pgMod?.Client?.prototype;
  if (proto && !patchedProtos.has(proto)) {
    patchedProtos.add(proto);
    const origQuery = proto.query;
    proto.query = function (...args) {
      count += 1;
      return origQuery.apply(this, args);
    };
  }
};
try {
  patchPg(apiRequire("pg"));
} catch {}
try {
  const adapterRequire = createRequire(apiRequire.resolve("@prisma/adapter-pg"));
  patchPg(adapterRequire("pg"));
} catch {}
const srv = createServer((_req, res) => {
  res.writeHead(200, { "content-type": "text/plain" });
  res.end(String(count));
});
srv.unref();
srv.listen(${metricsPort}, "127.0.0.1");
`,
    "utf8",
  );

  const port = await allocateEphemeralPort();
  const baseUrl = `http://127.0.0.1:${port}`;

  const childEnv: NodeJS.ProcessEnv = { ...validatedEnv };
  delete childEnv["DIRECT_DATABASE_URL"];
  delete childEnv["PLATFORM_DIRECT_DATABASE_URL"];
  delete childEnv["BUSINESS_DIRECT_DATABASE_URL"];
  childEnv["API_PORT"] = String(port);
  childEnv["PORT"] = String(port);
  childEnv["STORAGE_DRIVER"] = "local";
  childEnv["LOCAL_STORAGE_DIR"] = tempDir;

  const stderrBuffer: string[] = [];
  const child = spawn(
    process.execPath,
    ["--import", pathToFileURL(preloadHookPath).href, resolve(apiRootDir, "dist/main.js")],
    {
      cwd: apiRootDir,
      env: childEnv,
      stdio: ["ignore", "ignore", "pipe"],
    },
  );
  child.stderr?.on("data", (chunk: Buffer) => {
    stderrBuffer.push(chunk.toString("utf8"));
  });

  const adminPassword = validatedEnv["SEED_ADMIN_PASSWORD"] ?? "DevAdmin#2026!";
  const totpSecret = validatedEnv["SEED_SUPERADMIN_TOTP_SECRET"] ?? "JBSWY3DPEHPK3PXP";
  const suffix = `${Date.now().toString(36)}-${Math.floor(Math.random() * 10000)}`;

  try {
    await waitForReady(baseUrl, child, stderrBuffer);

    const platformLogin = await httpJson<{ accessToken: string }>(
      baseUrl,
      "POST",
      "/api/v1/auth/staff/login",
      {
        body: {
          email: "superadmin@retail-erp.local",
          password: adminPassword,
          surface: "platform",
          mfaCode: generateTotpCode(totpSecret),
        },
      },
    );
    if (!platformLogin.ok) {
      throw new Error(`Platform login failed (${platformLogin.status})`);
    }
    const platformToken = platformLogin.data.accessToken;

    // Provision 5 isolated tenants sequentially (10 products + cash session each)
    const tenants: TenantBenchmarkContext[] = [];
    for (let i = 1; i <= 5; i += 1) {
      const ctx = await provisionBenchmarkTenant(baseUrl, platformToken, suffix, i);
      tenants.push(ctx);
    }

    // Warmup: 1 sequential 1-item and 10-item checkout per tenant before timing (populates Principal & Route caches)
    for (const tenant of tenants) {
      for (const warmupCount of [1, 10]) {
        const res = await runPosCheckout(baseUrl, tenant, warmupCount);
        if (!res.ok) {
          throw new Error(
            `Warmup ${warmupCount}-item checkout failed (${res.status}): ${JSON.stringify(res.data)}`,
          );
        }
      }
    }

    let errors = 0;
    const primaryTenant = tenants[0]!;

    // Phase 1A: Single-terminal 1-item cart (15 sequential checkouts)
    const qBefore1 = await readPgQueryCount(metricsPort);
    const single1Latencies: number[] = [];
    for (let i = 0; i < 15; i += 1) {
      const res = await runPosCheckout(baseUrl, primaryTenant, 1);
      single1Latencies.push(res.latencyMs);
      if (!res.ok) {
        errors += 1;
        console.error(`Single-terminal 1-item POS checkout error ${res.status}`);
      }
    }
    const qAfter1 = await readPgQueryCount(metricsPort);
    const avgQueries1Item = (qAfter1 - qBefore1) / 15;

    // Phase 1B: Single-terminal 10-item cart (15 sequential checkouts)
    const qBefore10 = await readPgQueryCount(metricsPort);
    const single10Latencies: number[] = [];
    for (let i = 0; i < 15; i += 1) {
      const res = await runPosCheckout(baseUrl, primaryTenant, 10);
      single10Latencies.push(res.latencyMs);
      if (!res.ok) {
        errors += 1;
        console.error(`Single-terminal 10-item POS checkout error ${res.status}`);
      }
    }
    const qAfter10 = await readPgQueryCount(metricsPort);
    const avgQueries10Item = (qAfter10 - qBefore10) / 15;

    // Phase 2A: Multi-tenant concurrent 1-item SaaS load (5 workers x 6 checkouts = 30 + mixed reads)
    const concurrent1Latencies: number[] = [];
    const concurrent10Latencies: number[] = [];
    const readLatencies: number[] = [];

    await Promise.all([
      ...tenants.map(async (tenant) => {
        for (let i = 0; i < 6; i += 1) {
          const res = await runPosCheckout(baseUrl, tenant, 1);
          concurrent1Latencies.push(res.latencyMs);
          if (!res.ok) {
            errors += 1;
            console.error(`Concurrent 1-item checkout error (${tenant.slug}) ${res.status}`);
          }
        }
      }),
      (async (): Promise<void> => {
        for (let i = 0; i < 10; i += 1) {
          const tenant = tenants[i % tenants.length]!;
          const invRes = await httpJson<unknown>(
            baseUrl,
            "GET",
            "/api/v1/invoices?page=1&limit=10",
            { token: tenant.ownerToken },
          );
          readLatencies.push(invRes.latencyMs);
          if (!invRes.ok) errors += 1;

          const repRes = await httpJson<unknown>(baseUrl, "GET", "/api/v1/reports/sales-summary", {
            token: tenant.ownerToken,
          });
          readLatencies.push(repRes.latencyMs);
          if (!repRes.ok) errors += 1;
        }
      })(),
    ]);

    // Phase 2B: Multi-tenant concurrent 10-item SaaS load (5 workers x 6 checkouts = 30)
    await Promise.all(
      tenants.map(async (tenant) => {
        for (let i = 0; i < 6; i += 1) {
          const res = await runPosCheckout(baseUrl, tenant, 10);
          concurrent10Latencies.push(res.latencyMs);
          if (!res.ok) {
            errors += 1;
            console.error(`Concurrent 10-item checkout error (${tenant.slug}) ${res.status}`);
          }
        }
      }),
    );

    const singleTerminal1ItemMs = summarizeLatencies(single1Latencies, avgQueries1Item);
    const singleTerminal10ItemMs = summarizeLatencies(single10Latencies, avgQueries10Item);
    const multiTenant1ItemMs = summarizeLatencies(concurrent1Latencies);
    const multiTenant10ItemMs = summarizeLatencies(concurrent10Latencies);
    const mixedReadSummary = summarizeLatencies(readLatencies);
    const passed =
      errors === 0 &&
      singleTerminal1ItemMs.p95 < 250 &&
      singleTerminal10ItemMs.p95 < 250 &&
      multiTenant1ItemMs.p95 < 250 &&
      multiTenant10ItemMs.p95 < 250;

    console.log(
      JSON.stringify(
        {
          benchmark: "POS Checkout 1-Item & 10-Item Cart SaaS Load (NOBYPASSRLS)",
          tenants: tenants.length,
          errors,
          singleTerminal1ItemMs,
          singleTerminal10ItemMs,
          multiTenant1ItemMs,
          multiTenant10ItemMs,
          mixedReadMs: { p95: mixedReadSummary.p95, max: mixedReadSummary.max },
          targetPosP95Ms: 250,
          passed,
        },
        null,
        2,
      ),
    );

    if (!passed) {
      throw new Error(
        `Benchmark threshold failed (errors=${errors}, single1P95=${singleTerminal1ItemMs.p95}ms, single10P95=${singleTerminal10ItemMs.p95}ms, multi1P95=${multiTenant1ItemMs.p95}ms, multi10P95=${multiTenant10ItemMs.p95}ms).`,
      );
    }
  } finally {
    await stopProcess(child);
    await rm(tempDir, { recursive: true, force: true });
  }
}

function isDirectMainExecution(): boolean {
  const entry = process.argv[1];
  if (!entry) {
    return false;
  }
  return import.meta.url === pathToFileURL(resolve(entry)).href;
}

if (isDirectMainExecution()) {
  runBenchmark().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
}
