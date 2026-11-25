-- ADR-0014: Standardize Money (2dp), Quantity/UOM (1dp), and Internal WAC (4dp)
-- Pre-flight check ensures zero rows would lose fractional precision on narrowing.

DO $$
DECLARE
  v_rec RECORD;
  v_bad_count INTEGER;
  v_sql TEXT;
BEGIN
  FOR v_rec IN
    SELECT *
    FROM (VALUES
      ('customers', 'credit_limit', 2),
      ('products', 'default_selling_price', 2),
      ('products', 'reorder_level', 1),
      ('product_unit_conversions', 'factor_to_base', 1),
      ('product_unit_conversions', 'default_unit_price', 2),
      ('inventory', 'quantity_on_hand', 1),
      ('inventory', 'reserved_quantity', 1),
      ('inventory_movements', 'quantity_delta', 1),
      ('inventory_movements', 'balance_after', 1),
      ('stock_adjustments', 'quantity_delta', 1),
      ('purchases', 'subtotal', 2),
      ('purchases', 'discount_amount', 2),
      ('purchases', 'tax_total', 2),
      ('purchases', 'total_amount', 2),
      ('purchases', 'paid_amount', 2),
      ('purchases', 'outstanding_amount', 2),
      ('purchase_items', 'ordered_quantity', 1),
      ('purchase_items', 'received_quantity', 1),
      ('purchase_items', 'conversion_factor', 1),
      ('purchase_items', 'base_quantity', 1),
      ('purchase_items', 'unit_cost', 2),
      ('purchase_items', 'tax_amount', 2),
      ('purchase_items', 'line_total', 2),
      ('purchase_payments', 'amount', 2),
      ('sales', 'discount_value', 2),
      ('sale_items', 'quantity', 1),
      ('sale_items', 'conversion_factor', 1),
      ('sale_items', 'catalog_unit_price', 2),
      ('sale_items', 'actual_unit_price', 2),
      ('sale_items', 'line_total', 2),
      ('invoices', 'subtotal', 2),
      ('invoices', 'discount_total', 2),
      ('invoices', 'tax_total', 2),
      ('invoices', 'grand_total', 2),
      ('invoices', 'paid_total', 2),
      ('invoices', 'credited_total', 2),
      ('invoices', 'returned_total', 2),
      ('invoices', 'outstanding_amount', 2),
      ('invoice_items', 'quantity', 1),
      ('invoice_items', 'conversion_factor', 1),
      ('invoice_items', 'base_quantity', 1),
      ('invoice_items', 'catalog_unit_price', 2),
      ('invoice_items', 'actual_unit_price', 2),
      ('invoice_items', 'discount_amount', 2),
      ('invoice_items', 'tax_amount', 2),
      ('invoice_items', 'line_total', 2),
      ('invoice_discounts', 'discount_value', 2),
      ('invoice_discounts', 'computed_amount', 2),
      ('discount_override_approvals', 'approved_discount_total', 2),
      ('payments', 'amount', 2),
      ('payments', 'unallocated_amount', 2),
      ('payment_allocations', 'allocated_amount', 2),
      ('receipts', 'amount', 2),
      ('sales_returns', 'total_refund_amount', 2),
      ('sales_returns', 'ar_credit_applied', 2),
      ('sales_returns', 'net_settlement_amount', 2),
      ('sales_returns', 'loyalty_refund_deduction', 2),
      ('sales_return_items', 'quantity', 1),
      ('sales_return_items', 'conversion_factor', 1),
      ('sales_return_items', 'base_quantity', 1),
      ('sales_return_items', 'unit_price', 2),
      ('sales_return_items', 'discount_refund_amount', 2),
      ('sales_return_items', 'tax_refund_amount', 2),
      ('sales_return_items', 'line_total', 2),
      ('customer_credits', 'original_amount', 2),
      ('customer_credits', 'remaining_amount', 2),
      ('loyalty_rules', 'min_eligible_amount', 2),
      ('expenses', 'amount', 2)
    ) AS checks(tbl, col, target_scale)
  LOOP
    v_sql := format(
      'SELECT COUNT(*) FROM "business".%I WHERE %I IS NOT NULL AND %I <> ROUND(%I, %s)',
      v_rec.tbl,
      v_rec.col,
      v_rec.col,
      v_rec.col,
      v_rec.target_scale
    );
    EXECUTE v_sql INTO v_bad_count;
    IF v_bad_count > 0 THEN
      RAISE EXCEPTION
        'ADR-0014 pre-flight failed: % row(s) in business.%s.%s exceed %s decimal place(s).',
        v_bad_count,
        v_rec.tbl,
        v_rec.col,
        v_rec.target_scale;
    END IF;
  END LOOP;
