import { spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { config as loadEnv } from "dotenv";
import { generateTotpCode } from "../src/common/infrastructure/security/totp-mfa.service.js";

const currentDir = dirname(fileURLToPath(import.meta.url));
const apiRootDir = resolve(currentDir, "..");
loadEnv({ path: resolve(currentDir, "../../../.env") });
loadEnv({ path: resolve(currentDir, "../.env") });

// Run benchmark strictly over runtime NOBYPASSRLS credentials.
delete process.env["DIRECT_DATABASE_URL"];
delete process.env["PLATFORM_DIRECT_DATABASE_URL"];
delete process.env["BUSINESS_DIRECT_DATABASE_URL"];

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
  readonly productId: string;
  readonly walkInCustomerId: string;
}

interface LatencySummary {
  readonly count: number;
  readonly p50: number;
  readonly p95: number;
  readonly p99: number;
  readonly max: number;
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

function summarizeLatencies(samples: readonly number[]): LatencySummary {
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
  };
}

async function provisionBenchmarkTenant(
  baseUrl: string,
  platformToken: string,
  suffix: string,
  index: number,
  sharedPcsUnitId?: string,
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
        currencyScale: 0,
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
    throw new Error(`Tenant ${index} bootstrap failed (${tenantCreate.status})`);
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

  let pcsUnitId = sharedPcsUnitId;
  if (!pcsUnitId) {
    const unitsRes = await httpJson<Array<{ id: string; code: string }>>(
      baseUrl,
      "GET",
      "/api/v1/units",
      { token: ownerToken },
    );
    pcsUnitId = unitsRes.data.find((u) => u.code === "PCS")?.id;
  }
  if (!pcsUnitId) {
    throw new Error(`PCS unit missing on tenant ${index}.`);
  }

  const productRes = await httpJson<{ id: string }>(baseUrl, "POST", "/api/v1/products", {
    token: ownerToken,
    body: {
      sku: `BENCH-${index}-${suffix}`,
      name: `Benchmark LED 9W #${index}`,
      baseUnitId: pcsUnitId,
      defaultSellingPrice: "1000.0000",
      taxRate: "0.00",
    },
  });
  if (!productRes.ok) {
    throw new Error(`Create product ${index} failed (${productRes.status})`);
  }
  const productId = productRes.data.id;

  const stockRes = await httpJson<unknown>(baseUrl, "POST", "/api/v1/stock-adjustments", {
    token: ownerToken,
    idempotencyKey: randomUUID(),
    body: {
      branchId,
      productId,
      reasonCode: "OPENING",
      quantityDelta: "1000.0000",
      unitCost: "600.0000",
    },
  });
  if (!stockRes.ok) {
    throw new Error(`Stock opening ${index} failed (${stockRes.status})`);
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

  return { slug, ownerToken, branchId, pcsUnitId, productId, walkInCustomerId };
}

async function runPosCheckout(
  baseUrl: string,
  tenant: TenantBenchmarkContext,
): Promise<HttpCallResult<unknown>> {
  return httpJson<unknown>(baseUrl, "POST", "/api/v1/sales/checkout", {
    token: tenant.ownerToken,
    idempotencyKey: randomUUID(),
    body: {
      branchId: tenant.branchId,
      customerId: tenant.walkInCustomerId,
      channel: "POS",
      items: [{ productId: tenant.productId, unitId: tenant.pcsUnitId, quantity: "1" }],
      payments: [{ paymentMethod: "CASH", amount: "1000" }],
    },
  });
}

async function runBenchmark(): Promise<void> {
  if (!process.env["PLATFORM_DATABASE_URL"] || !process.env["BUSINESS_DB_URL_DUWUNSTAR"]) {
    throw new Error(
      "PLATFORM_DATABASE_URL and BUSINESS_DB_URL_DUWUNSTAR (retail_erp_app) must be set.",
    );
  }

  const tempDir = await mkdtemp(resolve(tmpdir(), "retail-erp-bench-"));
  const port = await allocateEphemeralPort();
  const baseUrl = `http://127.0.0.1:${port}`;

  const childEnv: NodeJS.ProcessEnv = { ...process.env };
  delete childEnv["DIRECT_DATABASE_URL"];
  delete childEnv["PLATFORM_DIRECT_DATABASE_URL"];
  delete childEnv["BUSINESS_DIRECT_DATABASE_URL"];
  childEnv["API_PORT"] = String(port);
  childEnv["PORT"] = String(port);
  childEnv["STORAGE_DRIVER"] = "local";
  childEnv["LOCAL_STORAGE_DIR"] = tempDir;

  const stderrBuffer: string[] = [];
  const child = spawn(process.execPath, [resolve(apiRootDir, "dist/main.js")], {
    cwd: apiRootDir,
    env: childEnv,
    stdio: ["ignore", "ignore", "pipe"],
  });
  child.stderr?.on("data", (chunk: Buffer) => {
    stderrBuffer.push(chunk.toString("utf8"));
  });

  const adminPassword = process.env["SEED_ADMIN_PASSWORD"] ?? "DevAdmin#2026!";
  const totpSecret = process.env["SEED_SUPERADMIN_TOTP_SECRET"] ?? "JBSWY3DPEHPK3PXP";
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

    // Provision 5 isolated tenants sequentially
    const tenants: TenantBenchmarkContext[] = [];
    for (let i = 1; i <= 5; i += 1) {
      const ctx = await provisionBenchmarkTenant(baseUrl, platformToken, suffix, i);
      tenants.push(ctx);
    }

    // Warmup: 1 sequential checkout per tenant before timing
    for (const tenant of tenants) {
      const res = await runPosCheckout(baseUrl, tenant);
      if (!res.ok) {
        throw new Error(`Warmup checkout failed (${res.status}): ${JSON.stringify(res.data)}`);
      }
    }

    let errors = 0;

    // Phase 1: Single-terminal uncontended baseline (15 sequential checkouts on Tenant 1)
    const singleLatencies: number[] = [];
    const primaryTenant = tenants[0]!;
    for (let i = 0; i < 15; i += 1) {
      const res = await runPosCheckout(baseUrl, primaryTenant);
      singleLatencies.push(res.latencyMs);
      if (!res.ok) {
        errors += 1;
        console.error(`Single-terminal POS checkout error ${res.status}`);
      }
    }

    // Phase 2: Multi-tenant concurrent SaaS load (5 workers x 8 checkouts = 40 + 20 mixed reads)
    const concurrentLatencies: number[] = [];
    const readLatencies: number[] = [];

    const checkoutWorkers = tenants.map(async (tenant) => {
      for (let i = 0; i < 8; i += 1) {
        const res = await runPosCheckout(baseUrl, tenant);
        concurrentLatencies.push(res.latencyMs);
        if (!res.ok) {
          errors += 1;
          console.error(`Concurrent POS checkout error (${tenant.slug}) ${res.status}`);
        }
      }
    });

    const readWorker = async (): Promise<void> => {
      for (let i = 0; i < 10; i += 1) {
        const tenant = tenants[i % tenants.length]!;
        const invRes = await httpJson<unknown>(baseUrl, "GET", "/api/v1/invoices?page=1&limit=10", {
          token: tenant.ownerToken,
        });
        readLatencies.push(invRes.latencyMs);
        if (!invRes.ok) {
          errors += 1;
          console.error(`Invoice read error ${invRes.status}`);
        }

        const repRes = await httpJson<unknown>(baseUrl, "GET", "/api/v1/reports/sales-summary", {
          token: tenant.ownerToken,
        });
        readLatencies.push(repRes.latencyMs);
        if (!repRes.ok) {
          errors += 1;
          console.error(`Sales summary read error ${repRes.status}`);
        }
      }
    };

    await Promise.all([...checkoutWorkers, readWorker()]);

    const singleTerminalPosMs = summarizeLatencies(singleLatencies);
    const multiTenantPosMs = summarizeLatencies(concurrentLatencies);
    const mixedReadSummary = summarizeLatencies(readLatencies);
    const passed = errors === 0 && singleTerminalPosMs.p95 < 250 && multiTenantPosMs.p95 < 250;

    console.log(
      JSON.stringify(
        {
          benchmark: "POS Checkout Single-Terminal & 5-Tenant SaaS Load (NOBYPASSRLS)",
          tenants: tenants.length,
          errors,
          singleTerminalPosMs,
          multiTenantPosMs,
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
        `Benchmark threshold failed (errors=${errors}, singleP95=${singleTerminalPosMs.p95}ms, multiP95=${multiTenantPosMs.p95}ms).`,
      );
    }
  } finally {
    await stopProcess(child);
    await rm(tempDir, { recursive: true, force: true });
  }
}

runBenchmark().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
