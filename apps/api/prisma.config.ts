import { config as loadEnv } from "dotenv";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "prisma/config";

const currentDir = dirname(fileURLToPath(import.meta.url));
loadEnv({ path: resolve(currentDir, "../../.env") });
loadEnv({ path: resolve(currentDir, ".env") });

const nodeEnv = process.env["NODE_ENV"] ?? "development";
const isLocalValidationEnv = nodeEnv !== "production" && nodeEnv !== "staging";

const directDatabaseUrl =
  process.env["DIRECT_DATABASE_URL"] ??
  (isLocalValidationEnv
    ? "postgresql://retail_erp_migrator:migrator_dev_only@localhost:5432/retail_erp_dev"
    : undefined);

if (!directDatabaseUrl) {
  throw new Error(
    "DIRECT_DATABASE_URL (migrator role) must be configured before running Prisma migrations or validation in staging/production.",
  );
}

const shadowDatabaseUrl = process.env["SHADOW_DATABASE_URL"];

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    url: directDatabaseUrl,
    ...(shadowDatabaseUrl ? { shadowDatabaseUrl } : {}),
  },
});
