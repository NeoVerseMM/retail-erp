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
    it("includes UTC startup options on direct PostgreSQL URLs", () => {
      const config = buildPgPoolConfig({
        connectionString: "postgresql://retail_erp_app:secret@localhost:5432/duwunstardev",
        defaultMax: 15,
        isServerless: false,
      });

      expect(config).toEqual({
        connectionString: "postgresql://retail_erp_app:secret@localhost:5432/duwunstardev",
        max: 15,
        options: "-c timezone=UTC",
      });
    });

    it("omits startup options for Neon -pooler URLs and applies serverless caps", () => {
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
        connectionTimeoutMillis: 10_000,
        allowExitOnIdle: true,
      });
      expect(config.options).toBeUndefined();
    });

    it("honors explicit configuredMax even in serverless mode", () => {
      const config = buildPgPoolConfig({
        connectionString:
          "postgresql://retail_erp_app:secret@ep-demo-pooler.ap-southeast-1.aws.neon.tech/duwunstardev?sslmode=require",
        configuredMax: "8",
        defaultMax: 20,
        isServerless: true,
      });

      expect(config.max).toBe(8);
    });
  });
});
