import { PrismaPg } from "@prisma/adapter-pg";
import { config as loadEnv } from "dotenv";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Pool } from "pg";
import { isLocalEnvAutoLoadAllowed } from "../src/common/infrastructure/config/seed-config.js";
import { PrismaClient as BusinessPrismaClient } from "../src/generated/prisma-business/client.js";
import { PrismaClient as PlatformPrismaClient } from "../src/generated/prisma-platform/client.js";
import { syncTenantRbacOnTx } from "../src/modules/roles/application/rbac-catalog-sync.service.js";

const currentDir = dirname(fileURLToPath(import.meta.url));
if (isLocalEnvAutoLoadAllowed(process.env)) {
  loadEnv({ path: resolve(currentDir, "../../../.env") });
  loadEnv({ path: resolve(currentDir, "../.env") });
}

interface BusinessClientEntry {
  readonly pool: Pool;
  readonly client: BusinessPrismaClient;
}

function resolvePlatformUrl(): string {
  const url = process.env["PLATFORM_DATABASE_URL"] ?? process.env["PLATFORM_DIRECT_DATABASE_URL"];
  if (!url) {
    throw new Error("PLATFORM_DATABASE_URL must be configured to run rbac:sync.");
  }
  return url;
}

function resolveBusinessUrl(dbKey: string): string | null {
  const envKey = `BUSINESS_DB_URL_${dbKey.toUpperCase()}`;
  return process.env[envKey] ?? null;
}

async function main(): Promise<void> {
  const platformPool = new Pool({ connectionString: resolvePlatformUrl() });
  const platformPrisma = new PlatformPrismaClient({ adapter: new PrismaPg(platformPool) });
  const businessClients = new Map<string, BusinessClientEntry>();

  try {
    const tenants = await platformPrisma.tenant.findMany({
      where: {
        status: { in: ["ACTIVE", "TRIAL"] },
        isArchivedWorkspace: false,
      },
      include: {
        database: true,
      },
      orderBy: { createdAt: "asc" },
    });

    let syncedCount = 0;
    let skippedCount = 0;

    for (const tenant of tenants) {
      if (!tenant.database || tenant.database.status !== "ACTIVE") {
        skippedCount += 1;
        continue;
      }

      const businessUrl = resolveBusinessUrl(tenant.database.dbKey);
      if (!businessUrl) {
        console.warn(
          `[rbac:sync] skipping tenant=${tenant.domainCode} (${tenant.id}): missing BUSINESS_DB_URL_${tenant.database.dbKey.toUpperCase()}`,
        );
        skippedCount += 1;
        continue;
      }

      let entry = businessClients.get(businessUrl);
      if (!entry) {
        const pool = new Pool({ connectionString: businessUrl });
        const client = new BusinessPrismaClient({ adapter: new PrismaPg(pool) });
        entry = { pool, client };
        businessClients.set(businessUrl, entry);
      }

      const result = await entry.client.$transaction(
        async (tx) => {
          await tx.$executeRaw`
          SELECT
            set_config('app.current_tenant_id', ${tenant.id}, true),
            set_config('app.actor_type', 'SYSTEM', true),
            set_config('app.current_customer_id', '', true)
        `;
          return syncTenantRbacOnTx(tx, tenant.id);
        },
        { maxWait: 15_000, timeout: 60_000 },
      );

      syncedCount += 1;
      console.log(
        `[rbac:sync] tenant=${tenant.domainCode} (${tenant.id}) perms=${result.permissionsSynced} rolesCreated=${result.rolesCreated} rulesApplied=${result.backfillRulesApplied.length}`,
      );
    }

    console.log(
      `RBAC catalog sync complete: synced=${syncedCount}, skipped=${skippedCount}, total=${tenants.length}`,
    );
  } finally {
    await Promise.all(
      [...businessClients.values()].map(async (entry) => {
        await entry.client.$disconnect();
        await entry.pool.end();
      }),
    );
    await platformPrisma.$disconnect();
    await platformPool.end();
  }
}

main().catch((error) => {
  console.error("RBAC catalog sync failed:", error);
  process.exitCode = 1;
});
