import { Injectable } from "@nestjs/common";
import { v7 as uuidv7 } from "uuid";
import type {
  NumberSequenceEntityType,
  NumberSequencePort,
} from "../../application/number-sequence.port.js";
import { DEFAULT_SEQUENCE_TEMPLATES } from "../../domain/rbac-catalog.js";
import { PrismaUnitOfWork } from "./unit-of-work.service.js";

interface LockedSequenceRow {
  readonly id: string;
  readonly prefix: string;
  readonly next_value: bigint | number | string;
}

@Injectable()
export class NumberSequenceService implements NumberSequencePort {
  constructor(private readonly unitOfWork: PrismaUnitOfWork) {}

  /**
   * Allocates the next sequential business document number inside the caller's active
   * interactive `UnitOfWork` transaction using `SELECT ... FOR UPDATE`.
   */
  async nextSequenceNumber(
    tenantId: string,
    entityType: NumberSequenceEntityType,
    branchId?: string | null,
  ): Promise<string> {
    const tx = this.unitOfWork.getActiveTransaction();
    const yearKey = new Date().getUTCFullYear().toString();

    let lockedRow: LockedSequenceRow | undefined;

    if (branchId) {
      const branchRows = await tx.$queryRaw<LockedSequenceRow[]>`
        SELECT "id", "prefix", "next_value"
        FROM "business"."number_sequences"
        WHERE "tenant_id" = ${tenantId}::uuid
          AND "branch_id" = ${branchId}::uuid
          AND "entity_type" = ${entityType}::"business"."SequenceEntityType"
          AND (
            "current_period_key" = ${yearKey}
            OR "reset_period" = 'NONE'::"business"."SequenceResetPeriod"
          )
        ORDER BY ("reset_period" = 'NONE'::"business"."SequenceResetPeriod") DESC, "updated_at" DESC
        LIMIT 1
        FOR UPDATE
      `;
      lockedRow = branchRows[0];
    }

    if (!lockedRow) {
      const defaultRows = await tx.$queryRaw<LockedSequenceRow[]>`
        SELECT "id", "prefix", "next_value"
        FROM "business"."number_sequences"
        WHERE "tenant_id" = ${tenantId}::uuid
          AND "branch_id" IS NULL
          AND "entity_type" = ${entityType}::"business"."SequenceEntityType"
          AND (
            "current_period_key" = ${yearKey}
            OR "reset_period" = 'NONE'::"business"."SequenceResetPeriod"
          )
        ORDER BY ("reset_period" = 'NONE'::"business"."SequenceResetPeriod") DESC, "updated_at" DESC
        LIMIT 1
        FOR UPDATE
      `;
      lockedRow = defaultRows[0];
    }

    if (!lockedRow) {
      const tpl = DEFAULT_SEQUENCE_TEMPLATES.find((item) => item.entityType === entityType);
      const basePrefix = tpl ? tpl.prefix : `${entityType.slice(0, 3)}-`;
      const periodPrefix = `${basePrefix}${yearKey}-`;

      await tx.$executeRaw`
        INSERT INTO "business"."number_sequences" (
          "id",
          "tenant_id",
          "branch_id",
          "entity_type",
          "prefix",
          "next_value",
          "reset_period",
          "current_period_key",
          "updated_at"
        )
        VALUES (
          ${uuidv7()}::uuid,
          ${tenantId}::uuid,
          NULL,
          ${entityType}::"business"."SequenceEntityType",
          ${periodPrefix},
          1,
          'YEARLY'::"business"."SequenceResetPeriod",
          ${yearKey},
          now()
        )
        ON CONFLICT ("tenant_id", "branch_id", "entity_type", "current_period_key") DO NOTHING
      `;

      const createdRows = await tx.$queryRaw<LockedSequenceRow[]>`
        SELECT "id", "prefix", "next_value"
        FROM "business"."number_sequences"
        WHERE "tenant_id" = ${tenantId}::uuid
          AND "branch_id" IS NULL
          AND "entity_type" = ${entityType}::"business"."SequenceEntityType"
          AND "current_period_key" = ${yearKey}
        FOR UPDATE
      `;
      lockedRow = createdRows[0];
    }

    if (!lockedRow) {
      throw new Error(`Unable to allocate number sequence for ${entityType}.`);
    }

    const currentValue = BigInt(lockedRow.next_value);
    const formatted = `${lockedRow.prefix}${currentValue.toString().padStart(5, "0")}`;

    await tx.$executeRaw`
      UPDATE "business"."number_sequences"
      SET "next_value" = "next_value" + 1,
          "updated_at" = now()
      WHERE "id" = ${lockedRow.id}::uuid
    `;

    return formatted;
  }
}
