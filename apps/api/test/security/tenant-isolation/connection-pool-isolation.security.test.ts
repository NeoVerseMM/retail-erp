import { ConfigService } from "@nestjs/config";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PlatformPrismaService } from "../../../src/common/infrastructure/database/platform-prisma.service.js";
import { TenantConnectionManager } from "../../../src/common/infrastructure/database/tenant-connection-manager.service.js";
import { PrismaUnitOfWork } from "../../../src/common/infrastructure/database/unit-of-work.service.js";
import {
  createIsolatedSecurityDbPair,
  seedDualTenantData,
  type IsolatedSecurityDbPair,
  type SeededDualTenantData,
} from "./security-test-db.helper.js";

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

describe("Phase 3.4 — Connection Pool & Transaction Tenant Context Isolation (Live PostgreSQL)", () => {
  let pair: IsolatedSecurityDbPair;
  let data: SeededDualTenantData;
  let platformPrisma: PlatformPrismaService;
  let connManager: TenantConnectionManager;
  let uow: PrismaUnitOfWork;

  beforeAll(async () => {
    pair = await createIsolatedSecurityDbPair("pool");
    data = await seedDualTenantData(pair);

    // Force BUSINESS_DB_POOL_MAX=1 so Tenant A and Tenant B MUST reuse the exact same physical PostgreSQL backend PID!
    const configService = new ConfigService({
      NODE_ENV: "test",
      DEFAULT_BUSINESS_DB_KEY: "duwunstar",
      PLATFORM_DATABASE_URL: pair.platformAppUrl,
      BUSINESS_DB_URL_DUWUNSTAR: pair.businessAppUrl,
      PLATFORM_DB_POOL_MAX: "2",
      BUSINESS_DB_POOL_MAX: "1",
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

  it("1. Guarantees zero tenant context leakage when Tenant B reuses Tenant A's exact physical PostgreSQL backend PID after COMMIT", async () => {
    let pidA = -1;
    let pidB = -1;

    const rowsA = await uow.runInTenantTransaction(
      staffCtx(data.tenantAId, "u-a", "req-a"),
      async () => {
        const tx = uow.getActiveTransaction();
        const meta = await tx.$queryRaw<Array<{ pid: number; tid: string }>>`
          SELECT pg_backend_pid() AS pid, current_setting('app.current_tenant_id', true) AS tid
        `;
        pidA = meta[0]!.pid;
        expect(meta[0]!.tid).toBe(data.tenantAId);
        return tx.branch.findMany({ select: { id: true } });
      },
    );
    expect(rowsA.map((r) => r.id)).toEqual([data.branchA1Id]);

    // Raw unscoped check on the exact same pooled client proves transaction-local GUC was reset on COMMIT
    const bizClient = await connManager.getBusinessClientByDbKey("duwunstar");
    const postCommitCheck = await bizClient.$queryRaw<
      Array<{ pid: number; tid: string; branch_cnt: number }>
    >`
      SELECT
        pg_backend_pid() AS pid,
        COALESCE(current_setting('app.current_tenant_id', true), '') AS tid,
        (SELECT count(*)::int FROM business.branches) AS branch_cnt
    `;
    expect(postCommitCheck[0]!.pid).toBe(pidA);
    expect(postCommitCheck[0]!.tid).toBe("");
    expect(postCommitCheck[0]!.branch_cnt).toBe(0);

    // Tenant B acquires the exact same physical backend PID
    const rowsB = await uow.runInTenantTransaction(
      staffCtx(data.tenantBId, "u-b", "req-b"),
      async () => {
        const tx = uow.getActiveTransaction();
        const meta = await tx.$queryRaw<Array<{ pid: number; tid: string }>>`
          SELECT pg_backend_pid() AS pid, current_setting('app.current_tenant_id', true) AS tid
        `;
        pidB = meta[0]!.pid;
        expect(meta[0]!.tid).toBe(data.tenantBId);
        return tx.branch.findMany({ select: { id: true } });
      },
    );

    expect(pidB).toBe(pidA);
    expect(rowsB.map((r) => r.id)).toEqual([data.branchB1Id]);
  });

  it("2. Cleans up tenant context after transaction ROLLBACK, SQL error, and statement_timeout on reused physical connection", async () => {
    // 2A. Explicit thrown error -> ROLLBACK
    await expect(
      uow.runInTenantTransaction(staffCtx(data.tenantAId, "u-a", "req-rb"), async () => {
        const tx = uow.getActiveTransaction();
        const count = await tx.customer.count();
        expect(count).toBe(2);
        throw new Error("Simulated domain failure triggering ROLLBACK");
      }),
    ).rejects.toThrow("Simulated domain failure");

    // 2B. PostgreSQL statement timeout inside Tenant A transaction
    await expect(
      uow.runInTenantTransaction(
        staffCtx(data.tenantAId, "u-a", "req-to"),
        async () => {
          const tx = uow.getActiveTransaction();
          await tx.$queryRaw`SELECT pg_sleep(0.25)`;
        },
        { timeoutMs: 50 },
      ),
    ).rejects.toThrow();

    // Immediately verify zero GUC leakage on same single-connection pool
    const bizClient = await connManager.getBusinessClientByDbKey("duwunstar");
    const afterFailure = await bizClient.$queryRaw<Array<{ tid: string; cust_cnt: number }>>`
      SELECT
        COALESCE(current_setting('app.current_tenant_id', true), '') AS tid,
        (SELECT count(*)::int FROM business.customers) AS cust_cnt
    `;
    expect(afterFailure[0]!.tid).toBe("");
    expect(afterFailure[0]!.cust_cnt).toBe(0);

    // Tenant B still operates cleanly on that exact connection
    const rowsB = await uow.runInTenantTransaction(
      staffCtx(data.tenantBId, "u-b", "req-b2"),
      async () => uow.getActiveTransaction().customer.findMany({ select: { id: true } }),
    );
    expect(rowsB.map((r) => r.id)).toEqual([data.customerB1Id]);
  });

  it("3. Handles concurrent interleaved Tenant A & Tenant B requests and nested transactions with zero cross-tenant bleed", async () => {
    // Dedicated 2-connection pool to allow true concurrent overlap + nested transaction
    const multiConfig = new ConfigService({
      NODE_ENV: "test",
      DEFAULT_BUSINESS_DB_KEY: "duwunstar",
      PLATFORM_DATABASE_URL: pair.platformAppUrl,
      BUSINESS_DB_URL_DUWUNSTAR: pair.businessAppUrl,
      BUSINESS_DB_POOL_MAX: "2",
    });
    const multiConn = new TenantConnectionManager(platformPrisma, multiConfig);
    const multiUow = new PrismaUnitOfWork(platformPrisma, multiConn);

    try {
      // 20 concurrent interleaved transactions across 2 pooled connections
      const runs = await Promise.all(
        Array.from({ length: 20 }, (_, i) => {
          const isA = i % 2 === 0;
          const tid = isA ? data.tenantAId : data.tenantBId;
          const expectedBranch = isA ? data.branchA1Id : data.branchB1Id;
          return multiUow.runInTenantTransaction(staffCtx(tid, `u-${i}`, `conc-${i}`), async () => {
            const branches = await multiUow
              .getActiveTransaction()
              .branch.findMany({ select: { id: true, tenantId: true } });
            return { tid, expectedBranch, branches };
          });
        }),
      );

      for (const run of runs) {
        expect(run.branches).toHaveLength(1);
        expect(run.branches[0]?.id).toBe(run.expectedBranch);
        expect(run.branches[0]?.tenantId).toBe(run.tid);
      }

      // Nested transaction: outer Tenant A -> inner Tenant B -> outer Tenant A resumes cleanly
      const nested = await multiUow.runInTenantTransaction(
        staffCtx(data.tenantAId, "u-a", "nest-a"),
        async () => {
          const before = await multiUow
            .getActiveTransaction()
            .branch.findMany({ select: { id: true } });
          const inner = await multiUow.runInTenantTransaction(
            staffCtx(data.tenantBId, "u-b", "nest-b"),
            async () => multiUow.getActiveTransaction().branch.findMany({ select: { id: true } }),
          );
          const after = await multiUow
            .getActiveTransaction()
            .branch.findMany({ select: { id: true } });
          return { before, inner, after };
        },
      );
      expect(nested.before.map((r) => r.id)).toEqual([data.branchA1Id]);
      expect(nested.inner.map((r) => r.id)).toEqual([data.branchB1Id]);
      expect(nested.after.map((r) => r.id)).toEqual([data.branchA1Id]);
    } finally {
      await multiConn.onModuleDestroy();
    }
  });

  it("4. Contrasts session-level GUC persistence (unsafe) vs transaction-local is_local=true (PrismaUnitOfWork safe behavior)", async () => {
    const rawPool = new Pool({ connectionString: pair.businessAppUrl, max: 1 });
    try {
      const c1 = await rawPool.connect();
      try {
        await c1.query("BEGIN");
        // Transaction-local is_local = true (what PrismaUnitOfWork uses)
        await c1.query(
          `SELECT set_config('app.current_tenant_id', $1, true), set_config('app.actor_type', 'STAFF', true)`,
          [data.tenantAId],
        );
        expect((await c1.query("SELECT id FROM business.branches")).rowCount).toBe(1);
        await c1.query("COMMIT");
      } finally {
        c1.release();
      }

      // Next checkout on the exact same physical connection sees clean empty GUC and 0 rows
      const c2 = await rawPool.connect();
      try {
        const check = await c2.query<{ tid: string; cnt: number }>(
          "SELECT COALESCE(current_setting('app.current_tenant_id', true), '') AS tid, (SELECT count(*)::int FROM business.branches) AS cnt",
        );
        expect(check.rows[0]!.tid).toBe("");
        expect(check.rows[0]!.cnt).toBe(0);
      } finally {
        c2.release();
      }
    } finally {
      await rawPool.end();
    }
  });
});
