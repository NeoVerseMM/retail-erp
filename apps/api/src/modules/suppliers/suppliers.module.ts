import { Module } from "@nestjs/common";
import { AuditLogsModule } from "../audit-logs/audit-logs.module.js";
import { SettingsModule } from "../settings/settings.module.js";
import { SuppliersService } from "./application/suppliers.service.js";
import { SUPPLIER_REPOSITORY_PORT } from "./domain/supplier.repository.js";
import { PrismaSupplierRepository } from "./infrastructure/prisma-supplier.repository.js";
import { SuppliersController } from "./presentation/suppliers.controller.js";

@Module({
  imports: [AuditLogsModule, SettingsModule],
  controllers: [SuppliersController],
  providers: [
    PrismaSupplierRepository,
    { provide: SUPPLIER_REPOSITORY_PORT, useExisting: PrismaSupplierRepository },
    SuppliersService,
  ],
})
export class SuppliersModule {}
