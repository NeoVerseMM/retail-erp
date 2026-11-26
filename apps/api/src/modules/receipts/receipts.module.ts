import { Module } from "@nestjs/common";
import { AuditLogsModule } from "../audit-logs/audit-logs.module.js";
import { CashManagementModule } from "../cash-management/cash-management.module.js";
import { PRINT_LOG_REPOSITORY_PORT } from "./domain/print-log.repository.js";
import { RECEIPT_REPOSITORY_PORT } from "./domain/receipt.repository.js";
import { PrismaPrintLogRepository } from "./infrastructure/prisma-print-log.repository.js";
import { PrismaReceiptRepository } from "./infrastructure/prisma-receipt.repository.js";
import { PrintLogsService } from "./application/print-logs.service.js";
import { ReceiptsService } from "./application/receipts.service.js";
import { PrintLogsController } from "./presentation/print-logs.controller.js";
import { ReceiptsController } from "./presentation/receipts.controller.js";

@Module({
  imports: [AuditLogsModule, CashManagementModule],
  controllers: [ReceiptsController, PrintLogsController],
  providers: [
    PrismaReceiptRepository,
    { provide: RECEIPT_REPOSITORY_PORT, useExisting: PrismaReceiptRepository },
    PrismaPrintLogRepository,
    { provide: PRINT_LOG_REPOSITORY_PORT, useExisting: PrismaPrintLogRepository },
    ReceiptsService,
    PrintLogsService,
  ],
})
export class ReceiptsModule {}
