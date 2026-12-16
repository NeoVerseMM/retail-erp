import { createHash } from "node:crypto";
import { Injectable } from "@nestjs/common";
import { v7 as uuidv7 } from "uuid";
import type {
  IdempotencyPort,
  IdempotentExecutionResult,
} from "../../application/idempotency.port.js";
import { ConflictDomainError, ValidationDomainError } from "../../domain/domain-error.js";
import { PrismaUnitOfWork } from "./unit-of-work.service.js";

function canonicalize(value: unknown): unknown {
  if (value === null || value === undefined) {
    return null;
  }
  if (Array.isArray(value)) {
    return value.map((item) => canonicalize(item));
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (typeof value === "object") {
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      const entry = (value as Record<string, unknown>)[key];
      if (entry !== undefined) {
        sorted[key] = canonicalize(entry);
      }
    }
    return sorted;
  }
  return value;
}

function hashCanonicalPayload(payload: unknown): string {
  const canonicalJson = JSON.stringify(canonicalize(payload));
  return createHash("sha256")
    .update(canonicalJson ?? "null", "utf8")
    .digest("hex");
}

interface LockedIdempotencyRow {
  readonly id: string;
  readonly request_hash: string;
  readonly status: "IN_PROGRESS" | "COMPLETED";
  readonly response_status: number | null;
  readonly response_body: unknown;
  readonly expires_at: Date;
}

@Injectable()
export class IdempotencyService implements IdempotencyPort {
  constructor(private readonly unitOfWork: PrismaUnitOfWork) {}

  async executeIdempotent<T>(input: {
    readonly tenantId: string;
    readonly actorId: string;
    readonly endpoint: string;
    readonly idempotencyKey: string;
    readonly payload: unknown;
    readonly successStatusCode: number;
    readonly work: () => Promise<T>;
  }): Promise<IdempotentExecutionResult<T>> {
    const key = input.idempotencyKey.trim();
    if (key.length < 8 || key.length > 128) {
      throw new ValidationDomainError(
        "Idempotency-Key must be between 8 and 128 characters.",
        "INVALID_IDEMPOTENCY_KEY",
      );
    }

    const tx = this.unitOfWork.getActiveTransaction();
    // Bind request hash to both actorId and canonical payload so cross-actor replay is rejected.
    const requestHash = hashCanonicalPayload({
      actorId: input.actorId,
      payload: input.payload,
    });
    let activeRecordId = uuidv7();

    const inserted = await tx.$executeRaw`
      INSERT INTO "business"."idempotency_records" (
        "id",
        "tenant_id",
        "endpoint",
        "idempotency_key",
        "request_hash",
        "status",
        "expires_at",
        "created_at"
      )
      VALUES (
        ${activeRecordId}::uuid,
        ${input.tenantId}::uuid,
        ${input.endpoint},
        ${key},
        ${requestHash},
        'IN_PROGRESS'::"business"."IdempotencyStatus",
        now() + interval '24 hours',
        now()
      )
      ON CONFLICT ("tenant_id", "endpoint", "idempotency_key") DO NOTHING
    `;

    if (Number(inserted) === 0) {
      const existingRows = await tx.$queryRaw<LockedIdempotencyRow[]>`
        SELECT
          "id",
          "request_hash",
          "status",
          "response_status",
          "response_body",
          "expires_at"
        FROM "business"."idempotency_records"
        WHERE "tenant_id" = ${input.tenantId}::uuid
          AND "endpoint" = ${input.endpoint}
          AND "idempotency_key" = ${key}
        FOR UPDATE
      `;
      const existing = existingRows[0];
      if (!existing) {
        throw new ConflictDomainError(
          "Idempotency state conflict; please retry with a new Idempotency-Key.",
          "IDEMPOTENCY_CONFLICT",
        );
      }

      if (existing.expires_at.getTime() <= Date.now()) {
        if (existing.status === "COMPLETED") {
          throw new ConflictDomainError(
            "This Idempotency-Key has expired and cannot be reused; generate a new Idempotency-Key.",
            "IDEMPOTENCY_KEY_EXPIRED",
          );
        }
        activeRecordId = existing.id;
        await tx.$executeRaw`
          UPDATE "business"."idempotency_records"
          SET "status" = 'IN_PROGRESS'::"business"."IdempotencyStatus",
              "request_hash" = ${requestHash},
              "response_status" = NULL,
              "response_body" = NULL,
              "expires_at" = now() + interval '24 hours'
          WHERE "tenant_id" = ${input.tenantId}::uuid
            AND "id" = ${existing.id}::uuid
        `;
      } else {
        if (existing.request_hash !== requestHash) {
          throw new ConflictDomainError(
            "Idempotency-Key was already used with a different request payload or principal.",
            "IDEMPOTENCY_CONFLICT",
          );
        }

        if (existing.status === "COMPLETED" && existing.response_body !== null) {
          return {
            replayed: true,
            statusCode: existing.response_status ?? input.successStatusCode,
            data: existing.response_body as T,
          };
        }

        throw new ConflictDomainError(
          "A request with this Idempotency-Key is currently in progress.",
          "IDEMPOTENCY_IN_PROGRESS",
        );
      }
    }

    const data = await input.work();
    const serializedJson = JSON.stringify(data);

    await tx.$executeRaw`
      UPDATE "business"."idempotency_records"
      SET "status" = 'COMPLETED'::"business"."IdempotencyStatus",
          "response_status" = ${input.successStatusCode}::smallint,
          "response_body" = ${serializedJson}::jsonb
      WHERE "tenant_id" = ${input.tenantId}::uuid
        AND "id" = ${activeRecordId}::uuid
    `;

    return {
      replayed: false,
      statusCode: input.successStatusCode,
      data,
    };
  }
}
