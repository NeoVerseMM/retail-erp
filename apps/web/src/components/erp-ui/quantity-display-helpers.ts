import {
  compareDecimal,
  hasPrecisionBeyondDisplayScale,
  trimTrailingDecimalZeros,
} from "@retail-erp/shared-utils";
import { DEFAULT_QUANTITY_DISPLAY_SCALE, formatQuantityDisplay } from "@/lib/money";

export interface QuantityDisplayModel {
  readonly displayText: string;
  readonly exactText: string;
  readonly hasExtraPrecision: boolean;
}

/**
 * Computes formatted UI display text alongside lossless stored precision metadata
 * so callers can surface an indicator when stored precision exceeds display scale.
 */
export function buildQuantityDisplayModel(
  value: string,
  scale: number = DEFAULT_QUANTITY_DISPLAY_SCALE,
  unitCode?: string,
  showPositiveSign = false,
): QuantityDisplayModel {
  let signPrefix = "";
  let isValid = false;
  try {
    if (showPositiveSign && compareDecimal(value, "0") > 0) {
      signPrefix = "+";
    }
    isValid = true;
  } catch {
    isValid = false;
  }

  const formatted = formatQuantityDisplay(value, scale, unitCode);
  const displayText =
    signPrefix && !formatted.startsWith("+") && !formatted.startsWith("-")
      ? `${signPrefix}${formatted}`
      : formatted;

  if (!isValid) {
    return {
      displayText,
      exactText: unitCode ? `${value} ${unitCode}` : value,
      hasExtraPrecision: false,
    };
  }

  const normalizedScale =
    Number.isInteger(scale) && scale >= 0 && scale <= 4 ? scale : DEFAULT_QUANTITY_DISPLAY_SCALE;
  const cleanExact = trimTrailingDecimalZeros(value);
  const signedExact =
    signPrefix && !cleanExact.startsWith("-") ? `${signPrefix}${cleanExact}` : cleanExact;
  const exactText = unitCode ? `${signedExact} ${unitCode}` : signedExact;

  let hasExtraPrecision = false;
  try {
    hasExtraPrecision = hasPrecisionBeyondDisplayScale(value, normalizedScale);
  } catch {
    hasExtraPrecision = false;
  }

  return {
    displayText,
    exactText,
    hasExtraPrecision,
  };
}
