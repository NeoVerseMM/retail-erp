import type { components } from "@retail-erp/api-client";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { translate } from "@/i18n/helpers";
import type { TranslationKey } from "@/i18n/types";
import type { AppLocale } from "@/providers/preferences-helpers";

type PaginatedConflictsResponse = components["schemas"]["PaginatedOfflineSyncConflictsResponseDto"];
type ConflictItem = components["schemas"]["OfflineSyncConflictItemDto"];

let mockLocale: AppLocale = "EN";
let mockPermissions = new Set<string>([
  "inventory.read",
  "inventory.adjust",
  "inventory.count.manage",
  "invoices.read",
]);
let mockQueryResult: {
  data?: PaginatedConflictsResponse;
  isLoading: boolean;
  isError: boolean;
  isFetching: boolean;
  error: unknown;
  refetch: () => void;
} = {
  isLoading: false,
  isError: false,
  isFetching: false,
  error: null,
  refetch: vi.fn(),
};

vi.mock("@tanstack/react-query", () => ({
  useQuery: () => mockQueryResult,
  useMutation: () => ({
    mutate: vi.fn(),
    isPending: false,
  }),
  useQueryClient: () => ({
    invalidateQueries: vi.fn(),
  }),
}));

vi.mock("@/providers/auth-provider", () => ({
  useAuth: () => ({
    session: {
      tenant: { id: "tenant-1", defaultCurrency: "MMK", currencyScale: 2 },
      branchId: "branch-1",
    },
    hasPermission: (permission: string) => mockPermissions.has(permission),
  }),
}));

vi.mock("@/providers/toast-provider", () => ({
  useToast: () => ({
    pushToast: vi.fn(),
  }),
}));

vi.mock("@/i18n/i18n-provider", () => ({
  useI18n: () => ({
    locale: mockLocale,
    t: (key: TranslationKey, params?: Record<string, string | number>) =>
      translate(mockLocale, key, params),
  }),
  useOptionalLocale: () => mockLocale,
}));

vi.mock("@/features/settings/payment-methods-context", () => ({
  useOptionalPaymentMethodCustomLabel: () => null,
}));

import { OfflineConflictDetailModal, OfflineConflictsTab } from "./offline-conflicts-tab";

function makeConflict(overrides: Partial<ConflictItem> = {}): ConflictItem {
  return {
    id: "01930000-0000-7000-8000-000000000101",
    tenantId: "tenant-1",
    branchId: "branch-1",
    branchCode: "MAIN",
    branchName: "Main Electrical Shop",
    saleId: "sale-1",
    saleNumber: "SAL-2027-00001",
    invoiceId: "inv-1",
    invoiceNumber: "INV-2027-00001",
    productId: "prod-1",
    sku: "WIRE-2.5MM",
    productName: "Copper Electrical Wire 2.5mm",
    baseUnitCode: "MTR",
    offlineReceiptNumber: "OFF-MAIN-20270101-0001",
    conflictType: "OVERSOLD_OFFLINE",
    status: "OPEN",
    requestedBaseQty: "5.0000",
    availableBeforeBaseQty: "2.0000",
    balanceAfterBaseQty: "-3.0000",
    shortfallBaseQty: "3.0000",
    resolvedAt: null,
    resolvedById: null,
    resolutionNote: null,
    createdAt: "2027-01-01T10:15:00.000Z",
    updatedAt: "2027-01-01T10:15:00.000Z",
    ...overrides,
  };
}

