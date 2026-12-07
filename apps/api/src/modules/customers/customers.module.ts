import { Module } from "@nestjs/common";
import { AuditLogsModule } from "../audit-logs/audit-logs.module.js";
import { SettingsModule } from "../settings/settings.module.js";
import { CustomersFacade } from "./application/customers.facade.js";
import { CustomersService } from "./application/customers.service.js";
import { PortalCustomersService } from "./application/portal-customers.service.js";
import { CUSTOMER_PORTAL_REPOSITORY_PORT } from "./domain/customer-portal.repository.js";
import { CUSTOMER_REPOSITORY_PORT } from "./domain/customer.repository.js";
import { PrismaCustomerPortalRepository } from "./infrastructure/prisma-customer-portal.repository.js";
import { PrismaCustomerRepository } from "./infrastructure/prisma-customer.repository.js";
import { CustomersController } from "./presentation/customers.controller.js";
import { PortalCustomersController } from "./presentation/portal-customers.controller.js";

@Module({
  imports: [AuditLogsModule, SettingsModule],
  controllers: [CustomersController, PortalCustomersController],
  providers: [
    PrismaCustomerRepository,
    { provide: CUSTOMER_REPOSITORY_PORT, useExisting: PrismaCustomerRepository },
    PrismaCustomerPortalRepository,
    { provide: CUSTOMER_PORTAL_REPOSITORY_PORT, useExisting: PrismaCustomerPortalRepository },
    CustomersService,
    CustomersFacade,
    PortalCustomersService,
  ],
  exports: [CustomersFacade],
})
export class CustomersModule {}
