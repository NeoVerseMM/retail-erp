import "reflect-metadata";
import { config as loadEnv } from "dotenv";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { NestFactory } from "@nestjs/core";
import { stringify as stringifyYaml } from "yaml";
import { AppModule } from "./app.module.js";
import { buildOpenApiDocument, configureApp } from "./app.setup.js";

const currentDir = dirname(fileURLToPath(import.meta.url));
loadEnv({ path: resolve(currentDir, "../../../.env") });
loadEnv({ path: resolve(currentDir, "../.env") });

process.env["DATABASE_URL"] ??=
  "postgresql://retail_erp_app:placeholder@127.0.0.1:5432/retail_erp_dev";
process.env["JWT_ACCESS_SECRET"] ??= "openapi-export-placeholder-jwt-secret-32chars";

async function exportOpenApi(): Promise<void> {
  const app = await NestFactory.create(AppModule, { logger: ["error"] });
  configureApp(app);

  const document = buildOpenApiDocument(app);
  const outPath = resolve(currentDir, "../../../packages/api-contracts/openapi/openapi.v1.yaml");
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, stringifyYaml(document), "utf8");

  await app.close();
  process.stdout.write(`Exported OpenAPI 3.1 contract to ${outPath}\n`);
}

void exportOpenApi();
