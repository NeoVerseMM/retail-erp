import { Module } from "@nestjs/common";
import { AccountingModule } from "../accounting/accounting.module.js";
import { AuditLogsModule } from "../audit-logs/audit-logs.module.js";
import { CashManagementModule } from "../cash-management/cash-management.module.js";
import { InventoryModule } from "../inventory/inventory.module.js";
import { SettingsModule } from "../settings/settings.module.js";
import { PurchasesService } from "./application/purchases.service.js";
import { PURCHASE_REPOSITORY_PORT } from "./domain/purchase.repository.js";
import { PrismaPurchaseRepository } from "./infrastructure/prisma-purchase.repository.js";
import { GoodsReceiptsController } from "./presentation/goods-receipts.controller.js";
import { PurchasesController } from "./presentation/purchases.controller.js";
import { SupplierInvoicesController } from "./presentation/supplier-invoices.controller.js";
import { SupplierPaymentsController } from "./presentation/supplier-payments.controller.js";

@Module({
  imports: [
    AuditLogsModule,
    InventoryModule,
    CashManagementModule,
    SettingsModule,
    AccountingModule,
  ],
  controllers: [
    PurchasesController,
    GoodsReceiptsController,
    SupplierInvoicesController,
    SupplierPaymentsController,
  ],
  providers: [
    PrismaPurchaseRepository,
    { provide: PURCHASE_REPOSITORY_PORT, useExisting: PrismaPurchaseRepository },
    PurchasesService,
  ],
})
export class PurchasesModule {}
