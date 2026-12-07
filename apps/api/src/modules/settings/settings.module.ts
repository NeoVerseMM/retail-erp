import { Module } from "@nestjs/common";
import { AuditLogsModule } from "../audit-logs/audit-logs.module.js";
import { SettingsFacade } from "./application/settings.facade.js";
import { SettingsService } from "./application/settings.service.js";
import { SETTING_REPOSITORY_PORT } from "./domain/setting.repository.js";
import { PrismaSettingRepository } from "./infrastructure/prisma-setting.repository.js";
import { NumberSequencesController } from "./presentation/number-sequences.controller.js";
import { SettingsController } from "./presentation/settings.controller.js";

@Module({
  imports: [AuditLogsModule],
  controllers: [SettingsController, NumberSequencesController],
  providers: [
    PrismaSettingRepository,
    { provide: SETTING_REPOSITORY_PORT, useExisting: PrismaSettingRepository },
    SettingsService,
    SettingsFacade,
  ],
  exports: [SettingsFacade],
})
export class SettingsModule {}
