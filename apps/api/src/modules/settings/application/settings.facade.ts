import { Inject, Injectable } from "@nestjs/common";
import { ValidationDomainError } from "../../../common/domain/domain-error.js";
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

/**
 * Exported application facade allowing peer modules (`payments`, `purchases`,
 * `expenses`, `invoices`) to verify whether a payment method is active inside
 * the caller's current `BusinessUnitOfWork` transaction without crossing
 * infrastructure boundaries.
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
