import { Module } from "@nestjs/common";
import { AccountingModule } from "../accounting/accounting.module.js";
import { AuditLogsModule } from "../audit-logs/audit-logs.module.js";
import { SettingsModule } from "../settings/settings.module.js";
import { InventoryFacade } from "./application/inventory.facade.js";
import { InventoryService } from "./application/inventory.service.js";
import { StockCountsService } from "./application/stock-counts.service.js";
import { INVENTORY_REPOSITORY_PORT } from "./domain/inventory.repository.js";
import { STOCK_COUNT_REPOSITORY_PORT } from "./domain/stock-count.repository.js";
import { PrismaInventoryRepository } from "./infrastructure/prisma-inventory.repository.js";
import { PrismaStockCountRepository } from "./infrastructure/prisma-stock-count.repository.js";
import { InventoryController } from "./presentation/inventory.controller.js";
import { StockCountsController } from "./presentation/stock-counts.controller.js";

@Module({
  imports: [AuditLogsModule, SettingsModule, AccountingModule],
  controllers: [InventoryController, StockCountsController],
  providers: [
    PrismaInventoryRepository,
    { provide: INVENTORY_REPOSITORY_PORT, useExisting: PrismaInventoryRepository },
    PrismaStockCountRepository,
    { provide: STOCK_COUNT_REPOSITORY_PORT, useExisting: PrismaStockCountRepository },
    InventoryFacade,
    InventoryService,
    StockCountsService,
  ],
  exports: [InventoryFacade],
})
export class InventoryModule {}
