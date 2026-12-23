import { Module } from "@nestjs/common";
import { AccountingModule } from "../accounting/accounting.module.js";
import { AttachmentsModule } from "../attachments/attachments.module.js";
import { AuditLogsModule } from "../audit-logs/audit-logs.module.js";
import { CashManagementModule } from "../cash-management/cash-management.module.js";
import { InventoryModule } from "../inventory/inventory.module.js";
import { LoyaltyModule } from "../loyalty/loyalty.module.js";
import { PaymentsModule } from "../payments/payments.module.js";
import { SettingsModule } from "../settings/settings.module.js";
import { DiscountOverrideFacade } from "./application/discount-override.facade.js";
import { InvoicesFacade } from "./application/invoices.facade.js";
import { InvoicesService } from "./application/invoices.service.js";
import { INVOICE_REPOSITORY_PORT } from "./domain/invoice.repository.js";
import { PrismaInvoiceRepository } from "./infrastructure/prisma-invoice.repository.js";
import { InvoicesController } from "./presentation/invoices.controller.js";
import { SalesReturnsController } from "./presentation/sales-returns.controller.js";

@Module({
  imports: [
    InventoryModule,
    PaymentsModule,
    AttachmentsModule,
    LoyaltyModule,
    AuditLogsModule,
    CashManagementModule,
    SettingsModule,
    AccountingModule,
  ],
  controllers: [InvoicesController, SalesReturnsController],
  providers: [
    PrismaInvoiceRepository,
    { provide: INVOICE_REPOSITORY_PORT, useExisting: PrismaInvoiceRepository },
    DiscountOverrideFacade,
    InvoicesFacade,
    InvoicesService,
  ],
  exports: [DiscountOverrideFacade, InvoicesFacade],
})
export class InvoicesModule {}
