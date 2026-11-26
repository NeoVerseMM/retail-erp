import { Module } from "@nestjs/common";
import { AuditLogsModule } from "../audit-logs/audit-logs.module.js";
import { CashManagementModule } from "../cash-management/cash-management.module.js";
import { InvoicesModule } from "../invoices/invoices.module.js";
import { SalesService } from "./application/sales.service.js";
import { SALE_REPOSITORY_PORT } from "./domain/sale.repository.js";
import { PrismaSaleRepository } from "./infrastructure/prisma-sale.repository.js";
import { SalesController } from "./presentation/sales.controller.js";

@Module({
  imports: [InvoicesModule, AuditLogsModule, CashManagementModule],
  controllers: [SalesController],
  providers: [
    PrismaSaleRepository,
    { provide: SALE_REPOSITORY_PORT, useExisting: PrismaSaleRepository },
    SalesService,
  ],
})
export class SalesModule {}
