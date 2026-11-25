import { describe, expect, it } from "vitest";
import {
  DEV_DEFAULT_ADMIN_PASSWORD,
  DEV_DEFAULT_CUSTOMER_PASSCODE,
  DEV_DEFAULT_MFA_ENCRYPTION_KEY,
  DEV_DEFAULT_SUPERADMIN_TOTP_SECRET,
  isLocalEnvAutoLoadAllowed,
  resolveSeedRuntimeConfig,
} from "./seed-config.js";

const VALID_DEV_URLS = {
  PLATFORM_DIRECT_DATABASE_URL:
    "postgresql://retail_erp_migrator:pw@localhost:5432/duwunstar_platform_dev",
  BUSINESS_DIRECT_DATABASE_URL: "postgresql://retail_erp_migrator:pw@localhost:5432/duwunstardev",
} as const;

const VALID_UAT_URLS = {
  PLATFORM_DIRECT_DATABASE_URL:
    "postgresql://retail_erp_migrator:uat_pw@uat-db.internal:5432/duwunstar_platform_uat",
  BUSINESS_DIRECT_DATABASE_URL:
    "postgresql://retail_erp_migrator:uat_pw@uat-db.internal:5432/duwunstaruat",
} as const;

const VALID_PROD_URLS = {
  PLATFORM_DIRECT_DATABASE_URL:
    "postgresql://retail_erp_migrator:prod_pw_secret@prod-db.internal:5432/duwunstar_platform",
  BUSINESS_DIRECT_DATABASE_URL:
    "postgresql://retail_erp_migrator:prod_pw_secret@prod-db.internal:5432/duwunstar",
} as const;

const VALID_PROD_SECRETS = {
  SEED_ADMIN_PASSWORD: "ProdAdmin!9X#kL2pQ7vR4",
  SEED_SUPERADMIN_TOTP_SECRET: "MFRGGZDFMZTWQ2LKNNWG23TPO5XXE2DP",
  MFA_ENCRYPTION_KEY: "9a7d5c3b1f8e2a4c6d0b9f1e3a5c7d9b",
} as const;

