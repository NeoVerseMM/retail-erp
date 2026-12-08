import { Injectable } from "@nestjs/common";
import { v7 as uuidv7 } from "uuid";
import type {
  NumberSequenceEntityType,
  NumberSequencePort,
} from "../../application/number-sequence.port.js";
import { DEFAULT_SEQUENCE_TEMPLATES } from "../../domain/rbac-catalog.js";
import { PrismaUnitOfWork } from "./unit-of-work.service.js";

interface AllocatedSequenceRow {
  readonly prefix: string;
  readonly allocated_value: bigint | number | string;
}

@Injectable()
export class NumberSequenceService implements NumberSequencePort {
  constructor(private readonly unitOfWork: PrismaUnitOfWork) {}

  /**
   * Allocates the next sequential business document number inside the caller's active
   * interactive `UnitOfWork` transaction using a single atomic `SELECT ... FOR UPDATE` +
   * `UPDATE ... RETURNING` CTE on the happy path (falling back to lazy initialization
   * only when no matching period row exists yet).
   */
  async nextSequenceNumber(
    tenantId: string,
    entityType: NumberSequenceEntityType,
    branchId?: string | null,
  ): Promise<string> {
    const tx = this.unitOfWork.getActiveTransaction();
    const yearKey = new Date().getUTCFullYear().toString();

    const allocateOnce = async (): Promise<AllocatedSequenceRow | undefined> => {
      const rows = branchId
        ? await tx.$queryRaw<AllocatedSequenceRow[]>`
            WITH target AS (
              SELECT "id"
              FROM "business"."number_sequences"
              WHERE "tenant_id" = ${tenantId}::uuid
                AND ("branch_id" = ${branchId}::uuid OR "branch_id" IS NULL)
                AND "entity_type" = ${entityType}::"business"."SequenceEntityType"
                AND (
                  "current_period_key" = ${yearKey}
                  OR "reset_period" = 'NONE'::"business"."SequenceResetPeriod"
                )
              ORDER BY
                ("branch_id" IS NOT NULL) DESC,
                ("reset_period" = 'NONE'::"business"."SequenceResetPeriod") DESC,
                "updated_at" DESC
              LIMIT 1
              FOR UPDATE
            )
            UPDATE "business"."number_sequences" ns
            SET "prefix" = CASE
                  WHEN ns."entity_type" = 'RETURN'::"business"."SequenceEntityType" AND ns."prefix" LIKE 'RET-%'
                  THEN regexp_replace(ns."prefix", '^RET-', 'SR-')
                  ELSE ns."prefix"
                END,
                "next_value" = ns."next_value" + 1,
                "updated_at" = now()
            FROM target
            WHERE ns."id" = target."id"
            RETURNING ns."prefix", (ns."next_value" - 1) AS allocated_value
          `
        : await tx.$queryRaw<AllocatedSequenceRow[]>`
            WITH target AS (
              SELECT "id"
              FROM "business"."number_sequences"
              WHERE "tenant_id" = ${tenantId}::uuid
                AND "branch_id" IS NULL
                AND "entity_type" = ${entityType}::"business"."SequenceEntityType"
                AND (
                  "current_period_key" = ${yearKey}
                  OR "reset_period" = 'NONE'::"business"."SequenceResetPeriod"
                )
              ORDER BY
                ("reset_period" = 'NONE'::"business"."SequenceResetPeriod") DESC,
                "updated_at" DESC
              LIMIT 1
              FOR UPDATE
            )
            UPDATE "business"."number_sequences" ns
            SET "prefix" = CASE
                  WHEN ns."entity_type" = 'RETURN'::"business"."SequenceEntityType" AND ns."prefix" LIKE 'RET-%'
                  THEN regexp_replace(ns."prefix", '^RET-', 'SR-')
                  ELSE ns."prefix"
                END,
                "next_value" = ns."next_value" + 1,
                "updated_at" = now()
            FROM target
            WHERE ns."id" = target."id"
            RETURNING ns."prefix", (ns."next_value" - 1) AS allocated_value
          `;
      return rows[0];
    };

    let allocated = await allocateOnce();

    if (!allocated) {
      if (entityType === "CUSTOMER") {
        const maxRows = await tx.$queryRaw<Array<{ readonly max_num: bigint | number | string }>>`
          SELECT COALESCE(
            MAX((substring("code" FROM '^CUST-([0-9]+)$'))::bigint),
            0
          ) AS max_num
          FROM "business"."customers"
          WHERE "tenant_id" = ${tenantId}::uuid
            AND "code" ~ '^CUST-[0-9]+$'
        `;
        const initialNext = BigInt(maxRows[0]?.max_num ?? 0) + 1n;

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
            'CUSTOMER'::"business"."SequenceEntityType",
            'CUST-',
            ${initialNext},
            'NONE'::"business"."SequenceResetPeriod",
            'GLOBAL',
            now()
          )
          ON CONFLICT ("tenant_id", "branch_id", "entity_type", "current_period_key") DO NOTHING
        `;
      } else {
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
      }

      allocated = await allocateOnce();
    }

    if (!allocated) {
      throw new Error(`Unable to allocate number sequence for ${entityType}.`);
    }

    const currentValue = BigInt(allocated.allocated_value);
    return `${allocated.prefix}${currentValue.toString().padStart(5, "0")}`;
  }
}
