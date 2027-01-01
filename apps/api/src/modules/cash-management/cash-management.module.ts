import { Module } from "@nestjs/common";
import { PasswordHasherService } from "../../common/infrastructure/security/password-hasher.service.js";
import { AccountingModule } from "../accounting/accounting.module.js";
import { AuditLogsModule } from "../audit-logs/audit-logs.module.js";
import { SettingsModule } from "../settings/settings.module.js";
import { ApprovalsFacade } from "./application/approvals.facade.js";
import { CashManagementFacade } from "./application/cash-management.facade.js";
import { CashManagementService } from "./application/cash-management.service.js";
import { DailyClosingsService } from "./application/daily-closings.service.js";
import { PosAccessFacade } from "./application/pos-access.facade.js";
import { CASH_MANAGEMENT_REPOSITORY_PORT } from "./domain/cash-management.repository.js";
import { PrismaCashManagementRepository } from "./infrastructure/prisma-cash-management.repository.js";
import { ApprovalsController } from "./presentation/approvals.controller.js";
import { CashDrawersController } from "./presentation/cash-drawers.controller.js";
import { CashierSessionsController } from "./presentation/cashier-sessions.controller.js";
import { DailyClosingsController } from "./presentation/daily-closings.controller.js";
import { PosTerminalsController } from "./presentation/pos-terminals.controller.js";

@Module({
  imports: [AuditLogsModule, SettingsModule, AccountingModule],
  controllers: [
    CashDrawersController,
    PosTerminalsController,
    CashierSessionsController,
    ApprovalsController,
    DailyClosingsController,
  ],
  providers: [
    PasswordHasherService,
    PrismaCashManagementRepository,
    { provide: CASH_MANAGEMENT_REPOSITORY_PORT, useExisting: PrismaCashManagementRepository },
    PosAccessFacade,
    ApprovalsFacade,
    CashManagementFacade,
    CashManagementService,
    DailyClosingsService,
  ],
  exports: [PosAccessFacade, ApprovalsFacade, CashManagementFacade],
})
export class CashManagementModule {}
