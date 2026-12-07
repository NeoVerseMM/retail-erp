import { describe, expect, it } from "vitest";
import { buildPgPoolConfig, isPooledPostgresUrl } from "./pg-pool.config.js";

describe("pg-pool.config", () => {
  describe("isPooledPostgresUrl", () => {
    it("detects Neon -pooler hostnames", () => {
      expect(
        isPooledPostgresUrl(
          "postgresql://retail_erp_app:secret@ep-quiet-brook-123456-pooler.ap-southeast-1.aws.neon.tech/duwunstar_platform?sslmode=require",
        ),
      ).toBe(true);
    });

    it("detects pgbouncer=true query parameter", () => {
      expect(
        isPooledPostgresUrl(
          "postgresql://retail_erp_app:secret@db.example.com:6432/duwunstar?pgbouncer=true",
        ),
      ).toBe(true);
    });

    it("returns false for direct PostgreSQL URLs", () => {
      expect(
        isPooledPostgresUrl(
          "postgresql://retail_erp_app:secret@ep-quiet-brook-123456.ap-southeast-1.aws.neon.tech/duwunstar?sslmode=require",
        ),
      ).toBe(false);
    });
  });

  describe("buildPgPoolConfig", () => {
    it("always sets bounded connection/idle timeouts and idle_in_transaction_session_timeout on direct PostgreSQL URLs", () => {
      const config = buildPgPoolConfig({
        connectionString: "postgresql://retail_erp_app:secret@localhost:5432/duwunstardev",
        defaultMax: 15,
        isServerless: false,
      });

      expect(config).toEqual({
        connectionString: "postgresql://retail_erp_app:secret@localhost:5432/duwunstardev",
        max: 15,
        connectionTimeoutMillis: 8_000,
        idleTimeoutMillis: 30_000,
        options: "-c timezone=UTC -c idle_in_transaction_session_timeout=30000",
      });
    });

    it("omits startup options for Neon -pooler URLs and applies serverless caps and 5s connect timeout", () => {
      const config = buildPgPoolConfig({
        connectionString:
          "postgresql://retail_erp_app:secret@ep-demo-pooler.ap-southeast-1.aws.neon.tech/duwunstardev?sslmode=require",
        defaultMax: 20,
        isServerless: true,
      });

      expect(config).toEqual({
        connectionString:
          "postgresql://retail_erp_app:secret@ep-demo-pooler.ap-southeast-1.aws.neon.tech/duwunstardev?sslmode=require",
        max: 5,
        idleTimeoutMillis: 10_000,
        connectionTimeoutMillis: 5_000,
        allowExitOnIdle: true,
      });
      expect(config.options).toBeUndefined();
    });

    it("honors explicit configuredMax and timeout overrides", () => {
      const config = buildPgPoolConfig({
        connectionString: "postgresql://retail_erp_app:secret@localhost:5432/duwunstardev",
        configuredMax: "8",
        configuredConnectionTimeoutMs: "3500",
        configuredIdleTimeoutMs: "12000",
        configuredIdleInTxSessionTimeoutMs: "15000",
        defaultMax: 20,
        isServerless: true,
      });

      expect(config).toEqual({
        connectionString: "postgresql://retail_erp_app:secret@localhost:5432/duwunstardev",
        max: 8,
        connectionTimeoutMillis: 3_500,
        idleTimeoutMillis: 12_000,
        allowExitOnIdle: true,
        options: "-c timezone=UTC -c idle_in_transaction_session_timeout=15000",
      });
    });
  });
});
