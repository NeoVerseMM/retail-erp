import "reflect-metadata";
import type { Server } from "node:http";
import { Logger } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { SwaggerModule } from "@nestjs/swagger";
import { AppModule } from "./app.module.js";
import { buildOpenApiDocument, configureApp } from "./app.setup.js";
import { isStrictEnv } from "./common/infrastructure/config/env.validation.js";

const HTTP_KEEP_ALIVE_TIMEOUT_MS = 65_000;
const HTTP_HEADERS_TIMEOUT_MS = 66_000;
const HTTP_REQUEST_TIMEOUT_MS = 35_000;

async function bootstrap(): Promise<void> {
  const logger = new Logger("Bootstrap");
  const app = await NestFactory.create(AppModule);
  app.enableShutdownHooks();

  configureApp(app);

  if (!isStrictEnv(process.env["NODE_ENV"])) {
    const document = buildOpenApiDocument(app);
    SwaggerModule.setup("api/docs", app, document);
  }

  const httpServer = app.getHttpServer() as Server;
  httpServer.keepAliveTimeout = HTTP_KEEP_ALIVE_TIMEOUT_MS;
  httpServer.headersTimeout = HTTP_HEADERS_TIMEOUT_MS;
  httpServer.requestTimeout = HTTP_REQUEST_TIMEOUT_MS;

  const port = Number(process.env["PORT"] ?? process.env["API_PORT"] ?? "4000");
  const host = process.env["API_HOST"] ?? "0.0.0.0";
  await app.listen(port, host);
  logger.log(`Retail ERP API listening on http://${host}:${port}`);
}

void bootstrap();
