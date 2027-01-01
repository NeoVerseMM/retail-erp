import type { ProductLookupItem } from "./pos-barcode-picker-modal";
import type { PosCustomerItem } from "./pos-customer-picker";

export interface PersistedPosCartRow {
  readonly key: string;
  readonly productId: string;
  readonly unitId: string;
  readonly quantity: string;
  readonly actualUnitPrice: string;
  readonly discountType?: "" | "FIXED" | "PERCENTAGE";
  readonly discountValue?: string;
}

export interface ActivePosDraftSnapshot {
  readonly cartLines: readonly PersistedPosCartRow[];
  readonly customerId: string;
  readonly pickedCustomer: PosCustomerItem | null;
  readonly discountType: "" | "FIXED" | "PERCENTAGE";
  readonly discountValue: string;
  readonly discountReason: string;
  readonly saleNotes: string;
  readonly extraProductsById?: Readonly<Record<string, ProductLookupItem>>;
  readonly updatedAt: string;
}

export interface HeldPosCartRecord {
  readonly id: string;
  readonly label: string;
  readonly customerNameSnapshot: string;
  readonly itemCount: number;
  readonly previewSkus: readonly string[];
  readonly heldAt: string;
  readonly draft: ActivePosDraftSnapshot;
}

export interface PosCartStoreSnapshot {
  readonly activeDraft: ActivePosDraftSnapshot | null;
  readonly heldCarts: readonly HeldPosCartRecord[];
}

export const MAX_HELD_POS_CARTS = 20;
const POS_CART_STORAGE_PREFIX = "retail-erp:pos-cart-state:v1";
const POS_CART_STORE_CHANGED_EVENT = "retail-erp:pos-cart-store-changed";

export const EMPTY_POS_CART_STORE: PosCartStoreSnapshot = Object.freeze({
  activeDraft: null,
  heldCarts: Object.freeze([]),
});

const snapshotCache = new Map<
  string,
  { readonly raw: string | null; readonly snapshot: PosCartStoreSnapshot }
>();

export function buildPosCartStorageKey(
  tenantId: string | null | undefined,
  branchId: string | null | undefined,
  userId: string | null | undefined,
): string | null {
  const t = (tenantId ?? "").trim();
  const b = (branchId ?? "").trim();
  const u = (userId ?? "").trim();
  if (!t || !b || !u) {
    return null;
  }
  return `${POS_CART_STORAGE_PREFIX}:${t}:${b}:${u}`;
}