describe("OfflineConflictsTab", () => {
  beforeEach(() => {
    mockLocale = "EN";
    mockPermissions = new Set([
      "inventory.read",
      "inventory.adjust",
      "inventory.count.manage",
      "invoices.read",
    ]);
    mockQueryResult = {
      isLoading: false,
      isError: false,
      isFetching: false,
      error: null,
      refetch: vi.fn(),
    };
  });

  it("enforces inventory.read permission with PermissionDeniedAlert", () => {
    mockPermissions = new Set();
    const html = renderToStaticMarkup(
      createElement(OfflineConflictsTab, {
        branchFilter: "",
        returnTo: "/admin/inventory?tab=offline-conflicts",
        quantityScale: 2,
      }),
    );

    expect(html).toContain("inventory.read");
    expect(html).not.toContain("offline-conflicts-tab");
  });

  it("renders loading skeleton, error retry state, and open empty state cleanly", () => {
    mockQueryResult = {
      isLoading: true,
      isError: false,
      isFetching: true,
      error: null,
      refetch: vi.fn(),
    };
    const loadingHtml = renderToStaticMarkup(
      createElement(OfflineConflictsTab, {
        branchFilter: "",
        returnTo: "/admin/inventory?tab=offline-conflicts",
        quantityScale: 2,
      }),
    );
    expect(loadingHtml).toContain('role="status"');
    expect(loadingHtml).toContain("erp-skeleton-pulse");
    expect(loadingHtml).toContain('<span class="sr-only">Loading...</span>');

    mockQueryResult = {
      isLoading: false,
      isError: true,
      isFetching: false,
      error: new Error("Service temporarily unavailable"),
      refetch: vi.fn(),
    };
    const errorHtml = renderToStaticMarkup(
      createElement(OfflineConflictsTab, {
        branchFilter: "",
        returnTo: "/admin/inventory?tab=offline-conflicts",
        quantityScale: 2,
      }),
    );
    expect(errorHtml).toContain('data-testid="offline-conflicts-error"');
    expect(errorHtml).toContain("Failed to load offline sync conflicts");

    mockQueryResult = {
      isLoading: false,
      isError: false,
      isFetching: false,
      error: null,
      refetch: vi.fn(),
      data: {
        data: [],
        meta: {
          page: 1,
          limit: 25,
          totalItems: 0,
          totalPages: 0,
          hasNextPage: false,
          hasPreviousPage: false,
        },
      },
    };
    const emptyHtml = renderToStaticMarkup(
      createElement(OfflineConflictsTab, {
        branchFilter: "",
        returnTo: "/admin/inventory?tab=offline-conflicts",
        quantityScale: 2,
      }),
    );
    expect(emptyHtml).toContain("No open offline sync conflicts");
    expect(emptyHtml).toContain("All synced offline POS sales matched available branch stock.");
  });

  it("renders conflict rows with exact quantities, invoice link, late sync badge, status tones, and RBAC actions", () => {
    const openConflict = makeConflict();
    const resolvedLateConflict = makeConflict({
      id: "01930000-0000-7000-8000-000000000202",
      sku: "BREAKER-32A",
      productName: "Schneider MCB 32A",
      offlineReceiptNumber: "OFF-MAIN-20270101-0009",
      invoiceId: null,
      invoiceNumber: "INV-2027-00009",
      conflictType: "LATE_OFFLINE_SYNC",
      status: "RESOLVED",
      requestedBaseQty: "4.0000",
      availableBeforeBaseQty: "1.5000",
      balanceAfterBaseQty: "-2.5000",
      shortfallBaseQty: "2.5000",
      resolvedAt: "2027-01-01T12:00:00.000Z",
      resolvedById: "user-manager-1",
      resolutionNote: "Stock count completed and adjusted +3 units",
    });

    mockQueryResult = {
      isLoading: false,
      isError: false,
      isFetching: false,
      error: null,
      refetch: vi.fn(),
      data: {
        data: [openConflict, resolvedLateConflict],
        meta: {
          page: 1,
          limit: 25,
          totalItems: 30,
          totalPages: 2,
          hasNextPage: true,
          hasPreviousPage: false,
        },
      },
    };

    const managerHtml = renderToStaticMarkup(
      createElement(OfflineConflictsTab, {
        branchFilter: "",
        returnTo: "/admin/inventory?tab=offline-conflicts",
        quantityScale: 2,
      }),
    );

    expect(managerHtml).toContain("Copper Electrical Wire 2.5mm");
    expect(managerHtml).toContain("WIRE-2.5MM");
    expect(managerHtml).toContain("Main Electrical Shop");
    expect(managerHtml).toContain("INV-2027-00001");
    expect(managerHtml).toContain("/admin/invoices/inv-1?returnTo=");
    expect(managerHtml).toContain("/admin/invoices?search=INV-2027-00009");
    expect(managerHtml).toContain("OFF-MAIN-20270101-0001");
    expect(managerHtml).toContain("Late Offline Sync");
    expect(managerHtml).toContain("3.00 MTR");
    expect(managerHtml).toContain("-3.00");
    expect(managerHtml).toContain("2.50 MTR");
    expect(managerHtml).toContain('data-status-tone="warning"');
    expect(managerHtml).toContain('data-status-tone="success"');
    expect(managerHtml).toContain(">Resolve</button>");
    expect(managerHtml).toContain(">Inspect</button>");
    expect(managerHtml).toContain("Page 1 of 2 (30 conflicts)");

    // Read-only staff (without inventory.adjust and invoices.read) must not see Resolve or invoice links
    mockPermissions = new Set(["inventory.read"]);
    const readOnlyHtml = renderToStaticMarkup(
      createElement(OfflineConflictsTab, {
        branchFilter: "",
        returnTo: "/admin/inventory?tab=offline-conflicts",
        quantityScale: 2,
      }),
    );

    expect(readOnlyHtml).not.toContain(">Resolve</button>");
    expect(readOnlyHtml).toContain(">Inspect</button>");
    expect(readOnlyHtml).not.toContain("/admin/invoices/inv-1");
    expect(readOnlyHtml).toContain("INV-2027-00001");
  });

  it("renders Myanmar (MY) locale copy cleanly without leaking raw translation keys", () => {
    mockLocale = "MY";
    mockQueryResult = {
      isLoading: false,
      isError: false,
      isFetching: false,
      error: null,
      refetch: vi.fn(),
      data: {
        data: [makeConflict()],
        meta: {
          page: 1,
          limit: 25,
          totalItems: 1,
          totalPages: 1,
          hasNextPage: false,
          hasPreviousPage: false,
        },
      },
    };

    const myHtml = renderToStaticMarkup(
      createElement(OfflineConflictsTab, {
        branchFilter: "",
        returnTo: "/admin/inventory?tab=offline-conflicts",
        quantityScale: 2,
      }),
    );

    expect(myHtml).toContain("ဖြတ်ပိုင်း / ဘောင်ချာ");
    expect(myHtml).toContain("လက်ကျန် သက်ရောက်မှု");
    expect(myHtml).toContain("လိုအပ်ချက်");
    expect(myHtml).toContain("ဖြေရှင်းမည်");
    expect(myHtml).not.toContain("inventory.offlineConflicts.");
  });

  it("renders OfflineConflictDetailModal for open manager resolution, read-only viewer, and resolved audit states", () => {
    const openConflict = makeConflict();

    const managerModalHtml = renderToStaticMarkup(
      createElement(OfflineConflictDetailModal, {
        conflict: openConflict,
        returnTo: "/admin/inventory?tab=offline-conflicts",
        quantityScale: 2,
        canAdjust: true,
        canManageCounts: true,
        canReadInvoices: true,
        isPending: false,
        resolveError: null,
        onClose: vi.fn(),
        onSubmitResolve: vi.fn(),
      }),
    );

    expect(managerModalHtml).toContain("Resolve Offline Conflict");
    expect(managerModalHtml).toContain("OFF-MAIN-20270101-0001");
    expect(managerModalHtml).toContain("INV-2027-00001");
    expect(managerModalHtml).toContain("Oversold Offline");
    expect(managerModalHtml).toContain("Start Stock Count");
    expect(managerModalHtml).toContain("/admin/inventory?tab=counts&amp;branchId=branch-1");
    expect(managerModalHtml).toContain("Create Stock Adjustment");
    expect(managerModalHtml).toContain(
      "/admin/inventory/adjustments/new?branchId=branch-1&amp;productId=prod-1",
    );
    expect(managerModalHtml).toContain('data-testid="offline-conflict-resolution-note"');
    expect(managerModalHtml).toContain("Mark as Resolved");

    const readOnlyModalHtml = renderToStaticMarkup(
      createElement(OfflineConflictDetailModal, {
        conflict: openConflict,
        returnTo: "/admin/inventory?tab=offline-conflicts",
        quantityScale: 2,
        canAdjust: false,
        canManageCounts: false,
        canReadInvoices: false,
        isPending: false,
        resolveError: null,
        onClose: vi.fn(),
        onSubmitResolve: vi.fn(),
      }),
    );

    expect(readOnlyModalHtml).toContain("Offline Conflict Details");
    expect(readOnlyModalHtml).toContain("inventory.adjust");
    expect(readOnlyModalHtml).not.toContain("Mark as Resolved");
    expect(readOnlyModalHtml).not.toContain('data-testid="offline-conflict-resolution-note"');

    const resolvedModalHtml = renderToStaticMarkup(
      createElement(OfflineConflictDetailModal, {
        conflict: makeConflict({
          status: "RESOLVED",
          resolvedAt: "2027-01-01T12:30:00.000Z",
          resolvedById: "user-manager-42",
          resolutionNote: "Stock count completed and adjusted +3 units",
        }),
        returnTo: "/admin/inventory?tab=offline-conflicts",
        quantityScale: 2,
        canAdjust: true,
        canManageCounts: true,
        canReadInvoices: true,
        isPending: false,
        resolveError: null,
        onClose: vi.fn(),
        onSubmitResolve: vi.fn(),
      }),
    );

    expect(resolvedModalHtml).toContain("Offline Conflict Details");
    expect(resolvedModalHtml).toContain("user-manager-42");
    expect(resolvedModalHtml).toContain("Stock count completed and adjusted +3 units");
    expect(resolvedModalHtml).not.toContain("Mark as Resolved");
  });
});
