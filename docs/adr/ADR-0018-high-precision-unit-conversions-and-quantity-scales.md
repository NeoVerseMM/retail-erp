# ADR-0018: High-Precision Unit Conversions, Multi-Tier Quantity Scales, and Currency Rounding Boundaries

**Status:** Accepted  
**Date:** 2026-11-26  
**Amends:** [ADR-0014](./ADR-0014-standardized-money-quantity-and-wac-precision.md)

## Context

[ADR-0014](./ADR-0014-standardized-money-quantity-and-wac-precision.md) standardized all quantity and unit conversion factor columns to `NUMERIC(18, 1)` (`1` decimal place). Real shop operations at Duwun Star Electrical & Household Accessories require selling electrical cable/wire in **Roll**, **Meter**, and **Yard** (`1 Yard = 0.9144 Meter`), purchasing in multi-unit packs/rolls, and running physical stock counts across ~2,000 SKUs without cumulative rounding drift.

With `1` decimal place (`0.9` instead of `0.9144`), Yard-to-Meter conversion introduces a ~1.58% systematic stock error on every sale, purchase, return, and stock adjustment.

Meanwhile, the UI should remain clean by defaulting quantity displays to **2 decimal places** while never silently rounding stored values or accepting rounded UI display numbers as edited submissions, and **MMK currency calculations** must respect whole-kyat rounding (`currencyScale = 0`) cleanly separate from quantity precision rules.

## Decision

1. **Three-Tier PostgreSQL Quantity Precision (`0006_quantity_precision_v2`)**:
   - **Entered / Transaction Quantities (`QUANTITY_SCALE = 4`, `DECIMAL(22, 4)`)**: `purchase_items.{ordered,received,returned}_quantity`, `goods_receipt_items.received_quantity`, `purchase_return_items.quantity`, `sale_items.quantity`, `invoice_items.quantity`, `sales_return_items.quantity`, and nullable `stock_adjustments.entered_quantity`. Inputs with `> 4` fractional digits are strictly rejected (`400 Bad Request`).
   - **Unit Conversion Factors (`CONVERSION_FACTOR_SCALE = 6`, `DECIMAL(24, 6)`)**: `product_unit_conversions.factor_to_base`, `{purchase,goods_receipt,purchase_return,sale,invoice,sales_return}_items.conversion_factor`, and nullable `stock_adjustments.conversion_factor`. Supports exact `0.914400` (`Yard -> Meter`), `0.304800` (`Foot -> Meter`), `0.025400` (`Inch -> Meter`), and multi-unit roll/box factors. Inputs with `> 6` fractional digits are strictly rejected.
   - **Normalized Base Quantities & Stock Ledger Balances (`BASE_QUANTITY_SCALE = 10`, `DECIMAL(28, 10)`)**: `products.reorder_level`, `inventory.{quantity_on_hand,reserved_quantity}`, `inventory_movements.{quantity_delta,balance_after}`, `stock_adjustments.quantity_delta`, and `{purchase,goods_receipt,purchase_return,invoice,sales_return}_items.base_quantity`. Because `4 dp × 6 dp = 10 dp`, converting any valid entered quantity by any valid conversion factor produces **exact mathematical closure** with zero rounding drift.
   - **Original Unit Traceability on Stock Adjustments**: `stock_adjustments` adds nullable `(tenant_id, unit_id)` composite FK to `units`, `entered_quantity`, and `conversion_factor` while keeping `quantity_delta` as normalized base stock delta.

2. **Explicit Separation Between Currency Precision & Quantity Precision**:
   - **Transaction Money (`DECIMAL(18, 2)`)**: Document and line monetary amounts use `roundMoneyForCurrency(amount, currencyScale)` (`ROUND_HALF_UP` at tenant `currencyScale`, clamped `0..2`, stored canonically as `DECIMAL(18, 2)`). When `currencyScale = 0` (e.g., `MMK`), proportional discount allocations use whole-kyat step size so integer-kyat totals never split into half-kyat remainders.
   - **Internal WAC & Base Unit Cost (`WAC_COST_SCALE = 4`, `DECIMAL(18, 4)`)**: Never rounded to `currencyScale`; Weighted Average Cost remains `4` decimal places (`divideMoney(..., 4)`) regardless of currency.
   - Quantity precision rules (`4` / `6` / `10` dp) never apply to currency calculations, and currency rounding never applies to stock quantities or conversion factors.

3. **Clean UI Display & Anti-Silent-Rounding Policy**:
   - `inventory.quantity_scale` (`0..4`, default `DEFAULT_QUANTITY_DISPLAY_SCALE = 2`) controls **UI display only** — never database storage or backend calculation scale.
   - Whenever a stored quantity has non-zero precision beyond the active display scale, the UI displays the formatted display value alongside an interactive precision indicator (`≈` + popover/tooltip) showing the exact unrounded stored value.
   - Conversion factors display up to 6 significant decimals (`0.9144`, `100`) and are never truncated to `quantityScale`.
   - Edit forms (`reorderLevel`, `factorToBase`, receive quantities, return quantities, cart quantities) always populate exact unrounded stored values (`formatEditableDecimal`) rather than rounded display strings.

## Consequences

- **Positive**: Exact Yard/Meter/Roll stock math (`3.25 YRD = 2.9718 MTR`, `0.1255 YRD = 0.1147572 MTR`) with zero cumulative drift across purchasing, POS sales, returns, and adjustments; clean 2-dp UI with non-lossy full-precision inspection and MMK whole-kyat totals.
- **Negative / Trade-offs**: Changing column types across 26 `DECIMAL(18, 1)` columns requires a widening migration (`ALTER COLUMN TYPE`), and browser/backend sales-return PIN approval item hashes (`computeSalesReturnItemsHash`) must canonicalize quantities at `4` dp in lockstep.