export function computeMaxPosLineIndex(lines: readonly PersistedPosCartRow[]): number {
  let max = 0;
  for (const row of lines) {
    const match = /(\d+)$/.exec(row.key);
    if (match?.[1]) {
      const parsed = Number.parseInt(match[1], 10);
      if (Number.isFinite(parsed) && parsed > max) {
        max = parsed;
      }
    }
  }
  return max;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function sanitizePickedCustomer(candidate: unknown): PosCustomerItem | null {
  if (!isRecord(candidate)) {
    return null;
  }
  if (
    typeof candidate["id"] !== "string" ||
    !candidate["id"].trim() ||
    typeof candidate["tenantId"] !== "string" ||
    typeof candidate["code"] !== "string" ||
    typeof candidate["name"] !== "string"
  ) {
    return null;
  }
  return {
    id: candidate["id"].trim(),
    tenantId: candidate["tenantId"],
    code: candidate["code"],
    name: candidate["name"],
    nameSecondary:
      typeof candidate["nameSecondary"] === "string" ? candidate["nameSecondary"] : null,
    phone: typeof candidate["phone"] === "string" ? candidate["phone"] : null,
    email: typeof candidate["email"] === "string" ? candidate["email"] : null,
    address: typeof candidate["address"] === "string" ? candidate["address"] : null,
    creditLimit: typeof candidate["creditLimit"] === "string" ? candidate["creditLimit"] : null,
    creditDays: typeof candidate["creditDays"] === "number" ? candidate["creditDays"] : 0,
    isWalkIn: Boolean(candidate["isWalkIn"]),
    isActive: candidate["isActive"] !== false,
    archivedAt: typeof candidate["archivedAt"] === "string" ? candidate["archivedAt"] : null,
    outstandingArBalance:
      typeof candidate["outstandingArBalance"] === "string"
        ? candidate["outstandingArBalance"]
        : "0",
    availableCreditBalance:
      typeof candidate["availableCreditBalance"] === "string"
        ? candidate["availableCreditBalance"]
        : "0",
    createdAt:
      typeof candidate["createdAt"] === "string"
        ? candidate["createdAt"]
        : new Date(0).toISOString(),
    updatedAt:
      typeof candidate["updatedAt"] === "string"
        ? candidate["updatedAt"]
        : new Date(0).toISOString(),
  };
}

function sanitizeCartRows(candidate: unknown): PersistedPosCartRow[] {
  if (!Array.isArray(candidate)) {
    return [];
  }
  const rows: PersistedPosCartRow[] = [];
  for (let i = 0; i < candidate.length; i += 1) {
    const item = candidate[i];
    if (!isRecord(item)) {
      continue;
    }
    const productId = typeof item["productId"] === "string" ? item["productId"].trim() : "";
    if (!productId) {
      continue;
    }
    const key =
      typeof item["key"] === "string" && item["key"].trim()
        ? item["key"].trim()
        : `pos-line-restored-${i + 1}`;
    const unitId = typeof item["unitId"] === "string" ? item["unitId"].trim() : "";
    const quantity =
      typeof item["quantity"] === "string" && item["quantity"].trim()
        ? item["quantity"].trim()
        : "1";
    const actualUnitPrice =
      typeof item["actualUnitPrice"] === "string" ? item["actualUnitPrice"].trim() : "";
    const rawLineDiscType = item["discountType"];
    const discountType: "" | "FIXED" | "PERCENTAGE" =
      rawLineDiscType === "FIXED" || rawLineDiscType === "PERCENTAGE" ? rawLineDiscType : "";
    const discountValue =
      typeof item["discountValue"] === "string" ? item["discountValue"].trim() : "";
    rows.push({
      key,
      productId,
      unitId,
      quantity,
      actualUnitPrice,
      ...(discountType ? { discountType } : {}),
      ...(discountValue ? { discountValue } : {}),
    });
  }
  return rows;
}

function sanitizeExtraProducts(
  candidate: unknown,
  allowedProductIds: ReadonlySet<string>,
): Readonly<Record<string, ProductLookupItem>> | undefined {
  if (!isRecord(candidate) || allowedProductIds.size === 0) {
    return undefined;
  }
  const result: Record<string, ProductLookupItem> = {};
  let count = 0;
  for (const [id, rawProd] of Object.entries(candidate)) {
    if (!allowedProductIds.has(id) || !isRecord(rawProd)) {
      continue;
    }
    if (
      typeof rawProd["id"] === "string" &&
      typeof rawProd["sku"] === "string" &&
      typeof rawProd["name"] === "string" &&
      typeof rawProd["baseUnitId"] === "string" &&
      typeof rawProd["baseUnitCode"] === "string" &&
      typeof rawProd["sellingPrice"] === "string"
    ) {
      result[id] = rawProd as unknown as ProductLookupItem;
      count += 1;
    }
  }
  return count > 0 ? result : undefined;
}

function sanitizeDraft(candidate: unknown): ActivePosDraftSnapshot | null {
  if (!isRecord(candidate)) {
    return null;
  }
  const cartLines = sanitizeCartRows(candidate["cartLines"]);
  const customerId = typeof candidate["customerId"] === "string" ? candidate["customerId"] : "";
  const pickedCustomer = sanitizePickedCustomer(candidate["pickedCustomer"]);
  const rawDiscountType = candidate["discountType"];
  const discountType: "" | "FIXED" | "PERCENTAGE" =
    rawDiscountType === "FIXED" || rawDiscountType === "PERCENTAGE" ? rawDiscountType : "";
  const discountValue =
    typeof candidate["discountValue"] === "string" ? candidate["discountValue"] : "";
  const discountReason =
    typeof candidate["discountReason"] === "string" ? candidate["discountReason"] : "";
  const saleNotes = typeof candidate["saleNotes"] === "string" ? candidate["saleNotes"] : "";
  const updatedAt =
    typeof candidate["updatedAt"] === "string" && candidate["updatedAt"]
      ? candidate["updatedAt"]
      : new Date(0).toISOString();

  const hasMeaningfulState =
    cartLines.length > 0 ||
    Boolean(discountType) ||
    Boolean(discountValue.trim()) ||
    Boolean(saleNotes.trim()) ||
    Boolean(pickedCustomer && !pickedCustomer.isWalkIn);

  if (!hasMeaningfulState) {
    return null;
  }

  const productIds = new Set(cartLines.map((row) => row.productId));
  const extraProductsById = sanitizeExtraProducts(candidate["extraProductsById"], productIds);

  return {
    cartLines,
    customerId,
    pickedCustomer,
    discountType,
    discountValue,
    discountReason,
    saleNotes,
    ...(extraProductsById ? { extraProductsById } : {}),
    updatedAt,
  };
}

function sanitizeHeldCartRecord(candidate: unknown): HeldPosCartRecord | null {
  if (!isRecord(candidate)) {
    return null;
  }
  const id = typeof candidate["id"] === "string" ? candidate["id"].trim() : "";
  const label = typeof candidate["label"] === "string" ? candidate["label"].trim() : "";
  const draft = sanitizeDraft(candidate["draft"]);
  if (!id || !label || !draft || draft.cartLines.length === 0) {
    return null;
  }
  const customerNameSnapshot =
    typeof candidate["customerNameSnapshot"] === "string" &&
    candidate["customerNameSnapshot"].trim()
      ? candidate["customerNameSnapshot"].trim()
      : "Walk-in Customer";
  const previewSkus = Array.isArray(candidate["previewSkus"])
    ? candidate["previewSkus"]
        .filter((sku): sku is string => typeof sku === "string" && sku.trim().length > 0)
        .slice(0, 5)
    : [];
  const heldAt =
    typeof candidate["heldAt"] === "string" && candidate["heldAt"]
      ? candidate["heldAt"]
      : draft.updatedAt;

  return {
    id,
    label,
    customerNameSnapshot,
    itemCount: draft.cartLines.length,
    previewSkus,
    heldAt,
    draft,
  };
}

function parseSnapshot(raw: string | null): PosCartStoreSnapshot {
  if (!raw) {
    return EMPTY_POS_CART_STORE;
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) {
      return EMPTY_POS_CART_STORE;
    }
    const activeDraft = sanitizeDraft(parsed["activeDraft"]);
    const heldCarts = Array.isArray(parsed["heldCarts"])
      ? parsed["heldCarts"]
          .map((item) => sanitizeHeldCartRecord(item))
          .filter((item): item is HeldPosCartRecord => item !== null)
          .slice(0, MAX_HELD_POS_CARTS)
      : [];
    if (!activeDraft && heldCarts.length === 0) {
      return EMPTY_POS_CART_STORE;
    }
    return {
      activeDraft,
      heldCarts,
    };
  } catch {
    return EMPTY_POS_CART_STORE;
  }
}

