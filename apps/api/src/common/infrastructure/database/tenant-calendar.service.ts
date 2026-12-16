import { Injectable } from "@nestjs/common";
import type {
  TenantCalendarPort,
  TenantCalendarSettings,
} from "../../application/tenant-calendar.port.js";
import { NotFoundDomainError } from "../../domain/domain-error.js";
import { PlatformPrismaService } from "./platform-prisma.service.js";

const CALENDAR_CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_CALENDAR_CACHE_ENTRIES = 2_000;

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
      // Refresh LRU insertion order
      this.cache.delete(tenantId);
      this.cache.set(tenantId, cached);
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

    this.cache.delete(tenantId);
    if (this.cache.size >= MAX_CALENDAR_CACHE_ENTRIES) {
      for (const [k, v] of this.cache.entries()) {
        if (now >= v.expiresAt) {
          this.cache.delete(k);
        }
      }
      while (this.cache.size >= MAX_CALENDAR_CACHE_ENTRIES) {
        const oldest = this.cache.keys().next().value;
        if (!oldest) {
          break;
        }
        this.cache.delete(oldest);
      }
    }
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
