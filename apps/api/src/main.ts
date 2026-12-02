import "reflect-metadata";
import { Logger } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { SwaggerModule } from "@nestjs/swagger";
import { AppModule } from "./app.module.js";
import { buildOpenApiDocument, configureApp } from "./app.setup.js";

async function bootstrap(): Promise<void> {
  const logger = new Logger("Bootstrap");
  const app = await NestFactory.create(AppModule);
  app.enableShutdownHooks();

  configureApp(app);

  if (process.env["NODE_ENV"] !== "production") {
    const document = buildOpenApiDocument(app);
    SwaggerModule.setup("api/docs", app, document);
  }

  const port = Number(process.env["PORT"] ?? process.env["API_PORT"] ?? "4000");
  const host = process.env["API_HOST"] ?? "0.0.0.0";
  await app.listen(port, host);
  logger.log(`Retail ERP API listening on http://${host}:${port}`);
}

void bootstrap();
