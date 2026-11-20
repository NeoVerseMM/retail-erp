import { createHash } from "node:crypto";
import {
  type DecimalInput,
  addMoney,
  allocateProportionally,
  calculatePercentageDiscount,
  compareDecimal,
  roundMoney,
  roundQuantity,
  subtractMoney,
  sumMoney,
  toDecimal,
} from "@retail-erp/shared-utils";
import { ValidationDomainError } from "../../../common/domain/domain-error.js";

export type DiscountTypeValue = "FIXED" | "PERCENTAGE";

type ExactDecimal = ReturnType<typeof toDecimal>;

function parseFiniteDecimal(raw: DecimalInput, fieldName: string): ExactDecimal {
  try {
    const dec = toDecimal(raw);
    if (!dec.isFinite()) {
      throw new Error("non-finite");
    }
    return dec;
  } catch {
    throw new ValidationDomainError(
      `${fieldName} must be a valid decimal number.`,
      "INVALID_DECIMAL_VALUE",
    );
  }
}

function parsePositiveQuantityForUnit(
  raw: DecimalInput,
  allowsDecimal: boolean,
  fieldName: string,
): ExactDecimal {
  const dec = parseFiniteDecimal(raw, fieldName);
  const rounded = toDecimal(roundQuantity(dec, 4));
  if (!dec.equals(rounded)) {
    throw new ValidationDomainError(
      `${fieldName} cannot have more than 4 fractional digits.`,
      "INVALID_QUANTITY_PRECISION",
    );
  }
  if (rounded.lte(0)) {
    throw new ValidationDomainError(
      `${fieldName} must be greater than zero.`,
      "POSITIVE_QUANTITY_REQUIRED",
    );
  }
  if (!allowsDecimal && !rounded.isInteger()) {
    throw new ValidationDomainError(
      "This measurement unit does not allow fractional quantities.",
      "DECIMAL_QUANTITY_NOT_ALLOWED",
    );
  }
  return rounded;
}

export interface CartCalculationLineInput {
  readonly productId: string;
  readonly unitId: string;
  readonly descriptionSnapshot: string;
  readonly unitAllowsDecimal: boolean;
  readonly conversionFactor: string;
  readonly quantity: string;
  readonly catalogUnitPrice: string;
  readonly actualUnitPrice?: string;
  readonly productTaxRate: string;
  readonly isTaxExempt: boolean;
}

export interface InvoiceDiscountInput {
  readonly discountType: DiscountTypeValue;
  readonly discountValue: string;
  readonly reason?: string | null;
}

export interface ComputedCartLine {
  readonly productId: string;
  readonly unitId: string;
  readonly descriptionSnapshot: string;
  readonly quantity: string;
  readonly conversionFactor: string;
  readonly baseQuantity: string;
  readonly catalogUnitPrice: string;
  readonly actualUnitPrice: string;
  readonly lineSubtotal: string;
  readonly discountAmount: string;
  readonly taxRate: string;
  readonly taxAmount: string;
  readonly lineTotal: string;
}

export interface ComputedCartResult {
  readonly lines: readonly ComputedCartLine[];
  readonly catalogSubtotal: string;
  readonly subtotal: string;
  readonly linePriceReductionTotal: string;
  readonly invoiceDiscountType: DiscountTypeValue | null;
  readonly invoiceDiscountValue: string | null;
  readonly discountTotal: string;
  readonly taxTotal: string;
  readonly grandTotal: string;
  readonly effectiveDiscountAmount: string;
  readonly effectiveDiscountPercent: string;
  readonly callerMaxDiscountPercent: string;
  readonly requiresDiscountOverride: boolean;
  readonly cartPayloadHash: string;
}

