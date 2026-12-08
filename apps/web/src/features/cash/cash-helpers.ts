import type { components } from "@retail-erp/api-client";
import type { ApiErrorEnvelope } from "@retail-erp/shared-utils";
import {
  addMoney,
  compareDecimal,
  roundMoney,
  subtractMoney,
  sumMoney,
  toDecimal,
} from "@retail-erp/shared-utils";

type ActiveDrawerSessionSummaryDto = components["schemas"]["ActiveDrawerSessionSummaryDto"];
type CashierSessionDto = components["schemas"]["CashierSessionDto"];
type CashMovementDto = components["schemas"]["CashMovementDto"];
type CurrentCashierSessionResponseDto = components["schemas"]["CurrentCashierSessionResponseDto"];
type OpeningFloatSuggestionDto = components["schemas"]["OpeningFloatSuggestionDto"];
type PendingHandoverDto = components["schemas"]["PendingHandoverDto"];
type SessionPaymentMethodSummaryDto = components["schemas"]["SessionPaymentMethodSummaryDto"];

export type CounterDrawerOccupancyState =
  | "OWN_SESSION_OPEN"
  | "OCCUPIED_NO_FREE_DRAWER"
  | "PARTIALLY_OCCUPIED_HAS_FREE_DRAWER"
  | "PENDING_HANDOVER"
  | "NO_DRAWER_CONFIGURED"
  | "ALL_CLOSED";

export interface CounterDrawerOccupancy {
  readonly state: CounterDrawerOccupancyState;
  readonly ownSession: CashierSessionDto | null;
  readonly primaryOtherSession: ActiveDrawerSessionSummaryDto | null;
  readonly otherOpenSessions: readonly ActiveDrawerSessionSummaryDto[];
  readonly openDrawerSessions: readonly ActiveDrawerSessionSummaryDto[];
  readonly activeDrawerCount: number;
  readonly freeDrawerCount: number;
  readonly pendingHandover: PendingHandoverDto | null;
  readonly canOpenNewSession: boolean;
}

export interface SimpleCashParseResult {
  readonly valid: boolean;
  readonly normalized: string | null;
  readonly error: string | null;
}

export interface ClosingVariancePreview {
  readonly expectedCash: string;
  readonly actualCash: string;
  readonly variance: string;
  readonly isBalanced: boolean;
  readonly isShort: boolean;
  readonly isOver: boolean;
}

export interface CashMovementBreakdown {
  readonly cashSales: string;
  readonly customerCollections: string;
  readonly otherCashIn: string;
  readonly cashRefunds: string;
  readonly cashExpenses: string;
  readonly supplierPayments: string;
  readonly cashDrops: string;
  readonly cashPaymentReversals: string;
  readonly totalIn: string;
  readonly totalOut: string;
}

const POS_PIN_PATTERN = /^\d{6,8}$/;

export function validatePosPinInput(pin: string): boolean {
  return POS_PIN_PATTERN.test(pin);
}

export function sanitizeIntegerCashTyping(raw: string): string {
  const integerPart = raw.split(".")[0] ?? "";
  const digitsOnly = integerPart.replace(/[^\d]/g, "");
  return digitsOnly.replace(/^0+(\d)/, "$1");
}

export function formatSuggestedIntegerFloat(raw: string): string {
  try {
    const dec = toDecimal(raw);
    if (!dec.isFinite() || dec.isNegative()) {
      return "0";
    }
    return dec.toDecimalPlaces(0).toFixed(0);
  } catch {
    return "0";
  }
}

export function parseIntegerCashInput(
  raw: string,
  currencyScale: number,
  fieldLabel = "Cash amount",
): SimpleCashParseResult {
  const trimmed = raw.trim().replace(/[\s,]/g, "");
  if (!trimmed) {
    return { valid: false, normalized: null, error: `${fieldLabel} is required.` };
  }
  if (!/^\d+$/.test(trimmed)) {
    return {
      valid: false,
      normalized: null,
      error: `${fieldLabel} must be a whole integer amount (e.g. 50000).`,
    };
  }
  let dec;
  try {
    dec = toDecimal(trimmed);
  } catch {
    return { valid: false, normalized: null, error: `${fieldLabel} must be a valid integer.` };
  }
  if (!dec.isFinite() || dec.isNegative()) {
    return { valid: false, normalized: null, error: `${fieldLabel} must be non-negative.` };
  }
  return { valid: true, normalized: roundMoney(dec, currencyScale), error: null };
}

