# ADR-0015: Product Attachments, Supplier Products (M:N), and Normalized GRN & Supplier Invoices

**Status:** Accepted  
**Date:** 2026-11-25  
**Extends:** [ADR-0002](./ADR-0002-modular-monolith-clean-architecture-nestjs.md), [ADR-0004](./ADR-0004-decimal-monetary-precision-and-immutable-ledgers.md)

## Context

The Duwun Star Product Master requires optional product attachments (`AttachmentPurpose.PRODUCT`) and a many-to-many supplier relationship (`supplier_products`) reusing the existing `suppliers` module (no duplicate `vendors` table). Furthermore, the purchasing lifecycle must explicitly separate Purchase Order creation, Goods Received Notes (GRN), inventory valuation updates (WAC), Supplier Invoices, Supplier Payments, and Purchase Returns:

`Supplier -> Purchase Order -> Goods Received Note (GRN) -> Inventory Updated -> Supplier Invoice -> Supplier Payment`

## Decision

1. **Product Master Attachments**:
   - Add `PRODUCT` to `business.AttachmentPurpose`.
   - Add optional `attachment_id UUID` on `business.products` with composite foreign key `(tenant_id, attachment_id) -> business.file_attachments(tenant_id, id)` (`ON DELETE SET NULL (attachment_id)`).

2. **Many-to-Many Supplier Products (`business.supplier_products`)**:
   - Reuse `business.suppliers` (never create a separate `vendors` table; UI labels may display "Vendor" where desired).
   - Add `business.supplier_products` (`id`, `tenant_id`, `supplier_id`, `product_id`, `supplier_product_code`, `last_purchase_price NUMERIC(18, 4)`, `is_preferred`, `lead_time_days`, `is_active`, `created_at`, `updated_at`) with `UNIQUE (tenant_id, supplier_id, product_id)`, composite tenant FKs to `suppliers` and `products`, and `FORCE ROW LEVEL SECURITY`.

3. **Option A — Normalized GRN & Supplier Invoice Tables**:
   - **`business.purchases` & `business.purchase_items`**: Represent the Purchase Order (creating/approving a PO never increases inventory).
   - **`business.goods_receipts` & `business.goods_receipt_items` (GRN)**: Record each physical receiving event against a PO (supporting partial receiving, over-receive prevention unless authorized, UOM conversion into base stock unit, `inventory_movements` `PURCHASE_IN` creation, and atomic WAC recalculation inside `UnitOfWork`).
   - **`business.supplier_invoices`**: Record supplier bills/invoices linked to `suppliers` and `purchases` (and optionally `goods_receipts`), tracking invoice number, invoice date, due date, totals, and outstanding balance settled by `business.purchase_payments`.
   - **`PURCHASE_RETURN` Movement Type**: Add `PURCHASE_RETURN` to `business.InventoryMovementType` and implement explicit WAC & AP return rules.

## Consequences

- **Positive**:
  - Full audit trail separating ordered quantities (PO), physical warehouse arrivals (GRN), and accounts payable billing (Supplier Invoice) without duplicating `suppliers` or `purchases`.
  - Clean many-to-many supplier pricing and catalog mapping per product.
- **Negative / Trade-offs**:
  - Adds normalized tables (`supplier_products`, `goods_receipts`, `goods_receipt_items`, `supplier_invoices`) requiring composite tenant FKs, RLS policies, and API/Web UI support in Phase 4.
