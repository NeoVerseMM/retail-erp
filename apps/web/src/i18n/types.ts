import type enMessages from "./en.json";

export type ModuleKey =
  | "dashboard"
  | "pos"
  | "cash"
  | "invoices"
  | "payments"
  | "catalog"
  | "inventory"
  | "purchases"
  | "customers"
  | "loyalty"
  | "expenses"
  | "accounting"
  | "reports"
  | "branches"
  | "users"
  | "imports"
  | "settings"
  | "designSystem"
  | "profile"
  | "auditLogs";

export type DomainKey = "executive" | "sales" | "supplyChain" | "crm" | "finance" | "admin";

export type TranslationKey = keyof typeof enMessages;

export type TranslationParams = Record<string, string | number>;

export type TranslateFn = (key: TranslationKey, params?: TranslationParams) => string;