export function parseSimpleCashInput(
  raw: string,
  currencyScale: number,
  fieldLabel = "Cash amount",
): SimpleCashParseResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: false, normalized: null, error: `${fieldLabel} is required.` };
  }
  let dec;
  try {
    dec = toDecimal(trimmed);
  } catch {
    return { valid: false, normalized: null, error: `${fieldLabel} must be a valid number.` };
  }
  const rounded = roundMoney(dec, currencyScale);
  if (!dec.isFinite() || dec.isNegative() || !dec.equals(toDecimal(rounded))) {
    return {
      valid: false,
      normalized: null,
      error: `${fieldLabel} must be non-negative with at most ${currencyScale} decimal places.`,
    };
  }
  return { valid: true, normalized: rounded, error: null };
}

export function computeSimpleCashVariance(
  actualRaw: string,
  expectedCash: string,
  currencyScale: number,
): string | null {
  const parsed = parseSimpleCashInput(actualRaw, currencyScale);
  if (!parsed.valid || parsed.normalized === null) {
    return null;
  }
  return subtractMoney(parsed.normalized, roundMoney(expectedCash, currencyScale), currencyScale);
}

export function needsFloatOverrideReason(
  openingFloatRaw: string,
  suggestion: OpeningFloatSuggestionDto | null | undefined,
  hasPendingHandover: boolean,
  currencyScale: number,
): boolean {
  if (
    hasPendingHandover ||
    !suggestion ||
    suggestion.source !== "PREVIOUS_DESIGNATED_FLOAT" ||
    suggestion.requiresOverrideApproval === false
  ) {
    return false;
  }
  const parsed = parseSimpleCashInput(openingFloatRaw.replace(/[\s,]/g, ""), currencyScale);
  if (!parsed.valid || parsed.normalized === null) {
    return false;
  }
  return (
    compareDecimal(
      parsed.normalized,
      roundMoney(suggestion.suggestedOpeningFloat, currencyScale),
    ) !== 0
  );
}

export function needsHandoverNote(
  openingFloatRaw: string,
  expectedHandover: string | null | undefined,
  currencyScale: number,
): boolean {
  if (!expectedHandover) {
    return false;
  }
  const parsed = parseSimpleCashInput(openingFloatRaw, currencyScale);
  if (!parsed.valid || parsed.normalized === null) {
    return false;
  }
  return compareDecimal(parsed.normalized, roundMoney(expectedHandover, currencyScale)) !== 0;
}

export function computeClosingVariancePreview(
  actualCash: string,
  expectedCash: string,
  currencyScale: number,
): ClosingVariancePreview {
  const normalizedExpected = roundMoney(expectedCash, currencyScale);
  const normalizedActual = roundMoney(actualCash, currencyScale);
  const variance = subtractMoney(normalizedActual, normalizedExpected, currencyScale);
  const cmp = compareDecimal(variance, "0");

  return {
    expectedCash: normalizedExpected,
    actualCash: normalizedActual,
    variance,
    isBalanced: cmp === 0,
    isShort: cmp < 0,
    isOver: cmp > 0,
  };
}

export function buildCashMovementBreakdown(
  movements: readonly Pick<CashMovementDto, "movementType" | "direction" | "amount">[],
  currencyScale: number,
): CashMovementBreakdown {
  const buckets = new Map<string, string[]>();
  const inAmounts: string[] = [];
  const outAmounts: string[] = [];

  for (const mov of movements) {
    const list = buckets.get(mov.movementType) ?? [];
    list.push(mov.amount);
    buckets.set(mov.movementType, list);
    if (mov.direction === "IN") {
      inAmounts.push(mov.amount);
    } else {
      outAmounts.push(mov.amount);
    }
  }

  const sumType = (type: string): string => {
    const items = buckets.get(type);
    return items && items.length > 0
      ? sumMoney(items, currencyScale)
      : roundMoney("0", currencyScale);
  };

  return {
    cashSales: sumType("CASH_SALE"),
    customerCollections: sumType("CUSTOMER_COLLECTION"),
    otherCashIn: sumType("OTHER_CASH_IN"),
    cashRefunds: sumType("CASH_REFUND"),
    cashExpenses: sumType("CASH_EXPENSE"),
    supplierPayments: sumType("SUPPLIER_PAYMENT"),
    cashDrops: sumType("CASH_DROP"),
    cashPaymentReversals: sumType("CASH_PAYMENT_REVERSAL"),
    totalIn:
      inAmounts.length > 0 ? sumMoney(inAmounts, currencyScale) : roundMoney("0", currencyScale),
    totalOut:
      outAmounts.length > 0 ? sumMoney(outAmounts, currencyScale) : roundMoney("0", currencyScale),
  };
}

