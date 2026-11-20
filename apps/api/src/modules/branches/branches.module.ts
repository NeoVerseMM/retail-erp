import { Module } from "@nestjs/common";
import { AuditLogsModule } from "../audit-logs/audit-logs.module.js";
import { BranchesService } from "./application/branches.service.js";
import { BRANCH_REPOSITORY_PORT } from "./domain/branch.repository.js";
import { PrismaBranchRepository } from "./infrastructure/prisma-branch.repository.js";
import { BranchesController } from "./presentation/branches.controller.js";

@Module({
  imports: [AuditLogsModule],
  controllers: [BranchesController],
  providers: [
    PrismaBranchRepository,
    { provide: BRANCH_REPOSITORY_PORT, useExisting: PrismaBranchRepository },
    BranchesService,
  ],
})
export class BranchesModule {}
