import { createHash } from "node:crypto";
import {
  CONVERSION_FACTOR_SCALE,
  type DecimalInput,
  MONEY_SCALE,
  QUANTITY_SCALE,
  addMoney,
  allocateProportionally,
  calculatePercentageDiscount,
  compareDecimal,
  convertToExactBaseQuantity,
  formatBaseQuantity,
  normalizeCurrencyScale,
  roundConversionFactor,
  roundMoney,
  roundMoneyForCurrency,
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
  const rounded = toDecimal(roundQuantity(dec, QUANTITY_SCALE));
  if (!dec.equals(rounded)) {
    throw new ValidationDomainError(
      `${fieldName} cannot have more than ${QUANTITY_SCALE} fractional digits.`,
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
  readonly discountType?: DiscountTypeValue | null;
  readonly discountValue?: string | null;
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
  readonly discountType: DiscountTypeValue | null;
  readonly discountValue: string | null;
  readonly itemDiscountAmount: string;
  readonly allocatedInvoiceDiscountAmount: string;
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
  readonly lineDiscountTotal: string;
  readonly invoiceDiscountType: DiscountTypeValue | null;
  readonly invoiceDiscountValue: string | null;
  readonly invoiceDiscountAmount: string;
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
  readonly currencyScale?: number;
}): ComputedCartResult {
  if (input.items.length === 0) {
    throw new ValidationDomainError(
      "A sale or invoice must contain at least one line item.",
      "EMPTY_CART_ITEMS",
    );
  }

  const effectiveCurrencyScale = normalizeCurrencyScale(input.currencyScale);

  const parsedLines = input.items.map((item, idx) => {
    const qty = parsePositiveQuantityForUnit(
      item.quantity,
      item.unitAllowsDecimal,
      `items[${idx}].quantity`,
    );

    const rawFactor = parseFiniteDecimal(item.conversionFactor, `items[${idx}].conversionFactor`);
    const factor = toDecimal(roundConversionFactor(rawFactor, CONVERSION_FACTOR_SCALE));
    if (factor.lte(0) || !rawFactor.equals(factor)) {
      throw new ValidationDomainError(
        `items[${idx}].conversionFactor must be strictly positive with up to ${CONVERSION_FACTOR_SCALE} fractional digits.`,
        "INVALID_CONVERSION_FACTOR",
      );
    }

    const baseQuantity = convertToExactBaseQuantity(qty, factor);
    if (baseQuantity.lte(0)) {
      throw new ValidationDomainError(
        `items[${idx}] converted base quantity must be positive.`,
        "POSITIVE_QUANTITY_REQUIRED",
      );
    }

    const catalogUnitPrice = toDecimal(
      roundMoneyForCurrency(
        parseFiniteDecimal(item.catalogUnitPrice, `items[${idx}].catalogUnitPrice`),
        effectiveCurrencyScale,
      ),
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
    const actualUnitPrice = toDecimal(roundMoney(rawActual, MONEY_SCALE));
    if (actualUnitPrice.isNegative() || !rawActual.equals(actualUnitPrice)) {
      throw new ValidationDomainError(
        `items[${idx}].actualUnitPrice must be a non-negative decimal with up to 2 fractional digits.`,
        "INVALID_UNIT_PRICE",
      );
    }
    const normalizedActualUnitPrice = toDecimal(
      roundMoneyForCurrency(actualUnitPrice, effectiveCurrencyScale),
    );

    const lineSubtotal = roundMoneyForCurrency(
      qty.times(normalizedActualUnitPrice),
      effectiveCurrencyScale,
    );
    const catalogLineSubtotal = roundMoneyForCurrency(
      qty.times(catalogUnitPrice),
      effectiveCurrencyScale,
    );
    const unitReduction = catalogUnitPrice.minus(normalizedActualUnitPrice);
    const lineDownwardReduction = unitReduction.gt(0)
      ? roundMoneyForCurrency(unitReduction.times(qty), effectiveCurrencyScale)
      : "0.00";

    const hasLineDiscountType = item.discountType !== undefined && item.discountType !== null;
    const rawLineDiscountValueStr =
      item.discountValue !== undefined && item.discountValue !== null
        ? String(item.discountValue).trim()
        : "";
    const hasLineDiscountValue = rawLineDiscountValueStr.length > 0;

    if (hasLineDiscountType !== hasLineDiscountValue) {
      throw new ValidationDomainError(
        `items[${idx}] must provide both discountType and discountValue together.`,
        "INVALID_DISCOUNT_VALUE",
      );
    }

    let lineDiscountType: DiscountTypeValue | null = null;
    let lineDiscountValue: string | null = null;
    let itemDiscountAmount = "0.00";

    if (hasLineDiscountType && hasLineDiscountValue) {
      const rawLineVal = parseFiniteDecimal(rawLineDiscountValueStr, `items[${idx}].discountValue`);
      const normalizedLineVal = toDecimal(roundMoney(rawLineVal, 2));
      if (normalizedLineVal.isNegative() || !rawLineVal.equals(normalizedLineVal)) {
        throw new ValidationDomainError(
          `items[${idx}].discountValue must be a non-negative decimal with up to 2 fractional digits.`,
          "INVALID_DISCOUNT_VALUE",
        );
      }

      if (item.discountType === "FIXED") {
        const currencyRoundedFixed = toDecimal(
          roundMoneyForCurrency(normalizedLineVal, effectiveCurrencyScale),
        );
        if (currencyRoundedFixed.gt(toDecimal(lineSubtotal))) {
          throw new ValidationDomainError(
            `items[${idx}] fixed line discount cannot exceed line subtotal.`,
            "LINE_DISCOUNT_EXCEEDS_SUBTOTAL",
          );
        }
        if (currencyRoundedFixed.gt(0)) {
          lineDiscountType = "FIXED";
          lineDiscountValue = currencyRoundedFixed.toFixed(2);
          itemDiscountAmount = currencyRoundedFixed.toFixed(2);
        }
      } else {
        if (normalizedLineVal.gt(100)) {
          throw new ValidationDomainError(
            `items[${idx}] percentage line discount must be between 0 and 100 with up to 2 decimals.`,
            "INVALID_DISCOUNT_VALUE",
          );
        }
        if (normalizedLineVal.gt(0)) {
          lineDiscountType = "PERCENTAGE";
          lineDiscountValue = normalizedLineVal.toFixed(2);
          itemDiscountAmount = roundMoneyForCurrency(
            calculatePercentageDiscount(lineSubtotal, normalizedLineVal, effectiveCurrencyScale),
            effectiveCurrencyScale,
          );
        }
      }
    }

    const lineNetAfterItem = roundMoneyForCurrency(
      subtractMoney(lineSubtotal, itemDiscountAmount, 2),
      effectiveCurrencyScale,
    );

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
      quantity: qty.toFixed(QUANTITY_SCALE),
      conversionFactor: factor.toFixed(CONVERSION_FACTOR_SCALE),
      baseQuantity: formatBaseQuantity(baseQuantity),
      catalogUnitPrice: catalogUnitPrice.toFixed(2),
      actualUnitPrice: normalizedActualUnitPrice.toFixed(2),
      lineSubtotal,
      discountType: lineDiscountType,
      discountValue: lineDiscountValue,
      itemDiscountAmount,
      lineNetAfterItem,
      catalogLineSubtotal,
      lineDownwardReduction,
      taxRate: taxRateDecimal.toFixed(2),
    };
  });

  const subtotal = roundMoneyForCurrency(
    sumMoney(
      parsedLines.map((line) => line.lineSubtotal),
      2,
    ),
    effectiveCurrencyScale,
  );
  const lineDiscountTotal = roundMoneyForCurrency(
    sumMoney(
      parsedLines.map((line) => line.itemDiscountAmount),
      2,
    ),
    effectiveCurrencyScale,
  );
  const netSubtotalAfterLineDiscounts = roundMoneyForCurrency(
    subtractMoney(subtotal, lineDiscountTotal, 2),
    effectiveCurrencyScale,
  );
  const catalogSubtotal = roundMoneyForCurrency(
    sumMoney(
      parsedLines.map((line) => line.catalogLineSubtotal),
      2,
    ),
    effectiveCurrencyScale,
  );
  const linePriceReductionTotal = roundMoneyForCurrency(
    sumMoney(
      parsedLines.map((line) => line.lineDownwardReduction),
      2,
    ),
    effectiveCurrencyScale,
  );

  let invoiceDiscountType: DiscountTypeValue | null = null;
  let invoiceDiscountValue: string | null = null;
  let invoiceDiscountAmount = "0.00";

  if (input.invoiceDiscount) {
    invoiceDiscountType = input.invoiceDiscount.discountType;
    const rawVal = parseFiniteDecimal(
      input.invoiceDiscount.discountValue,
      "invoiceDiscount.discountValue",
    );

    if (invoiceDiscountType === "FIXED") {
      const normalizedFixed = toDecimal(roundMoney(rawVal, 2));
      if (normalizedFixed.isNegative() || !rawVal.equals(normalizedFixed)) {
        throw new ValidationDomainError(
          "Fixed discount must be a non-negative decimal with up to 2 fractional digits.",
          "INVALID_DISCOUNT_VALUE",
        );
      }
      const currencyRoundedFixed = toDecimal(
        roundMoneyForCurrency(normalizedFixed, effectiveCurrencyScale),
      );
      if (currencyRoundedFixed.gt(toDecimal(netSubtotalAfterLineDiscounts))) {
        throw new ValidationDomainError(
          "Fixed invoice discount cannot exceed subtotal after line discounts.",
          "DISCOUNT_EXCEEDS_SUBTOTAL",
        );
      }
      invoiceDiscountValue = currencyRoundedFixed.toFixed(2);
      invoiceDiscountAmount = currencyRoundedFixed.toFixed(2);
    } else {
      const normalizedPct = toDecimal(roundMoney(rawVal, 2));
      if (normalizedPct.isNegative() || normalizedPct.gt(100) || !rawVal.equals(normalizedPct)) {
        throw new ValidationDomainError(
          "Percentage discount must be between 0 and 100 with up to 2 decimals.",
          "INVALID_DISCOUNT_VALUE",
        );
      }
      invoiceDiscountValue = normalizedPct.toFixed(2);
      invoiceDiscountAmount = roundMoneyForCurrency(
        calculatePercentageDiscount(
          netSubtotalAfterLineDiscounts,
          normalizedPct,
          effectiveCurrencyScale,
        ),
        effectiveCurrencyScale,
      );
    }
  }

  const allocatedInvoiceDiscounts =
    compareDecimal(invoiceDiscountAmount, "0") > 0 &&
    compareDecimal(netSubtotalAfterLineDiscounts, "0") > 0
      ? allocateProportionally(
          invoiceDiscountAmount,
          parsedLines.map((line) => line.lineNetAfterItem),
          effectiveCurrencyScale,
        ).map((val) => roundMoneyForCurrency(val, effectiveCurrencyScale))
      : parsedLines.map(() => "0.00");

  const discountTotal = roundMoneyForCurrency(
    addMoney(lineDiscountTotal, invoiceDiscountAmount, 2),
    effectiveCurrencyScale,
  );

  const lines: ComputedCartLine[] = parsedLines.map((line, idx) => {
    const allocatedInvoiceDiscountAmount = allocatedInvoiceDiscounts[idx] ?? "0.00";
    const discountAmount = roundMoneyForCurrency(
      addMoney(line.itemDiscountAmount, allocatedInvoiceDiscountAmount, 2),
      effectiveCurrencyScale,
    );
    const taxableBase = subtractMoney(line.lineSubtotal, discountAmount, 2);
    const taxAmount = roundMoneyForCurrency(
      toDecimal(taxableBase).times(toDecimal(line.taxRate)).div(100),
      effectiveCurrencyScale,
    );
    const lineTotal = roundMoneyForCurrency(
      addMoney(taxableBase, taxAmount, 2),
      effectiveCurrencyScale,
    );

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
      discountType: line.discountType,
      discountValue: line.discountValue,
      itemDiscountAmount: line.itemDiscountAmount,
      allocatedInvoiceDiscountAmount,
      discountAmount,
      taxRate: line.taxRate,
      taxAmount,
      lineTotal,
    };
  });

  const taxTotal = roundMoneyForCurrency(
    sumMoney(
      lines.map((line) => line.taxAmount),
      2,
    ),
    effectiveCurrencyScale,
  );
  const grandTotal = roundMoneyForCurrency(
    subtractMoney(addMoney(subtotal, taxTotal, 2), discountTotal, 2),
    effectiveCurrencyScale,
  );

  // OBD-07 anti-markup-masking cumulative effective discount check
  const effectiveDiscountAmount = addMoney(linePriceReductionTotal, discountTotal, 2);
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
      ...(line.discountType !== null && line.discountValue !== null
        ? { discountType: line.discountType, discountValue: line.discountValue }
        : {}),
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
    lineDiscountTotal,
    invoiceDiscountType,
    invoiceDiscountValue,
    invoiceDiscountAmount,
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
