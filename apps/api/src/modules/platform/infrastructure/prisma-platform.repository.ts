import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { addMoney, roundMoney } from "@retail-erp/shared-utils";
import { v7 as uuidv7 } from "uuid";
import { sanitizeAuditObject } from "../../../common/application/audit-sanitizer.js";
import {
  ConflictDomainError,
  ForbiddenDomainError,
  NotFoundDomainError,
  ValidationDomainError,
} from "../../../common/domain/domain-error.js";
import {
  DEFAULT_SEQUENCE_TEMPLATES,
  DEFAULT_UNIT_TEMPLATES,
} from "../../../common/domain/rbac-catalog.js";
import { TenantConnectionManager } from "../../../common/infrastructure/database/tenant-connection-manager.service.js";
import { PrismaUnitOfWork } from "../../../common/infrastructure/database/unit-of-work.service.js";
import type { Prisma as BusinessPrisma } from "../../../generated/prisma-business/client.js";
import { Prisma as PlatformPrisma } from "../../../generated/prisma-platform/client.js";
import { RbacCatalogSyncService } from "../../roles/application/rbac-catalog-sync.service.js";
import {
  computeDefaultSubscriptionEndsAt,
  DEFAULT_GRACE_PERIOD_DAYS,
  type BillingCycleValue,
} from "../domain/subscription-lifecycle.js";
import type {
  AssignSubscriptionInput,
  CreatePlanInput,
  CreateTenantAtomicInput,
  ListPlatformTenantsFilter,
  PlatformAuditLogRecord,
  PlatformConfiguredDbKeyRecord,
  PlatformOverviewRecord,
  PlatformPlanRecord,
  PlatformRepositoryPort,
  PlatformSubscriptionRecord,
  PlatformTenantDatabaseRecord,
  PlatformTenantRecord,
  PlatformTenantUsageRecord,
  ResetTenantOwnerPasswordInput,
  ResetTenantOwnerPasswordResult,
  SubscriptionStatusValue,
  TenantDatabaseStatusValue,
  TenantStatusValue,
  UpdatePlanInput,
  UpdateTenantDatabaseInput,
  UpdateTenantStatusInput,
} from "../domain/platform.repository.js";

function mapTenantRecord(tenant: {
  id: string;
  slug: string;
  domainCode: string;
  name: string;
  status: string;
  defaultCurrency: string;
  currencyScale: number;
  timezone: string;
  createdAt: Date;
  updatedAt: Date;
  database?: {
    dbKey: string;
    databaseName: string;
    status: string;
  } | null;
  memberships?: Array<{
    isOwner: boolean;
    status: string;
    user: {
      id: string;
      email: string;
      fullName: string;
      phone: string | null;
    };
  }>;
  _count?: {
    memberships?: number;
  };
  subscriptions: Array<{
    id: string;
    tenantId: string;
    planId: string;
    status: string;
    billingCycle?: string;
    gracePeriodDays?: number;
    startsAt: Date;
    endsAt: Date | null;
    pastDueSince?: Date | null;
    suspendedAt?: Date | null;
    plan: {
      code: string;
      name: string;
      monthlyPrice?: { toFixed(digits?: number): string };
      annualPrice?: { toFixed(digits?: number): string } | null;
      maxBranches?: number;
      maxUsers?: number;
    };
  }>;
}): PlatformTenantRecord {
  const activeSub = tenant.subscriptions[0] ?? null;
  const primaryOwner = tenant.memberships?.find((m) => m.isOwner && m.status === "ACTIVE") ?? null;
  return {
    id: tenant.id,
    slug: tenant.slug,
    domainCode: tenant.domainCode,
    name: tenant.name,
    status: tenant.status as TenantStatusValue,
    defaultCurrency: tenant.defaultCurrency,
    currencyScale: tenant.currencyScale,
    timezone: tenant.timezone,
    createdAt: tenant.createdAt,
    updatedAt: tenant.updatedAt,
    activeSubscription: activeSub
      ? {
          id: activeSub.id,
          tenantId: activeSub.tenantId,
          planId: activeSub.planId,
          planCode: activeSub.plan.code,
          planName: activeSub.plan.name,
          ...(activeSub.plan.monthlyPrice !== undefined
            ? { monthlyPrice: activeSub.plan.monthlyPrice.toFixed(2) }
            : {}),
          ...(activeSub.plan.annualPrice !== undefined
            ? {
                annualPrice: activeSub.plan.annualPrice
                  ? activeSub.plan.annualPrice.toFixed(2)
                  : null,
              }
            : {}),
          ...(activeSub.plan.maxBranches !== undefined
            ? { maxBranches: activeSub.plan.maxBranches }
            : {}),
          ...(activeSub.plan.maxUsers !== undefined ? { maxUsers: activeSub.plan.maxUsers } : {}),
          status: activeSub.status as SubscriptionStatusValue,
          billingCycle: (activeSub.billingCycle as BillingCycleValue | undefined) ?? "MONTHLY",
          gracePeriodDays: activeSub.gracePeriodDays ?? DEFAULT_GRACE_PERIOD_DAYS,
          startsAt: activeSub.startsAt,
          endsAt: activeSub.endsAt,
          pastDueSince: activeSub.pastDueSince ?? null,
          suspendedAt: activeSub.suspendedAt ?? null,
        }
      : null,
    database: tenant.database
      ? {
          dbKey: tenant.database.dbKey,
          databaseName: tenant.database.databaseName,
          status: tenant.database.status as TenantDatabaseStatusValue,
        }
      : null,
    activeUsersCount: tenant._count?.memberships ?? 0,
    owner: primaryOwner
      ? {
          userId: primaryOwner.user.id,
          email: primaryOwner.user.email,
          fullName: primaryOwner.user.fullName,
          phone: primaryOwner.user.phone,
        }
      : null,
  };
}

function toCanonicalDomainCode(slug: string): string {
  const cleaned = slug
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]+/g, "_")
    .replace(/^[_-]+|[_-]+$/g, "");
  return cleaned.slice(0, 64) || "TENANT";
}

