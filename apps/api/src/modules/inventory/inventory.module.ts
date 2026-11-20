import { Module } from "@nestjs/common";
import { AuditLogsModule } from "../audit-logs/audit-logs.module.js";
import { InventoryFacade } from "./application/inventory.facade.js";
import { InventoryService } from "./application/inventory.service.js";
import { INVENTORY_REPOSITORY_PORT } from "./domain/inventory.repository.js";
import { PrismaInventoryRepository } from "./infrastructure/prisma-inventory.repository.js";
import { InventoryController } from "./presentation/inventory.controller.js";

@Module({
  imports: [AuditLogsModule],
  controllers: [InventoryController],
  providers: [
    PrismaInventoryRepository,
    { provide: INVENTORY_REPOSITORY_PORT, useExisting: PrismaInventoryRepository },
    InventoryFacade,
    InventoryService,
  ],
  exports: [InventoryFacade],
})
export class InventoryModule {}
