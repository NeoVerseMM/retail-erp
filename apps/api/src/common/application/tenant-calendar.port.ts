export interface TenantCalendarSettings {
  readonly tenantId: string;
  readonly timezone: string;
  readonly defaultCurrency: string;
  readonly currencyScale: number;
}

export interface TenantCalendarPort {
  getTenantCalendar(tenantId: string): Promise<TenantCalendarSettings>;
  invalidateTenant(tenantId: string): void;
}

export const TENANT_CALENDAR_PORT = Symbol("TENANT_CALENDAR_PORT");