export function sumNonCashPaymentsTotal(
  paymentsByMethod: readonly SessionPaymentMethodSummaryDto[],
  currencyScale: number,
): string {
  const nonCash = paymentsByMethod.filter((row) => row.paymentMethod !== "CASH");
  if (nonCash.length === 0) {
    return roundMoney("0", currencyScale);
  }
  return sumMoney(
    nonCash.map((row) => row.totalAmount),
    currencyScale,
  );
}

export function extractPendingHandoverFromConflictError(
  error: unknown,
): { readonly sessionId: string; readonly sessionNumber: string } | null {
  if (typeof error !== "object" || error === null) {
    return null;
  }
  const envelope = error as Partial<ApiErrorEnvelope>;
  if (envelope.code !== "HANDOVER_PENDING" || !Array.isArray(envelope.details)) {
    return null;
  }
  const first = envelope.details[0];
  if (!first || typeof first.message !== "string" || typeof first.code !== "string") {
    return null;
  }
  return {
    sessionId: first.message,
    sessionNumber: first.code,
  };
}

export function isApiErrorCode(error: unknown, code: string): boolean {
  if (typeof error !== "object" || error === null) {
    return false;
  }
  const envelope = error as Partial<ApiErrorEnvelope>;
  return envelope.code === code;
}

const SHA256_K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
] as const;

export function sha256HexSync(input: string): string {
  const utf8 = new TextEncoder().encode(input);
  const bitLen = utf8.length * 8;
  const paddedLen = Math.ceil((utf8.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(utf8);
  padded[utf8.length] = 0x80;

  const view = new DataView(padded.buffer);
  const highBits = Math.floor(bitLen / 0x1_0000_0000);
  const lowBits = bitLen >>> 0;
  view.setUint32(paddedLen - 8, highBits, false);
  view.setUint32(paddedLen - 4, lowBits, false);

  const hash = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);
  const w = new Uint32Array(64);
  const rotr = (n: number, x: number): number => (x >>> n) | (x << (32 - n));

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotr(7, w[i - 15]!) ^ rotr(18, w[i - 15]!) ^ (w[i - 15]! >>> 3);
      const s1 = rotr(17, w[i - 2]!) ^ rotr(19, w[i - 2]!) ^ (w[i - 2]! >>> 10);
      w[i] = (w[i - 16]! + s0 + w[i - 7]! + s1) >>> 0;
    }

    let a = hash[0]!;
    let b = hash[1]!;
    let c = hash[2]!;
    let d = hash[3]!;
    let e = hash[4]!;
    let f = hash[5]!;
    let g = hash[6]!;
    let h = hash[7]!;

    for (let i = 0; i < 64; i += 1) {
      const S1 = rotr(6, e) ^ rotr(11, e) ^ rotr(25, e);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i]! + w[i]!) >>> 0;
      const S0 = rotr(2, a) ^ rotr(13, a) ^ rotr(22, a);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    hash[0] = (hash[0]! + a) >>> 0;
    hash[1] = (hash[1]! + b) >>> 0;
    hash[2] = (hash[2]! + c) >>> 0;
    hash[3] = (hash[3]! + d) >>> 0;
    hash[4] = (hash[4]! + e) >>> 0;
    hash[5] = (hash[5]! + f) >>> 0;
    hash[6] = (hash[6]! + g) >>> 0;
    hash[7] = (hash[7]! + h) >>> 0;
  }

  return Array.from(hash, (word) => word.toString(16).padStart(8, "0")).join("");
}

export async function sha256HexUtf8(input: string): Promise<string> {
  if (typeof globalThis.crypto !== "undefined" && globalThis.crypto.subtle) {
    try {
      const bytes = new TextEncoder().encode(input);
      const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
      return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
    } catch {
      return sha256HexSync(input);
    }
  }
  return sha256HexSync(input);
}

/**
 * Mirrors backend `computeSalesReturnItemsHash` byte-for-byte for manager PIN approval binding.
 */
export async function computeSalesReturnItemsHashBrowser(
  items: ReadonlyArray<{ readonly invoiceItemId: string; readonly quantity: string }>,
): Promise<string> {
  const canonical = [...items]
    .map((item) => ({
      invoiceItemId: item.invoiceItemId,
      quantity: toDecimal(item.quantity).toFixed(4),
    }))
    .sort((a, b) => a.invoiceItemId.localeCompare(b.invoiceItemId));
  return sha256HexUtf8(JSON.stringify(canonical));
}

export function getCurrentBusinessDateInTimezone(timeZone: string, now: Date = new Date()): string {
  const safeTz = timeZone.trim() || "Asia/Yangon";
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: safeTz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(now);
  } catch {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Yangon",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(now);
  }
}

