import { type INestApplication, Logger, ValidationPipe, VersioningType } from "@nestjs/common";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { DocumentBuilder, type OpenAPIObject, SwaggerModule } from "@nestjs/swagger";
import { REQUEST_ID_HEADER } from "@retail-erp/shared-utils";
import cookieParser from "cookie-parser";
import type { NextFunction, Request, Response } from "express";
import helmet from "helmet";
import { requestCorrelationStorage } from "./common/application/request-context.store.js";
import { isStrictEnv, parseTrustProxyHops } from "./common/infrastructure/config/env.validation.js";
import { MetricsRegistryService } from "./common/infrastructure/observability/metrics-registry.service.js";
import {
  classifyError,
  formatStructuredLog,
  normalizeRouteTemplate,
} from "./common/infrastructure/observability/structured-logger.js";
import { HttpExceptionFilter } from "./common/presentation/filters/http-exception.filter.js";
import { APPROVAL_TOKEN_HEADER } from "./common/presentation/guards/permission.guard.js";
import type { RequestWithContext } from "./common/presentation/http-request.types.js";
import { RequestIdMiddleware } from "./common/presentation/middleware/request-id.middleware.js";
import { validationExceptionFactory } from "./common/presentation/pipes/validation-exception.factory.js";

const httpAccessLogger = new Logger("HttpAccess");

export function configureApp(app: INestApplication): void {
  const expressApp = app.getHttpAdapter().getInstance() as {
    set?: (setting: string, value: unknown) => void;
  };
  if (typeof expressApp.set === "function") {
    expressApp.set("trust proxy", parseTrustProxyHops(process.env));
  }

  let metricsRegistry: MetricsRegistryService | undefined;
  try {
    metricsRegistry = app.get(MetricsRegistryService, { strict: false });
  } catch {
    metricsRegistry = undefined;
  }

  const requestIdMiddleware = new RequestIdMiddleware();
  const emitStructuredAccessLogs =
    process.env["HTTP_ACCESS_LOG"] === "true" ||
    ((process.env["NODE_ENV"] ?? "development") !== "test" && !process.env["VITEST"]);

  app.use((req: Request, res: Response, next: NextFunction) => {
    const startNs = process.hrtime.bigint();
    const typedReq = req as RequestWithContext;
    requestIdMiddleware.use(typedReq, res, () => {
      // Capture the per-request correlation object reference synchronously while inside ALS
      // so `res.on("finish")` reliably sees `tenantId` and `dbKey` mutated downstream.
      const correlation = requestCorrelationStorage.getStore();
      res.on("finish", () => {
        try {
          const durationMs = Number(process.hrtime.bigint() - startNs) / 1_000_000;
          const cleanPath = (typedReq.originalUrl ?? typedReq.url ?? "/").split("?")[0] ?? "/";
          const routeTemplate = normalizeRouteTemplate(typedReq);
          const tenantId =
            typedReq.principal && "tenantId" in typedReq.principal
              ? typedReq.principal.tenantId
              : correlation?.tenantId;
          const dbKey = correlation?.dbKey ?? null;
          const errorCode = correlation?.errorCode ?? null;
          const errorClassification = classifyError(res.statusCode, errorCode ?? undefined);

          try {
            metricsRegistry?.recordHttpRequest({
              method: typedReq.method,
              path: cleanPath,
              statusCode: res.statusCode,
              durationMs,
              tenantId,
            });
          } catch {
            // Isolate metrics recording failures from normal HTTP responses.
          }

          if (emitStructuredAccessLogs) {
            const roundedDuration = Number(durationMs.toFixed(2));
            const isSlow = durationMs >= 250;
            const severity = res.statusCode >= 500 ? "ERROR" : isSlow ? "WARN" : "INFO";
            const entry = formatStructuredLog({
              severity,
              event: isSlow ? "SLOW_REQUEST" : "HTTP_REQUEST",
              requestId: typedReq.requestId ?? "unknown",
              tenantId: tenantId ?? null,
              dbKey,
              fields: {
                method: typedReq.method,
                path: cleanPath,
                routeTemplate,
                statusCode: res.statusCode,
                durationMs: roundedDuration,
                errorClassification,
                errorCode,
                actorType: typedReq.principal?.actorType ?? null,
              },
            });
            if (res.statusCode >= 500) {
              httpAccessLogger.error(entry);
            } else if (isSlow) {
              httpAccessLogger.warn(entry);
            } else {
              httpAccessLogger.log(entry);
            }
          }
        } catch {
          // Monitoring/logging failure isolation: never crash on response finish.
        }
      });
      next();
    });
  });

  app.use(helmet());
  app.use(cookieParser());

  // Shop logo base64 payloads can reach ~136 KB, exceeding Express's 100 KB default; keep limit tight at 256 KB.
  if (
    "useBodyParser" in app &&
    typeof (app as NestExpressApplication).useBodyParser === "function"
  ) {
    const expressNestApp = app as NestExpressApplication;
    expressNestApp.useBodyParser("json", { limit: "256kb" });
    expressNestApp.useBodyParser("urlencoded", { extended: true, limit: "256kb" });
  }

  const corsOrigins = process.env["CORS_ORIGIN"]
    ?.split(",")
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);

  if (corsOrigins?.some((origin) => origin === "*" || origin.includes("*"))) {
    throw new Error("CORS_ORIGIN cannot contain wildcard '*' when credentials are enabled.");
  }

  const nodeEnv = process.env["NODE_ENV"] ?? "development";
  if (isStrictEnv(nodeEnv) && (!corsOrigins || corsOrigins.length === 0)) {
    throw new Error(`CORS_ORIGIN must be configured in ${nodeEnv}.`);
  }

  app.enableCors({
    origin: (
      requestOrigin: string | undefined,
      callback: (err: Error | null, allow?: boolean) => void,
    ) => {
      if (!requestOrigin) {
        return callback(null, true);
      }
      if (corsOrigins && corsOrigins.includes(requestOrigin)) {
        return callback(null, true);
      }
      if (nodeEnv === "development" || nodeEnv === "test") {
        const isLocalNetwork =
          /^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|100\.\d+\.\d+\.\d+)(:\d+)?$/.test(
            requestOrigin,
          );
        if (isLocalNetwork) {
          return callback(null, true);
        }
      }
      callback(null, false);
    },
    credentials: true,
    exposedHeaders: [REQUEST_ID_HEADER],
    allowedHeaders: [
      "Content-Type",
      "Authorization",
      REQUEST_ID_HEADER,
      "x-csrf-token",
      "idempotency-key",
      APPROVAL_TOKEN_HEADER,
    ],
  });

  app.setGlobalPrefix("api");
  app.enableVersioning({
    type: VersioningType.URI,
    defaultVersion: "1",
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      exceptionFactory: validationExceptionFactory,
    }),
  );

  app.useGlobalFilters(new HttpExceptionFilter(metricsRegistry));
}

export function buildOpenApiDocument(app: INestApplication): OpenAPIObject {
  const swaggerConfig = new DocumentBuilder()
    .setOpenAPIVersion("3.1.0")
    .setTitle("Retail ERP SaaS API")
    .setDescription("Multi-tenant Retail ERP Admin & Mobile Customer Portal REST API")
    .setVersion("0.1.0")
    .addBearerAuth({
      type: "http",
      scheme: "bearer",
      bearerFormat: "JWT",
    })
    .build();

  return SwaggerModule.createDocument(app, swaggerConfig);
}
