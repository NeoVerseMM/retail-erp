# ADR-0004: Fixed-Point Decimal Precision & Immutable Financial/Stock/Loyalty Ledgers

**Status:** Accepted  
**Date:** 2026-11-19

## Context

Electrical and retail operations involve fractional unit quantities (e.g., `2.5000` meters of cable from a `90`-meter roll), negotiated line prices (`actual_unit_price` differing from `catalog_unit_price`), manual percentage/fixed discounts, partial many-to-many payment allocations, and customer loyalty accruals. IEEE-754 floating-point drift or mutable historical rows destroys accounting integrity and auditability.

## Decision

1. Store all monetary amounts, unit prices, costs, quantities, and unit conversion factors as `NUMERIC(18, 4)` in PostgreSQL (`NUMERIC(5, 2)` strictly for percentage rate/cap fields) and serialize them as strings in JSON APIs.
2. Perform all TypeScript arithmetic exclusively with `decimal.js` (`@retail-erp/shared-utils`) and Dart arithmetic with `Decimal` — never JavaScript `number` or Dart `double`.
3. Enforce immutability at the database layer:
   - **Append-only ledgers** (`business.inventory_movements`, `business.loyalty_transactions`, `business.audit_logs`, `platform.platform_audit_logs`): enforce `REVOKE UPDATE, DELETE` from `retail_erp_app`.
   - **Commercial documents** (`business.invoices`, `business.invoice_items`, `business.invoice_discounts`, `business.receipts`, `business.sales_returns`, `business.stock_adjustments`): enforce PostgreSQL `BEFORE UPDATE OR DELETE` immutability triggers freezing commercial totals, dates, numbers, and lines once `FINALIZED`/`MIGRATED` while allowing controlled status (`FINALIZED -> VOIDED`) and payment balance (`paid_total`, `outstanding_amount`) recalculation on `invoices`.
   - Corrections occur strictly via `sales_returns`, `stock_adjustments`, and compensating ledger entries backed by `business.idempotency_records`.

## Consequences

- **Positive**: Zero rounding drift across multi-currency or fractional-meter sales, database-guaranteed document/ledger integrity, and safe retry semantics on unreliable retail networks.
- **Negative**: DTOs and UI components must explicitly parse/format decimal strings, and `invoices` payment allocations must flow through controlled fields protected by the immutability trigger.

## Alternatives Considered

- **Integer minor-unit cents (`BIGINT`)**: Works for integer currency totals, but breaks down for fractional unit conversions (`1 / 90` roll-to-meter ratios) and multi-currency sub-cent unit prices. `NUMERIC(18, 4)` + `decimal.js` handles both uniformly.
- **Table-level `REVOKE UPDATE` on `invoices`**: Rejected after design review showed finalized invoices require updates to `paid_total`, `outstanding_amount`, and `VOIDED` status transitions; a `BEFORE UPDATE OR DELETE` column-freeze trigger enforces immutability without blocking payment allocations.
