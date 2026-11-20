import { Module } from "@nestjs/common";
import { AuditLogsModule } from "../audit-logs/audit-logs.module.js";
import { BrandsService } from "./application/brands.service.js";
import { BRAND_REPOSITORY_PORT } from "./domain/brand.repository.js";
import { PrismaBrandRepository } from "./infrastructure/prisma-brand.repository.js";
import { BrandsController } from "./presentation/brands.controller.js";

@Module({
  imports: [AuditLogsModule],
  controllers: [BrandsController],
  providers: [
    PrismaBrandRepository,
    { provide: BRAND_REPOSITORY_PORT, useExisting: PrismaBrandRepository },
    BrandsService,
  ],
})
export class BrandsModule {}