describe("seed-config production & environment hardening", () => {
  it("allows approved local defaults and CI test DBs for DEV profile", () => {
    const devResolved = resolveSeedRuntimeConfig({
      NODE_ENV: "development",
      SEED_PROFILE: "dev",
      ...VALID_DEV_URLS,
    });
    expect(devResolved.seedProfile).toBe("dev");
    expect(devResolved.adminPassword).toBe(DEV_DEFAULT_ADMIN_PASSWORD);
    expect(devResolved.customerPasscode).toBe(DEV_DEFAULT_CUSTOMER_PASSCODE);
    expect(devResolved.superAdminTotpSecret).toBe(DEV_DEFAULT_SUPERADMIN_TOTP_SECRET);
    expect(devResolved.mfaEncryptionKey).toBe(DEV_DEFAULT_MFA_ENCRYPTION_KEY);
    expect(isLocalEnvAutoLoadAllowed({ NODE_ENV: "development", SEED_PROFILE: "dev" })).toBe(true);

    const ciResolved = resolveSeedRuntimeConfig({
      PLATFORM_DIRECT_DATABASE_URL:
        "postgresql://retail_erp_migrator:migrator_dev_only@localhost:5432/duwunstar_platform_test",
      BUSINESS_DIRECT_DATABASE_URL:
        "postgresql://retail_erp_migrator:migrator_dev_only@localhost:5432/duwunstar_test",
      MFA_ENCRYPTION_KEY: "ci-test-mfa-encryption-key-min-32-chars!!",
      SEED_SUPERADMIN_TOTP_SECRET: DEV_DEFAULT_SUPERADMIN_TOTP_SECRET,
      SEED_ADMIN_PASSWORD: DEV_DEFAULT_ADMIN_PASSWORD,
      SEED_CUSTOMER_PASSCODE: DEV_DEFAULT_CUSTOMER_PASSCODE,
    });
    expect(ciResolved.seedProfile).toBe("dev");
    expect(ciResolved.platformDbName).toBe("duwunstar_platform_test");
    expect(ciResolved.businessDbName).toBe("duwunstar_test");
  });

  it("refuses DEV profile against UAT or Production databases", () => {
    expect(() =>
      resolveSeedRuntimeConfig({
        NODE_ENV: "development",
        SEED_PROFILE: "dev",
        ...VALID_PROD_URLS,
      }),
    ).toThrow(/Production/);

    expect(() =>
      resolveSeedRuntimeConfig({
        NODE_ENV: "development",
        SEED_PROFILE: "dev",
        ...VALID_UAT_URLS,
      }),
    ).toThrow(/UAT/);
  });

  it("enforces strict non-default secrets and UAT DB targets for UAT profile", () => {
    const uatWithoutCustomerPasscode = resolveSeedRuntimeConfig({
      NODE_ENV: "uat",
      SEED_PROFILE: "uat",
      ...VALID_UAT_URLS,
      SEED_ADMIN_PASSWORD: "UatAdmin!7M#wP9xK2zR5",
      SEED_SUPERADMIN_TOTP_SECRET: "KRSXG5CTMVRXEZLUMNUWK4TPNRQXEZLU",
      MFA_ENCRYPTION_KEY: "4f8e2c6a1b9d3e7f5a2c8e4b6d0f1a3c",
    });
    expect(uatWithoutCustomerPasscode.seedProfile).toBe("uat");
    expect(uatWithoutCustomerPasscode.customerPasscode).toBeUndefined();
    expect(isLocalEnvAutoLoadAllowed({ NODE_ENV: "uat", SEED_PROFILE: "uat" })).toBe(false);

    const uatWithCustomerPasscode = resolveSeedRuntimeConfig({
      NODE_ENV: "uat",
      SEED_PROFILE: "uat",
      ...VALID_UAT_URLS,
      SEED_ADMIN_PASSWORD: "UatAdmin!7M#wP9xK2zR5",
      SEED_SUPERADMIN_TOTP_SECRET: "KRSXG5CTMVRXEZLUMNUWK4TPNRQXEZLU",
      MFA_ENCRYPTION_KEY: "4f8e2c6a1b9d3e7f5a2c8e4b6d0f1a3c",
      SEED_CUSTOMER_PASSCODE: "739284",
    });
    expect(uatWithCustomerPasscode.customerPasscode).toBe("739284");

    // Reject missing or dev-default secrets in UAT
    expect(() =>
      resolveSeedRuntimeConfig({
        NODE_ENV: "uat",
        SEED_PROFILE: "uat",
        ...VALID_UAT_URLS,
        SEED_ADMIN_PASSWORD: DEV_DEFAULT_ADMIN_PASSWORD,
        SEED_SUPERADMIN_TOTP_SECRET: "KRSXG5CTMVRXEZLUMNUWK4TPNRQXEZLU",
        MFA_ENCRYPTION_KEY: "4f8e2c6a1b9d3e7f5a2c8e4b6d0f1a3c",
      }),
    ).toThrow(/SEED_ADMIN_PASSWORD/);

    expect(() =>
      resolveSeedRuntimeConfig({
        NODE_ENV: "uat",
        SEED_PROFILE: "uat",
        ...VALID_UAT_URLS,
        SEED_ADMIN_PASSWORD: "UatAdmin!7M#wP9xK2zR5",
        SEED_SUPERADMIN_TOTP_SECRET: "KRSXG5CTMVRXEZLUMNUWK4TPNRQXEZLU",
        MFA_ENCRYPTION_KEY: "4f8e2c6a1b9d3e7f5a2c8e4b6d0f1a3c",
        SEED_CUSTOMER_PASSCODE: DEV_DEFAULT_CUSTOMER_PASSCODE,
      }),
    ).toThrow(/SEED_CUSTOMER_PASSCODE/);

    expect(() =>
      resolveSeedRuntimeConfig({
        NODE_ENV: "development",
        SEED_PROFILE: "uat",
        ...VALID_UAT_URLS,
        SEED_ADMIN_PASSWORD: "UatAdmin!7M#wP9xK2zR5",
        SEED_SUPERADMIN_TOTP_SECRET: "KRSXG5CTMVRXEZLUMNUWK4TPNRQXEZLU",
        MFA_ENCRYPTION_KEY: "4f8e2c6a1b9d3e7f5a2c8e4b6d0f1a3c",
      }),
    ).toThrow(/NODE_ENV/);
  });

  it("succeeds for PROD profile only with NODE_ENV=production, explicit secrets, and production DBs", () => {
    const prodResolved = resolveSeedRuntimeConfig({
      NODE_ENV: "production",
      SEED_PROFILE: "prod",
      ...VALID_PROD_URLS,
      ...VALID_PROD_SECRETS,
    });

    expect(prodResolved.seedProfile).toBe("prod");
    expect(prodResolved.platformDbName).toBe("duwunstar_platform");
    expect(prodResolved.businessDbName).toBe("duwunstar");
    expect(prodResolved.customerPasscode).toBeUndefined();
    expect(isLocalEnvAutoLoadAllowed({ NODE_ENV: "production", SEED_PROFILE: "prod" })).toBe(false);
    expect(isLocalEnvAutoLoadAllowed({ NODE_ENV: "development", SEED_PROFILE: "prod" })).toBe(
      false,
    );
  });

  it("fails closed in PROD without explicit production secrets or when JWT_ACCESS_SECRET is used as fallback", () => {
    expect(() =>
      resolveSeedRuntimeConfig({
        NODE_ENV: "production",
        SEED_PROFILE: "prod",
        ...VALID_PROD_URLS,
        SEED_SUPERADMIN_TOTP_SECRET: VALID_PROD_SECRETS.SEED_SUPERADMIN_TOTP_SECRET,
        MFA_ENCRYPTION_KEY: VALID_PROD_SECRETS.MFA_ENCRYPTION_KEY,
      }),
    ).toThrow(/SEED_ADMIN_PASSWORD/);

    expect(() =>
      resolveSeedRuntimeConfig({
        NODE_ENV: "production",
        SEED_PROFILE: "prod",
        ...VALID_PROD_URLS,
        SEED_ADMIN_PASSWORD: VALID_PROD_SECRETS.SEED_ADMIN_PASSWORD,
        MFA_ENCRYPTION_KEY: VALID_PROD_SECRETS.MFA_ENCRYPTION_KEY,
      }),
    ).toThrow(/SEED_SUPERADMIN_TOTP_SECRET/);

    // Ensure JWT_ACCESS_SECRET cannot substitute for MFA_ENCRYPTION_KEY in production
    expect(() =>
      resolveSeedRuntimeConfig({
        NODE_ENV: "production",
        SEED_PROFILE: "prod",
        ...VALID_PROD_URLS,
        SEED_ADMIN_PASSWORD: VALID_PROD_SECRETS.SEED_ADMIN_PASSWORD,
        SEED_SUPERADMIN_TOTP_SECRET: VALID_PROD_SECRETS.SEED_SUPERADMIN_TOTP_SECRET,
        JWT_ACCESS_SECRET: "jwt-secret-should-never-act-as-mfa-fallback-in-prod!!",
      }),
    ).toThrow(/MFA_ENCRYPTION_KEY/);
  });

  it("fails closed in PROD if any known development fallback or placeholder value is supplied", () => {
    const devSuppliedChecks: Array<NodeJS.ProcessEnv> = [
      {
        NODE_ENV: "production",
        SEED_PROFILE: "prod",
        ...VALID_PROD_URLS,
        ...VALID_PROD_SECRETS,
        SEED_ADMIN_PASSWORD: DEV_DEFAULT_ADMIN_PASSWORD,
      },
      {
        NODE_ENV: "production",
        SEED_PROFILE: "prod",
        ...VALID_PROD_URLS,
        ...VALID_PROD_SECRETS,
        SEED_SUPERADMIN_TOTP_SECRET: DEV_DEFAULT_SUPERADMIN_TOTP_SECRET,
      },
      {
        NODE_ENV: "production",
        SEED_PROFILE: "prod",
        ...VALID_PROD_URLS,
        ...VALID_PROD_SECRETS,
        MFA_ENCRYPTION_KEY: DEV_DEFAULT_MFA_ENCRYPTION_KEY,
      },
      {
        NODE_ENV: "production",
        SEED_PROFILE: "prod",
        ...VALID_PROD_URLS,
        ...VALID_PROD_SECRETS,
        MFA_ENCRYPTION_KEY: "CHANGE_ME_PROD_MFA_KEY_MIN_32_CHARS",
      },
      {
        NODE_ENV: "production",
        SEED_PROFILE: "prod",
        ...VALID_PROD_URLS,
        ...VALID_PROD_SECRETS,
        SEED_CUSTOMER_PASSCODE: DEV_DEFAULT_CUSTOMER_PASSCODE,
      },
    ];

    for (const envCase of devSuppliedChecks) {
      let caughtError: Error | undefined;
      try {
        resolveSeedRuntimeConfig(envCase);
      } catch (err) {
        caughtError = err as Error;
      }
      expect(caughtError).toBeInstanceOf(Error);
      // Error messages must never print secret values or DB credentials
      expect(caughtError?.message).not.toContain(DEV_DEFAULT_ADMIN_PASSWORD);
      expect(caughtError?.message).not.toContain(DEV_DEFAULT_SUPERADMIN_TOTP_SECRET);
      expect(caughtError?.message).not.toContain(DEV_DEFAULT_MFA_ENCRYPTION_KEY);
      expect(caughtError?.message).not.toContain(DEV_DEFAULT_CUSTOMER_PASSCODE);
      expect(caughtError?.message).not.toContain("prod_pw_secret");
    }
  });

  it("blocks production seeding when NODE_ENV or DB URLs are non-production", () => {
    // SEED_PROFILE=prod under NODE_ENV=development or unset NODE_ENV
    expect(() =>
      resolveSeedRuntimeConfig({
        NODE_ENV: "development",
        SEED_PROFILE: "prod",
        ...VALID_PROD_URLS,
        ...VALID_PROD_SECRETS,
      }),
    ).toThrow(/NODE_ENV=production/);

    expect(() =>
      resolveSeedRuntimeConfig({
        SEED_PROFILE: "prod",
        ...VALID_PROD_URLS,
        ...VALID_PROD_SECRETS,
      }),
    ).toThrow(/NODE_ENV=production/);

    // NODE_ENV=production with SEED_PROFILE=dev or uat
    expect(() =>
      resolveSeedRuntimeConfig({
        NODE_ENV: "production",
        SEED_PROFILE: "dev",
        ...VALID_PROD_URLS,
        ...VALID_PROD_SECRETS,
      }),
    ).toThrow(/NODE_ENV=production/);

    // SEED_PROFILE=prod pointing at DEV or UAT DB URLs
    expect(() =>
      resolveSeedRuntimeConfig({
        NODE_ENV: "production",
        SEED_PROFILE: "prod",
        ...VALID_DEV_URLS,
        ...VALID_PROD_SECRETS,
      }),
    ).toThrow(/non-production/);

    expect(() =>
      resolveSeedRuntimeConfig({
        NODE_ENV: "production",
        SEED_PROFILE: "prod",
        ...VALID_UAT_URLS,
        ...VALID_PROD_SECRETS,
      }),
    ).toThrow(/non-production/);

    // Swapped or identical Platform/Business URLs
    expect(() =>
      resolveSeedRuntimeConfig({
        NODE_ENV: "production",
        SEED_PROFILE: "prod",
        PLATFORM_DIRECT_DATABASE_URL: VALID_PROD_URLS.BUSINESS_DIRECT_DATABASE_URL,
        BUSINESS_DIRECT_DATABASE_URL: VALID_PROD_URLS.PLATFORM_DIRECT_DATABASE_URL,
        ...VALID_PROD_SECRETS,
      }),
    ).toThrow(/platform/);
  });
});
