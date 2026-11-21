import { Inject, Injectable } from "@nestjs/common";
import { normalizeBilingualText, normalizeOptionalBilingualText } from "@retail-erp/shared-utils";
import { v7 as uuidv7 } from "uuid";
import {
  UNIT_OF_WORK_PORT,
  type UnitOfWorkPort,
} from "../../../common/application/unit-of-work.port.js";
import { NotFoundDomainError, ValidationDomainError } from "../../../common/domain/domain-error.js";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import { AuditLogsFacade } from "../../audit-logs/application/audit-logs.facade.js";
import {
  UNIT_REPOSITORY_PORT,
  type UnitRecord,
  type UnitRepositoryPort,
} from "../domain/unit.repository.js";

@Injectable()
export class UnitsService {
  constructor(
    @Inject(UNIT_OF_WORK_PORT) private readonly unitOfWork: UnitOfWorkPort,
    @Inject(UNIT_REPOSITORY_PORT) private readonly unitRepo: UnitRepositoryPort,
    private readonly auditLogsFacade: AuditLogsFacade,
  ) {}

  async listUnits(principal: StaffTenantContext): Promise<readonly UnitRecord[]> {
    return this.unitOfWork.runInTenantTransaction(principal, () => this.unitRepo.listAll());
  }

  async createUnit(
    principal: StaffTenantContext,
    input: {
      readonly code: string;
      readonly name: string;
      readonly nameSecondary?: string | null;
      readonly allowsDecimal: boolean;
    },
  ): Promise<UnitRecord> {
    const normalizedCode = input.code.trim().toUpperCase();
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const created = await this.unitRepo.create({
        id: uuidv7(),
        tenantId: principal.tenantId,
        code: normalizedCode,
        name: normalizeBilingualText(input.name),
        nameSecondary: normalizeOptionalBilingualText(input.nameSecondary) ?? null,
        allowsDecimal: input.allowsDecimal,
      });

      await this.auditLogsFacade.recordInCurrentTx({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        actorType: "STAFF",
        action: "UNIT_CREATED",
        entityType: "UNIT",
        entityId: created.id,
        newValues: {
          code: created.code,
          name: created.name,
          nameSecondary: created.nameSecondary,
          allowsDecimal: created.allowsDecimal,
        },
        requestId: principal.requestId,
      });

      return created;
    });
  }

  async updateUnit(
    principal: StaffTenantContext,
    unitId: string,
    patch: {
      readonly code?: string;
      readonly name?: string;
      readonly nameSecondary?: string | null;
      readonly allowsDecimal?: boolean;
    },
  ): Promise<UnitRecord> {
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const existing = await this.unitRepo.findById(unitId);
      if (!existing) {
        throw new NotFoundDomainError(`Unit "${unitId}" not found.`, "UNIT_NOT_FOUND");
      }

      if (patch.allowsDecimal === false && existing.allowsDecimal) {
        const hasFractional = await this.unitRepo.hasFractionalInventoryOnBaseUnit(existing.id);
        if (hasFractional) {
          throw new ValidationDomainError(
            "Cannot disable decimal quantities while fractional inventory balances exist for this base unit.",
            "UNIT_FRACTIONAL_BALANCES_EXIST",
          );
        }
      }

      const updated = await this.unitRepo.update(existing.id, {
        ...(patch.code !== undefined ? { code: patch.code.trim().toUpperCase() } : {}),
        ...(patch.name !== undefined ? { name: normalizeBilingualText(patch.name) } : {}),
        ...(patch.nameSecondary !== undefined
          ? { nameSecondary: normalizeOptionalBilingualText(patch.nameSecondary) ?? null }
          : {}),
        ...(patch.allowsDecimal !== undefined ? { allowsDecimal: patch.allowsDecimal } : {}),
      });

      await this.auditLogsFacade.recordInCurrentTx({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        actorType: "STAFF",
        action: "UNIT_UPDATED",
        entityType: "UNIT",
        entityId: updated.id,
        oldValues: {
          code: existing.code,
          name: existing.name,
          nameSecondary: existing.nameSecondary,
          allowsDecimal: existing.allowsDecimal,
        },
        newValues: {
          code: updated.code,
          name: updated.name,
          nameSecondary: updated.nameSecondary,
          allowsDecimal: updated.allowsDecimal,
        },
        requestId: principal.requestId,
      });

      return updated;
    });
  }
}
