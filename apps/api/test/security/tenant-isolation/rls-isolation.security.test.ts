import { Client } from "pg";
import { v7 as uuidv7 } from "uuid";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createIsolatedSecurityDbPair,
  seedDualTenantData,
  type IsolatedSecurityDbPair,
  type SeededDualTenantData,
} from "./security-test-db.helper.js";

describe("Phase 3.4 — PostgreSQL RLS Isolation & Role Separation (Live retail_erp_app)", () => {
  let pair: IsolatedSecurityDbPair;
  let data: SeededDualTenantData;

  beforeAll(async () => {
    pair = await createIsolatedSecurityDbPair("rls");
    data = await seedDualTenantData(pair);
  });

  afterAll(async () => {
    await pair?.teardown();
  });

  it("1. Verifies 68/68 Business tables have tenant_id, leading index, ENABLE RLS, FORCE RLS, and policies; roles remain NOBYPASSRLS", async () => {
    const client = new Client({ connectionString: pair.businessMigratorUrl });
    await client.connect();
    try {
      const rlsSummary = await client.query<{
        total_tables: number;
        rls_enabled: number;
        rls_forced: number;
        with_policies: number;
        with_tenant_id: number;
        with_tenant_idx: number;
      }>(`
        SELECT
          count(*)::int AS total_tables,
          count(*) FILTER (WHERE c.relrowsecurity)::int AS rls_enabled,
          count(*) FILTER (WHERE c.relforcerowsecurity)::int AS rls_forced,
          count(*) FILTER (WHERE EXISTS (SELECT 1 FROM pg_policies p WHERE p.schemaname='business' AND p.tablename=c.relname))::int AS with_policies,
          count(*) FILTER (WHERE EXISTS (SELECT 1 FROM information_schema.columns col WHERE col.table_schema='business' AND col.table_name=c.relname AND col.column_name='tenant_id'))::int AS with_tenant_id,
          count(*) FILTER (WHERE EXISTS (
            SELECT 1 FROM pg_index i
            JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = i.indkey[0]
            WHERE i.indrelid = c.oid AND a.attname = 'tenant_id'
          ))::int AS with_tenant_idx
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'business' AND c.relkind = 'r'
      `);

      const row = rlsSummary.rows[0]!;
      expect(row.total_tables).toBe(68);
      expect(row.rls_enabled).toBe(68);
      expect(row.rls_forced).toBe(68);
      expect(row.with_policies).toBe(68);
      expect(row.with_tenant_id).toBe(68);
      expect(row.with_tenant_idx).toBe(68);

      const roles = await client.query<{
        rolname: string;
        rolsuper: boolean;
        rolbypassrls: boolean;
        rolinherit: boolean;
      }>(`
        SELECT rolname, rolsuper, rolbypassrls, rolinherit
        FROM pg_roles
        WHERE rolname IN ('retail_erp_app', 'retail_erp_migrator')
        ORDER BY rolname
      `);
      expect(roles.rows).toEqual([
        { rolname: "retail_erp_app", rolsuper: false, rolbypassrls: false, rolinherit: false },
        { rolname: "retail_erp_migrator", rolsuper: false, rolbypassrls: false, rolinherit: false },
      ]);

      const memberships = await client.query<{ cnt: number }>(`
        SELECT count(*)::int AS cnt
        FROM pg_auth_members m
        JOIN pg_roles r ON r.oid = m.member
        WHERE r.rolname IN ('retail_erp_app', 'retail_erp_migrator')
      `);
      expect(memberships.rows[0]?.cnt).toBe(0);
    } finally {
      await client.end();
    }
  });

  it("2. Positive & negative cross-tenant SELECT / INSERT / UPDATE / DELETE enforcement via retail_erp_app", async () => {
    const client = new Client({ connectionString: pair.businessAppUrl });
    await client.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        `SELECT set_config('app.current_tenant_id', $1, true), set_config('app.actor_type', 'STAFF', true), set_config('app.current_customer_id', '', true)`,
        [data.tenantAId],
      );

      // Positive: Tenant A sees ONLY its own rows
      const branchesA = await client.query<{ id: string; tenant_id: string }>(
        "SELECT id, tenant_id FROM business.branches",
      );
      expect(branchesA.rows.map((r) => r.id)).toEqual([data.branchA1Id]);

      const productsA = await client.query<{ id: string }>("SELECT id FROM business.products");
      expect(productsA.rows.map((r) => r.id)).toEqual([data.productAId]);

      // Negative cross-tenant SELECT by direct Tenant B UUID returns 0 rows
      const leakedCustomer = await client.query("SELECT id FROM business.customers WHERE id = $1", [
        data.customerB1Id,
      ]);
      expect(leakedCustomer.rowCount).toBe(0);

      // Negative cross-tenant UPDATE affects 0 rows
      const updRes = await client.query(
        "UPDATE business.customers SET name = 'PWNED' WHERE id = $1",
        [data.customerB1Id],
      );
      expect(updRes.rowCount).toBe(0);

      // Negative cross-tenant DELETE affects 0 rows
      const delRes = await client.query("DELETE FROM business.suppliers WHERE id = $1", [
        data.supplierBId,
      ]);
      expect(delRes.rowCount).toBe(0);

      // Negative cross-tenant INSERT targeting Tenant B fails with RLS violation (42501)
      await client.query("SAVEPOINT sp_insert");
      await expect(
        client.query(
          `INSERT INTO business.suppliers (id, tenant_id, code, name, is_active, updated_at) VALUES ($1, $2, 'EVIL', 'Evil Supplier', true, now())`,
          [uuidv7(), data.tenantBId],
        ),
      ).rejects.toMatchObject({ code: "42501" });
      await client.query("ROLLBACK TO SAVEPOINT sp_insert");

      await client.query("COMMIT");

      // Verify Tenant B rows are completely untouched
      await client.query("BEGIN");
      await client.query(
        `SELECT set_config('app.current_tenant_id', $1, true), set_config('app.actor_type', 'STAFF', true)`,
        [data.tenantBId],
      );
      const checkB = await client.query<{ name: string }>(
        "SELECT name FROM business.customers WHERE id = $1",
        [data.customerB1Id],
      );
      expect(checkB.rows[0]?.name).toBe("Customer B1 Secret");
      const checkSupB = await client.query<{ id: string }>(
        "SELECT id FROM business.suppliers WHERE id = $1",
        [data.supplierBId],
      );
      expect(checkSupB.rowCount).toBe(1);
      await client.query("COMMIT");
    } finally {
      await client.end();
    }
  });

  it("3. Fails closed for unset, empty, unknown, malformed UUID, missing actor_type, and enforces dual Customer Portal isolation", async () => {
    const client = new Client({ connectionString: pair.businessAppUrl });
    await client.connect();
    try {
      // Unset tenant context -> 0 rows
      await client.query("BEGIN");
      expect((await client.query("SELECT id FROM business.branches")).rowCount).toBe(0);
      expect((await client.query("SELECT id FROM business.invoices")).rowCount).toBe(0);
      await client.query("ROLLBACK");

      // Empty string tenant context -> 0 rows
      await client.query("BEGIN");
      await client.query(
        `SELECT set_config('app.current_tenant_id', '', true), set_config('app.actor_type', 'STAFF', true)`,
      );
      expect((await client.query("SELECT id FROM business.branches")).rowCount).toBe(0);
      await client.query("ROLLBACK");

      // Unknown UUID -> 0 rows
      await client.query("BEGIN");
      await client.query(
        `SELECT set_config('app.current_tenant_id', '00000000-0000-7000-8000-000000000099', true), set_config('app.actor_type', 'STAFF', true)`,
      );
      expect((await client.query("SELECT id FROM business.customers")).rowCount).toBe(0);
      await client.query("ROLLBACK");

      // Malformed UUID -> PostgreSQL 22P02 error
      await client.query("BEGIN");
      await client.query(
        `SELECT set_config('app.current_tenant_id', 'not-a-uuid', true), set_config('app.actor_type', 'STAFF', true)`,
      );
      await expect(client.query("SELECT id FROM business.branches")).rejects.toMatchObject({
        code: "22P02",
      });
      await client.query("ROLLBACK");

      // Valid tenant UUID with missing actor_type -> 0 rows
      await client.query("BEGIN");
      await client.query(
        `SELECT set_config('app.current_tenant_id', $1, true), set_config('app.actor_type', '', true)`,
        [data.tenantAId],
      );
      expect((await client.query("SELECT id FROM business.branches")).rowCount).toBe(0);
      await client.query("ROLLBACK");

      // CUSTOMER A1 sees ONLY own customer/invoices/payments; denied Customer A2 (same tenant), Tenant B, and internal tables
      await client.query("BEGIN");
      await client.query(
        `SELECT set_config('app.current_tenant_id', $1, true), set_config('app.actor_type', 'CUSTOMER', true), set_config('app.current_customer_id', $2, true)`,
        [data.tenantAId, data.customerA1Id],
      );
      const custRows = await client.query<{ id: string }>("SELECT id FROM business.customers");
      expect(custRows.rows.map((r) => r.id)).toEqual([data.customerA1Id]);

      const invRows = await client.query<{ id: string }>("SELECT id FROM business.invoices");
      expect(invRows.rows.map((r) => r.id)).toEqual([data.invoiceA1Id]);

      expect((await client.query("SELECT id FROM business.suppliers")).rowCount).toBe(0);
      expect((await client.query("SELECT id FROM business.audit_logs")).rowCount).toBe(0);
      expect((await client.query("SELECT id FROM business.branches")).rowCount).toBe(0);

      // CUSTOMER cannot write to customers or invoices
      await client.query("SAVEPOINT sp_cust_upd");
      const custUpd = await client.query(
        "UPDATE business.customers SET name = 'HACKED' WHERE id = $1",
        [data.customerA1Id],
      );
      expect(custUpd.rowCount).toBe(0);
      await client.query("ROLLBACK TO SAVEPOINT sp_cust_upd");
      await client.query("COMMIT");
    } finally {
      await client.end();
    }
  });

  it("4. Enforces append-only immutability on audit_logs, inventory_movements, and loyalty_transactions for retail_erp_app", async () => {
    const client = new Client({ connectionString: pair.businessAppUrl });
    await client.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        `SELECT set_config('app.current_tenant_id', $1, true), set_config('app.actor_type', 'STAFF', true)`,
        [data.tenantAId],
      );

      for (const table of ["audit_logs", "inventory_movements", "loyalty_transactions"] as const) {
        await client.query("SAVEPOINT sp_ro");
        await expect(client.query(`DELETE FROM business.${table}`)).rejects.toMatchObject({
          code: "42501",
        });
        await client.query("ROLLBACK TO SAVEPOINT sp_ro");
      }

      await client.query("ROLLBACK");
    } finally {
      await client.end();
    }
  });
});
