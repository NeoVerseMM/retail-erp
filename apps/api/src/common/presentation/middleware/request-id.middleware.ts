import { randomUUID } from "node:crypto";
import { Injectable, type NestMiddleware } from "@nestjs/common";
import { REQUEST_ID_HEADER } from "@retail-erp/shared-utils";
import type { NextFunction, Response } from "express";
import { requestCorrelationStorage } from "../../application/request-context.store.js";
import type { RequestWithContext } from "../http-request.types.js";

const SAFE_REQUEST_ID_PATTERN = /^[A-Za-z0-9._:-]{1,64}$/;

@Injectable()
export class RequestIdMiddleware implements NestMiddleware {
  use(req: RequestWithContext, res: Response, next: NextFunction): void {
    const incomingHeader = req.headers[REQUEST_ID_HEADER];
    const candidate = Array.isArray(incomingHeader) ? incomingHeader[0] : incomingHeader;
    const trimmed = candidate?.trim();
    const requestId = trimmed && SAFE_REQUEST_ID_PATTERN.test(trimmed) ? trimmed : randomUUID();

    req.requestId = requestId;
    res.setHeader(REQUEST_ID_HEADER, requestId);

    const ipAddress = req.ip?.slice(0, 64);
    requestCorrelationStorage.run({ requestId, ipAddress }, () => {
      next();
    });
  }
}
