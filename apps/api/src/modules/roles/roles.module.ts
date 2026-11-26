import { Module } from "@nestjs/common";
import { AuditLogsModule } from "../audit-logs/audit-logs.module.js";
import { RbacCatalogSyncService } from "./application/rbac-catalog-sync.service.js";
import { RolesService } from "./application/roles.service.js";
import { ROLE_REPOSITORY_PORT } from "./domain/role.repository.js";
import { PrismaRoleRepository } from "./infrastructure/prisma-role.repository.js";
import { RolesController } from "./presentation/roles.controller.js";

@Module({
  imports: [AuditLogsModule],
  controllers: [RolesController],
  providers: [
    PrismaRoleRepository,
    { provide: ROLE_REPOSITORY_PORT, useExisting: PrismaRoleRepository },
    RolesService,
    RbacCatalogSyncService,
  ],
  exports: [RbacCatalogSyncService],
})
export class RolesModule {}
