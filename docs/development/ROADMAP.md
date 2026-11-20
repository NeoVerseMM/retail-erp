# Product & Engineering Roadmap — Retail ERP SaaS

**Pilot Target:** Family-owned single-location electronics & electrical supplies shop  
**Long-Term Target:** Configurable multi-tenant Retail ERP SaaS

---

## Phase Overview

| Phase / Milestone          | Primary Focus                                         | Key Deliverables                                                                                                                                                                                                                                                                                                                                                                                                                       | Entry / Exit Gate                                                                                      |
| :------------------------- | :---------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------- |
| **Phase 0 (Current)**      | Repository, Architecture & Governance                 | Monorepo skeleton + `pnpm-lock.yaml`, Antigravity agent framework/rules/skills, SRS (`OBD-01..10` locked), System/Multi-Tenant/DB/API/Security docs, ADRs (`ADR-0001..0008`), Stage 5 review consolidation, Milestone 1 plan                                                                                                                                                                                                           | Project Owner final start approval for Milestone 1                                                     |
| **Milestone 1**            | Multi-Tenant Foundation & Auth                        | PostgreSQL `retail_erp_dev` (`MMK`/scale `0` pilot seed) + shadow DB + RLS roles, Prisma 7 `platform` + core `business` tables (`idempotency_records`, `audit_logs`, RBAC), `UnitOfWork` + `PlatformUnitOfWork`, Staff email/password + Platform Super-Admin + Portal Phone/Passcode auth, Admin-only Next.js `(auth)`/`(admin)` shells, OpenAPI export & `@retail-erp/api-client`, real PostgreSQL RLS isolation test suite, green CI | 100% pass on real PostgreSQL RLS isolation tests via `retail_erp_app`                                  |
| **Milestone 2**            | Catalog, Units, Inventory & Procurement               | Categories, brands, units, product-specific unit conversions (`roll -> meter -> piece`), branch inventory (`reserved_quantity`), immutable `inventory_movements`, stock adjustments (`unit_cost`), suppliers, purchases (partial receiving + WAC + AP)                                                                                                                                                                                 | Financial/quantity unit conversion, `FOR UPDATE` concurrency & RLS tests green                         |
| **Milestone 3**            | Sales, POS, Pricing, Invoicing, Payments & Receipts   | Counter POS (`sale_items` parked carts + `POST /sales/calculate`), catalog vs actual price preservation + effective cumulative discount ceiling, sequential numbering (`SELECT ... FOR UPDATE`), invoice immutability triggers, N:M `payment_allocations`, split-tender receipts, `sales_returns` & `customer_credits`, Web Admin ERP screens                                                                                          | Atomic checkout, immutability trigger, idempotency `409` & Playwright E2E green                        |
| **Milestone 4**            | Customer Portal Backend, Loyalty, Storage & Migration | Customer Portal `/api/v1/portal/*` APIs + Phone/Passcode `customer_users` dual RLS, configurable loyalty rules, point lots & idempotent ledger, S3 `StoragePort` + `file_attachments`, `import_batches`, historical manual invoice entry, Excel `.xlsx`/`.csv` import pipeline (dry-run preview + commit + ZIP-bomb/formula sanitization)                                                                                              | Dual-layer `tenant_id + customer_id` portal RLS tests & historical zero-stock/zero-loyalty tests green |
| **Milestone 5**            | Expenses, Business Reports & Production Hardening     | Expense categories/entries with attachments, AR/AP aging, sales/margin/inventory/loyalty reports, observability, load & security pen-test readiness, optional Redis/BullMQ activation                                                                                                                                                                                                                                                  | Measured `p95 < 250ms` POS check; zero Critical/High security findings; staging rehearsal passed       |
| **Milestone 6**            | Native Flutter Mobile App (`apps/mobile`)             | Flutter 3.47 Clean Architecture app (iOS/Android only): **M6A** Staff POS/inventory/receipts (depends on M3) and **M6B** Mobile Customer Portal UI with Phone + Passcode login (depends on M4)                                                                                                                                                                                                                                         | `dart format`, `flutter analyze`, widget/a11y tests, offline `Idempotency-Key` retry verified          |
| **Release & Pilot Launch** | Production Cutover & Shop Onboarding                  | `retail_erp_prod` provisioning, backup/PITR verification, pilot shop catalog/opening-stock/paper-invoice import, manual owner deployment approval                                                                                                                                                                                                                                                                                      | Explicit Project Owner approval & healthy `/api/v1/health/ready`                                       |

---

## Detailed Sequencing Dependencies

```mermaid
flowchart LR
    P0["Phase 0: Architecture & Plan"] --> M1["Milestone 1: Multi-Tenant Auth & RLS Foundation"]
    M1 --> M2["Milestone 2: Catalog, Unit Conversions, Inventory & Purchases"]
    M2 --> M3["Milestone 3: Sales/POS, Invoices, Payments, Receipts & Returns"]
    M3 --> M4["Milestone 4: Customer Portal, Loyalty, Storage & Historical Migration"]
    M4 --> M5["Milestone 5: Expenses, Reports & Production Hardening"]
    M3 --> M6A["Milestone 6A: Flutter Mobile Staff POS"]
    M4 --> M6B["Milestone 6B: Flutter Mobile Customer Portal"]
    M6A --> M6B
    M5 --> Pilot["Production Pilot Cutover (Owner Approved)"]
    M6B --> Pilot
```
