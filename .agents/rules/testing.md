---
trigger: model_decision
description: Apply when planning, writing, reviewing, or running unit, integration, API, E2E, migration, financial, or cross-tenant isolation tests.
---

# Testing Rules

1. **Full Testing Pyramid**: Cover domain rules with unit tests, repositories/RLS with real PostgreSQL integration tests, controllers/DTOs with API tests, and critical web user journeys with Playwright E2E tests.
2. **Mandatory Tenant Isolation Tests**: Every tenant-owned feature and portal endpoint must verify cross-tenant denial (ID lookup, nested resource, list/search/filter, direct SQL via `retail_erp_app`).
3. **Financial & Inventory Invariants**: Test decimal precision, half-up rounding, fixed/percentage discounts, unit conversions (`roll -> meter -> piece`), non-negative stock guards, payment-to-invoice allocations, loyalty reversal idempotency, and `NUMERIC(18, 4)` / `allows_decimal` boundaries.
4. **Concurrency, Idempotency & Soft-Archive Integrity**: Test row locking (`SELECT ... FOR UPDATE`) under concurrent checkout/sequence/allocation contention, `Idempotency-Key` replay and `409 Conflict` payload-mismatch behavior, and archived catalog refusal in new transactions.
5. **Database Privilege & Migration Verification**: Verify migrations against `duwunstar_platform_dev` + `duwunstardev` / CI PostgreSQL (`duwunstar_platform_test` + `duwunstar_test`) and test negative SQL checks proving `retail_erp_app` cannot run DDL or `UPDATE`/`DELETE` append-only ledgers and finalized invoices.
6. **Truthful Reporting**: Never claim tests passed unless executed after the final edit with observed passing output. State exact scope, skipped tests, and any mocked dependencies.
