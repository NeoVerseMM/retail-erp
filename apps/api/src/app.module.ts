import { Module } from "@nestjs/common";
import { ConfigModule, ConfigService } from "@nestjs/config";
import { APP_GUARD } from "@nestjs/core";
import { JwtModule } from "@nestjs/jwt";
import { ThrottlerModule } from "@nestjs/throttler";
import { validateEnv } from "./common/infrastructure/config/env.validation.js";
import { DatabaseModule } from "./common/infrastructure/database/database.module.js";
import { CsrfOriginGuard } from "./common/presentation/guards/csrf-origin.guard.js";
import { IdentityThrottlerGuard } from "./common/presentation/guards/identity-throttler.guard.js";
import { JwtAuthGuard } from "./common/presentation/guards/jwt-auth.guard.js";
import { PermissionGuard } from "./common/presentation/guards/permission.guard.js";
import { AttachmentsModule } from "./modules/attachments/attachments.module.js";
import { AuditLogsModule } from "./modules/audit-logs/audit-logs.module.js";
import { AuthModule } from "./modules/auth/auth.module.js";
import { BranchesModule } from "./modules/branches/branches.module.js";
import { BrandsModule } from "./modules/brands/brands.module.js";
import { CashManagementModule } from "./modules/cash-management/cash-management.module.js";
import { CategoriesModule } from "./modules/categories/categories.module.js";
import { CustomersModule } from "./modules/customers/customers.module.js";
import { ExpensesModule } from "./modules/expenses/expenses.module.js";
import { HealthModule } from "./modules/health/health.module.js";
import { ImportsModule } from "./modules/imports/imports.module.js";
import { InventoryModule } from "./modules/inventory/inventory.module.js";
import { InvoicesModule } from "./modules/invoices/invoices.module.js";
import { LoyaltyModule } from "./modules/loyalty/loyalty.module.js";
import { PaymentsModule } from "./modules/payments/payments.module.js";
import { PermissionsModule } from "./modules/permissions/permissions.module.js";
import { PlatformModule } from "./modules/platform/platform.module.js";
import { ProductsModule } from "./modules/products/products.module.js";
import { PurchasesModule } from "./modules/purchases/purchases.module.js";
import { ReceiptsModule } from "./modules/receipts/receipts.module.js";
import { ReportsModule } from "./modules/reports/reports.module.js";
import { RolesModule } from "./modules/roles/roles.module.js";
import { SalesModule } from "./modules/sales/sales.module.js";
import { SettingsModule } from "./modules/settings/settings.module.js";
import { SuppliersModule } from "./modules/suppliers/suppliers.module.js";
import { UnitsModule } from "./modules/units/units.module.js";
import { UsersModule } from "./modules/users/users.module.js";

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ["../../.env", ".env"],
      validate: validateEnv,
    }),
    ThrottlerModule.forRoot([
      {
        name: "default",
        ttl: 60_000,
        limit: 120,
      },
      {
        name: "identity",
        ttl: 60_000,
        limit: 15,
      },
    ]),
    JwtModule.registerAsync({
      global: true,
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const secret = configService.get<string>("JWT_ACCESS_SECRET");
        const nodeEnv = configService.get<string>("NODE_ENV") ?? "development";
        if (!secret && (nodeEnv === "production" || nodeEnv === "staging")) {
          throw new Error(`JWT_ACCESS_SECRET must be configured in ${nodeEnv}.`);
        }
        return {
          secret: secret ?? "dev-only-jwt-placeholder-secret-32chars",
          signOptions: { issuer: "retail-erp-api" },
        };
      },
    }),
    DatabaseModule,
    HealthModule,
    AuditLogsModule,
    PlatformModule,
    AuthModule,
    BranchesModule,
    PermissionsModule,
    RolesModule,
    UsersModule,
    SettingsModule,
    CustomersModule,
    CategoriesModule,
    BrandsModule,
    UnitsModule,
    ProductsModule,
    InventoryModule,
    SuppliersModule,
    PurchasesModule,
    PaymentsModule,
    ReceiptsModule,
    InvoicesModule,
    SalesModule,
    AttachmentsModule,
    LoyaltyModule,
    ImportsModule,
    ExpensesModule,
    CashManagementModule,
    ReportsModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: IdentityThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: CsrfOriginGuard },
    { provide: APP_GUARD, useClass: PermissionGuard },
  ],
})
export class AppModule {}
