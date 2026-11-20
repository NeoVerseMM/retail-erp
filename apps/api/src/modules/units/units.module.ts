import { Module } from "@nestjs/common";
import { AuditLogsModule } from "../audit-logs/audit-logs.module.js";
import { UnitsService } from "./application/units.service.js";
import { UNIT_REPOSITORY_PORT } from "./domain/unit.repository.js";
import { PrismaUnitRepository } from "./infrastructure/prisma-unit.repository.js";
import { UnitsController } from "./presentation/units.controller.js";

@Module({
  imports: [AuditLogsModule],
  controllers: [UnitsController],
  providers: [
    PrismaUnitRepository,
    { provide: UNIT_REPOSITORY_PORT, useExisting: PrismaUnitRepository },
    UnitsService,
  ],
})
export class UnitsModule {}
