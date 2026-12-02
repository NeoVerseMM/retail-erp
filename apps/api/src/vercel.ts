import "reflect-metadata";
import type { IncomingMessage, ServerResponse } from "node:http";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "./app.module.js";
import { configureApp } from "./app.setup.js";

type HttpRequestHandler = (req: IncomingMessage, res: ServerResponse) => void;

let cachedHandlerPromise: Promise<HttpRequestHandler> | undefined;

async function createHandler(): Promise<HttpRequestHandler> {
  const app = await NestFactory.create(AppModule);
  configureApp(app);
  await app.init();
  const adapterInstance: unknown = app.getHttpAdapter().getInstance();
  if (typeof adapterInstance !== "function") {
    throw new Error("Expected NestJS HTTP adapter instance to be a request handler function.");
  }
  return adapterInstance as HttpRequestHandler;
}

export async function getVercelHandler(): Promise<HttpRequestHandler> {
  if (!cachedHandlerPromise) {
    cachedHandlerPromise = createHandler().catch((error: unknown) => {
      cachedHandlerPromise = undefined;
      throw error;
    });
  }
  return cachedHandlerPromise;
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const requestHandler = await getVercelHandler();
  requestHandler(req, res);
}
