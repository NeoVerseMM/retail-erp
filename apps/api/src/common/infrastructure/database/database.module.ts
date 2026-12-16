import { Global, Module } from "@nestjs/common";
import { IDEMPOTENCY_PORT } from "../../application/idempotency.port.js";
import { NUMBER_SEQUENCE_PORT } from "../../application/number-sequence.port.js";
import { TENANT_CALENDAR_PORT } from "../../application/tenant-calendar.port.js";
import {
  PLATFORM_UNIT_OF_WORK_PORT,
  UNIT_OF_WORK_PORT,
} from "../../application/unit-of-work.port.js";
import { TenantCacheService } from "../cache/tenant-cache.service.js";
import { AlertEvaluatorService } from "../observability/alert-evaluator.service.js";
import { MetricsRegistryService } from "../observability/metrics-registry.service.js";
import { OperationalJobMonitor } from "../observability/operational-job-monitor.js";
import { RedisRateLimitStore } from "../security/redis-rate-limit.store.js";
import { IdempotencyService } from "./idempotency.service.js";
import { NumberSequenceService } from "./number-sequence.service.js";
import { PlatformPrismaService } from "./platform-prisma.service.js";
import { TenantCalendarService } from "./tenant-calendar.service.js";
import { TenantConnectionManager } from "./tenant-connection-manager.service.js";
import { PrismaUnitOfWork } from "./unit-of-work.service.js";

@Global()
@Module({
  providers: [
    PlatformPrismaService,
    TenantConnectionManager,
    TenantCalendarService,
    PrismaUnitOfWork,
    NumberSequenceService,
    IdempotencyService,
    MetricsRegistryService,
    OperationalJobMonitor,
    AlertEvaluatorService,
    RedisRateLimitStore,
    TenantCacheService,
    { provide: UNIT_OF_WORK_PORT, useExisting: PrismaUnitOfWork },
    { provide: PLATFORM_UNIT_OF_WORK_PORT, useExisting: PrismaUnitOfWork },
    { provide: NUMBER_SEQUENCE_PORT, useExisting: NumberSequenceService },
    { provide: IDEMPOTENCY_PORT, useExisting: IdempotencyService },
    { provide: TENANT_CALENDAR_PORT, useExisting: TenantCalendarService },
  ],
  exports: [
    PlatformPrismaService,
    TenantConnectionManager,
    TenantCalendarService,
    PrismaUnitOfWork,
    NumberSequenceService,
    IdempotencyService,
    MetricsRegistryService,
    OperationalJobMonitor,
    AlertEvaluatorService,
    RedisRateLimitStore,
    TenantCacheService,
    UNIT_OF_WORK_PORT,
    PLATFORM_UNIT_OF_WORK_PORT,
    NUMBER_SEQUENCE_PORT,
    IDEMPOTENCY_PORT,
    TENANT_CALENDAR_PORT,
  ],
})
export class DatabaseModule {}
