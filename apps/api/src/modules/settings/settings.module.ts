import { Module } from "@nestjs/common";
import { AuditLogsModule } from "../audit-logs/audit-logs.module.js";
import { SettingsFacade } from "./application/settings.facade.js";
import { SettingsService } from "./application/settings.service.js";
import { TenantBillingService } from "./application/tenant-billing.service.js";
import { SETTING_REPOSITORY_PORT } from "./domain/setting.repository.js";
import { TENANT_BILLING_REPOSITORY_PORT } from "./domain/tenant-billing.repository.js";
import { PrismaSettingRepository } from "./infrastructure/prisma-setting.repository.js";
import { PrismaTenantBillingRepository } from "./infrastructure/prisma-tenant-billing.repository.js";
import { NumberSequencesController } from "./presentation/number-sequences.controller.js";
import { SettingsController } from "./presentation/settings.controller.js";
import { TenantBillingController } from "./presentation/tenant-billing.controller.js";

@Module({
  imports: [AuditLogsModule],
  controllers: [SettingsController, NumberSequencesController, TenantBillingController],
  providers: [
    PrismaSettingRepository,
    { provide: SETTING_REPOSITORY_PORT, useExisting: PrismaSettingRepository },
    SettingsService,
    SettingsFacade,
    PrismaTenantBillingRepository,
    { provide: TENANT_BILLING_REPOSITORY_PORT, useExisting: PrismaTenantBillingRepository },
    TenantBillingService,
  ],
  exports: [SettingsFacade],
})
export class SettingsModule {}
