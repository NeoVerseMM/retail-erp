import { config as loadEnv } from "dotenv";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "prisma/config";
import { assertSafePrismaCliTarget } from "../src/common/infrastructure/config/database-target-guard.js";

const currentDir = dirname(fileURLToPath(import.meta.url));
loadEnv({ path: resolve(currentDir, "../../../.env") });
loadEnv({ path: resolve(currentDir, "../.env") });

const nodeEnv = process.env["NODE_ENV"] ?? "development";
const isLocalValidationEnv = nodeEnv !== "production" && nodeEnv !== "staging" && nodeEnv !== "uat";
const isGenerateOnly = process.argv.includes("generate");

const directDatabaseUrl =
  process.env["PLATFORM_DIRECT_DATABASE_URL"] ??
  (isLocalValidationEnv || isGenerateOnly
    ? "postgresql://retail_erp_migrator:migrator_dev_only@localhost:5432/duwunstar_platform_dev"
    : undefined);

if (!directDatabaseUrl) {
  throw new Error(
    "PLATFORM_DIRECT_DATABASE_URL (migrator role) must be configured before running Platform Prisma migrations or validation in uat/staging/production.",
  );
}

const shadowDatabaseUrl = process.env["PLATFORM_SHADOW_DATABASE_URL"];

assertSafePrismaCliTarget({
  schemaKind: "platform",
  directDatabaseUrl,
  shadowDatabaseUrl,
  nodeEnv,
  argv: process.argv,
});

export default defineConfig({
  schema: resolve(currentDir, "platform/schema.prisma"),
  migrations: {
    path: resolve(currentDir, "platform/migrations"),
  },
  datasource: {
    url: directDatabaseUrl,
    ...(shadowDatabaseUrl ? { shadowDatabaseUrl } : {}),
  },
});
