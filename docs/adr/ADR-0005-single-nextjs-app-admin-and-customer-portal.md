# ADR-0005: Single Next.js App Router Application for Admin ERP & Customer Portal

**Status:** Superseded by [ADR-0008](./ADR-0008-web-admin-only-and-mobile-customer-portal.md)  
**Date:** 2026-11-19

## Context

Originally planned to host both Staff Admin ERP (`(admin)`) and Customer Portal (`(portal)`) in `apps/web`. On 2026-11-19 (`OBD-05`), the Project Owner confirmed that customers will access the Customer Portal exclusively via the Flutter Mobile App (Phone + Passcode login) and the Next.js Web Application will serve strictly as the Staff Admin ERP Portal (email + password login).

## Decision (Historical)

1. Host both surfaces in `apps/web` using Next.js App Router route groups `(auth)`, `(admin)`, and `(portal)`.
2. Keep feature slices and API guards isolated.

## Consequences

Superseded prior to Milestone 1 implementation by [ADR-0008](./ADR-0008-web-admin-only-and-mobile-customer-portal.md).
