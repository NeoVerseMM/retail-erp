import { Module } from "@nestjs/common";
import { AuditLogsFacade } from "./application/audit-logs.facade.js";
import { AUDIT_LOG_REPOSITORY_PORT } from "./domain/audit-log.repository.js";
import { PrismaAuditLogRepository } from "./infrastructure/prisma-audit-log.repository.js";
import { AuditLogsController } from "./presentation/audit-logs.controller.js";

@Module({
  controllers: [AuditLogsController],
  providers: [
    PrismaAuditLogRepository,
    { provide: AUDIT_LOG_REPOSITORY_PORT, useExisting: PrismaAuditLogRepository },
    AuditLogsFacade,
  ],
  exports: [AuditLogsFacade],
})
export class AuditLogsModule {}
