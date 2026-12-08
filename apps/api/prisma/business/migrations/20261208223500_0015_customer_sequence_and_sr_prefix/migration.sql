-- Migration 0015: Add CUSTOMER to SequenceEntityType and update RETURN number sequence prefix from RET- to SR-
-- Historical sales_returns.return_number values remain immutable per ADR-0004.

ALTER TYPE "business"."SequenceEntityType" ADD VALUE IF NOT EXISTS 'CUSTOMER';

UPDATE "business"."number_sequences"
SET "prefix" = regexp_replace("prefix", '^RET-', 'SR-'),
    "updated_at" = now()
WHERE "entity_type" = 'RETURN'::"business"."SequenceEntityType"
  AND "prefix" LIKE 'RET-%';
