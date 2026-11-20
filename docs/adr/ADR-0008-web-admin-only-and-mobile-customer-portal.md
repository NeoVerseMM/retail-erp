# ADR-0008: Admin-Only Next.js Web Portal & Mobile-Only Customer Portal (`OBD-05`)

**Status:** Accepted  
**Date:** 2026-11-19  
**Supersedes:** [ADR-0005](./ADR-0005-single-nextjs-app-admin-and-customer-portal.md)

## Context

Initial architecture proposed hosting both Staff Admin ERP and Customer Portal inside `apps/web` via `(admin)` and `(portal)` route groups. During Phase 0 business decision sign-off (`OBD-05`), the Project Owner specified that:

1. The Next.js Web Application (`apps/web`) will operate exclusively as the **Staff Admin ERP Web Portal** using **email + password** authentication.
2. Customers will access their self-service **Customer Portal** (invoices, receipts, outstanding balances, loyalty ledger) exclusively via the native **Flutter Mobile Application (`apps/mobile`, iOS & Android)** using **Phone + Passcode** authentication.

## Decision

1. **Web Application (`apps/web`)**: Remove the `(portal)` route group from `apps/web`. Next.js App Router hosts strictly `(auth)` (email + password staff sign-in) and `(admin)` (Staff ERP modules, RBAC-guarded).
2. **Mobile Application (`apps/mobile`)**: Designate the Flutter iOS/Android app as the dedicated **Customer Portal** client (with optional staff POS/mobile workflows in Milestone 6A), authenticating customers via `POST /api/v1/auth/portal/login` (`tenantSlug` + normalized `phone` + `passcode`) and consuming `/api/v1/portal/*` using Bearer tokens + rotating `customer_refresh_tokens` stored in `flutter_secure_storage`.
3. **Backend API & Dual PostgreSQL RLS**: Keep `/api/v1/portal/*`, `retail-erp:portal` JWT audience isolation, and Pattern B/C dual `tenant_id + customer_id` `FORCE ROW LEVEL SECURITY` intact in `apps/api` and PostgreSQL so customer isolation remains enforced at the database layer regardless of client surface.
4. **Passcode Hardening**: Require minimum 6-digit passcodes hashed with `argon2id` (`business.customer_users.passcode_hash`), strict per-IP and per-`(tenant_id, phone)` `@nestjs/throttler` rate limits, and progressive account lockout (`failed_login_attempts`, `locked_until`).

## Consequences

- **Positive**: Eliminates web Customer Portal surface attack area (and removes web portal cookie/CSRF complexity), matches real customer behavior (phone + passcode on mobile), and simplifies `apps/web` layouts and E2E scope while preserving full backend RLS isolation.
- **Negative**: Customer UI delivery depends on Flutter mobile (`apps/mobile`) rather than a browser URL; backend `/api/v1/portal/*` APIs are ready in Milestone 4 ahead of mobile UI completion in Milestone 6B.

## Alternatives Considered

- **Dual Web `(admin)` + `(portal)` in Next.js (`ADR-0005`)**: Superseded per Project Owner's `OBD-05` product decision.
- **SMS OTP without Passcode**: Deferred until SMS gateway integration is prioritized; Phone + Passcode avoids per-OTP SMS cost and carrier delivery failures initially while remaining extensible later.
