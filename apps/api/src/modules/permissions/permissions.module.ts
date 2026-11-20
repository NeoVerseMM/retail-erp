import { Module } from "@nestjs/common";
import { PermissionsService } from "./application/permissions.service.js";
import { PERMISSION_REPOSITORY_PORT } from "./domain/permission.repository.js";
import { PrismaPermissionRepository } from "./infrastructure/prisma-permission.repository.js";
import { PermissionsController } from "./presentation/permissions.controller.js";

@Module({
  controllers: [PermissionsController],
  providers: [
    PrismaPermissionRepository,
    { provide: PERMISSION_REPOSITORY_PORT, useExisting: PrismaPermissionRepository },
    PermissionsService,
  ],
})
export class PermissionsModule {}
