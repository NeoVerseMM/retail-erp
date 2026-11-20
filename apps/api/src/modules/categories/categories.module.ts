import { Module } from "@nestjs/common";
import { AuditLogsModule } from "../audit-logs/audit-logs.module.js";
import { CategoriesService } from "./application/categories.service.js";
import { CATEGORY_REPOSITORY_PORT } from "./domain/category.repository.js";
import { PrismaCategoryRepository } from "./infrastructure/prisma-category.repository.js";
import { CategoriesController } from "./presentation/categories.controller.js";

@Module({
  imports: [AuditLogsModule],
  controllers: [CategoriesController],
  providers: [
    PrismaCategoryRepository,
    { provide: CATEGORY_REPOSITORY_PORT, useExisting: PrismaCategoryRepository },
    CategoriesService,
  ],
})
export class CategoriesModule {}
