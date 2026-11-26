import { Injectable } from "@nestjs/common";
import type {
  TenantCalendarPort,
  TenantCalendarSettings,
} from "../../application/tenant-calendar.port.js";
import { NotFoundDomainError } from "../../domain/domain-error.js";
import { PlatformPrismaService } from "./platform-prisma.service.js";

const CALENDAR_CACHE_TTL_MS = 5 * 60 * 1000;

interface CachedCalendar {
  readonly settings: TenantCalendarSettings;
  readonly expiresAt: number;
}

@Injectable()
export class TenantCalendarService implements TenantCalendarPort {
  private readonly cache = new Map<string, CachedCalendar>();

  constructor(private readonly platformPrisma: PlatformPrismaService) {}

  async getTenantCalendar(tenantId: string): Promise<TenantCalendarSettings> {
    const now = Date.now();
    const cached = this.cache.get(tenantId);
    if (cached && cached.expiresAt > now) {
      return cached.settings;
    }

    const tenant = await this.platformPrisma.tenant.findUnique({
      where: { id: tenantId },
      select: {
        id: true,
        timezone: true,
        defaultCurrency: true,
        currencyScale: true,
      },
    });

    if (!tenant) {
      throw new NotFoundDomainError(`Tenant "${tenantId}" not found.`, "TENANT_NOT_FOUND");
    }

    const settings: TenantCalendarSettings = {
      tenantId: tenant.id,
      timezone: tenant.timezone || "Asia/Yangon",
      defaultCurrency: tenant.defaultCurrency || "MMK",
      currencyScale: tenant.currencyScale,
    };

    this.cache.set(tenantId, {
      settings,
      expiresAt: now + CALENDAR_CACHE_TTL_MS,
    });

    return settings;
  }

  invalidateTenant(tenantId: string): void {
    this.cache.delete(tenantId);
  }
}