export function readPosCartStore(storageKey: string | null): PosCartStoreSnapshot {
  if (!storageKey || typeof window === "undefined" || typeof window.localStorage === "undefined") {
    return EMPTY_POS_CART_STORE;
  }
  try {
    const raw = window.localStorage.getItem(storageKey);
    const cached = snapshotCache.get(storageKey);
    if (cached && cached.raw === raw) {
      return cached.snapshot;
    }
    const snapshot = parseSnapshot(raw);
    snapshotCache.set(storageKey, { raw, snapshot });
    return snapshot;
  } catch {
    return EMPTY_POS_CART_STORE;
  }
}

export function getPosCartStoreServerSnapshot(): PosCartStoreSnapshot {
  return EMPTY_POS_CART_STORE;
}

function writePosCartStore(
  storageKey: string,
  nextSnapshot: PosCartStoreSnapshot,
  emitEvent: boolean,
): void {
  if (typeof window === "undefined" || typeof window.localStorage === "undefined") {
    return;
  }
  const normalized: PosCartStoreSnapshot = {
    activeDraft: nextSnapshot.activeDraft ? sanitizeDraft(nextSnapshot.activeDraft) : null,
    heldCarts: nextSnapshot.heldCarts.slice(0, MAX_HELD_POS_CARTS),
  };
  try {
    if (!normalized.activeDraft && normalized.heldCarts.length === 0) {
      const prevRaw = window.localStorage.getItem(storageKey);
      if (prevRaw !== null) {
        window.localStorage.removeItem(storageKey);
        snapshotCache.set(storageKey, { raw: null, snapshot: EMPTY_POS_CART_STORE });
        if (emitEvent) {
          window.dispatchEvent(new CustomEvent(POS_CART_STORE_CHANGED_EVENT));
        }
      } else {
        snapshotCache.set(storageKey, { raw: null, snapshot: EMPTY_POS_CART_STORE });
      }
      return;
    }

    const serialized = JSON.stringify(normalized);
    const prevRaw = window.localStorage.getItem(storageKey);
    if (prevRaw === serialized) {
      return;
    }
    window.localStorage.setItem(storageKey, serialized);
    snapshotCache.set(storageKey, { raw: serialized, snapshot: normalized });
    if (emitEvent) {
      window.dispatchEvent(new CustomEvent(POS_CART_STORE_CHANGED_EVENT));
    }
  } catch {
    // Ignore browser storage quota errors without breaking live checkout.
  }
}

export function saveActivePosDraft(
  storageKey: string | null,
  draft: ActivePosDraftSnapshot | null,
): void {
  if (!storageKey) {
    return;
  }
  const current = readPosCartStore(storageKey);
  writePosCartStore(
    storageKey,
    {
      activeDraft: draft,
      heldCarts: current.heldCarts,
    },
    false,
  );
}