END $$;

ALTER TABLE "business"."customers"
  ALTER COLUMN "credit_limit" TYPE DECIMAL(18, 2);

ALTER TABLE "business"."products"
  ALTER COLUMN "default_selling_price" TYPE DECIMAL(18, 2),
  ALTER COLUMN "reorder_level" TYPE DECIMAL(18, 1);

ALTER TABLE "business"."product_unit_conversions"
  ALTER COLUMN "factor_to_base" TYPE DECIMAL(18, 1),
  ALTER COLUMN "default_unit_price" TYPE DECIMAL(18, 2);

ALTER TABLE "business"."inventory"
  ALTER COLUMN "quantity_on_hand" TYPE DECIMAL(18, 1),
  ALTER COLUMN "reserved_quantity" TYPE DECIMAL(18, 1);

ALTER TABLE "business"."inventory_movements"
  ALTER COLUMN "quantity_delta" TYPE DECIMAL(18, 1),
  ALTER COLUMN "balance_after" TYPE DECIMAL(18, 1);

ALTER TABLE "business"."stock_adjustments"
  ALTER COLUMN "quantity_delta" TYPE DECIMAL(18, 1);

ALTER TABLE "business"."purchases"
  ALTER COLUMN "subtotal" TYPE DECIMAL(18, 2),
  ALTER COLUMN "discount_amount" TYPE DECIMAL(18, 2),
  ALTER COLUMN "tax_total" TYPE DECIMAL(18, 2),
  ALTER COLUMN "total_amount" TYPE DECIMAL(18, 2),
  ALTER COLUMN "paid_amount" TYPE DECIMAL(18, 2),
  ALTER COLUMN "outstanding_amount" TYPE DECIMAL(18, 2);

ALTER TABLE "business"."purchase_items"
  ALTER COLUMN "ordered_quantity" TYPE DECIMAL(18, 1),
  ALTER COLUMN "received_quantity" TYPE DECIMAL(18, 1),
  ALTER COLUMN "conversion_factor" TYPE DECIMAL(18, 1),
  ALTER COLUMN "base_quantity" TYPE DECIMAL(18, 1),
  ALTER COLUMN "unit_cost" TYPE DECIMAL(18, 2),
  ALTER COLUMN "tax_amount" TYPE DECIMAL(18, 2),
  ALTER COLUMN "line_total" TYPE DECIMAL(18, 2);

ALTER TABLE "business"."purchase_payments"
  ALTER COLUMN "amount" TYPE DECIMAL(18, 2);

ALTER TABLE "business"."sales"
  ALTER COLUMN "discount_value" TYPE DECIMAL(18, 2);

ALTER TABLE "business"."sale_items"
  ALTER COLUMN "quantity" TYPE DECIMAL(18, 1),
  ALTER COLUMN "conversion_factor" TYPE DECIMAL(18, 1),
  ALTER COLUMN "catalog_unit_price" TYPE DECIMAL(18, 2),
  ALTER COLUMN "actual_unit_price" TYPE DECIMAL(18, 2),
  ALTER COLUMN "line_total" TYPE DECIMAL(18, 2);

