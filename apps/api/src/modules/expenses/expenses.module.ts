import { Module } from "@nestjs/common";
import { AccountingModule } from "../accounting/accounting.module.js";
import { AttachmentsModule } from "../attachments/attachments.module.js";
import { AuditLogsModule } from "../audit-logs/audit-logs.module.js";
import { CashManagementModule } from "../cash-management/cash-management.module.js";
import { SettingsModule } from "../settings/settings.module.js";
import { ExpensesService } from "./application/expenses.service.js";
import { EXPENSE_REPOSITORY_PORT } from "./domain/expense.repository.js";
import { PrismaExpenseRepository } from "./infrastructure/prisma-expense.repository.js";
import { ExpenseCategoriesController } from "./presentation/expense-categories.controller.js";
import { ExpensesController } from "./presentation/expenses.controller.js";

@Module({
  imports: [
    AttachmentsModule,
    AuditLogsModule,
    CashManagementModule,
    SettingsModule,
    AccountingModule,
  ],
  controllers: [ExpenseCategoriesController, ExpensesController],
  providers: [
    {
      provide: EXPENSE_REPOSITORY_PORT,
      useClass: PrismaExpenseRepository,
    },
    ExpensesService,
  ],
  exports: [ExpensesService],
})
export class ExpensesModule {}