export function sumNetCashMovements(
  breakdown: CashMovementBreakdown,
  currencyScale: number,
): string {
  const net = subtractMoney(breakdown.totalIn, breakdown.totalOut, currencyScale);
  return compareDecimal(net, "0") > 0 ? `+${net}` : net;
}

export function formatHandoverDiffLabel(
  openingFloat: string,
  previousClosingCash: string,
  currencyScale: number,
): string {
  return addMoney(
    subtractMoney(openingFloat, previousClosingCash, currencyScale),
    "0",
    currencyScale,
  );
}

export function resolveCounterDrawerOccupancy(
  currentData: CurrentCashierSessionResponseDto | null | undefined,
  fixedDrawerId?: string | null,
): CounterDrawerOccupancy {
  if (!currentData) {
    return {
      state: "ALL_CLOSED",
      ownSession: null,
      primaryOtherSession: null,
      otherOpenSessions: [],
      openDrawerSessions: [],
      activeDrawerCount: 0,
      freeDrawerCount: 0,
      pendingHandover: null,
      canOpenNewSession: true,
    };
  }

  const openDrawerSessions = currentData.openDrawerSessions ?? [];
  const otherOpenSessions = openDrawerSessions.filter((item) => !item.isCurrentUser);
  const activeDrawerCount = currentData.activeDrawerCount ?? 0;
  const occupiedIds = new Set(openDrawerSessions.map((item) => item.cashDrawerId));
  const freeDrawerCount = Math.max(0, activeDrawerCount - occupiedIds.size);

  if (currentData.session) {
    return {
      state: "OWN_SESSION_OPEN",
      ownSession: currentData.session,
      primaryOtherSession: null,
      otherOpenSessions,
      openDrawerSessions,
      activeDrawerCount,
      freeDrawerCount,
      pendingHandover: null,
      canOpenNewSession: false,
    };
  }

  if (fixedDrawerId) {
    const boundOther =
      otherOpenSessions.find((item) => item.cashDrawerId === fixedDrawerId) ??
      (currentData.activeDrawerSession && !currentData.activeDrawerSession.isCurrentUser
        ? currentData.activeDrawerSession
        : null);
    if (boundOther) {
      return {
        state: "OCCUPIED_NO_FREE_DRAWER",
        ownSession: null,
        primaryOtherSession: boundOther,
        otherOpenSessions,
        openDrawerSessions,
        activeDrawerCount,
        freeDrawerCount: 0,
        pendingHandover: null,
        canOpenNewSession: false,
      };
    }
  } else if (otherOpenSessions.length > 0) {
    const primaryOther =
      (currentData.activeDrawerSession && !currentData.activeDrawerSession.isCurrentUser
        ? currentData.activeDrawerSession
        : null) ??
      otherOpenSessions[0] ??
      null;

    if (freeDrawerCount === 0) {
      return {
        state: "OCCUPIED_NO_FREE_DRAWER",
        ownSession: null,
        primaryOtherSession: primaryOther,
        otherOpenSessions,
        openDrawerSessions,
        activeDrawerCount,
        freeDrawerCount: 0,
        pendingHandover: null,
        canOpenNewSession: false,
      };
    }

    return {
      state: "PARTIALLY_OCCUPIED_HAS_FREE_DRAWER",
      ownSession: null,
      primaryOtherSession: primaryOther,
      otherOpenSessions,
      openDrawerSessions,
      activeDrawerCount,
      freeDrawerCount,
      pendingHandover: currentData.pendingHandover ?? null,
      canOpenNewSession: true,
    };
  }

  if (currentData.pendingHandover) {
    return {
      state: "PENDING_HANDOVER",
      ownSession: null,
      primaryOtherSession: null,
      otherOpenSessions,
      openDrawerSessions,
      activeDrawerCount,
      freeDrawerCount,
      pendingHandover: currentData.pendingHandover,
      canOpenNewSession: true,
    };
  }

  if (activeDrawerCount === 0) {
    return {
      state: "NO_DRAWER_CONFIGURED",
      ownSession: null,
      primaryOtherSession: null,
      otherOpenSessions,
      openDrawerSessions,
      activeDrawerCount: 0,
      freeDrawerCount: 0,
      pendingHandover: null,
      canOpenNewSession: true,
    };
  }

  return {
    state: "ALL_CLOSED",
    ownSession: null,
    primaryOtherSession: null,
    otherOpenSessions,
    openDrawerSessions,
    activeDrawerCount,
    freeDrawerCount,
    pendingHandover: null,
    canOpenNewSession: true,
  };
}