ALTER TABLE "business"."invoices"
  ALTER COLUMN "subtotal" TYPE DECIMAL(18, 2),
  ALTER COLUMN "discount_total" TYPE DECIMAL(18, 2),
  ALTER COLUMN "tax_total" TYPE DECIMAL(18, 2),
  ALTER COLUMN "grand_total" TYPE DECIMAL(18, 2),
  ALTER COLUMN "paid_total" TYPE DECIMAL(18, 2),
  ALTER COLUMN "credited_total" TYPE DECIMAL(18, 2),
  ALTER COLUMN "returned_total" TYPE DECIMAL(18, 2),
  ALTER COLUMN "outstanding_amount" TYPE DECIMAL(18, 2);

ALTER TABLE "business"."invoice_items"
  ALTER COLUMN "quantity" TYPE DECIMAL(18, 1),
  ALTER COLUMN "conversion_factor" TYPE DECIMAL(18, 1),
  ALTER COLUMN "base_quantity" TYPE DECIMAL(18, 1),
  ALTER COLUMN "catalog_unit_price" TYPE DECIMAL(18, 2),
  ALTER COLUMN "actual_unit_price" TYPE DECIMAL(18, 2),
  ALTER COLUMN "discount_amount" TYPE DECIMAL(18, 2),
  ALTER COLUMN "tax_amount" TYPE DECIMAL(18, 2),
  ALTER COLUMN "line_total" TYPE DECIMAL(18, 2);

ALTER TABLE "business"."invoice_discounts"
  ALTER COLUMN "discount_value" TYPE DECIMAL(18, 2),
  ALTER COLUMN "computed_amount" TYPE DECIMAL(18, 2);

ALTER TABLE "business"."discount_override_approvals"
  ALTER COLUMN "approved_discount_total" TYPE DECIMAL(18, 2);

ALTER TABLE "business"."payments"
  ALTER COLUMN "amount" TYPE DECIMAL(18, 2),
  ALTER COLUMN "unallocated_amount" TYPE DECIMAL(18, 2);

ALTER TABLE "business"."payment_allocations"
  ALTER COLUMN "allocated_amount" TYPE DECIMAL(18, 2);

ALTER TABLE "business"."receipts"
  ALTER COLUMN "amount" TYPE DECIMAL(18, 2);

ALTER TABLE "business"."sales_returns"
  ALTER COLUMN "total_refund_amount" TYPE DECIMAL(18, 2),
  ALTER COLUMN "ar_credit_applied" TYPE DECIMAL(18, 2),
  ALTER COLUMN "net_settlement_amount" TYPE DECIMAL(18, 2),
  ALTER COLUMN "loyalty_refund_deduction" TYPE DECIMAL(18, 2);

ALTER TABLE "business"."sales_return_items"
  ALTER COLUMN "quantity" TYPE DECIMAL(18, 1),
  ALTER COLUMN "conversion_factor" TYPE DECIMAL(18, 1),
  ALTER COLUMN "base_quantity" TYPE DECIMAL(18, 1),
  ALTER COLUMN "unit_price" TYPE DECIMAL(18, 2),
  ALTER COLUMN "discount_refund_amount" TYPE DECIMAL(18, 2),
  ALTER COLUMN "tax_refund_amount" TYPE DECIMAL(18, 2),
  ALTER COLUMN "line_total" TYPE DECIMAL(18, 2);

ALTER TABLE "business"."customer_credits"
  ALTER COLUMN "original_amount" TYPE DECIMAL(18, 2),
  ALTER COLUMN "remaining_amount" TYPE DECIMAL(18, 2);

ALTER TABLE "business"."loyalty_rules"
  ALTER COLUMN "min_eligible_amount" TYPE DECIMAL(18, 2);

ALTER TABLE "business"."expenses"
  ALTER COLUMN "amount" TYPE DECIMAL(18, 2);
