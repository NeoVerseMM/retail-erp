import { Module } from "@nestjs/common";
import { AuditLogsModule } from "../audit-logs/audit-logs.module.js";
import { ImportsModule } from "../imports/imports.module.js";
import { LoyaltyModule } from "../loyalty/loyalty.module.js";
import { ReportsModule } from "../reports/reports.module.js";
import { JobsService } from "./application/jobs.service.js";
import { BACKGROUND_JOB_QUEUE_PORT } from "./domain/background-job-queue.port.js";
import { FairTenantJobQueueService } from "./infrastructure/fair-tenant-job-queue.service.js";
import { JobsController } from "./presentation/jobs.controller.js";

@Module({
  imports: [AuditLogsModule, ReportsModule, ImportsModule, LoyaltyModule],
  controllers: [JobsController],
  providers: [
    FairTenantJobQueueService,
    {
      provide: BACKGROUND_JOB_QUEUE_PORT,
      useExisting: FairTenantJobQueueService,
    },
    JobsService,
  ],
  exports: [JobsService, BACKGROUND_JOB_QUEUE_PORT],
})
export class JobsModule {}
