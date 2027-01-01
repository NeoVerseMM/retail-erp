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

  it("supports FIXED (line-total) and PERCENTAGE item-level discounts with cascading bill-level discount and post-discount tax", () => {
    const res = calculateCartTotals({
      branchId: BRANCH_ID,
      customerId: CUSTOMER_ID,
      items: [
        {
          productId: PROD_A,
          unitId: UNIT_PCS,
          descriptionSnapshot: "Item A (3 pcs @ 10,000, -2,000 fixed line discount)",
          unitAllowsDecimal: false,
          conversionFactor: "1.0",
          quantity: "3",
          catalogUnitPrice: "10000.00",
          discountType: "FIXED",
          discountValue: "2000",
          productTaxRate: "5.00",
          isTaxExempt: false,
        },
        {
          productId: PROD_B,
          unitId: UNIT_PCS,
          descriptionSnapshot: "Item B (2 pcs @ 10,000, -10% line discount)",
          unitAllowsDecimal: false,
          conversionFactor: "1.0",
          quantity: "2",
          catalogUnitPrice: "10000.00",
          discountType: "PERCENTAGE",
          discountValue: "10",
          productTaxRate: "0.00",
          isTaxExempt: true,
        },
      ],
      tenantDefaultTaxRate: "5.00",
      // Gross subtotal = 30,000 + 20,000 = 50,000
      // Line discounts = 2,000 + 2,000 = 4,000 -> net after line discounts = 46,000
      // Cascading 10% bill discount on 46,000 = 4,600 (allocated 2,800 to line A, 1,800 to line B)
      invoiceDiscount: { discountType: "PERCENTAGE", discountValue: "10" },
      callerMaxDiscountPercent: "25.00",
      currencyScale: 2,
    });

    expect(res.subtotal).toBe("50000.00");
    expect(res.lineDiscountTotal).toBe("4000.00");
    expect(res.invoiceDiscountAmount).toBe("4600.00");
    expect(res.discountTotal).toBe("8600.00");
    expect(res.lines[0]).toMatchObject({
      lineSubtotal: "30000.00",
      discountType: "FIXED",
      discountValue: "2000.00",
      itemDiscountAmount: "2000.00",
      allocatedInvoiceDiscountAmount: "2800.00",
      discountAmount: "4800.00",
      // Taxable base = 30,000 - 4,800 = 25,200; 5% tax = 1,260.00; lineTotal = 26,460.00
      taxAmount: "1260.00",
      lineTotal: "26460.00",
    });
    expect(res.lines[1]).toMatchObject({
      lineSubtotal: "20000.00",
      discountType: "PERCENTAGE",
      discountValue: "10.00",
      itemDiscountAmount: "2000.00",
      allocatedInvoiceDiscountAmount: "1800.00",
      discountAmount: "3800.00",
      taxAmount: "0.00",
      lineTotal: "16200.00",
    });
    expect(res.taxTotal).toBe("1260.00");
    expect(res.grandTotal).toBe("42660.00");
    // Cumulative effective discount = 8,600 / 50,000 = 17.20%
    expect(res.effectiveDiscountAmount).toBe("8600.00");
    expect(res.effectiveDiscountPercent).toBe("17.20");
    expect(res.requiresDiscountOverride).toBe(false);
  });

  it("allocates zero bill discount to a 100%-discounted line and normalizes zero line discounts to null", () => {
    const res = calculateCartTotals({
      branchId: BRANCH_ID,
      customerId: CUSTOMER_ID,
      items: [
        {
          productId: PROD_A,
          unitId: UNIT_PCS,
          descriptionSnapshot: "Free promo item",
          unitAllowsDecimal: false,
          conversionFactor: "1.0",
          quantity: "1",
          catalogUnitPrice: "5000.00",
          discountType: "PERCENTAGE",
          discountValue: "100",
          productTaxRate: "0.00",
          isTaxExempt: true,
        },
        {
          productId: PROD_B,
          unitId: UNIT_PCS,
          descriptionSnapshot: "Paid item with zero discount input",
          unitAllowsDecimal: false,
          conversionFactor: "1.0",
          quantity: "1",
          catalogUnitPrice: "10000.00",
          discountType: "FIXED",
          discountValue: "0",
          productTaxRate: "0.00",
          isTaxExempt: true,
        },
      ],
      tenantDefaultTaxRate: "0.00",
      invoiceDiscount: { discountType: "FIXED", discountValue: "1000.00" },
      callerMaxDiscountPercent: "100.00",
      currencyScale: 0,
    });

    expect(res.lines[0]?.itemDiscountAmount).toBe("5000.00");
    expect(res.lines[0]?.allocatedInvoiceDiscountAmount).toBe("0.00");
    expect(res.lines[0]?.lineTotal).toBe("0.00");
    expect(res.lines[1]?.discountType).toBeNull();
    expect(res.lines[1]?.discountValue).toBeNull();
    expect(res.lines[1]?.itemDiscountAmount).toBe("0.00");
    expect(res.lines[1]?.allocatedInvoiceDiscountAmount).toBe("1000.00");
    expect(res.lines[1]?.lineTotal).toBe("9000.00");
    expect(res.grandTotal).toBe("9000.00");
  });

  it("enforces role maxDiscountPercent across item discounts and changes cartPayloadHash on item discount tamper", () => {
    const base = calculateCartTotals({
      branchId: BRANCH_ID,
      customerId: CUSTOMER_ID,
      items: [
        {
          productId: PROD_A,
          unitId: UNIT_PCS,
          descriptionSnapshot: "Item",
          unitAllowsDecimal: false,
          conversionFactor: "1.0",
          quantity: "1",
          catalogUnitPrice: "10000.00",
          discountType: "PERCENTAGE",
          discountValue: "6.00",
          productTaxRate: "0.00",
          isTaxExempt: true,
        },
      ],
      tenantDefaultTaxRate: "0.00",
      callerMaxDiscountPercent: "5.00",
    });

    expect(base.effectiveDiscountPercent).toBe("6.00");
    expect(base.requiresDiscountOverride).toBe(true);

    const tampered = calculateCartTotals({
      branchId: BRANCH_ID,
      customerId: CUSTOMER_ID,
      items: [
        {
          productId: PROD_A,
          unitId: UNIT_PCS,
          descriptionSnapshot: "Item",
          unitAllowsDecimal: false,
          conversionFactor: "1.0",
          quantity: "1",
          catalogUnitPrice: "10000.00",
          discountType: "FIXED",
          discountValue: "600.00",
          productTaxRate: "0.00",
          isTaxExempt: true,
        },
      ],
      tenantDefaultTaxRate: "0.00",
      callerMaxDiscountPercent: "5.00",
    });
    expect(tampered.cartPayloadHash).not.toBe(base.cartPayloadHash);
  });

  it("rejects invalid line item discounts (unpaired type/value, fixed > line subtotal, percentage > 100, bill fixed > net after line discounts)", () => {
    const baseItem = {
      productId: PROD_A,
      unitId: UNIT_PCS,
      descriptionSnapshot: "Item",
      unitAllowsDecimal: false,
      conversionFactor: "1.0",
      quantity: "1",
      catalogUnitPrice: "10000.00",
      productTaxRate: "0.00",
      isTaxExempt: true,
    };

    expect(() =>
      calculateCartTotals({
        branchId: BRANCH_ID,
        customerId: CUSTOMER_ID,
        items: [{ ...baseItem, discountType: "FIXED" }],
        tenantDefaultTaxRate: "0.00",
        callerMaxDiscountPercent: "100.00",
      }),
    ).toThrow(ValidationDomainError);

    expect(() =>
      calculateCartTotals({
        branchId: BRANCH_ID,
        customerId: CUSTOMER_ID,
        items: [{ ...baseItem, discountValue: "500.00" }],
        tenantDefaultTaxRate: "0.00",
        callerMaxDiscountPercent: "100.00",
      }),
    ).toThrow(ValidationDomainError);

    expect(() =>
      calculateCartTotals({
        branchId: BRANCH_ID,
        customerId: CUSTOMER_ID,
        items: [{ ...baseItem, discountType: "FIXED", discountValue: "10001.00" }],
        tenantDefaultTaxRate: "0.00",
        callerMaxDiscountPercent: "100.00",
      }),
    ).toThrow(ValidationDomainError);

    expect(() =>
      calculateCartTotals({
        branchId: BRANCH_ID,
        customerId: CUSTOMER_ID,
        items: [{ ...baseItem, discountType: "PERCENTAGE", discountValue: "100.01" }],
        tenantDefaultTaxRate: "0.00",
        callerMaxDiscountPercent: "100.00",
      }),
    ).toThrow(ValidationDomainError);

    // Line discount 8,000 leaves net 2,000 -> bill fixed discount 2,500 must be rejected
    expect(() =>
      calculateCartTotals({
        branchId: BRANCH_ID,
        customerId: CUSTOMER_ID,
        items: [{ ...baseItem, discountType: "FIXED", discountValue: "8000.00" }],
        tenantDefaultTaxRate: "0.00",
        invoiceDiscount: { discountType: "FIXED", discountValue: "2500.00" },
        callerMaxDiscountPercent: "100.00",
      }),
    ).toThrow(ValidationDomainError);
  });
});
