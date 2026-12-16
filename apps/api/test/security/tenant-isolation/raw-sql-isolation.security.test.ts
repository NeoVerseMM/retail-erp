import { ConfigService } from "@nestjs/config";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PlatformPrismaService } from "../../../src/common/infrastructure/database/platform-prisma.service.js";
import { TenantConnectionManager } from "../../../src/common/infrastructure/database/tenant-connection-manager.service.js";
import { PrismaUnitOfWork } from "../../../src/common/infrastructure/database/unit-of-work.service.js";
import {
  API_ROOT_DIR,
  createIsolatedSecurityDbPair,
  seedDualTenantData,
  type IsolatedSecurityDbPair,
  type SeededDualTenantData,
} from "./security-test-db.helper.js";

function collectSourceFiles(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (entry === "generated" || entry.endsWith(".spec.ts")) {
      continue;
    }
    const st = statSync(full);
    if (st.isDirectory()) {
      collectSourceFiles(full, out);
    } else if (entry.endsWith(".ts")) {
      out.push(full);
    }
  }
  return out;
}

function staffCtx(tenantId: string, actorId: string, requestId: string) {
  return {
    actorType: "STAFF" as const,
    audience: "retail-erp:staff" as const,
    tenantId,
    actorId,
    membershipId: `mem-${actorId}`,
    isOwner: true,
    permissions: [] as const,
    requestId,
  };
}

describe("Phase 3.4 — Raw SQL & UnitOfWork Isolation Enforcement (Live PostgreSQL + Static Guard)", () => {
  let pair: IsolatedSecurityDbPair;
  let data: SeededDualTenantData;
  let platformPrisma: PlatformPrismaService;
  let connManager: TenantConnectionManager;
  let uow: PrismaUnitOfWork;

  beforeAll(async () => {
    pair = await createIsolatedSecurityDbPair("rawsql");
    data = await seedDualTenantData(pair);

    const configService = new ConfigService({
      NODE_ENV: "test",
      DEFAULT_BUSINESS_DB_KEY: "duwunstar",
      PLATFORM_DATABASE_URL: pair.platformAppUrl,
      BUSINESS_DB_URL_DUWUNSTAR: pair.businessAppUrl,
    });
    platformPrisma = new PlatformPrismaService(configService);
    await platformPrisma.onModuleInit();
    connManager = new TenantConnectionManager(platformPrisma, configService);
    uow = new PrismaUnitOfWork(platformPrisma, connManager);
  });

  afterAll(async () => {
    await connManager?.onModuleDestroy();
    await platformPrisma?.onModuleDestroy();
    await pair?.teardown();
  });

  it("1. Prevents raw $queryRaw and $executeRaw inside Tenant A's UnitOfWork from reading, updating, or deleting Tenant B rows even without WHERE tenant_id", async () => {
    await uow.runInTenantTransaction(staffCtx(data.tenantAId, "u-a", "raw-1"), async () => {
      const tx = uow.getActiveTransaction();

      // Raw SELECT omitting tenant_id targeting Tenant B's exact UUID -> 0 rows
      const leaked = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id FROM business.customers WHERE id = ${data.customerB1Id}::uuid
        `;
      expect(leaked).toHaveLength(0);

      // Raw SELECT * returns ONLY Tenant A customers (never Tenant B)
      const allCustomers = await tx.$queryRaw<Array<{ id: string; tenant_id: string }>>`
          SELECT id, tenant_id FROM business.customers
        `;
      expect(allCustomers.length).toBe(2);
      expect(allCustomers.every((r) => r.tenant_id === data.tenantAId)).toBe(true);

      // Raw UPDATE omitting tenant_id targeting Tenant B -> 0 rows updated
      const updated = await tx.$executeRaw`
          UPDATE business.customers SET name = 'RAW_PWNED' WHERE id = ${data.customerB1Id}::uuid
        `;
      expect(updated).toBe(0);

      // Raw DELETE omitting tenant_id targeting Tenant B -> 0 rows deleted
      const deleted = await tx.$executeRaw`
          DELETE FROM business.suppliers WHERE id = ${data.supplierBId}::uuid
        `;
      expect(deleted).toBe(0);
    });
  });

  it("2. Neutralizes SQL injection payloads via Prisma tagged-template parameterization under RLS", async () => {
    const payloads = [
      "' OR '1'='1",
      "'; DELETE FROM business.customers; --",
      `CUST-A1' UNION SELECT id::text FROM business.customers WHERE tenant_id = '${data.tenantBId}'::uuid --`,
    ];

    await uow.runInTenantTransaction(staffCtx(data.tenantAId, "u-a", "raw-sqli"), async () => {
      const tx = uow.getActiveTransaction();
      for (const payload of payloads) {
        const rows = await tx.$queryRaw<Array<{ id: string }>>`
            SELECT id FROM business.customers WHERE code = ${payload}
          `;
        expect(rows).toHaveLength(0);
      }
      // Confirm Tenant A customers still intact after injection attempts
      expect(await tx.customer.count()).toBe(2);
    });
  });

  it("3. Fails closed when getActiveTransaction() is called outside runInTenantTransaction", () => {
    expect(() => uow.getActiveTransaction()).toThrow(/outside an active UnitOfWork/);
    expect(() => uow.getActivePlatformTransaction()).toThrow(
      /outside an active PlatformUnitOfWork/,
    );
  });

  it("4. Static regression guard: zero $queryRawUnsafe or $executeRawUnsafe occurrences in apps/api/src/", () => {
    const srcDir = join(API_ROOT_DIR, "src");
    const files = collectSourceFiles(srcDir);
    const unsafeMatches: string[] = [];

    for (const file of files) {
      const content = readFileSync(file, "utf8");
      if (content.includes("$queryRawUnsafe") || content.includes("$executeRawUnsafe")) {
        unsafeMatches.push(file);
      }
    }

    expect(unsafeMatches).toEqual([]);
  });
});
