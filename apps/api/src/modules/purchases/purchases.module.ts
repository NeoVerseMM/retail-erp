import { Module } from "@nestjs/common";
import { AuditLogsModule } from "../audit-logs/audit-logs.module.js";
import { InventoryModule } from "../inventory/inventory.module.js";
import { PurchasesService } from "./application/purchases.service.js";
import { PURCHASE_REPOSITORY_PORT } from "./domain/purchase.repository.js";
import { PrismaPurchaseRepository } from "./infrastructure/prisma-purchase.repository.js";
import { PurchasesController } from "./presentation/purchases.controller.js";

@Module({
  imports: [AuditLogsModule, InventoryModule],
  controllers: [PurchasesController],
  providers: [
    PrismaPurchaseRepository,
    { provide: PURCHASE_REPOSITORY_PORT, useExisting: PrismaPurchaseRepository },
    PurchasesService,
  ],
})
export class PurchasesModule {}
