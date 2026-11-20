# Web Features (`apps/web/src/features`)

`apps/web` serves the **Staff Admin ERP Web Portal** exclusively (Customer Portal runs in the Flutter mobile app per `ADR-0008`).

Feature slices live under `src/features/`:

- `auth/` — Staff email/password login, tenant switching, session refresh, and RBAC route guard helpers.
- `admin/<feature>/` — Staff ERP screens (POS, catalog, inventory, purchases, customers, invoices, payments, receipts, loyalty, expenses, reports), TanStack Query hooks, Zod 4 form schemas, and UI components.

Rules:

- Never place core business calculations or authoritative permission logic inside Next.js.
- Consume `@retail-erp/api-client` and `@retail-erp/shared-utils` rather than duplicating DTOs or exact decimal math.
- Format default `MMK` monetary display with `0` decimals (`currency_scale = 0`) while preserving `NUMERIC(18, 4)` API strings.
