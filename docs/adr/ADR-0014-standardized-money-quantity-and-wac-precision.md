# ADR-0014: Standardized Money (2dp), Quantity (1dp), and Internal WAC (4dp) Precision

**Status:** Accepted  
**Date:** 2026-11-25  
**Amends:** [ADR-0004](./ADR-0004-decimal-monetary-precision-and-immutable-ledgers.md)

## Context

[ADR-0004](./ADR-0004-decimal-monetary-precision-and-immutable-ledgers.md) originally standardized all monetary, quantity, cost, and conversion columns uniformly at `NUMERIC(18, 4)` and configured Duwun Star's default `currencyScale` at `0` (`MMK`).

Business sign-off requires consistent, explicit decimal scales tailored to retail operations:

- User-facing prices and transaction money: **2 decimal places** (`NUMERIC(18, 2)`), e.g., `100.00`, `250.50`, `1250.75`.
- Product, purchase, sales, adjustment, and conversion quantities: **1 decimal place** (`NUMERIC(18, 1)`), e.g., `1.0`, `2.5`, `10.0`.
- Internal Weighted Average Cost (WAC) and unit-cost valuation: **4 decimal places** (`NUMERIC(18, 4)`) to avoid cumulative rounding drift across multi-unit purchases.

## Decision

1. **PostgreSQL Column Scales**:
   - **Transaction & Master Money (`NUMERIC(18, 2)`)**: selling prices (`products.default_selling_price`, `product_unit_conversions.default_unit_price`), purchase prices/totals (`purchases`, `purchase_items.unit_cost/tax_amount/line_total`, `purchase_payments`), sales/invoice/return amounts (`sale_items`, `invoices`, `invoice_items`, `invoice_discounts`, `payments`, `payment_allocations`, `receipts`, `sales_returns`, `sales_return_items`, `customer_credits`), `expenses.amount`, `customers.credit_limit`, `loyalty_rules.min_eligible_amount`, and `subscription_plans.monthly_price`.
   - **Quantities & UOM Factors (`NUMERIC(18, 1)`)**: `products.reorder_level`, `product_unit_conversions.factor_to_base`, `inventory.quantity_on_hand`, `inventory.reserved_quantity`, `inventory_movements.quantity_delta`, `inventory_movements.balance_after`, `stock_adjustments.quantity_delta`, `purchase_items.*_quantity`, `sale_items.quantity`, `invoice_items.quantity/base_quantity`, `sales_return_items.quantity/base_quantity`, and `goods_receipt_items` quantities.
   - **Internal Cost & WAC (`NUMERIC(18, 4)`)**: `products.average_cost`, `inventory_movements.unit_cost`, `stock_adjustments.unit_cost`, and `supplier_products.last_purchase_price` (where internal cost accuracy requires 4dp).
   - **Percentage Fields (`NUMERIC(5, 2)`)**: `roles.max_discount_percent`, `products.tax_rate`, `invoice_items.tax_rate`, `loyalty_rules.max_redeem_percent`.

2. **Strict Input Scale Rejection & Rounding Discipline**:
   - API DTOs and shared decimal utilities (`@retail-erp/shared-utils` and Flutter `Decimal`) must **reject** user inputs containing excess decimal places (`> 2` for money, `> 1` for quantities) with `400 Bad Request` rather than silently truncating or rounding.
   - Computed intermediate values (such as line totals, proportional discount allocations, and WAC updates) use `decimal.js` / Dart `Decimal` with documented `ROUND_HALF_UP` commercial rounding to the target column scale.
   - Set default `currency_scale = 2` for Duwun Star and future tenants unless explicitly overridden.

3. **Preserved Ledger Immutability**:
   - All PostgreSQL immutability triggers and append-only ledger revocations established in `ADR-0004` remain fully enforced.

## Consequences

- **Positive**: Exact consistency across PostgreSQL storage, NestJS calculations, Next.js Web UI, and Flutter Customer App without silent rounding surprises.
- **Negative / Trade-offs**: Pre-migration data validation is required before altering existing `NUMERIC(18, 4)` columns down to `NUMERIC(18, 2)` / `NUMERIC(18, 1)`.
