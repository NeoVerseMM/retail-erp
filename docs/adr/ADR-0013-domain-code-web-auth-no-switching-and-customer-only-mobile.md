# ADR-0013: Domain-Code Staff Web Auth, No In-App Switching, and Customer-Only Flutter App

**Status:** Accepted  
**Date:** 2026-11-25  
**Amends:** [ADR-0008](./ADR-0008-web-admin-only-and-mobile-customer-portal.md), [ADR-0009](./ADR-0009-duwun-star-erp-ux-server-preferences-workspaces-and-i18n.md)

## Context

Under [ADR-0009](./ADR-0009-duwun-star-erp-ux-server-preferences-workspaces-and-i18n.md), staff users could omit `tenantSlug` at login, switch between `LIVE`, `UAT`, and `DEMO` tenants inside the header/profile via `switch-tenant`, and reset `DEMO`/`UAT` workspaces via `POST /api/v1/settings/demo-workspace/reset`. Additionally, `apps/mobile` carried both a Customer Portal and Staff Mobile POS/Inventory screens.

Under the final Duwun Star Retail ERP direction:

1. Environments (`DEV`, `UAT`, `PROD`) are physically separated databases (`ADR-0012`), eliminating in-app `LIVE / UAT / DEMO` workspace switching and demo rotation.
2. Staff Web login requires explicit `Domain Code + Email + Password`, and staff needing access to another shop must log out and log in again with that shop's Domain Code.
3. Staff must use Next.js Web ERP only; customers must use the Flutter mobile app only, logging in with `Phone Number + Passcode` against a build-configured `TENANT_CODE` validated by the backend.

## Decision

1. **Staff Web Authentication (`Domain Code + Email + Password`)**:
   - `POST /api/v1/auth/staff/login` requires `domainCode` (normalized uppercase, e.g. `DUWUNSTAR`), `email`, and `password` (except explicit Platform Super-Admin console login).
   - Remove in-app domain/workspace switching (`POST /api/v1/auth/staff/switch-tenant`, `PRE_TENANT_STAFF` selection flows, and Web workspace switcher UI) and remove `POST /api/v1/settings/demo-workspace/reset` + `duwun-star-workspace-seed.ts` + Web `DemoResetDialog` / `EnvironmentBanner`.
   - Retain all other `ADR-0009` UX enhancements: 3 selectable Web ERP shells (`DRAWER`, `TOP_MENU`, `TILES`), Executive Dashboard, Light/Dark/System themes, server-persisted preferences (`platform.user_preferences`, `business.customer_user_preferences`), and full `EN` / `MY` bilingual localization + `nameSecondary`.

2. **Customer-Only Flutter Mobile Application (`apps/mobile`)**:
   - Remove all Staff Mobile screens, providers, routes, and offline POS queues (`apps/mobile/lib/features/staff/*`) plus the Staff login mode toggle from `main`.
   - Customer login requires only `Phone Number + Passcode`. `TENANT_CODE` (e.g. `DUWUNSTAR`) is supplied via Flutter build/environment configuration (`--dart-define=TENANT_CODE=DUWUNSTAR`) and **must be validated server-side** against `platform.tenants` + `platform.tenant_databases` before routing to the shop's Business Database.
   - Maintain strict JWT audience isolation (`retail-erp:staff`, `retail-erp:portal`, `retail-erp:platform`) and dual `tenant_id + customer_id` RLS enforcement.

## Consequences

- **Positive**:
  - Clear security and operational boundary between Staff Web ERP and Customer Flutter App.
  - Eliminates multi-tenant session switching complexity and accidental workspace leakage inside staff browsers.
  - Simplifies customer onboarding on mobile (customers never need to remember or type a shop Domain Code).
- **Negative / Trade-offs**:
  - Staff mobile POS workflows are permanently removed from `main` (mobile-responsive Web POS in `apps/web` serves tablet/phone browser staff usage instead).
  - Each white-label/customer mobile app build binds to its configured `TENANT_CODE`.
