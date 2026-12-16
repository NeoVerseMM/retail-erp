import { Client } from "pg";
import { v7 as uuidv7 } from "uuid";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createIsolatedSecurityDbPair,
  seedDualTenantData,
  type IsolatedSecurityDbPair,
  type SeededDualTenantData,
} from "./security-test-db.helper.js";

describe("Phase 3.4 — Composite Tenant-Aware Foreign Key Security Verification (Live PostgreSQL)", () => {
  let pair: IsolatedSecurityDbPair;
  let data: SeededDualTenantData;

  beforeAll(async () => {
    pair = await createIsolatedSecurityDbPair("fk");
    data = await seedDualTenantData(pair);
  });

  afterAll(async () => {
    await pair?.teardown();
  });

  it("1. Confirms 129/129 Business FKs are tenant-aware composite (tenant_id, ...) with zero cross-tenant cascade vectors", async () => {
    const client = new Client({ connectionString: pair.businessMigratorUrl });
    await client.connect();
    try {
      const fkStats = await client.query<{
        total_fks: number;
        composite_tenant_fks: number;
        non_composite_fks: number;
        restrict_delete_fks: number;
        set_null_delete_fks: number;
        cascade_delete_fks: number;
      }>(`
        SELECT
          count(*)::int AS total_fks,
          count(*) FILTER (WHERE array_length(conkey, 1) >= 2 AND pg_get_constraintdef(oid) LIKE 'FOREIGN KEY (tenant_id,%')::int AS composite_tenant_fks,
          count(*) FILTER (WHERE NOT (array_length(conkey, 1) >= 2 AND pg_get_constraintdef(oid) LIKE 'FOREIGN KEY (tenant_id,%'))::int AS non_composite_fks,
          count(*) FILTER (WHERE confdeltype = 'r')::int AS restrict_delete_fks,
          count(*) FILTER (WHERE confdeltype = 'n')::int AS set_null_delete_fks,
          count(*) FILTER (WHERE confdeltype = 'c')::int AS cascade_delete_fks
        FROM pg_constraint
        WHERE contype = 'f'
          AND connamespace = (SELECT oid FROM pg_namespace WHERE nspname = 'business')
      `);

      const row = fkStats.rows[0]!;
      expect(row.total_fks).toBe(129);
      expect(row.composite_tenant_fks).toBe(129);
      expect(row.non_composite_fks).toBe(0);
      expect(row.restrict_delete_fks).toBe(128);
      expect(row.set_null_delete_fks).toBe(1);
      expect(row.cascade_delete_fks).toBe(0);
    } finally {
      await client.end();
    }
  });

  it("2. Rejects cross-tenant FK links with PostgreSQL 23503 (foreign_key_violation) across invoices, invoice_items, payment_allocations, and inventory", async () => {
    // Run as retail_erp_app under Tenant A context (and verify PostgreSQL composite FK rejects Tenant B parent IDs with 23503!)
    const client = new Client({ connectionString: pair.businessAppUrl });
    await client.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        `SELECT set_config('app.current_tenant_id', $1, true), set_config('app.actor_type', 'STAFF', true)`,
        [data.tenantAId],
      );

      // Cross-tenant invoice referencing Tenant B branch_id
      await client.query("SAVEPOINT sp_fk1");
      await expect(
        client.query(
          `INSERT INTO business.invoices (id, tenant_id, branch_id, customer_id, invoice_number, status, issued_at, subtotal, discount_total, tax_total, grand_total, paid_total, outstanding_amount, created_by_id, updated_at)
           VALUES ($1, $2, $3, $4, 'INV-X-1', 'DRAFT', now(), 100.00, 0, 0, 100.00, 0, 100.00, $5, now())`,
          [uuidv7(), data.tenantAId, data.branchB1Id, data.customerA1Id, uuidv7()],
        ),
      ).rejects.toMatchObject({ code: "23503" });
      await client.query("ROLLBACK TO SAVEPOINT sp_fk1");

      // Cross-tenant invoice referencing Tenant B customer_id
      await client.query("SAVEPOINT sp_fk2");
      await expect(
        client.query(
          `INSERT INTO business.invoices (id, tenant_id, branch_id, customer_id, invoice_number, status, issued_at, subtotal, discount_total, tax_total, grand_total, paid_total, outstanding_amount, created_by_id, updated_at)
           VALUES ($1, $2, $3, $4, 'INV-X-2', 'DRAFT', now(), 100.00, 0, 0, 100.00, 0, 100.00, $5, now())`,
          [uuidv7(), data.tenantAId, data.branchA1Id, data.customerB1Id, uuidv7()],
        ),
      ).rejects.toMatchObject({ code: "23503" });
      await client.query("ROLLBACK TO SAVEPOINT sp_fk2");

      // Create a DRAFT invoice in Tenant A so the finalized-invoice immutability trigger
      // doesn't short-circuit before the composite FK constraint on invoice_items is exercised.
      const draftInvoiceAId = uuidv7();
      await client.query(
        `INSERT INTO business.invoices (id, tenant_id, branch_id, customer_id, invoice_number, status, issued_at, subtotal, discount_total, tax_total, grand_total, paid_total, outstanding_amount, created_by_id, updated_at)
         VALUES ($1, $2, $3, $4, 'INV-A-DRAFT', 'DRAFT', now(), 100.00, 0, 0, 100.00, 0, 100.00, $5, now())`,
        [draftInvoiceAId, data.tenantAId, data.branchA1Id, data.customerA1Id, uuidv7()],
      );

      // Cross-tenant invoice_item referencing Tenant A DRAFT invoice + Tenant B product
      await client.query("SAVEPOINT sp_fk3");
      await expect(
        client.query(
          `INSERT INTO business.invoice_items (id, tenant_id, invoice_id, product_id, description_snapshot, unit_id, quantity, conversion_factor, base_quantity, catalog_unit_price, actual_unit_price, discount_amount, line_total)
           VALUES ($1, $2, $3, $4, 'Cross-tenant item', $5, 1.0000, 1.000000, 1.0000000000, 100.00, 100.00, 0.00, 100.00)`,
          [uuidv7(), data.tenantAId, draftInvoiceAId, data.productBId, data.unitAId],
        ),
      ).rejects.toMatchObject({ code: "23503" });
      await client.query("ROLLBACK TO SAVEPOINT sp_fk3");

      // Cross-tenant payment_allocation linking Tenant A payment to Tenant B invoice
      await client.query("SAVEPOINT sp_fk4");
      await expect(
        client.query(
          `INSERT INTO business.payment_allocations (id, tenant_id, payment_id, invoice_id, customer_id, allocated_amount)
           VALUES ($1, $2, $3, $4, $5, 100.00)`,
          [uuidv7(), data.tenantAId, data.paymentA1Id, data.invoiceB1Id, data.customerA1Id],
        ),
      ).rejects.toMatchObject({ code: "23503" });
      await client.query("ROLLBACK TO SAVEPOINT sp_fk4");

      // Cross-tenant inventory referencing Tenant B branch_id
      await client.query("SAVEPOINT sp_fk5");
      await expect(
        client.query(
          `INSERT INTO business.inventory (id, tenant_id, branch_id, product_id, quantity_on_hand, reserved_quantity, updated_at)
           VALUES ($1, $2, $3, $4, 10.0000000000, 0.0000000000, now())`,
          [uuidv7(), data.tenantAId, data.branchB1Id, data.productAId],
        ),
      ).rejects.toMatchObject({ code: "23503" });
      await client.query("ROLLBACK TO SAVEPOINT sp_fk5");

      await client.query("ROLLBACK");
    } finally {
      await client.end();
    }
  });

  it("3. Confirms ON DELETE SET NULL (attachment_id) on business.products preserves tenant_id and never crosses tenant boundaries", async () => {
    const client = new Client({ connectionString: pair.businessAppUrl });
    await client.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        `SELECT set_config('app.current_tenant_id', $1, true), set_config('app.actor_type', 'STAFF', true)`,
        [data.tenantAId],
      );

      const del = await client.query("DELETE FROM business.file_attachments WHERE id = $1", [
        data.attachmentAId,
      ]);
      expect(del.rowCount).toBe(1);

      const prodA = await client.query<{ tenant_id: string; attachment_id: string | null }>(
        "SELECT tenant_id, attachment_id FROM business.products WHERE id = $1",
        [data.productAId],
      );
      expect(prodA.rows[0]?.tenant_id).toBe(data.tenantAId);
      expect(prodA.rows[0]?.attachment_id).toBeNull();

      await client.query("ROLLBACK");
    } finally {
      await client.end();
    }
  });
});