export function calculateCartTotals(input: {
  readonly branchId: string;
  readonly customerId: string;
  readonly saleId?: string | null;
  readonly items: readonly CartCalculationLineInput[];
  readonly tenantDefaultTaxRate: string;
  readonly invoiceDiscount?: InvoiceDiscountInput | null;
  readonly callerMaxDiscountPercent: string;
}): ComputedCartResult {
  if (input.items.length === 0) {
    throw new ValidationDomainError(
      "A sale or invoice must contain at least one line item.",
      "EMPTY_CART_ITEMS",
    );
  }

  const parsedLines = input.items.map((item, idx) => {
    const qty = parsePositiveQuantityForUnit(
      item.quantity,
      item.unitAllowsDecimal,
      `items[${idx}].quantity`,
    );

    const factor = toDecimal(
      roundQuantity(parseFiniteDecimal(item.conversionFactor, `items[${idx}].conversionFactor`), 4),
    );
    if (factor.lte(0)) {
      throw new ValidationDomainError(
        `items[${idx}].conversionFactor must be strictly positive.`,
        "INVALID_CONVERSION_FACTOR",
      );
    }

    const baseQuantity = toDecimal(roundQuantity(qty.times(factor), 4));
    if (baseQuantity.lte(0)) {
      throw new ValidationDomainError(
        `items[${idx}] converted base quantity must be positive.`,
        "POSITIVE_QUANTITY_REQUIRED",
      );
    }

    const catalogUnitPrice = toDecimal(
      roundMoney(parseFiniteDecimal(item.catalogUnitPrice, `items[${idx}].catalogUnitPrice`), 4),
    );
    if (catalogUnitPrice.isNegative()) {
      throw new ValidationDomainError(
        `items[${idx}].catalogUnitPrice cannot be negative.`,
        "INVALID_UNIT_PRICE",
      );
    }

    const rawActual =
      item.actualUnitPrice !== undefined
        ? parseFiniteDecimal(item.actualUnitPrice, `items[${idx}].actualUnitPrice`)
        : catalogUnitPrice;
    const actualUnitPrice = toDecimal(roundMoney(rawActual, 4));
    if (actualUnitPrice.isNegative() || !rawActual.equals(actualUnitPrice)) {
      throw new ValidationDomainError(
        `items[${idx}].actualUnitPrice must be a non-negative decimal with up to 4 fractional digits.`,
        "INVALID_UNIT_PRICE",
      );
    }

    const lineSubtotal = roundMoney(qty.times(actualUnitPrice), 4);
    const catalogLineSubtotal = roundMoney(qty.times(catalogUnitPrice), 4);
    const unitReduction = catalogUnitPrice.minus(actualUnitPrice);
    const lineDownwardReduction = unitReduction.gt(0)
      ? roundMoney(unitReduction.times(qty), 4)
      : "0.0000";

    const taxRateDecimal = item.isTaxExempt
      ? toDecimal("0.00")
      : toDecimal(item.productTaxRate).gt(0)
        ? toDecimal(roundMoney(item.productTaxRate, 2))
        : toDecimal(roundMoney(input.tenantDefaultTaxRate, 2));

    if (taxRateDecimal.isNegative() || taxRateDecimal.gt(100)) {
      throw new ValidationDomainError(
        `items[${idx}].taxRate must be between 0 and 100.`,
        "INVALID_TAX_RATE",
      );
    }

    return {
      productId: item.productId,
      unitId: item.unitId,
      descriptionSnapshot: item.descriptionSnapshot,
      quantity: qty.toFixed(4),
      conversionFactor: factor.toFixed(4),
      baseQuantity: baseQuantity.toFixed(4),
      catalogUnitPrice: catalogUnitPrice.toFixed(4),
      actualUnitPrice: actualUnitPrice.toFixed(4),
      lineSubtotal,
      catalogLineSubtotal,
      lineDownwardReduction,
      taxRate: taxRateDecimal.toFixed(2),
    };
  });

  const subtotal = sumMoney(
    parsedLines.map((line) => line.lineSubtotal),
    4,
  );
  const catalogSubtotal = sumMoney(
    parsedLines.map((line) => line.catalogLineSubtotal),
    4,
  );
  const linePriceReductionTotal = sumMoney(
    parsedLines.map((line) => line.lineDownwardReduction),
    4,
  );

  let invoiceDiscountType: DiscountTypeValue | null = null;
  let invoiceDiscountValue: string | null = null;
  let discountTotal = "0.0000";

  if (input.invoiceDiscount) {
    invoiceDiscountType = input.invoiceDiscount.discountType;
    const rawVal = parseFiniteDecimal(
      input.invoiceDiscount.discountValue,
      "invoiceDiscount.discountValue",
    );

    if (invoiceDiscountType === "FIXED") {
      const normalizedFixed = toDecimal(roundMoney(rawVal, 4));
      if (normalizedFixed.isNegative() || !rawVal.equals(normalizedFixed)) {
        throw new ValidationDomainError(
          "Fixed discount must be a non-negative decimal with up to 4 fractional digits.",
          "INVALID_DISCOUNT_VALUE",
        );
      }
      if (normalizedFixed.gt(toDecimal(subtotal))) {
        throw new ValidationDomainError(
          "Fixed invoice discount cannot exceed subtotal.",
          "DISCOUNT_EXCEEDS_SUBTOTAL",
        );
      }
      invoiceDiscountValue = normalizedFixed.toFixed(4);
      discountTotal = normalizedFixed.toFixed(4);
    } else {
      const normalizedPct = toDecimal(roundMoney(rawVal, 2));
      if (normalizedPct.isNegative() || normalizedPct.gt(100) || !rawVal.equals(normalizedPct)) {
        throw new ValidationDomainError(
          "Percentage discount must be between 0 and 100 with up to 2 decimals.",
          "INVALID_DISCOUNT_VALUE",
        );
      }
      invoiceDiscountValue = normalizedPct.toFixed(2);
      discountTotal = calculatePercentageDiscount(subtotal, normalizedPct, 4);
    }
  }

  const lineDiscountAllocations =
    compareDecimal(discountTotal, "0") > 0 && compareDecimal(subtotal, "0") > 0
      ? allocateProportionally(
          discountTotal,
          parsedLines.map((line) => line.lineSubtotal),
          4,
        )
      : parsedLines.map(() => "0.0000");

  const lines: ComputedCartLine[] = parsedLines.map((line, idx) => {
    const discountAmount = lineDiscountAllocations[idx] ?? "0.0000";
    const taxableBase = subtractMoney(line.lineSubtotal, discountAmount, 4);
    const taxAmount = roundMoney(toDecimal(taxableBase).times(toDecimal(line.taxRate)).div(100), 4);
    const lineTotal = addMoney(taxableBase, taxAmount, 4);

    return {
      productId: line.productId,
      unitId: line.unitId,
      descriptionSnapshot: line.descriptionSnapshot,
      quantity: line.quantity,
      conversionFactor: line.conversionFactor,
      baseQuantity: line.baseQuantity,
      catalogUnitPrice: line.catalogUnitPrice,
      actualUnitPrice: line.actualUnitPrice,
      lineSubtotal: line.lineSubtotal,
      discountAmount,
      taxRate: line.taxRate,
      taxAmount,
      lineTotal,
    };
  });

  const taxTotal = sumMoney(
    lines.map((line) => line.taxAmount),
    4,
  );
  const grandTotal = subtractMoney(addMoney(subtotal, taxTotal, 4), discountTotal, 4);

  // OBD-07 anti-markup-masking cumulative effective discount check
  const effectiveDiscountAmount = addMoney(linePriceReductionTotal, discountTotal, 4);
  let rawDiscountPct = toDecimal("0");
  let effectiveDiscountPercent = "0.00";
  if (compareDecimal(effectiveDiscountAmount, "0") > 0) {
    if (compareDecimal(catalogSubtotal, "0") <= 0) {
      rawDiscountPct = toDecimal("100");
      effectiveDiscountPercent = "100.00";
    } else {
      rawDiscountPct = toDecimal(effectiveDiscountAmount)
        .div(toDecimal(catalogSubtotal))
        .times(100);
      const computedPct = roundMoney(rawDiscountPct, 2);
      effectiveDiscountPercent = compareDecimal(computedPct, "100.00") > 0 ? "100.00" : computedPct;
    }
  }

  const normalizedCallerCap = roundMoney(
    parseFiniteDecimal(input.callerMaxDiscountPercent, "callerMaxDiscountPercent"),
    2,
  );
  // Compare unrounded cumulative ratio strictly against caller's role ceiling so sub-basis-point excess cannot slip through.
  const requiresDiscountOverride = rawDiscountPct.gt(toDecimal(normalizedCallerCap));

  const canonicalBindingPayload = {
    branchId: input.branchId,
    customerId: input.customerId,
    saleId: input.saleId ?? null,
    items: lines.map((line) => ({
      productId: line.productId,
      unitId: line.unitId,
      quantity: line.quantity,
      actualUnitPrice: line.actualUnitPrice,
    })),
    invoiceDiscount:
      invoiceDiscountType !== null && invoiceDiscountValue !== null
        ? { discountType: invoiceDiscountType, discountValue: invoiceDiscountValue }
        : null,
  };

  const cartPayloadHash = createHash("sha256")
    .update(JSON.stringify(canonicalBindingPayload), "utf8")
    .digest("hex");

  return {
    lines,
    catalogSubtotal,
    subtotal,
    linePriceReductionTotal,
    invoiceDiscountType,
    invoiceDiscountValue,
    discountTotal,
    taxTotal,
    grandTotal,
    effectiveDiscountAmount,
    effectiveDiscountPercent,
    callerMaxDiscountPercent: normalizedCallerCap,
    requiresDiscountOverride,
    cartPayloadHash,
  };
}
