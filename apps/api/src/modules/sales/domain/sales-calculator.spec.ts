import { describe, expect, it } from "vitest";
import { ValidationDomainError } from "../../../common/domain/domain-error.js";
import { calculateCartTotals } from "./sales-calculator.js";

const BRANCH_ID = "01930000-0000-7000-8000-000000000001";
const CUSTOMER_ID = "01930000-0000-7000-8000-000000000002";
const PROD_A = "01930000-0000-7000-8000-000000000011";
const PROD_B = "01930000-0000-7000-8000-000000000012";
const UNIT_MTR = "01930000-0000-7000-8000-000000000021";
const UNIT_PCS = "01930000-0000-7000-8000-000000000022";

describe("sales-calculator domain rules", () => {
  it("computes unit conversion base quantities, proportional discount, and post-discount tax", () => {
    const result = calculateCartTotals({
      branchId: BRANCH_ID,
      customerId: CUSTOMER_ID,
      items: [
        {
          productId: PROD_A,
          unitId: UNIT_MTR,
          descriptionSnapshot: "Copper Wire 2.5mm",
          unitAllowsDecimal: true,
          conversionFactor: "1.0",
          quantity: "2.5",
          catalogUnitPrice: "1000.00",
          productTaxRate: "5.00",
          isTaxExempt: false,
        },
        {
          productId: PROD_B,
          unitId: UNIT_PCS,
          descriptionSnapshot: "LED Bulb 12W",
          unitAllowsDecimal: false,
          conversionFactor: "1.0",
          quantity: "1",
          catalogUnitPrice: "2500.00",
          productTaxRate: "0.00",
          isTaxExempt: true,
        },
      ],
      tenantDefaultTaxRate: "5.00",
      invoiceDiscount: { discountType: "PERCENTAGE", discountValue: "10" },
      callerMaxDiscountPercent: "15.00",
    });

    expect(result.subtotal).toBe("5000.00");
    expect(result.discountTotal).toBe("500.00");
    // Line 0 taxable = 2500 - 250 = 2250 * 5% = 112.50; Line 1 tax exempt = 0
    expect(result.taxTotal).toBe("112.50");
    expect(result.grandTotal).toBe("4612.50");
    expect(result.effectiveDiscountPercent).toBe("10.00");
    expect(result.requiresDiscountOverride).toBe(false);
  });

  it("rejects fractional quantities on non-decimal units like Piece (OBD-03) and excess decimal places", () => {
    expect(() =>
      calculateCartTotals({
        branchId: BRANCH_ID,
        customerId: CUSTOMER_ID,
        items: [
          {
            productId: PROD_B,
            unitId: UNIT_PCS,
            descriptionSnapshot: "LED Bulb",
            unitAllowsDecimal: false,
            conversionFactor: "1.0",
            quantity: "1.5",
            catalogUnitPrice: "4500.00",
            productTaxRate: "0.00",
            isTaxExempt: false,
          },
        ],
        tenantDefaultTaxRate: "0.00",
        callerMaxDiscountPercent: "5.00",
      }),
    ).toThrow(ValidationDomainError);

    expect(() =>
      calculateCartTotals({
        branchId: BRANCH_ID,
        customerId: CUSTOMER_ID,
        items: [
          {
            productId: PROD_A,
            unitId: UNIT_MTR,
            descriptionSnapshot: "Wire",
            unitAllowsDecimal: true,
            conversionFactor: "1.0",
            quantity: "1.12345",
            catalogUnitPrice: "1000.00",
            productTaxRate: "0.00",
            isTaxExempt: false,
          },
        ],
        tenantDefaultTaxRate: "0.00",
        callerMaxDiscountPercent: "5.00",
      }),
    ).toThrow(ValidationDomainError);

    expect(() =>
      calculateCartTotals({
        branchId: BRANCH_ID,
        customerId: CUSTOMER_ID,
        items: [
          {
            productId: PROD_A,
            unitId: UNIT_MTR,
            descriptionSnapshot: "Wire",
            unitAllowsDecimal: true,
            conversionFactor: "0.9144123",
            quantity: "1.25",
            catalogUnitPrice: "1000.00",
            productTaxRate: "0.00",
            isTaxExempt: false,
          },
        ],
        tenantDefaultTaxRate: "0.00",
        callerMaxDiscountPercent: "5.00",
      }),
    ).toThrow(ValidationDomainError);

    expect(() =>
      calculateCartTotals({
        branchId: BRANCH_ID,
        customerId: CUSTOMER_ID,
        items: [
          {
            productId: PROD_A,
            unitId: UNIT_MTR,
            descriptionSnapshot: "Wire",
            unitAllowsDecimal: true,
            conversionFactor: "1.0",
            quantity: "1.0",
            catalogUnitPrice: "1000.00",
            actualUnitPrice: "950.123",
            productTaxRate: "0.00",
            isTaxExempt: false,
          },
        ],
        tenantDefaultTaxRate: "0.00",
        callerMaxDiscountPercent: "5.00",
      }),
    ).toThrow(ValidationDomainError);
  });

  it("enforces anti-markup-masking cumulative effective discount across price reductions + invoice discount (OBD-07)", () => {
    const result = calculateCartTotals({
      branchId: BRANCH_ID,
      customerId: CUSTOMER_ID,
      items: [
        {
          productId: PROD_A,
          unitId: UNIT_MTR,
          descriptionSnapshot: "Wire",
          unitAllowsDecimal: true,
          conversionFactor: "1.0",
          quantity: "10",
          catalogUnitPrice: "1000.00",
          actualUnitPrice: "920.00", // 800 downward reduction (8%)
          productTaxRate: "0.00",
          isTaxExempt: false,
        },
        {
          productId: PROD_B,
          unitId: UNIT_PCS,
          descriptionSnapshot: "Bulb",
          unitAllowsDecimal: false,
          conversionFactor: "1.0",
          quantity: "1",
          catalogUnitPrice: "10000.00",
          actualUnitPrice: "15000.00", // +5000 markup must NOT offset Wire reduction
          productTaxRate: "0.00",
          isTaxExempt: false,
        },
      ],
      tenantDefaultTaxRate: "0.00",
      invoiceDiscount: { discountType: "FIXED", discountValue: "400.00" }, // +400 -> 1200/20000 = 6.00%
      callerMaxDiscountPercent: "5.00",
    });

    expect(result.catalogSubtotal).toBe("20000.00");
    expect(result.linePriceReductionTotal).toBe("800.00");
    expect(result.effectiveDiscountAmount).toBe("1200.00");
    expect(result.effectiveDiscountPercent).toBe("6.00");
    expect(result.requiresDiscountOverride).toBe(true);
  });

  it("changes cartPayloadHash whenever cart quantity, price, customer, or discount changes", () => {
    const base = calculateCartTotals({
      branchId: BRANCH_ID,
      customerId: CUSTOMER_ID,
      items: [
        {
          productId: PROD_A,
          unitId: UNIT_MTR,
          descriptionSnapshot: "Wire",
          unitAllowsDecimal: true,
          conversionFactor: "1.0000",
          quantity: "10",
          catalogUnitPrice: "1000.0000",
          actualUnitPrice: "800.0000",
          productTaxRate: "0.00",
          isTaxExempt: false,
        },
      ],
      tenantDefaultTaxRate: "0.00",
      callerMaxDiscountPercent: "5.00",
    });

    const equivalentFormat = calculateCartTotals({
      branchId: BRANCH_ID,
      customerId: CUSTOMER_ID,
      items: [
        {
          productId: PROD_A,
          unitId: UNIT_MTR,
          descriptionSnapshot: "Wire renamed",
          unitAllowsDecimal: true,
          conversionFactor: "1.0000",
          quantity: "10.0000",
          catalogUnitPrice: "1000",
          actualUnitPrice: "800.00",
          productTaxRate: "0.00",
          isTaxExempt: false,
        },
      ],
      tenantDefaultTaxRate: "0.00",
      callerMaxDiscountPercent: "5.00",
    });
    expect(equivalentFormat.cartPayloadHash).toBe(base.cartPayloadHash);

    const tampered = calculateCartTotals({
      branchId: BRANCH_ID,
      customerId: CUSTOMER_ID,
      items: [
        {
          productId: PROD_A,
          unitId: UNIT_MTR,
          descriptionSnapshot: "Wire",
          unitAllowsDecimal: true,
          conversionFactor: "1.0000",
          quantity: "10",
          catalogUnitPrice: "1000.0000",
          actualUnitPrice: "799.0000",
          productTaxRate: "0.00",
          isTaxExempt: false,
        },
      ],
      tenantDefaultTaxRate: "0.00",
      callerMaxDiscountPercent: "5.00",
    });
    expect(tampered.cartPayloadHash).not.toBe(base.cartPayloadHash);
  });

  it("enforces exact unrounded percentage comparison against caller role ceiling (INFO-02)", () => {
    // 5.004% discount rounds to 5.00% visually, yet strictly exceeds 5.00% cashier ceiling
    const result = calculateCartTotals({
      branchId: BRANCH_ID,
      customerId: CUSTOMER_ID,
      items: [
        {
          productId: PROD_B,
          unitId: UNIT_PCS,
          descriptionSnapshot: "Item",
          unitAllowsDecimal: false,
          conversionFactor: "1.0000",
          quantity: "1",
          catalogUnitPrice: "100000.0000",
          productTaxRate: "0.00",
          isTaxExempt: false,
        },
      ],
      tenantDefaultTaxRate: "0.00",
      invoiceDiscount: { discountType: "FIXED", discountValue: "5004.0000" },
      callerMaxDiscountPercent: "5.00",
    });

    expect(result.effectiveDiscountPercent).toBe("5.00");
    expect(result.requiresDiscountOverride).toBe(true);
  });

  it("preserves exact Yard-to-Meter base quantities (0.9144) and applies MMK whole-kyat currency rounding cleanly", () => {
    const res = calculateCartTotals({
      branchId: BRANCH_ID,
      customerId: CUSTOMER_ID,
      items: [
        {
          productId: PROD_A,
          unitId: UNIT_MTR,
          descriptionSnapshot: "Wire 2.5mm (Yard)",
          unitAllowsDecimal: true,
          conversionFactor: "0.914400",
          quantity: "3.25",
          catalogUnitPrice: "1350.00",
          productTaxRate: "0.00",
          isTaxExempt: true,
        },
        {
          productId: PROD_A,
          unitId: UNIT_MTR,
          descriptionSnapshot: "Wire 2.5mm (Short Cut)",
          unitAllowsDecimal: true,
          conversionFactor: "0.914400",
          quantity: "0.1255",
          catalogUnitPrice: "1000.00",
          productTaxRate: "0.00",
          isTaxExempt: true,
        },
      ],
      tenantDefaultTaxRate: "0.00",
      callerMaxDiscountPercent: "5.00",
      currencyScale: 0,
    });

    expect(res.lines[0]?.quantity).toBe("3.2500");
    expect(res.lines[0]?.conversionFactor).toBe("0.914400");
    expect(res.lines[0]?.baseQuantity).toBe("2.9718");
    // 3.25 * 1350 = 4387.5 -> 4388.00 whole kyat
    expect(res.lines[0]?.lineSubtotal).toBe("4388.00");
    expect(res.lines[1]?.baseQuantity).toBe("0.1147572");
    // 0.1255 * 1000 = 125.5 -> 126.00 whole kyat
    expect(res.lines[1]?.lineSubtotal).toBe("126.00");
    expect(res.grandTotal).toBe("4514.00");
  });
});
