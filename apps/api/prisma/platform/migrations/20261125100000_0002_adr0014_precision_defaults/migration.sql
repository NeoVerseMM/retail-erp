-- ADR-0014: Standardize platform currency defaults and plan monthly_price (2dp)

DO $$
DECLARE
  v_bad_count INTEGER := 0;
BEGIN
  SELECT COUNT(*)
    INTO v_bad_count
    FROM "platform"."subscription_plans"
   WHERE "monthly_price" IS NOT NULL
     AND "monthly_price" <> ROUND("monthly_price", 2);

  IF v_bad_count > 0 THEN
    RAISE EXCEPTION
      'ADR-0014 pre-flight failed: % row(s) in platform.subscription_plans.monthly_price exceed 2 decimal places.',
      v_bad_count;
  END IF;
END $$;

ALTER TABLE "platform"."subscription_plans"
  ALTER COLUMN "monthly_price" TYPE DECIMAL(18, 2);

ALTER TABLE "platform"."tenants"
  ALTER COLUMN "currency_scale" SET DEFAULT 2;
