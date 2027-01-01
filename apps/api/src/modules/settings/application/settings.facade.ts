import { Inject, Injectable } from "@nestjs/common";
import { ValidationDomainError } from "../../../common/domain/domain-error.js";
import {
  CASH_OPERATIONS_SETTING_KEY,
  type CashOperationsConfig,
  parseCashOperationsConfig,
} from "../domain/cash-operations-config.js";
import {
  CONTROLS_MAKER_CHECKER_SETTING_KEY,
  type MakerCheckerConfig,
  parseMakerCheckerConfig,
  parseThreeWayMatchConfig,
  PROCUREMENT_THREE_WAY_MATCH_SETTING_KEY,
  type ThreeWayMatchConfig,
} from "../domain/internal-controls-config.js";
import {
  isPaymentMethodEnabled,
  PAYMENT_METHODS_SETTING_KEY,
  parsePaymentMethodsConfig,
  type PaymentMethodConfigItem,
} from "../domain/payment-methods-config.js";
import {
  SETTING_REPOSITORY_PORT,
  type SettingRepositoryPort,
} from "../domain/setting.repository.js";
import { parseShopProfileRecord } from "../domain/shop-profile.js";

/**
 * Strictly public shop-branding and e-wallet display metadata safe to render on
 * customer-facing receipts. Excludes private/internal fields (e.g. `taxId`,
 * `email`, arbitrary setting keys).
 */
export interface PublicReceiptShopBranding {
  readonly shopTagline: string | null;
  readonly shopPhone: string | null;
  readonly shopAddress: string | null;
  readonly receiptHeaderNote: string | null;
  readonly footerNote: string | null;
  readonly kbzPayPhone: string | null;
  readonly kbzPayName: string | null;
  readonly wavePayPhone: string | null;
  readonly wavePayName: string | null;
}

export const EMPTY_PUBLIC_RECEIPT_SHOP_BRANDING: PublicReceiptShopBranding = {
  shopTagline: null,
  shopPhone: null,
  shopAddress: null,
  receiptHeaderNote: null,
  footerNote: null,
  kbzPayPhone: null,
  kbzPayName: null,
  wavePayPhone: null,
  wavePayName: null,
};

function toNullableTrimmed(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Exported application facade allowing peer modules (`payments`, `purchases`,
 * `expenses`, `invoices`, `customers`) to read allowed shop settings inside
 * the caller's current `BusinessUnitOfWork` transaction without crossing
 * infrastructure boundaries or weakening `business.settings` RLS.
 */
@Injectable()
export class SettingsFacade {
  constructor(
    @Inject(SETTING_REPOSITORY_PORT) private readonly settingRepo: SettingRepositoryPort,
  ) {}

  async getPaymentMethodsInCurrentTx(): Promise<readonly PaymentMethodConfigItem[]> {
    const row = await this.settingRepo.findByKey(PAYMENT_METHODS_SETTING_KEY);
    return parsePaymentMethodsConfig(row?.value ?? null);
  }

  async getThreeWayMatchConfigInCurrentTx(): Promise<ThreeWayMatchConfig> {
    const row = await this.settingRepo.findByKey(PROCUREMENT_THREE_WAY_MATCH_SETTING_KEY);
    return parseThreeWayMatchConfig(row?.value ?? null);
  }

  async getMakerCheckerConfigInCurrentTx(): Promise<MakerCheckerConfig> {
    const row = await this.settingRepo.findByKey(CONTROLS_MAKER_CHECKER_SETTING_KEY);
    return parseMakerCheckerConfig(row?.value ?? null);
  }

  async getCashOperationsConfigInCurrentTx(): Promise<CashOperationsConfig> {
    const row = await this.settingRepo.findByKey(CASH_OPERATIONS_SETTING_KEY);
    return parseCashOperationsConfig(row?.value ?? null);
  }

  async getReceiptShopBrandingInCurrentTx(): Promise<PublicReceiptShopBranding> {
    const profileRow = await this.settingRepo.findByKey("shop.profile");
    const footerRow = await this.settingRepo.findByKey("receipt.footer_note");

    const profile = parseShopProfileRecord(profileRow?.value ?? null);
    const footerNote = toNullableTrimmed(footerRow?.value?.["text"]);

    return {
      shopTagline: toNullableTrimmed(profile.tagline),
      shopPhone: toNullableTrimmed(profile.phone),
      shopAddress: toNullableTrimmed(profile.address),
      receiptHeaderNote: toNullableTrimmed(profile.receiptHeaderNote),
      footerNote,
      kbzPayPhone: toNullableTrimmed(profile.kbzPayPhone),
      kbzPayName: toNullableTrimmed(profile.kbzPayName),
      wavePayPhone: toNullableTrimmed(profile.wavePayPhone),
      wavePayName: toNullableTrimmed(profile.wavePayName),
    };
  }

  async assertPaymentMethodEnabledInCurrentTx(paymentMethod: string): Promise<void> {
    if (paymentMethod === "CASH" || paymentMethod === "LOYALTY") {
      return;
    }
    const config = await this.getPaymentMethodsInCurrentTx();
    if (!isPaymentMethodEnabled(config, paymentMethod)) {
      throw new ValidationDomainError(
        `Payment method "${paymentMethod}" is currently disabled in Shop Settings.`,
        "PAYMENT_METHOD_DISABLED",
      );
    }
  }
}