function extractDatabaseName(connectionUrl: string, fallback: string): string {
  try {
    const parsed = new URL(connectionUrl);
    const dbName = parsed.pathname.replace(/^\//, "").trim();
    return dbName.length > 0 ? dbName : fallback;
  } catch {
    return fallback;
  }
}

function mapSubscriptionStatusToTenantStatus(status: SubscriptionStatusValue): TenantStatusValue {
  switch (status) {
    case "TRIAL":
      return "TRIAL";
    case "ACTIVE":
      return "ACTIVE";
    case "PAST_DUE":
      return "PAST_DUE";
    case "SUSPENDED":
    case "CANCELLED":
      return "SUSPENDED";
  }
}

@Injectable()
export class PrismaPlatformRepository implements PlatformRepositoryPort {
  private readonly logger = new Logger(PrismaPlatformRepository.name);

  constructor(
    private readonly unitOfWork: PrismaUnitOfWork,
    private readonly tenantConnectionManager: TenantConnectionManager,
    private readonly configService: ConfigService,
    private readonly rbacCatalogSync: RbacCatalogSyncService,
  ) {}

  async listTenants(filter: ListPlatformTenantsFilter): Promise<{
    readonly items: readonly PlatformTenantRecord[];
    readonly totalItems: number;
  }> {
    return this.unitOfWork.runInPlatformTransaction(async () => {
      const client = this.unitOfWork.getPlatformClient();
      const search = filter.search?.trim();
      const where: PlatformPrisma.TenantWhereInput = {
        ...(filter.status ? { status: filter.status } : {}),
        ...(search
          ? {
              OR: [
                { slug: { contains: search, mode: "insensitive" } },
                { domainCode: { contains: search, mode: "insensitive" } },
                { name: { contains: search, mode: "insensitive" } },
              ],
            }
          : {}),
      };

      const rows = await client.tenant.findMany({
        where,
        include: {
          database: {
            select: { dbKey: true, databaseName: true, status: true },
          },
          memberships: {
            where: { isOwner: true, status: "ACTIVE" },
            include: {
              user: { select: { id: true, email: true, fullName: true, phone: true } },
            },
            orderBy: { createdAt: "asc" },
            take: 1,
          },
          _count: {
            select: {
              memberships: { where: { status: { in: ["INVITED", "ACTIVE"] } } },
            },
          },
          subscriptions: {
            where: { status: { in: ["TRIAL", "ACTIVE", "PAST_DUE", "SUSPENDED"] } },
            include: {
              plan: {
                select: {
                  code: true,
                  name: true,
                  monthlyPrice: true,
                  annualPrice: true,
                  maxBranches: true,
                  maxUsers: true,
                },
              },
            },
            orderBy: { createdAt: "desc" },
            take: 1,
          },
        },
        orderBy: [{ createdAt: filter.sortOrder }, { id: "asc" }],
        skip: (filter.page - 1) * filter.limit,
        take: filter.limit,
      });
      const totalItems = await client.tenant.count({ where });

      return {
        items: rows.map(mapTenantRecord),
        totalItems,
      };
    });
  }

  async findTenantById(tenantId: string): Promise<PlatformTenantRecord | null> {
    return this.unitOfWork.runInPlatformTransaction(async () => {
      const client = this.unitOfWork.getPlatformClient();
      const row = await client.tenant.findUnique({
        where: { id: tenantId },
        include: {
          database: {
            select: { dbKey: true, databaseName: true, status: true },
          },
          memberships: {
            where: { isOwner: true, status: "ACTIVE" },
            include: {
              user: { select: { id: true, email: true, fullName: true, phone: true } },
            },
            orderBy: { createdAt: "asc" },
            take: 1,
          },
          _count: {
            select: {
              memberships: { where: { status: { in: ["INVITED", "ACTIVE"] } } },
            },
          },
          subscriptions: {
            where: { status: { in: ["TRIAL", "ACTIVE", "PAST_DUE", "SUSPENDED"] } },
            include: {
              plan: {
                select: {
                  code: true,
                  name: true,
                  monthlyPrice: true,
                  annualPrice: true,
                  maxBranches: true,
                  maxUsers: true,
                },
              },
            },
            orderBy: { createdAt: "desc" },
            take: 1,
          },
        },
      });
      if (!row) {
        return null;
      }
      return mapTenantRecord(row);
    });
  }

  async createTenantAtomic(input: CreateTenantAtomicInput): Promise<PlatformTenantRecord> {
    const dbKey = (
      input.dbKey ??
      this.configService.get<string>("DEFAULT_BUSINESS_DB_KEY") ??
      "duwunstar"
    )
      .trim()
      .toLowerCase();
    const businessUrl = this.tenantConnectionManager.resolveBusinessDbUrl(dbKey);
    const databaseName = extractDatabaseName(businessUrl, dbKey);
    const domainCode = toCanonicalDomainCode(input.domainCode ?? input.slug);

    let provisionedPlatform: {
      readonly tenantId: string;
      readonly slug: string;
      readonly domainCode: string;
      readonly name: string;
      readonly status: TenantStatusValue;
      readonly defaultCurrency: string;
      readonly currencyScale: number;
      readonly timezone: string;
      readonly createdAt: Date;
      readonly updatedAt: Date;
      readonly ownerUserId: string;
      readonly ownerEmail: string;
      readonly ownerFullName: string;
      readonly ownerPhone: string | null;
      readonly membershipId: string;
      readonly subscriptionId: string;
      readonly planId: string;
      readonly planCode: string;
      readonly planName: string;
      readonly planMonthlyPrice: string;
      readonly planAnnualPrice: string | null;
      readonly planMaxBranches: number;
      readonly planMaxUsers: number;
      readonly subscriptionStatus: SubscriptionStatusValue;
      readonly subscriptionBillingCycle: BillingCycleValue;
      readonly subscriptionGracePeriodDays: number;
      readonly subscriptionStartsAt: Date;
      readonly subscriptionEndsAt: Date | null;
      readonly subscriptionPastDueSince: Date | null;
      readonly subscriptionSuspendedAt: Date | null;
      readonly tenantDatabaseId: string;
    };

    try {
      provisionedPlatform = await this.unitOfWork.runInPlatformTransaction(async () => {
        const platformTx = this.unitOfWork.getActivePlatformTransaction();

        const plan = await platformTx.subscriptionPlan.findUnique({
          where: { code: input.planCode },
        });
        if (!plan || !plan.isActive) {
          throw new NotFoundDomainError(
            `Active subscription plan "${input.planCode}" not found.`,
            "PLAN_NOT_FOUND",
          );
        }

        const existingOwner = await platformTx.user.findUnique({
          where: { email: input.ownerEmail },
        });
        if (existingOwner) {
          throw new ConflictDomainError(
            `User email "${input.ownerEmail}" is already registered.`,
            "USER_EMAIL_CONFLICT",
          );
        }

        const tenant = await platformTx.tenant.create({
          data: {
            id: input.tenantId,
            domainCode,
            slug: input.slug,
            name: input.name,
            status: input.status,
            defaultCurrency: input.defaultCurrency,
            currencyScale: input.currencyScale,
            timezone: input.timezone,
          },
        });

        const tenantDb = await platformTx.tenantDatabase.create({
          data: {
            id: uuidv7(),
            tenantId: tenant.id,
            dbKey,
            databaseName,
            status: "ACTIVE",
          },
        });

        const ownerUser = await platformTx.user.create({
          data: {
            id: uuidv7(),
            email: input.ownerEmail,
            passwordHash: input.ownerPasswordHash,
            fullName: input.ownerFullName,
            phone: input.ownerPhone ?? null,
            platformRole: "NONE",
            isActive: true,
          },
        });

        const membership = await platformTx.tenantMembership.create({
          data: {
            id: uuidv7(),
            tenantId: tenant.id,
            userId: ownerUser.id,
            isOwner: true,
            status: "ACTIVE",
          },
        });

        const subscriptionStatus: SubscriptionStatusValue =
          input.status === "TRIAL" ? "TRIAL" : "ACTIVE";
        const billingCycle: BillingCycleValue = input.billingCycle ?? "MONTHLY";
        const gracePeriodDays = input.gracePeriodDays ?? DEFAULT_GRACE_PERIOD_DAYS;
        const startsAt = new Date();
        const endsAt = computeDefaultSubscriptionEndsAt(
          startsAt,
          subscriptionStatus,
          billingCycle,
          input.trialDays,
        );
        const subscription = await platformTx.subscription.create({
          data: {
            id: uuidv7(),
            tenantId: tenant.id,
            planId: plan.id,
            status: subscriptionStatus,
            billingCycle,
            gracePeriodDays,
            startsAt,
            endsAt,
          },
        });

        return {
          tenantId: tenant.id,
          slug: tenant.slug,
          domainCode: tenant.domainCode,
          name: tenant.name,
          status: tenant.status as TenantStatusValue,
          defaultCurrency: tenant.defaultCurrency,
          currencyScale: tenant.currencyScale,
          timezone: tenant.timezone,
          createdAt: tenant.createdAt,
          updatedAt: tenant.updatedAt,
          ownerUserId: ownerUser.id,
          ownerEmail: ownerUser.email,
          ownerFullName: ownerUser.fullName,
          ownerPhone: ownerUser.phone,
          membershipId: membership.id,
          subscriptionId: subscription.id,
          planId: plan.id,
          planCode: plan.code,
          planName: plan.name,
          planMonthlyPrice: plan.monthlyPrice.toFixed(2),
          planAnnualPrice: plan.annualPrice ? plan.annualPrice.toFixed(2) : null,
          planMaxBranches: plan.maxBranches,
          planMaxUsers: plan.maxUsers,
          subscriptionStatus: subscription.status as SubscriptionStatusValue,
          subscriptionBillingCycle: subscription.billingCycle as BillingCycleValue,
          subscriptionGracePeriodDays: subscription.gracePeriodDays,
          subscriptionStartsAt: subscription.startsAt,
          subscriptionEndsAt: subscription.endsAt,
          subscriptionPastDueSince: subscription.pastDueSince,
          subscriptionSuspendedAt: subscription.suspendedAt,
          tenantDatabaseId: tenantDb.id,
        };
      });
    } catch (error) {
      if (error instanceof PlatformPrisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new ConflictDomainError(
          "Tenant slug, domain code, or owner email already exists.",
          "TENANT_CONFLICT",
        );
      }
      throw error;
    }

    this.tenantConnectionManager.invalidateTenant(provisionedPlatform.tenantId);

    try {
      await this.unitOfWork.runInTenantTransaction(
        {
          actorType: "SYSTEM",
          tenantId: provisionedPlatform.tenantId,
          actorId: input.actorUserId,
          requestId: input.requestId,
        },
        async () => {
          const tx = this.unitOfWork.getActiveTransaction();

          const branch = await tx.branch.create({
            data: {
              id: uuidv7(),
              tenantId: provisionedPlatform.tenantId,
              code: "MAIN",
              name: input.mainBranchName,
              isDefault: true,
              isActive: true,
            },
          });

          await tx.cashDrawer.create({
            data: {
              id: uuidv7(),
              tenantId: provisionedPlatform.tenantId,
              branchId: branch.id,
              code: "MAIN-DRAWER",
              name: "Main Counter Cash Drawer",
              isActive: true,
            },
          });

          const syncResult = await this.rbacCatalogSync.syncTenantRbacInCurrentTx(
            provisionedPlatform.tenantId,
          );
          const ownerRoleId = syncResult.ownerRoleId;

          if (ownerRoleId) {
            await tx.membershipRoleAssignment.create({
              data: {
                id: uuidv7(),
                tenantId: provisionedPlatform.tenantId,
                membershipId: provisionedPlatform.membershipId,
                roleId: ownerRoleId,
                branchId: null,
              },
            });
          }

          await tx.setting.createMany({
            data: [
              {
                id: uuidv7(),
                tenantId: provisionedPlatform.tenantId,
                key: "finance.currency",
                value: {
                  currency: provisionedPlatform.defaultCurrency,
                  scale: provisionedPlatform.currencyScale,
                } as BusinessPrisma.InputJsonValue,
                updatedById: provisionedPlatform.ownerUserId,
              },
              {
                id: uuidv7(),
                tenantId: provisionedPlatform.tenantId,
                key: "inventory.allow_negative_stock",
                value: { enabled: false } as BusinessPrisma.InputJsonValue,
                updatedById: provisionedPlatform.ownerUserId,
              },
              {
                id: uuidv7(),
                tenantId: provisionedPlatform.tenantId,
                key: "inventory.quantity_scale",
                value: { scale: 2 } as BusinessPrisma.InputJsonValue,
                updatedById: provisionedPlatform.ownerUserId,
              },
              {
                id: uuidv7(),
                tenantId: provisionedPlatform.tenantId,
                key: "tax.default_rate_percent",
                value: { ratePercent: "0.00" } as BusinessPrisma.InputJsonValue,
                updatedById: provisionedPlatform.ownerUserId,
              },
            ],
          });

          const yearKey = new Date().getUTCFullYear().toString();
          await tx.numberSequence.createMany({
            data: DEFAULT_SEQUENCE_TEMPLATES.map((seq) => ({
              id: uuidv7(),
              tenantId: provisionedPlatform.tenantId,
              branchId: null,
              entityType: seq.entityType,
              prefix: `${seq.prefix}${yearKey}-`,
              nextValue: 1n,
              resetPeriod: "YEARLY",
              currentPeriodKey: yearKey,
            })),
          });

          await tx.unit.createMany({
            data: DEFAULT_UNIT_TEMPLATES.map((unit) => ({
              id: uuidv7(),
              tenantId: provisionedPlatform.tenantId,
              code: unit.code,
              name: unit.name,
              allowsDecimal: unit.allowsDecimal,
            })),
          });

          await tx.customer.create({
            data: {
              id: uuidv7(),
              tenantId: provisionedPlatform.tenantId,
              code: "WALK-IN",
              name: "Walk-In Customer",
              isWalkIn: true,
              isActive: true,
            },
          });

          await tx.auditLog.create({
            data: {
              id: uuidv7(),
              tenantId: provisionedPlatform.tenantId,
              actorId: input.actorUserId,
              actorType: "SYSTEM",
              action: "TENANT_BOOTSTRAPPED",
              entityType: "TENANT",
              entityId: provisionedPlatform.tenantId,
              newValues: {
                slug: provisionedPlatform.slug,
                defaultCurrency: provisionedPlatform.defaultCurrency,
                currencyScale: provisionedPlatform.currencyScale,
                mainBranchId: branch.id,
              } as BusinessPrisma.InputJsonValue,
              requestId: input.requestId,
              ipAddress: input.ipAddress ?? null,
            },
          });
        },
      );
    } catch (businessError) {
      await this.unitOfWork.runInPlatformTransaction(async () => {
        const platformTx = this.unitOfWork.getActivePlatformTransaction();
        await platformTx.subscription.delete({ where: { id: provisionedPlatform.subscriptionId } });
        await platformTx.tenantMembership.delete({
          where: { id: provisionedPlatform.membershipId },
        });
        await platformTx.user.delete({ where: { id: provisionedPlatform.ownerUserId } });
        await platformTx.tenantDatabase.delete({
          where: { id: provisionedPlatform.tenantDatabaseId },
        });
        await platformTx.tenant.delete({ where: { id: provisionedPlatform.tenantId } });
      });
      this.tenantConnectionManager.invalidateTenant(provisionedPlatform.tenantId);
      throw businessError;
    }

    await this.unitOfWork.runInPlatformTransaction(async () => {
      const platformTx = this.unitOfWork.getActivePlatformTransaction();
      await platformTx.platformAuditLog.create({
        data: {
          id: uuidv7(),
          actorUserId: input.actorUserId,
          targetTenantId: provisionedPlatform.tenantId,
          action: "PLATFORM_TENANT_CREATED",
          metadata: (sanitizeAuditObject({
            slug: provisionedPlatform.slug,
            domainCode,
            dbKey,
            planCode: provisionedPlatform.planCode,
            ownerEmail: provisionedPlatform.ownerEmail,
          }) ?? {}) as PlatformPrisma.InputJsonValue,
          requestId: input.requestId,
        },
      });
    });

    return {
      id: provisionedPlatform.tenantId,
      slug: provisionedPlatform.slug,
      domainCode: provisionedPlatform.domainCode,
      name: provisionedPlatform.name,
      status: provisionedPlatform.status,
      defaultCurrency: provisionedPlatform.defaultCurrency,
      currencyScale: provisionedPlatform.currencyScale,
      timezone: provisionedPlatform.timezone,
      createdAt: provisionedPlatform.createdAt,
      updatedAt: provisionedPlatform.updatedAt,
      activeSubscription: {
        id: provisionedPlatform.subscriptionId,
        tenantId: provisionedPlatform.tenantId,
        planId: provisionedPlatform.planId,
        planCode: provisionedPlatform.planCode,
        planName: provisionedPlatform.planName,
        monthlyPrice: provisionedPlatform.planMonthlyPrice,
        annualPrice: provisionedPlatform.planAnnualPrice,
        maxBranches: provisionedPlatform.planMaxBranches,
        maxUsers: provisionedPlatform.planMaxUsers,
        status: provisionedPlatform.subscriptionStatus,
        billingCycle: provisionedPlatform.subscriptionBillingCycle,
        gracePeriodDays: provisionedPlatform.subscriptionGracePeriodDays,
        startsAt: provisionedPlatform.subscriptionStartsAt,
        endsAt: provisionedPlatform.subscriptionEndsAt,
        pastDueSince: provisionedPlatform.subscriptionPastDueSince,
        suspendedAt: provisionedPlatform.subscriptionSuspendedAt,
      },
      database: {
        dbKey,
        databaseName,
        status: "ACTIVE",
      },
      activeUsersCount: 1,
      owner: {
        userId: provisionedPlatform.ownerUserId,
        email: provisionedPlatform.ownerEmail,
        fullName: provisionedPlatform.ownerFullName,
        phone: provisionedPlatform.ownerPhone,
      },
    };
  }

  async updateTenantStatus(input: UpdateTenantStatusInput): Promise<PlatformTenantRecord> {
    if (input.status === "SUSPENDED") {
      try {
        await this.unitOfWork.runInTenantTransaction(
          {
            actorType: "SYSTEM",
            tenantId: input.tenantId,
            actorId: input.actorUserId,
            requestId: input.requestId,
          },
          async () => {
            const businessTx = this.unitOfWork.getActiveTransaction();
            await businessTx.customerRefreshToken.updateMany({
              where: { tenantId: input.tenantId, revokedAt: null },
              data: { revokedAt: new Date() },
            });
          },
        );
      } catch (error) {
        // Tenant may not be active or have a provisioned business DB yet; platform suspension still proceeds.
        const reason =
          error instanceof Error
            ? `${error.name}: ${error.message.replace(/postgres(?:ql)?:\/\/[^\s@]+@/gi, "postgresql://[REDACTED]@")}`
            : "UnknownError";
        this.logger.warn(
          `Skipped business customer_refresh_tokens revocation during tenant suspension [tenantId=${input.tenantId}, requestId=${input.requestId}, reason=${reason}]`,
        );
      }
    }

    const record = await this.unitOfWork.runInPlatformTransaction(async () => {
      const platformTx = this.unitOfWork.getActivePlatformTransaction();
      const existing = await platformTx.tenant.findUnique({
        where: { id: input.tenantId },
      });
      if (!existing) {
        throw new NotFoundDomainError(`Tenant "${input.tenantId}" not found.`, "TENANT_NOT_FOUND");
      }

      const updated = await platformTx.tenant.update({
        where: { id: input.tenantId },
        data: { status: input.status },
        include: {
          database: {
            select: { dbKey: true, databaseName: true, status: true },
          },
          memberships: {
            where: { isOwner: true, status: "ACTIVE" },
            include: {
              user: { select: { id: true, email: true, fullName: true, phone: true } },
            },
            orderBy: { createdAt: "asc" },
            take: 1,
          },
          _count: {
            select: {
              memberships: { where: { status: { in: ["INVITED", "ACTIVE"] } } },
            },
          },
          subscriptions: {
            where: { status: { in: ["TRIAL", "ACTIVE", "PAST_DUE", "SUSPENDED"] } },
            include: {
              plan: {
                select: {
                  code: true,
                  name: true,
                  monthlyPrice: true,
                  annualPrice: true,
                  maxBranches: true,
                  maxUsers: true,
                },
              },
            },
            orderBy: { createdAt: "desc" },
            take: 1,
          },
        },
      });

      if (input.status === "SUSPENDED") {
        await platformTx.authRefreshToken.updateMany({
          where: { tenantId: input.tenantId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }

      await platformTx.platformAuditLog.create({
        data: {
          id: uuidv7(),
          actorUserId: input.actorUserId,
          targetTenantId: input.tenantId,
          action: "PLATFORM_TENANT_STATUS_UPDATED",
          metadata: (sanitizeAuditObject({
            previousStatus: existing.status,
            nextStatus: input.status,
            reason: input.reason ?? null,
          }) ?? {}) as PlatformPrisma.InputJsonValue,
          requestId: input.requestId,
        },
      });

      return mapTenantRecord(updated);
    });

    this.tenantConnectionManager.invalidateTenant(input.tenantId);
    return record;
  }

  async updateTenantDatabase(
    input: UpdateTenantDatabaseInput,
  ): Promise<PlatformTenantDatabaseRecord> {
    if (input.dbKey !== undefined) {
      // Defense-in-depth: confirm alias syntax and server-side env config before DB mutation.
      this.tenantConnectionManager.resolveBusinessDbUrl(input.dbKey);
    }

    if (input.status === "SUSPENDED") {
      try {
        await this.unitOfWork.runInTenantTransaction(
          {
            actorType: "SYSTEM",
            tenantId: input.tenantId,
            actorId: input.actorUserId,
            requestId: input.requestId,
          },
          async () => {
            const tx = this.unitOfWork.getActiveTransaction();
            await tx.customerRefreshToken.updateMany({
              where: { tenantId: input.tenantId, revokedAt: null },
              data: { revokedAt: new Date() },
            });
          },
        );
      } catch (error) {
        const reason =
          error instanceof Error
            ? `${error.name}: ${error.message.replace(/postgres(?:ql)?:\/\/[^\s@]+@/gi, "postgresql://[REDACTED]@")}`
            : "UnknownError";
        this.logger.warn(
          `Skipped business customer_refresh_tokens revocation during tenant database suspension [tenantId=${input.tenantId}, requestId=${input.requestId}, reason=${reason}]`,
        );
      }
    }

    const record = await this.unitOfWork.runInPlatformTransaction(async () => {
      const platformTx = this.unitOfWork.getActivePlatformTransaction();
      const tenant = await platformTx.tenant.findUnique({
        where: { id: input.tenantId },
        include: { database: true },
      });
      if (!tenant) {
        throw new NotFoundDomainError(`Tenant "${input.tenantId}" not found.`, "TENANT_NOT_FOUND");
      }
      if (!tenant.database) {
        throw new NotFoundDomainError(
          `Database routing record for tenant "${input.tenantId}" not found.`,
          "TENANT_DATABASE_NOT_FOUND",
        );
      }

      const existingDb = tenant.database;
      const updatedDb = await platformTx.tenantDatabase.update({
        where: { id: existingDb.id },
        data: {
          ...(input.dbKey !== undefined ? { dbKey: input.dbKey } : {}),
          ...(input.databaseName !== undefined ? { databaseName: input.databaseName } : {}),
          ...(input.status !== undefined ? { status: input.status } : {}),
        },
      });

      if (input.status === "SUSPENDED") {
        await platformTx.authRefreshToken.updateMany({
          where: { tenantId: input.tenantId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }

      await platformTx.platformAuditLog.create({
        data: {
          id: uuidv7(),
          actorUserId: input.actorUserId,
          targetTenantId: input.tenantId,
          action: "TENANT_DATABASE_UPDATED",
          metadata: (sanitizeAuditObject({
            previousDbKey: existingDb.dbKey,
            nextDbKey: updatedDb.dbKey,
            previousDatabaseName: existingDb.databaseName,
            nextDatabaseName: updatedDb.databaseName,
            previousStatus: existingDb.status,
            nextStatus: updatedDb.status,
            reason: input.reason ?? null,
          }) ?? {}) as PlatformPrisma.InputJsonValue,
          requestId: input.requestId,
        },
      });

      return {
        id: updatedDb.id,
        tenantId: updatedDb.tenantId,
        dbKey: updatedDb.dbKey,
        databaseName: updatedDb.databaseName,
        status: updatedDb.status as TenantDatabaseStatusValue,
        createdAt: updatedDb.createdAt,
        updatedAt: updatedDb.updatedAt,
      };
    });

    this.tenantConnectionManager.invalidateTenant(input.tenantId);
    return record;
  }

  async listPlans(): Promise<readonly PlatformPlanRecord[]> {
    return this.unitOfWork.runInPlatformTransaction(async () => {
      const client = this.unitOfWork.getPlatformClient();
      const plans = await client.subscriptionPlan.findMany({
        orderBy: [{ monthlyPrice: "asc" }, { code: "asc" }],
      });
      return plans.map((plan) => ({
        id: plan.id,
        code: plan.code,
        name: plan.name,
        monthlyPrice: plan.monthlyPrice.toFixed(2),
        annualPrice: plan.annualPrice ? plan.annualPrice.toFixed(2) : null,
        maxBranches: plan.maxBranches,
        maxUsers: plan.maxUsers,
        isActive: plan.isActive,
        createdAt: plan.createdAt,
      }));
    });
  }

  async createPlan(input: CreatePlanInput): Promise<PlatformPlanRecord> {
    try {
      return await this.unitOfWork.runInPlatformTransaction(async () => {
        const tx = this.unitOfWork.getActivePlatformTransaction();
        const plan = await tx.subscriptionPlan.create({
          data: {
            id: uuidv7(),
            code: input.code,
            name: input.name,
            monthlyPrice: input.monthlyPrice,
            annualPrice: input.annualPrice ?? null,
            maxBranches: input.maxBranches,
            maxUsers: input.maxUsers,
            isActive: true,
          },
        });

        await tx.platformAuditLog.create({
          data: {
            id: uuidv7(),
            actorUserId: input.actorUserId,
            targetTenantId: null,
            action: "PLATFORM_PLAN_CREATED",
            metadata: (sanitizeAuditObject({
              planCode: plan.code,
              monthlyPrice: input.monthlyPrice,
              annualPrice: input.annualPrice ?? null,
              maxBranches: plan.maxBranches,
              maxUsers: plan.maxUsers,
            }) ?? {}) as PlatformPrisma.InputJsonValue,
            requestId: input.requestId,
          },
        });

        return {
          id: plan.id,
          code: plan.code,
          name: plan.name,
          monthlyPrice: plan.monthlyPrice.toFixed(2),
          annualPrice: plan.annualPrice ? plan.annualPrice.toFixed(2) : null,
          maxBranches: plan.maxBranches,
          maxUsers: plan.maxUsers,
          isActive: plan.isActive,
          createdAt: plan.createdAt,
        };
      });
    } catch (error) {
      if (error instanceof PlatformPrisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new ConflictDomainError(
          `Subscription plan "${input.code}" already exists.`,
          "PLAN_CODE_CONFLICT",
        );
      }
      throw error;
    }
  }

  async updatePlan(input: UpdatePlanInput): Promise<PlatformPlanRecord> {
    return this.unitOfWork.runInPlatformTransaction(async () => {
      const tx = this.unitOfWork.getActivePlatformTransaction();
      const existing = await tx.subscriptionPlan.findUnique({ where: { id: input.planId } });
      if (!existing) {
        throw new NotFoundDomainError(
          `Subscription plan "${input.planId}" not found.`,
          "PLAN_NOT_FOUND",
        );
      }

      const updated = await tx.subscriptionPlan.update({
        where: { id: input.planId },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.monthlyPrice !== undefined ? { monthlyPrice: input.monthlyPrice } : {}),
          ...(input.annualPrice !== undefined ? { annualPrice: input.annualPrice } : {}),
          ...(input.maxBranches !== undefined ? { maxBranches: input.maxBranches } : {}),
          ...(input.maxUsers !== undefined ? { maxUsers: input.maxUsers } : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        },
      });

      await tx.platformAuditLog.create({
        data: {
          id: uuidv7(),
          actorUserId: input.actorUserId,
          targetTenantId: null,
          action: "PLATFORM_PLAN_UPDATED",
          metadata: (sanitizeAuditObject({
            planId: updated.id,
            planCode: updated.code,
            previousMonthlyPrice: existing.monthlyPrice.toFixed(2),
            nextMonthlyPrice: updated.monthlyPrice.toFixed(2),
            previousAnnualPrice: existing.annualPrice ? existing.annualPrice.toFixed(2) : null,
            nextAnnualPrice: updated.annualPrice ? updated.annualPrice.toFixed(2) : null,
            previousMaxBranches: existing.maxBranches,
            nextMaxBranches: updated.maxBranches,
            previousMaxUsers: existing.maxUsers,
            nextMaxUsers: updated.maxUsers,
            previousIsActive: existing.isActive,
            nextIsActive: updated.isActive,
          }) ?? {}) as PlatformPrisma.InputJsonValue,
          requestId: input.requestId,
        },
      });

      return {
        id: updated.id,
        code: updated.code,
        name: updated.name,
        monthlyPrice: updated.monthlyPrice.toFixed(2),
        annualPrice: updated.annualPrice ? updated.annualPrice.toFixed(2) : null,
        maxBranches: updated.maxBranches,
        maxUsers: updated.maxUsers,
        isActive: updated.isActive,
        createdAt: updated.createdAt,
      };
    });
  }

  async getOverview(
    configuredDbKeys: readonly PlatformConfiguredDbKeyRecord[],
  ): Promise<PlatformOverviewRecord> {
    return this.unitOfWork.runInPlatformTransaction(async () => {
      const client = this.unitOfWork.getPlatformClient();
      const now = new Date();
      const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

      const [
        tenants,
        totalActiveStaffUsers,
        plans,
        activeSubscriptions,
        dbRows,
        recentAuditRows,
        pendingPaymentVerificationsCount,
        openInvoicesCount,
        overdueInvoicesCount,
        confirmedPaymentsAgg,
      ] = await Promise.all([
        client.tenant.findMany({
          select: { status: true, isArchivedWorkspace: true },
        }),
        client.tenantMembership.count({
          where: { status: { in: ["ACTIVE", "INVITED"] } },
        }),
        client.subscriptionPlan.findMany({
          orderBy: [{ monthlyPrice: "asc" }, { code: "asc" }],
        }),
        client.subscription.findMany({
          where: { status: { in: ["TRIAL", "ACTIVE", "PAST_DUE"] } },
          select: {
            planId: true,
            status: true,
            plan: { select: { monthlyPrice: true } },
          },
        }),
        client.tenantDatabase.findMany({
          select: { dbKey: true, databaseName: true, status: true },
        }),
        client.platformAuditLog.findMany({
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          take: 10,
        }),
        client.subscriptionPayment.count({ where: { status: "SUBMITTED" } }),
        client.subscriptionInvoice.count({
          where: { status: { in: ["OPEN", "PENDING_VERIFICATION"] } },
        }),
        client.subscriptionInvoice.count({ where: { status: "OVERDUE" } }),
        client.subscriptionPayment.aggregate({
          where: { status: "CONFIRMED", verifiedAt: { gte: thirtyDaysAgo } },
          _sum: { amount: true },
        }),
      ]);

      let activeTenants = 0;
      let trialTenants = 0;
      let pastDueTenants = 0;
      let suspendedTenants = 0;
      let archivedTenants = 0;
      for (const t of tenants) {
        if (t.isArchivedWorkspace) {
          archivedTenants += 1;
        }
        switch (t.status) {
          case "ACTIVE":
            activeTenants += 1;
            break;
          case "TRIAL":
            trialTenants += 1;
            break;
          case "PAST_DUE":
            pastDueTenants += 1;
            break;
          case "SUSPENDED":
            suspendedTenants += 1;
            break;
        }
      }

      let estimatedMrr = "0.00";
      const subscribersByPlanId = new Map<string, number>();
      let totalSubscriptionsActive = 0;
      for (const sub of activeSubscriptions) {
        totalSubscriptionsActive += 1;
        subscribersByPlanId.set(sub.planId, (subscribersByPlanId.get(sub.planId) ?? 0) + 1);
        if (sub.status === "ACTIVE" || sub.status === "PAST_DUE") {
          estimatedMrr = addMoney(estimatedMrr, sub.plan.monthlyPrice.toFixed(2));
        }
      }

      const configuredByKey = new Map(configuredDbKeys.map((entry) => [entry.dbKey, entry]));
      const shardMap = new Map<
        string,
        {
          dbKey: string;
          databaseName: string;
          configuredInRuntime: boolean;
          isDefault: boolean;
          tenantCount: number;
          activeTenantCount: number;
          readOnlyTenantCount: number;
          suspendedTenantCount: number;
        }
      >();

      for (const cfg of configuredDbKeys) {
        shardMap.set(cfg.dbKey, {
          dbKey: cfg.dbKey,
          databaseName: cfg.dbKey,
          configuredInRuntime: true,
          isDefault: cfg.isDefault,
          tenantCount: 0,
          activeTenantCount: 0,
          readOnlyTenantCount: 0,
          suspendedTenantCount: 0,
        });
      }

      for (const row of dbRows) {
        const cfg = configuredByKey.get(row.dbKey);
        const existing = shardMap.get(row.dbKey) ?? {
          dbKey: row.dbKey,
          databaseName: row.databaseName,
          configuredInRuntime: Boolean(cfg),
          isDefault: Boolean(cfg?.isDefault),
          tenantCount: 0,
          activeTenantCount: 0,
          readOnlyTenantCount: 0,
          suspendedTenantCount: 0,
        };
        existing.databaseName = row.databaseName;
        existing.tenantCount += 1;
        if (row.status === "ACTIVE") existing.activeTenantCount += 1;
        else if (row.status === "READ_ONLY") existing.readOnlyTenantCount += 1;
        else if (row.status === "SUSPENDED") existing.suspendedTenantCount += 1;
        shardMap.set(row.dbKey, existing);
      }

      const shards = [...shardMap.values()].sort((a, b) => {
        if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : 1;
        return a.dbKey.localeCompare(b.dbKey);
      });

      const collectedRevenueLast30Days = confirmedPaymentsAgg._sum.amount
        ? roundMoney(confirmedPaymentsAgg._sum.amount.toString(), 2)
        : "0.00";

      return {
        generatedAt: now,
        currency: "MMK",
        estimatedMrr: roundMoney(estimatedMrr, 2),
        collectedRevenueLast30Days,
        totals: {
          totalTenants: tenants.length,
          activeTenants,
          trialTenants,
          pastDueTenants,
          suspendedTenants,
          archivedTenants,
          totalActiveStaffUsers,
          totalSubscriptionsActive,
          pendingPaymentVerificationsCount,
          openInvoicesCount,
          overdueInvoicesCount,
        },
        configuredDbKeys,
        shards,
        planBreakdown: plans.map((plan) => ({
          planId: plan.id,
          planCode: plan.code,
          planName: plan.name,
          monthlyPrice: plan.monthlyPrice.toFixed(2),
          annualPrice: plan.annualPrice ? plan.annualPrice.toFixed(2) : null,
          maxBranches: plan.maxBranches,
          maxUsers: plan.maxUsers,
          isActive: plan.isActive,
          activeSubscribers: subscribersByPlanId.get(plan.id) ?? 0,
        })),
        recentAuditLogs: recentAuditRows.map((row) => ({
          id: row.id,
          actorUserId: row.actorUserId,
          targetTenantId: row.targetTenantId,
          action: row.action,
          metadata:
            typeof row.metadata === "object" &&
            row.metadata !== null &&
            !Array.isArray(row.metadata)
              ? (row.metadata as Record<string, unknown>)
              : {},
          requestId: row.requestId,
          createdAt: row.createdAt,
        })),
      };
    });
  }

  async getTenantUsage(
    tenantId: string,
    _actorUserId: string,
    requestId: string,
  ): Promise<PlatformTenantUsageRecord> {
    const platformSummary = await this.unitOfWork.runInPlatformTransaction(async () => {
      const client = this.unitOfWork.getPlatformClient();
      const tenant = await client.tenant.findUnique({
        where: { id: tenantId },
        include: {
          database: { select: { dbKey: true, databaseName: true, status: true } },
          subscriptions: {
            where: { status: { in: ["TRIAL", "ACTIVE", "PAST_DUE"] } },
            include: { plan: { select: { maxBranches: true, maxUsers: true } } },
            orderBy: { createdAt: "desc" },
            take: 1,
          },
        },
      });
      if (!tenant) {
        throw new NotFoundDomainError(`Tenant "${tenantId}" not found.`, "TENANT_NOT_FOUND");
      }

      const [activeUsersCount, invitedUsersCount, suspendedUsersCount] = await Promise.all([
        client.tenantMembership.count({ where: { tenantId, status: "ACTIVE" } }),
        client.tenantMembership.count({ where: { tenantId, status: "INVITED" } }),
        client.tenantMembership.count({ where: { tenantId, status: "SUSPENDED" } }),
      ]);

      return {
        tenant,
        activeUsersCount,
        invitedUsersCount,
        suspendedUsersCount,
      };
    });

    const now = new Date();
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const activeSub = platformSummary.tenant.subscriptions[0] ?? null;
    const dbSummary = platformSummary.tenant.database
      ? {
          dbKey: platformSummary.tenant.database.dbKey,
          databaseName: platformSummary.tenant.database.databaseName,
          status: platformSummary.tenant.database.status as TenantDatabaseStatusValue,
        }
      : null;

    let businessDbReachable = false;
    let activeBranchesCount = 0;
    let totalBranchesCount = 0;
    let activeProductsCount = 0;
    let activeCustomersCount = 0;
    let totalInvoicesCount = 0;
    let finalizedInvoicesLast30DaysCount = 0;
    let grossSalesLast30Days = "0.00";
    let openCashierSessionsCount = 0;
    let lastActivityAt: Date | null = null;

    if (dbSummary) {
      try {
        const businessClient = await this.tenantConnectionManager.getBusinessClientByDbKey(
          dbSummary.dbKey,
        );
        const stats = await businessClient.$transaction(
          async (tx) => {
            await tx.$executeRaw`SET TRANSACTION READ ONLY`;
            await tx.$queryRaw`
              SELECT
                set_config('app.current_tenant_id', ${tenantId}, true),
                set_config('app.actor_type', 'SYSTEM', true),
                set_config('app.current_customer_id', '', true),
                set_config('statement_timeout', '5000ms', true)
            `;

            const activeBranches = await tx.branch.count({
              where: { tenantId, isActive: true, archivedAt: null },
            });
            const totalBranches = await tx.branch.count({ where: { tenantId } });
            const activeProducts = await tx.product.count({
              where: { tenantId, isActive: true, archivedAt: null },
            });
            const activeCustomers = await tx.customer.count({
              where: { tenantId, archivedAt: null },
            });
            const totalInvoices = await tx.invoice.count({ where: { tenantId } });
            const recentInvoicesAgg = await tx.invoice.aggregate({
              where: {
                tenantId,
                status: "FINALIZED",
                issuedAt: { gte: thirtyDaysAgo },
              },
              _count: { id: true },
              _sum: { grandTotal: true },
            });
            const openSessions = await tx.cashierSession.count({
              where: { tenantId, status: "OPEN" },
            });
            const latestAudit = await tx.auditLog.findFirst({
              where: { tenantId },
              orderBy: { createdAt: "desc" },
              select: { createdAt: true },
            });
            const latestInvoice = await tx.invoice.findFirst({
              where: { tenantId },
              orderBy: { createdAt: "desc" },
              select: { createdAt: true },
            });

            const latestTs =
              latestAudit && latestInvoice
                ? latestAudit.createdAt >= latestInvoice.createdAt
                  ? latestAudit.createdAt
                  : latestInvoice.createdAt
                : (latestAudit?.createdAt ?? latestInvoice?.createdAt ?? null);

            return {
              activeBranches,
              totalBranches,
              activeProducts,
              activeCustomers,
              totalInvoices,
              finalizedInvoicesLast30Days: recentInvoicesAgg._count.id,
              grossSalesLast30Days: recentInvoicesAgg._sum.grandTotal
                ? roundMoney(recentInvoicesAgg._sum.grandTotal.toString(), 2)
                : "0.00",
              openSessions,
              latestTs,
            };
          },
          { timeout: 6_000, maxWait: 3_000 },
        );

        businessDbReachable = true;
        activeBranchesCount = stats.activeBranches;
        totalBranchesCount = stats.totalBranches;
        activeProductsCount = stats.activeProducts;
        activeCustomersCount = stats.activeCustomers;
        totalInvoicesCount = stats.totalInvoices;
        finalizedInvoicesLast30DaysCount = stats.finalizedInvoicesLast30Days;
        grossSalesLast30Days = stats.grossSalesLast30Days;
        openCashierSessionsCount = stats.openSessions;
        lastActivityAt = stats.latestTs;
      } catch (error) {
        const reason =
          error instanceof Error
            ? `${error.name}: ${error.message.replace(/postgres(?:ql)?:\/\/[^\s@]+@/gi, "postgresql://[REDACTED]@")}`
            : "UnknownError";
        this.logger.warn(
          `Business DB usage telemetry unavailable [tenantId=${tenantId}, dbKey=${dbSummary.dbKey}, requestId=${requestId}, reason=${reason}]`,
        );
      }
    }

    return {
      tenantId,
      generatedAt: now,
      currency: platformSummary.tenant.defaultCurrency,
      currencyScale: platformSummary.tenant.currencyScale,
      activeUsersCount: platformSummary.activeUsersCount,
      invitedUsersCount: platformSummary.invitedUsersCount,
      suspendedUsersCount: platformSummary.suspendedUsersCount,
      planMaxUsers: activeSub?.plan.maxUsers ?? null,
      planMaxBranches: activeSub?.plan.maxBranches ?? null,
      database: dbSummary,
      businessDbReachable,
      activeBranchesCount,
      totalBranchesCount,
      activeProductsCount,
      activeCustomersCount,
      totalInvoicesCount,
      finalizedInvoicesLast30DaysCount,
      grossSalesLast30Days,
      openCashierSessionsCount,
      lastActivityAt,
    };
  }

  async assignSubscription(input: AssignSubscriptionInput): Promise<PlatformSubscriptionRecord> {
    const nextTenantStatus = mapSubscriptionStatusToTenantStatus(input.status);

    if (nextTenantStatus === "SUSPENDED") {
      try {
        await this.unitOfWork.runInTenantTransaction(
          {
            actorType: "SYSTEM",
            tenantId: input.tenantId,
            actorId: input.actorUserId,
            requestId: input.requestId,
          },
          async () => {
            const tx = this.unitOfWork.getActiveTransaction();
            await tx.customerRefreshToken.updateMany({
              where: { tenantId: input.tenantId, revokedAt: null },
              data: { revokedAt: new Date() },
            });
          },
        );
      } catch (error) {
        const reason =
          error instanceof Error
            ? `${error.name}: ${error.message.replace(/postgres(?:ql)?:\/\/[^\s@]+@/gi, "postgresql://[REDACTED]@")}`
            : "UnknownError";
        this.logger.warn(
          `Skipped business customer_refresh_tokens revocation during subscription suspension [tenantId=${input.tenantId}, requestId=${input.requestId}, reason=${reason}]`,
        );
      }
    }

    const record = await this.unitOfWork.runInPlatformTransaction(async () => {
      const tx = this.unitOfWork.getActivePlatformTransaction();
      const tenant = await tx.tenant.findUnique({ where: { id: input.tenantId } });
      const plan = await tx.subscriptionPlan.findUnique({ where: { code: input.planCode } });

      if (!tenant) {
        throw new NotFoundDomainError(`Tenant "${input.tenantId}" not found.`, "TENANT_NOT_FOUND");
      }
      if (!plan || !plan.isActive) {
        throw new NotFoundDomainError(
          `Active plan "${input.planCode}" not found.`,
          "PLAN_NOT_FOUND",
        );
      }

      const now = new Date();

      await tx.subscription.updateMany({
        where: {
          tenantId: input.tenantId,
          status: { in: ["TRIAL", "ACTIVE", "PAST_DUE", "SUSPENDED"] },
        },
        data: { status: "CANCELLED", endsAt: now },
      });

      const billingCycle: BillingCycleValue = input.billingCycle ?? "MONTHLY";
      const gracePeriodDays = input.gracePeriodDays ?? DEFAULT_GRACE_PERIOD_DAYS;
      const resolvedEndsAt =
        input.endsAt !== undefined
          ? input.endsAt
          : computeDefaultSubscriptionEndsAt(now, input.status, billingCycle);
      const subscription = await tx.subscription.create({
        data: {
          id: uuidv7(),
          tenantId: input.tenantId,
          planId: plan.id,
          status: input.status,
          billingCycle,
          gracePeriodDays,
          startsAt: now,
          endsAt: resolvedEndsAt,
          pastDueSince: input.status === "PAST_DUE" ? now : null,
          suspendedAt: input.status === "SUSPENDED" ? now : null,
        },
      });

      await tx.tenant.update({
        where: { id: input.tenantId },
        data: { status: nextTenantStatus },
      });

      if (nextTenantStatus === "SUSPENDED") {
        await tx.authRefreshToken.updateMany({
          where: { tenantId: input.tenantId, revokedAt: null },
          data: { revokedAt: now },
        });
      }

      await tx.platformAuditLog.create({
        data: {
          id: uuidv7(),
          actorUserId: input.actorUserId,
          targetTenantId: input.tenantId,
          action: "PLATFORM_SUBSCRIPTION_ASSIGNED",
          metadata: (sanitizeAuditObject({
            planCode: plan.code,
            status: input.status,
            billingCycle,
            gracePeriodDays,
            previousTenantStatus: tenant.status,
            nextTenantStatus,
            endsAt: resolvedEndsAt?.toISOString() ?? null,
          }) ?? {}) as PlatformPrisma.InputJsonValue,
          requestId: input.requestId,
        },
      });

      return {
        id: subscription.id,
        tenantId: subscription.tenantId,
        planId: subscription.planId,
        planCode: plan.code,
        planName: plan.name,
        ...(plan.monthlyPrice !== undefined ? { monthlyPrice: plan.monthlyPrice.toFixed(2) } : {}),
        ...(plan.annualPrice !== undefined
          ? { annualPrice: plan.annualPrice ? plan.annualPrice.toFixed(2) : null }
          : {}),
        ...(plan.maxBranches !== undefined ? { maxBranches: plan.maxBranches } : {}),
        ...(plan.maxUsers !== undefined ? { maxUsers: plan.maxUsers } : {}),
        status: subscription.status as SubscriptionStatusValue,
        billingCycle: (subscription.billingCycle as BillingCycleValue | undefined) ?? "MONTHLY",
        gracePeriodDays: subscription.gracePeriodDays ?? DEFAULT_GRACE_PERIOD_DAYS,
        startsAt: subscription.startsAt,
        endsAt: subscription.endsAt,
        pastDueSince: subscription.pastDueSince ?? null,
        suspendedAt: subscription.suspendedAt ?? null,
      };
    });

    this.tenantConnectionManager.invalidateTenant(input.tenantId);
    return record;
  }

  async resetTenantOwnerPassword(
    input: ResetTenantOwnerPasswordInput,
  ): Promise<ResetTenantOwnerPasswordResult> {
    return this.unitOfWork.runInPlatformTransaction(async () => {
      const tx = this.unitOfWork.getActivePlatformTransaction();
      const tenant = await tx.tenant.findUnique({
        where: { id: input.tenantId },
        select: { id: true },
      });
      if (!tenant) {
        throw new NotFoundDomainError(`Tenant "${input.tenantId}" not found.`, "TENANT_NOT_FOUND");
      }

      const activeOwners = await tx.tenantMembership.findMany({
        where: {
          tenantId: input.tenantId,
          isOwner: true,
          status: "ACTIVE",
          ...(input.ownerUserId ? { userId: input.ownerUserId } : {}),
        },
        include: {
          user: {
            select: {
              id: true,
              isActive: true,
              platformRole: true,
            },
          },
        },
        orderBy: { createdAt: "asc" },
      });

      if (activeOwners.length === 0) {
        throw new NotFoundDomainError(
          `Active owner account not found for tenant "${input.tenantId}".`,
          "TENANT_OWNER_NOT_FOUND",
        );
      }

      if (!input.ownerUserId && activeOwners.length > 1) {
        throw new ValidationDomainError(
          "Tenant has multiple active owners; specify ownerUserId explicitly.",
          "AMBIGUOUS_TENANT_OWNER",
        );
      }

      const targetOwner = activeOwners[0];
      if (!targetOwner) {
        throw new NotFoundDomainError(
          `Active owner account not found for tenant "${input.tenantId}".`,
          "TENANT_OWNER_NOT_FOUND",
        );
      }
      if (!targetOwner.user.isActive) {
        throw new ForbiddenDomainError("Target owner account is inactive.", "USER_INACTIVE");
      }
      if (targetOwner.user.platformRole !== "NONE") {
        throw new ForbiddenDomainError(
          "Platform Super-Admin passwords cannot be reset through tenant owner recovery.",
          "SUPERADMIN_PASSWORD_RESET_FORBIDDEN",
        );
      }

      const now = new Date();
      await tx.user.update({
        where: { id: targetOwner.user.id },
        data: {
          passwordHash: input.newPasswordHash,
          tokenVersion: { increment: 1 },
          failedLoginAttempts: 0,
          lockedUntil: null,
        },
      });

      const revoked = await tx.authRefreshToken.updateMany({
        where: { userId: targetOwner.user.id, revokedAt: null },
        data: { revokedAt: now },
      });

      await tx.platformAuditLog.create({
        data: {
          id: uuidv7(),
          actorUserId: input.actorUserId,
          targetTenantId: input.tenantId,
          action: "PLATFORM_TENANT_OWNER_PASSWORD_RESET",
          metadata: (sanitizeAuditObject({
            ownerUserId: targetOwner.user.id,
            revokedSessionsCount: revoked.count,
            reason: input.reason ?? null,
          }) ?? {}) as PlatformPrisma.InputJsonValue,
          requestId: input.requestId.slice(0, 64),
        },
      });

      return {
        tenantId: input.tenantId,
        ownerUserId: targetOwner.user.id,
        revokedSessionsCount: revoked.count,
      };
    });
  }

  async listPlatformAuditLogs(filter: {
    readonly targetTenantId?: string;
    readonly page: number;
    readonly limit: number;
    readonly sortOrder: "asc" | "desc";
  }): Promise<{
    readonly items: readonly PlatformAuditLogRecord[];
    readonly totalItems: number;
  }> {
    return this.unitOfWork.runInPlatformTransaction(async () => {
      const client = this.unitOfWork.getPlatformClient();
      const where: PlatformPrisma.PlatformAuditLogWhereInput = {
        ...(filter.targetTenantId ? { targetTenantId: filter.targetTenantId } : {}),
      };

      const rows = await client.platformAuditLog.findMany({
        where,
        orderBy: [{ createdAt: filter.sortOrder }, { id: "asc" }],
        skip: (filter.page - 1) * filter.limit,
        take: filter.limit,
      });
      const totalItems = await client.platformAuditLog.count({ where });

      return {
        items: rows.map((row) => ({
          id: row.id,
          actorUserId: row.actorUserId,
          targetTenantId: row.targetTenantId,
          action: row.action,
          metadata:
            typeof row.metadata === "object" &&
            row.metadata !== null &&
            !Array.isArray(row.metadata)
              ? (row.metadata as Record<string, unknown>)
              : {},
          requestId: row.requestId,
          createdAt: row.createdAt,
        })),
        totalItems,
      };
    });
  }
}
