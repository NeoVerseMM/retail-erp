import { Module } from "@nestjs/common";
import { AttachmentsModule } from "../attachments/attachments.module.js";
import { AuditLogsModule } from "../audit-logs/audit-logs.module.js";
import { CustomersModule } from "../customers/customers.module.js";
import { InventoryModule } from "../inventory/inventory.module.js";
import { InvoicesModule } from "../invoices/invoices.module.js";
import { ProductsModule } from "../products/products.module.js";
import { ImportsService } from "./application/imports.service.js";
import { IMPORT_BATCH_REPOSITORY_PORT } from "./domain/import-batch.repository.js";
import { PrismaImportBatchRepository } from "./infrastructure/prisma-import-batch.repository.js";
import { ImportsController } from "./presentation/imports.controller.js";

@Module({
  imports: [
    AttachmentsModule,
    ProductsModule,
    InventoryModule,
    CustomersModule,
    InvoicesModule,
    AuditLogsModule,
  ],
  controllers: [ImportsController],
  providers: [
    {
      provide: IMPORT_BATCH_REPOSITORY_PORT,
      useClass: PrismaImportBatchRepository,
    },
    ImportsService,
  ],
  exports: [ImportsService],
})
export class ImportsModule {}
