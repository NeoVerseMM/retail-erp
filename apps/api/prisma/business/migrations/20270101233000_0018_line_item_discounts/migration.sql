-- Line-Item Discounts (Amount & Percentage) on Sale Items & Invoice Items (Migration 0018)
-- Strictly additive & non-destructive: historical/existing rows keep discount_type = NULL,
-- discount_value = NULL, item_discount_amount = 0, preserving all existing invoice totals,
-- immutability triggers, FORCE ROW LEVEL SECURITY, and sales return history.

ALTER TABLE "business"."sale_items"
  ADD COLUMN "discount_type" "business"."DiscountType",
  ADD COLUMN "discount_value" DECIMAL(18, 2),
  ADD COLUMN "discount_amount" DECIMAL(18, 2) NOT NULL DEFAULT 0;

ALTER TABLE "business"."sale_items"
  ADD CONSTRAINT "sale_items_line_discount_chk"
  CHECK (
    (
      "discount_type" IS NULL
      AND "discount_value" IS NULL
      AND "discount_amount" = 0
    )
    OR (
      "discount_type" IS NOT NULL
      AND "discount_value" IS NOT NULL
      AND "discount_value" >= 0
      AND "discount_amount" >= 0
      AND ("discount_type" <> 'PERCENTAGE'::"business"."DiscountType" OR "discount_value" <= 100)
    )
  );

ALTER TABLE "business"."invoice_items"
  ADD COLUMN "discount_type" "business"."DiscountType",
  ADD COLUMN "discount_value" DECIMAL(18, 2),
  ADD COLUMN "item_discount_amount" DECIMAL(18, 2) NOT NULL DEFAULT 0;

ALTER TABLE "business"."invoice_items"
  ADD CONSTRAINT "invoice_items_line_discount_chk"
  CHECK (
    "item_discount_amount" >= 0
    AND "item_discount_amount" <= "discount_amount"
    AND (
      (
        "discount_type" IS NULL
        AND "discount_value" IS NULL
        AND "item_discount_amount" = 0
      )
      OR (
        "discount_type" IS NOT NULL
        AND "discount_value" IS NOT NULL
        AND "discount_value" >= 0
        AND ("discount_type" <> 'PERCENTAGE'::"business"."DiscountType" OR "discount_value" <= 100)
      )
    )
  );
