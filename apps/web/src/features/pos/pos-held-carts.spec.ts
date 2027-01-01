import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  buildPosCartStorageKey,
  computeMaxPosLineIndex,
  discardHeldPosCart,
  EMPTY_POS_CART_STORE,
  holdPosCartDraft,
  readPosCartStore,
  resumeHeldPosCart,
  saveActivePosDraft,
  type ActivePosDraftSnapshot,
} from "./pos-held-carts";

class MemoryStorage implements Storage {
  private readonly map = new Map<string, string>();

  get length(): number {
    return this.map.size;
  }

  clear(): void {
    this.map.clear();
  }

  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }

  key(index: number): string | null {
    return Array.from(this.map.keys())[index] ?? null;
  }

  removeItem(key: string): void {
    this.map.delete(key);
  }

  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
}

function makeSampleDraft(productId = "prod-1", quantity = "2"): ActivePosDraftSnapshot {
  return {
    cartLines: [
      {
        key: "pos-line-3",
        productId,
        unitId: "unit-pcs",
        quantity,
        actualUnitPrice: "4500",
      },
    ],
    customerId: "cust-1",
    pickedCustomer: {
      id: "cust-1",
      tenantId: "tenant-a",
      code: "CUST-00001",
      name: "U Kyaw Hardware",
      nameSecondary: null,
      phone: "09987654321",
      email: null,
      address: null,
      creditLimit: "500000",
      creditDays: 15,
      isWalkIn: false,
      isActive: true,
      archivedAt: null,
      outstandingArBalance: "0",
      availableCreditBalance: "0",
      createdAt: "2026-12-08T15:00:00.000Z",
      updatedAt: "2026-12-08T15:00:00.000Z",
    },
    discountType: "",
    discountValue: "",
    discountReason: "",
    saleNotes: "Hold for wire check",
    updatedAt: "2026-12-08T16:00:00.000Z",
  };
}

describe("pos-held-carts storage & tenant/branch/user isolation", () => {
  const originalWindow = globalThis.window;

  beforeEach(() => {
    const localStorage = new MemoryStorage();
    const target = new EventTarget();
    Object.defineProperty(globalThis, "window", {
      configurable: true,
      writable: true,
      value: {
        localStorage,
        addEventListener: target.addEventListener.bind(target),
        removeEventListener: target.removeEventListener.bind(target),
        dispatchEvent: target.dispatchEvent.bind(target),
      },
    });
  });

  afterEach(() => {
    Object.defineProperty(globalThis, "window", {
      configurable: true,
      writable: true,
      value: originalWindow,
    });
  });

  it("scopes storage keys strictly by tenantId, branchId, and userId", () => {
    expect(buildPosCartStorageKey("", "branch-1", "user-1")).toBeNull();
    expect(buildPosCartStorageKey("tenant-a", "", "user-1")).toBeNull();
    expect(buildPosCartStorageKey("tenant-a", "branch-1", null)).toBeNull();

    const keyA = buildPosCartStorageKey("tenant-a", "branch-1", "user-1");
    const keyB = buildPosCartStorageKey("tenant-b", "branch-1", "user-1");
    const keyOtherUser = buildPosCartStorageKey("tenant-a", "branch-1", "user-2");

    saveActivePosDraft(keyA, makeSampleDraft("prod-a", "3"));

    expect(readPosCartStore(keyA).activeDraft?.cartLines[0]?.productId).toBe("prod-a");
    expect(readPosCartStore(keyB)).toBe(EMPTY_POS_CART_STORE);
    expect(readPosCartStore(keyOtherUser)).toBe(EMPTY_POS_CART_STORE);
  });

  it("strips blank placeholder lines without productId and computes next line index", () => {
    const key = buildPosCartStorageKey("tenant-a", "branch-1", "user-1");
    saveActivePosDraft(key, {
      ...makeSampleDraft(),
      cartLines: [
        { key: "pos-line-1", productId: "", unitId: "", quantity: "1", actualUnitPrice: "" },
        {
          key: "pos-line-7",
          productId: "prod-valid",
          unitId: "u-1",
          quantity: "4",
          actualUnitPrice: "1200",
        },
      ],
    });

    const loaded = readPosCartStore(key);
    expect(loaded.activeDraft?.cartLines).toHaveLength(1);
    expect(loaded.activeDraft?.cartLines[0]?.productId).toBe("prod-valid");
    expect(computeMaxPosLineIndex(loaded.activeDraft?.cartLines ?? [])).toBe(7);
  });

  it("holds active carts, auto-parks active items on resume, and discards held carts", () => {
    const key = buildPosCartStorageKey("tenant-a", "branch-1", "user-1");

    const held1 = holdPosCartDraft(key, {
      id: "hold-id-1",
      customerNameSnapshot: "U Kyaw Hardware",
      previewSkus: ["LED-12W", "CBL-2.5MM"],
      heldAt: "2026-12-08T16:05:00.000Z",
      draft: makeSampleDraft("prod-1", "2"),
    });
    expect(held1?.label).toBe("HOLD-01");
    expect(readPosCartStore(key).activeDraft).toBeNull();
    expect(readPosCartStore(key).heldCarts).toHaveLength(1);

    const { resumed, autoParked } = resumeHeldPosCart(key, "hold-id-1", {
      id: "hold-id-2",
      customerNameSnapshot: "Walk-in Customer",
      previewSkus: ["SW-1G"],
      heldAt: "2026-12-08T16:10:00.000Z",
      draft: makeSampleDraft("prod-2", "1"),
    });

    expect(resumed?.id).toBe("hold-id-1");
    expect(autoParked?.label).toBe("HOLD-01");
    expect(readPosCartStore(key).activeDraft?.cartLines[0]?.productId).toBe("prod-1");
    expect(readPosCartStore(key).heldCarts).toHaveLength(1);
    expect(readPosCartStore(key).heldCarts[0]?.id).toBe("hold-id-2");

    discardHeldPosCart(key, "hold-id-2");
    expect(readPosCartStore(key).heldCarts).toHaveLength(0);

    saveActivePosDraft(key, null);
    expect(readPosCartStore(key)).toBe(EMPTY_POS_CART_STORE);
  });

  it("preserves per-line item discountType and discountValue across draft save and hold/resume", () => {
    const key = buildPosCartStorageKey("tenant-a", "branch-1", "user-1");
    const draftWithLineDiscounts: ActivePosDraftSnapshot = {
      ...makeSampleDraft("prod-disc", "3"),
      cartLines: [
        {
          key: "pos-line-1",
          productId: "prod-disc",
          unitId: "unit-pcs",
          quantity: "3",
          actualUnitPrice: "10000",
          discountType: "FIXED",
          discountValue: "2000",
        },
        {
          key: "pos-line-2",
          productId: "prod-pct",
          unitId: "unit-pcs",
          quantity: "2",
          actualUnitPrice: "5000",
          discountType: "PERCENTAGE",
          discountValue: "10",
        },
      ],
    };

    holdPosCartDraft(key, {
      id: "hold-disc-1",
      customerNameSnapshot: "U Kyaw Hardware",
      previewSkus: ["SKU-1 ×3"],
      heldAt: "2027-01-01T10:00:00.000Z",
      draft: draftWithLineDiscounts,
    });

    const { resumed } = resumeHeldPosCart(key, "hold-disc-1", null);
    expect(resumed?.draft.cartLines[0]).toMatchObject({
      discountType: "FIXED",
      discountValue: "2000",
    });
    expect(resumed?.draft.cartLines[1]).toMatchObject({
      discountType: "PERCENTAGE",
      discountValue: "10",
    });
  });
});
