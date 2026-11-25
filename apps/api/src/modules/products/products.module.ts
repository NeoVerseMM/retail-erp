import { Module } from "@nestjs/common";
import { AttachmentsModule } from "../attachments/attachments.module.js";
import { AuditLogsModule } from "../audit-logs/audit-logs.module.js";
import { ProductsFacade } from "./application/products.facade.js";
import { ProductsService } from "./application/products.service.js";
import { PRODUCT_REPOSITORY_PORT } from "./domain/product.repository.js";
import { PrismaProductRepository } from "./infrastructure/prisma-product.repository.js";
import { ProductsController } from "./presentation/products.controller.js";

@Module({
  imports: [AuditLogsModule, AttachmentsModule],
  controllers: [ProductsController],
  providers: [
    PrismaProductRepository,
    { provide: PRODUCT_REPOSITORY_PORT, useExisting: PrismaProductRepository },
    ProductsService,
    ProductsFacade,
  ],
  exports: [ProductsFacade],
})
export class ProductsModule {}
