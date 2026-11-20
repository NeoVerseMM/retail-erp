import { Module } from "@nestjs/common";
import { ReportsService } from "./application/reports.service.js";
import { REPORT_REPOSITORY_PORT } from "./domain/report.repository.js";
import { PrismaReportRepository } from "./infrastructure/prisma-report.repository.js";
import { ReportsController } from "./presentation/reports.controller.js";

@Module({
  controllers: [ReportsController],
  providers: [
    {
      provide: REPORT_REPOSITORY_PORT,
      useClass: PrismaReportRepository,
    },
    ReportsService,
  ],
  exports: [ReportsService],
})
export class ReportsModule {}
