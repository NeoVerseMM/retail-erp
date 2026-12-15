import { EventEmitter } from "node:events";
import type { Logger } from "@nestjs/common";
import type { Pool, PoolClient } from "pg";
import { describe, expect, it, vi } from "vitest";
import { requestCorrelationStorage } from "../../application/request-context.store.js";
import { MetricsRegistryService } from "../observability/metrics-registry.service.js";
import {
  buildPgPoolConfig,
  instrumentPgPoolForSlowQueries,
  isPooledPostgresUrl,
} from "./pg-pool.config.js";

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

  describe("instrumentPgPoolForSlowQueries", () => {
    it("records slow queries with ALS tenantId and logs structured tenantId/dbKey without leaking SQL parameters or PII", async () => {
      const poolEmitter = new EventEmitter();
      const warn = vi.fn();
      const logger = { warn } as unknown as Logger;
      const metricsRegistry = new MetricsRegistryService();

      instrumentPgPoolForSlowQueries(
        poolEmitter as unknown as Pool,
        "business:pool_01",
        logger,
        metricsRegistry,
        0, // threshold 0ms for deterministic test
      );

      let resolveQuery!: (value: unknown) => void;
      const fakeClient = {
        query: vi.fn(
          () =>
            new Promise((resolve) => {
              resolveQuery = resolve;
            }),
        ),
      } as unknown as PoolClient;

      poolEmitter.emit("connect", fakeClient);

      let queryPromise!: Promise<unknown>;
      requestCorrelationStorage.run(
        { requestId: "req-slow-q-1", tenantId: "tenant-shard-1", dbKey: "pool_01" },
        () => {
          queryPromise = (
            fakeClient.query as unknown as (q: {
              text: string;
              values: string[];
            }) => Promise<unknown>
          )({
            text: "SELECT * FROM business.customers WHERE phone = $1",
            values: ["09999888777-secret-pii"],
          });
        },
      );

      // Resolve outside the ALS run() stack to verify invocation-time capture works across ticks
      resolveQuery({ rows: [] });
      await queryPromise;

      expect(warn).toHaveBeenCalledOnce();
      const rawLog = String(warn.mock.calls[0]?.[0] ?? "");
      const parsed = JSON.parse(rawLog) as Record<string, unknown>;
      expect(parsed).toMatchObject({
        event: "SLOW_DB_QUERY",
        poolKey: "business:pool_01",
        dbKey: "pool_01",
        tenantId: "tenant-shard-1",
        verb: "SELECT",
        requestId: "req-slow-q-1",
      });
      expect(rawLog).not.toContain("09999888777");
      expect(rawLog).not.toContain("secret-pii");
      expect(rawLog).not.toContain("customers");

      const snap = metricsRegistry.getSnapshot();
      expect(snap.slowQueriesOver100Ms).toBe(1);
      expect(snap.topTenants).toEqual([
        expect.objectContaining({
          tenantId: "tenant-shard-1",
          slowQueries: 1,
        }),
      ]);
    });

    it("logs dbKey as platform for platform pool slow queries", async () => {
      const poolEmitter = new EventEmitter();
      const warn = vi.fn();
      const logger = { warn } as unknown as Logger;

      instrumentPgPoolForSlowQueries(
        poolEmitter as unknown as Pool,
        "platform",
        logger,
        undefined,
        0,
      );

      const fakeClient = {
        query: vi.fn(async () => ({ rows: [] })),
      } as unknown as PoolClient;
      poolEmitter.emit("connect", fakeClient);

      await requestCorrelationStorage.run(
        { requestId: "req-plat-1", tenantId: "tenant-1", dbKey: "pool_01" },
        async () => {
          await (fakeClient.query as unknown as (sql: string) => Promise<unknown>)(
            "UPDATE platform.tenants SET status = $1",
          );
        },
      );

      expect(warn).toHaveBeenCalledOnce();
      const parsed = JSON.parse(String(warn.mock.calls[0]?.[0] ?? "")) as Record<string, unknown>;
      expect(parsed).toMatchObject({
        event: "SLOW_DB_QUERY",
        poolKey: "platform",
        dbKey: "platform",
        tenantId: "tenant-1",
        verb: "UPDATE",
        requestId: "req-plat-1",
      });
    });
  });
});