export function nextHeldPosCartLabel(existing: readonly HeldPosCartRecord[]): string {
  const usedNumbers = new Set<number>();
  for (const item of existing) {
    const match = /^HOLD-(\d+)$/i.exec(item.label);
    if (match?.[1]) {
      usedNumbers.add(Number.parseInt(match[1], 10));
    }
  }
  let candidate = 1;
  while (usedNumbers.has(candidate)) {
    candidate += 1;
  }
  return `HOLD-${String(candidate).padStart(2, "0")}`;
}

export function holdPosCartDraft(
  storageKey: string | null,
  params: {
    readonly id: string;
    readonly customerNameSnapshot: string;
    readonly previewSkus: readonly string[];
    readonly heldAt: string;
    readonly draft: ActivePosDraftSnapshot;
  },
): HeldPosCartRecord | null {
  if (!storageKey) {
    return null;
  }
  const sanitizedDraft = sanitizeDraft(params.draft);
  if (!sanitizedDraft || sanitizedDraft.cartLines.length === 0) {
    return null;
  }
  const current = readPosCartStore(storageKey);
  const label = nextHeldPosCartLabel(current.heldCarts);
  const record: HeldPosCartRecord = {
    id: params.id,
    label,
    customerNameSnapshot: params.customerNameSnapshot.trim() || "Walk-in Customer",
    itemCount: sanitizedDraft.cartLines.length,
    previewSkus: params.previewSkus.slice(0, 5),
    heldAt: params.heldAt,
    draft: sanitizedDraft,
  };
  writePosCartStore(
    storageKey,
    {
      activeDraft: null,
      heldCarts: [record, ...current.heldCarts].slice(0, MAX_HELD_POS_CARTS),
    },
    true,
  );
  return record;
}

export function resumeHeldPosCart(
  storageKey: string | null,
  heldId: string,
  autoParkCurrent?: {
    readonly id: string;
    readonly customerNameSnapshot: string;
    readonly previewSkus: readonly string[];
    readonly heldAt: string;
    readonly draft: ActivePosDraftSnapshot;
  } | null,
): {
  readonly resumed: HeldPosCartRecord | null;
  readonly autoParked: HeldPosCartRecord | null;
} {
  if (!storageKey) {
    return { resumed: null, autoParked: null };
  }
  const current = readPosCartStore(storageKey);
  const target = current.heldCarts.find((item) => item.id === heldId) ?? null;
  if (!target) {
    return { resumed: null, autoParked: null };
  }

  let remaining = current.heldCarts.filter((item) => item.id !== heldId);
  let autoParked: HeldPosCartRecord | null = null;

  if (autoParkCurrent) {
    const sanitizedCurrent = sanitizeDraft(autoParkCurrent.draft);
    if (sanitizedCurrent && sanitizedCurrent.cartLines.length > 0) {
      const parkedLabel = nextHeldPosCartLabel(remaining);
      autoParked = {
        id: autoParkCurrent.id,
        label: parkedLabel,
        customerNameSnapshot: autoParkCurrent.customerNameSnapshot.trim() || "Walk-in Customer",
        itemCount: sanitizedCurrent.cartLines.length,
        previewSkus: autoParkCurrent.previewSkus.slice(0, 5),
        heldAt: autoParkCurrent.heldAt,
        draft: sanitizedCurrent,
      };
      remaining = [autoParked, ...remaining].slice(0, MAX_HELD_POS_CARTS);
    }
  }

  writePosCartStore(
    storageKey,
    {
      activeDraft: target.draft,
      heldCarts: remaining,
    },
    true,
  );
  return { resumed: target, autoParked };
}

export function discardHeldPosCart(storageKey: string | null, heldId: string): void {
  if (!storageKey) {
    return;
  }
  const current = readPosCartStore(storageKey);
  const nextHeld = current.heldCarts.filter((item) => item.id !== heldId);
  if (nextHeld.length === current.heldCarts.length) {
    return;
  }
  writePosCartStore(
    storageKey,
    {
      activeDraft: current.activeDraft,
      heldCarts: nextHeld,
    },
    true,
  );
}

export function subscribePosCartStore(listener: () => void): () => void {
  if (typeof window === "undefined") {
    return () => undefined;
  }
  const handleStorage = (event: StorageEvent) => {
    if (event.key === null || event.key.startsWith(POS_CART_STORAGE_PREFIX)) {
      listener();
    }
  };
  const handleLocalChange = () => {
    listener();
  };
  window.addEventListener("storage", handleStorage);
  window.addEventListener(POS_CART_STORE_CHANGED_EVENT, handleLocalChange);
  return () => {
    window.removeEventListener("storage", handleStorage);
    window.removeEventListener(POS_CART_STORE_CHANGED_EVENT, handleLocalChange);
  };
}
