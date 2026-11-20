import { AsyncLocalStorage } from "node:async_hooks";
import { Injectable } from "@nestjs/common";
import type { Prisma } from "../../../generated/prisma/client.js";
import type {
  PlatformUnitOfWorkPort,
  TenantTransactionToken,
  UnitOfWorkPort,
} from "../../application/unit-of-work.port.js";
import type { TenantContext } from "../../domain/tenant-context.js";
import { PrismaService } from "./prisma.service.js";

@Injectable()
export class PrismaUnitOfWork implements UnitOfWorkPort, PlatformUnitOfWorkPort {
  private readonly txStorage = new AsyncLocalStorage<Prisma.TransactionClient>();

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Executes `work` inside one PostgreSQL interactive transaction bound to
   * transaction-local RLS GUCs (`is_local = true`).
   */
  async runInTenantTransaction<T>(
    context: TenantContext,
    work: (txToken: TenantTransactionToken) => Promise<T>,
  ): Promise<T> {
    const customerId = context.actorType === "CUSTOMER" ? context.customerId : "";

    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`
        SELECT
          set_config('app.current_tenant_id', ${context.tenantId}, true),
          set_config('app.actor_type', ${context.actorType}, true),
          set_config('app.current_customer_id', ${customerId}, true)
      `;

      const token: TenantTransactionToken = {
        tenantId: context.tenantId,
        requestId: context.requestId,
      };

      return this.txStorage.run(tx, () => work(token));
    });
  }

  /**
   * Runs `platform`-schema operations explicitly outside `business` RLS context.
   * Any accidental query against a `business` table fails closed (0 rows / write rejected).
   */
  async runInPlatformTransaction<T>(work: () => Promise<T>): Promise<T> {
    return this.prisma.$transaction(async (tx) => {
      return this.txStorage.run(tx, work);
    });
  }

  /**
   * Returns the active interactive transaction client for repositories, failing closed
   * if invoked outside an active `UnitOfWork` transaction.
   */
  getActiveTransaction(): Prisma.TransactionClient {
    const activeTx = this.txStorage.getStore();
    if (!activeTx) {
      throw new Error("Repository operation attempted outside an active UnitOfWork transaction.");
    }
    return activeTx;
  }

  /**
   * Accessor strictly for platform repositories operating in `runInPlatformTransaction`
   * or read-only platform lookups.
   */
  getPlatformClient(): Prisma.TransactionClient | PrismaService {
    return this.txStorage.getStore() ?? this.prisma;
  }
}
