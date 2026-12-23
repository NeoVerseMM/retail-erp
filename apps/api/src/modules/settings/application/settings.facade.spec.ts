import { describe, expect, it, vi } from "vitest";
import type { SettingRecord, SettingRepositoryPort } from "../domain/setting.repository.js";
import { EMPTY_PUBLIC_RECEIPT_SHOP_BRANDING, SettingsFacade } from "./settings.facade.js";

function makeSettingRecord(key: string, value: Record<string, unknown>): SettingRecord {
  return {
    id: `setting-${key}`,
    key,
    value,
    updatedById: null,
    updatedAt: new Date("2026-12-22T00:00:00.000Z"),
  };
}

describe("SettingsFacade.getReceiptShopBrandingInCurrentTx", () => {
  it("returns only public receipt branding and e-wallet fields without leaking private keys", async () => {
    const findByKey = vi.fn(async (key: string) => {
      if (key === "shop.profile") {
        return makeSettingRecord(key, {
          tagline: "  Electrical & Electronics • Yangon  ",
          phone: " 09250001000 ",
          email: "private@duwun-star.local",
          address: " No. 42, Electrical Market Road ",
          taxId: "TIN-SECRET-999",
          facebookPage: "facebook.com/DuwunStar",
          kbzPayPhone: " 09250001001 ",
          kbzPayName: " Duwun Star Electrical ",
          wavePayPhone: " 09250001002 ",
          wavePayName: " Duwun Star Wave ",
          receiptHeaderNote: " Genuine Electrical Supplies ",
          logoUrl: "data:image/png;base64,AAAA",
          internalSecret: "do-not-expose",
        });
      }
      if (key === "receipt.footer_note") {
        return makeSettingRecord(key, {
          text: "  Thank you for shopping with Duwun Star!  ",
          internalFlag: true,
        });
      }
      return null;
    });

    const facade = new SettingsFacade({ findByKey } as unknown as SettingRepositoryPort);
    const branding = await facade.getReceiptShopBrandingInCurrentTx();

    expect(findByKey).toHaveBeenCalledTimes(2);
    expect(findByKey).toHaveBeenNthCalledWith(1, "shop.profile");
    expect(findByKey).toHaveBeenNthCalledWith(2, "receipt.footer_note");

    expect(branding).toEqual({
      shopTagline: "Electrical & Electronics • Yangon",
      shopPhone: "09250001000",
      shopAddress: "No. 42, Electrical Market Road",
      receiptHeaderNote: "Genuine Electrical Supplies",
      footerNote: "Thank you for shopping with Duwun Star!",
      kbzPayPhone: "09250001001",
      kbzPayName: "Duwun Star Electrical",
      wavePayPhone: "09250001002",
      wavePayName: "Duwun Star Wave",
    });

    expect(Object.keys(branding).sort()).toEqual([
      "footerNote",
      "kbzPayName",
      "kbzPayPhone",
      "receiptHeaderNote",
      "shopAddress",
      "shopPhone",
      "shopTagline",
      "wavePayName",
      "wavePayPhone",
    ]);
  });

  it("normalizes missing, whitespace-only, and non-string values to null", async () => {
    const findByKey = vi.fn(async (key: string) => {
      if (key === "shop.profile") {
        return makeSettingRecord(key, {
          tagline: "   ",
          phone: "",
          address: 12345,
          kbzPayPhone: "   ",
          kbzPayName: null,
          wavePayPhone: "",
          wavePayName: "   ",
          receiptHeaderNote: "",
        });
      }
      if (key === "receipt.footer_note") {
        return makeSettingRecord(key, { text: "   " });
      }
      return null;
    });

    const facade = new SettingsFacade({ findByKey } as unknown as SettingRepositoryPort);
    const branding = await facade.getReceiptShopBrandingInCurrentTx();

    expect(branding).toEqual(EMPTY_PUBLIC_RECEIPT_SHOP_BRANDING);
  });

  it("returns all nulls when shop.profile and receipt.footer_note rows do not exist", async () => {
    const findByKey = vi.fn().mockResolvedValue(null);
    const facade = new SettingsFacade({ findByKey } as unknown as SettingRepositoryPort);

    await expect(facade.getReceiptShopBrandingInCurrentTx()).resolves.toEqual(
      EMPTY_PUBLIC_RECEIPT_SHOP_BRANDING,
    );
  });
});
