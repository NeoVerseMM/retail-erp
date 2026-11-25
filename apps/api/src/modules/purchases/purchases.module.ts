import { Module } from "@nestjs/common";
import { AuditLogsModule } from "../audit-logs/audit-logs.module.js";
import { InventoryModule } from "../inventory/inventory.module.js";
import { PurchasesService } from "./application/purchases.service.js";
import { PURCHASE_REPOSITORY_PORT } from "./domain/purchase.repository.js";
import { PrismaPurchaseRepository } from "./infrastructure/prisma-purchase.repository.js";
import { GoodsReceiptsController } from "./presentation/goods-receipts.controller.js";
import { PurchasesController } from "./presentation/purchases.controller.js";
import { SupplierInvoicesController } from "./presentation/supplier-invoices.controller.js";

@Module({
  imports: [AuditLogsModule, InventoryModule],
  controllers: [PurchasesController, GoodsReceiptsController, SupplierInvoicesController],
  providers: [
    PrismaPurchaseRepository,
    { provide: PURCHASE_REPOSITORY_PORT, useExisting: PrismaPurchaseRepository },
    PurchasesService,
  ],
})
export class PurchasesModule {}
