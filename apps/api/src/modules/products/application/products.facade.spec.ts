import { describe, expect, it, vi } from "vitest";
import {
  ConflictDomainError,
  ValidationDomainError,
} from "../../../common/domain/domain-error.js";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import type { AuditLogsFacade } from "../../audit-logs/application/audit-logs.facade.js";
import type {
  ProductDetailRecord,
  ProductRepositoryPort,
} from "../domain/product.repository.js";
import { ProductsFacade } from "./products.facade.js";

function makePrincipal(): StaffTenantContext {
  return {
    actorId: "01930000-0000-7000-8000-000000000001",
    actorType: "STAFF",
    audience: "retail-erp:staff",
    tenantId: "01930000-0000-7000-8000-000000000999",
    membershipId: "01930000-0000-7000-8000-000000000002",
    permissions: ["products.write"],
    allowedBranchIds: undefined,
    requestId: "req-products-facade-test",
  };
}

function makeExistingProduct(overrides: Partial<ProductDetailRecord> = {}): ProductDetailRecord {
  const now = new Date("2026-12-01T00:00:00.000Z");
  return {
    id: "01930000-0000-7000-8000-000000000111",
    tenantId: "01930000-0000-7000-8000-000000000999",
    sku: "SKU-001",
    barcode: null,
    name: "Test Product",
    nameSecondary: null,
    categoryId: null,
    categoryName: null,
    brandId: null,
    brandName: null,
    baseUnitId: "01930000-0000-7000-8000-000000000010",
    baseUnitCode: "PCS",
    baseUnitName: "Piece",
    baseUnitAllowsDecimal: false,
    attachmentId: null,
    attachment: null,
    defaultSellingPrice: "1000.00",
    averageCost: "500.0000",
    taxRate: "0.00",
    isTaxExempt: false,
    reorderLevel: "5.0000",
    isActive: true,
    archivedAt: null,
    createdAt: now,
    updatedAt: now,
    unitConversions: [],
    branchBalances: [],
    ...overrides,
  };
}

describe("ProductsFacade.upsertImportedProductInCurrentTx", () => {
  it("rejects baseUnitId change with ValidationDomainError when colliding with an existing conversion unit", async () => {
    const boxUnitId = "01930000-0000-7000-8000-000000000020";
    const existing = makeExistingProduct({
      unitConversions: [
        {
          id: "01930000-0000-7000-8000-000000000030",
          unitId: boxUnitId,
          unitCode: "BOX",
          unitName: "Box",
          allowsDecimal: false,
          factorToBase: "12.000000",
          defaultUnitPrice: null,
          isDefaultSaleUnit: false,
          isDefaultPurchaseUnit: false,
        },
      ],
    });

    const productRepo = {
      findDetailBySku: vi.fn().mockResolvedValue(existing),
      hasStockOrPurchaseHistory: vi.fn().mockResolvedValue(false),
      update: vi.fn(),
    } as unknown as ProductRepositoryPort;
    const auditLogsFacade = {
      recordInCurrentTx: vi.fn(),
    } as unknown as AuditLogsFacade;

    const facade = new ProductsFacade(productRepo, auditLogsFacade);

    await expect(
      facade.upsertImportedProductInCurrentTx(makePrincipal(), {
        sku: "SKU-001",
        name: "Test Product",
        baseUnitId: boxUnitId,
        defaultSellingPrice: "1000.00",
      }),
    ).rejects.toMatchObject({
      code: "CONVERSION_BASE_UNIT_FORBIDDEN",
    });
    await expect(
      facade.upsertImportedProductInCurrentTx(makePrincipal(), {
        sku: "SKU-001",
        name: "Test Product",
        baseUnitId: boxUnitId,
        defaultSellingPrice: "1000.00",
      }),
    ).rejects.toBeInstanceOf(ValidationDomainError);
    expect(productRepo.update).not.toHaveBeenCalled();
  });

  it("rejects baseUnitId change with ConflictDomainError when stock, sales, or purchase history exists", async () => {
    const newUnitId = "01930000-0000-7000-8000-000000000099";
    const existing = makeExistingProduct();

    const productRepo = {
      findDetailBySku: vi.fn().mockResolvedValue(existing),
      hasStockOrPurchaseHistory: vi.fn().mockResolvedValue(true),
      update: vi.fn(),
    } as unknown as ProductRepositoryPort;
    const auditLogsFacade = {
      recordInCurrentTx: vi.fn(),
    } as unknown as AuditLogsFacade;

    const facade = new ProductsFacade(productRepo, auditLogsFacade);

    await expect(
      facade.upsertImportedProductInCurrentTx(makePrincipal(), {
        sku: "SKU-001",
        name: "Test Product",
        baseUnitId: newUnitId,
        defaultSellingPrice: "1000.00",
      }),
    ).rejects.toMatchObject({
      code: "PRODUCT_BASE_UNIT_LOCKED",
    });
    await expect(
      facade.upsertImportedProductInCurrentTx(makePrincipal(), {
        sku: "SKU-001",
        name: "Test Product",
        baseUnitId: newUnitId,
        defaultSellingPrice: "1000.00",
      }),
    ).rejects.toBeInstanceOf(ConflictDomainError);
    expect(productRepo.hasStockOrPurchaseHistory).toHaveBeenCalledWith(existing.id);
    expect(productRepo.update).not.toHaveBeenCalled();
  });

  it("allows updating an existing product when baseUnitId is unchanged or no history/conversions exist", async () => {
    const newUnitId = "01930000-0000-7000-8000-000000000099";
    const existing = makeExistingProduct();
    const updatedSameUnit = makeExistingProduct({ defaultSellingPrice: "1200.00" });
    const updatedNewUnit = makeExistingProduct({ baseUnitId: newUnitId });

    const productRepo = {
      findDetailBySku: vi.fn().mockResolvedValue(existing),
      hasStockOrPurchaseHistory: vi.fn().mockResolvedValue(false),
      update: vi
        .fn()
        .mockResolvedValueOnce(updatedSameUnit)
        .mockResolvedValueOnce(updatedNewUnit),
    } as unknown as ProductRepositoryPort;
    const auditLogsFacade = {
      recordInCurrentTx: vi.fn().mockResolvedValue(undefined),
    } as unknown as AuditLogsFacade;

    const facade = new ProductsFacade(productRepo, auditLogsFacade);

    const resSame = await facade.upsertImportedProductInCurrentTx(makePrincipal(), {
      sku: "SKU-001",
      name: "Test Product",
      baseUnitId: existing.baseUnitId,
      defaultSellingPrice: "1200.00",
    });
    expect(resSame.action).toBe("UPDATED");
    expect(productRepo.hasStockOrPurchaseHistory).not.toHaveBeenCalled();

    const resChanged = await facade.upsertImportedProductInCurrentTx(makePrincipal(), {
      sku: "SKU-001",
      name: "Test Product",
      baseUnitId: newUnitId,
      defaultSellingPrice: "1200.00",
    });
    expect(resChanged.action).toBe("UPDATED");
    expect(resChanged.product.baseUnitId).toBe(newUnitId);
    expect(productRepo.hasStockOrPurchaseHistory).toHaveBeenCalledTimes(1);
  });
});
