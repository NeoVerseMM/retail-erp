# ADR-0025: Vela Multi-Shop Customer Wallet, Store Readiness & Two-App Mobile Roadmap

**Status:** Accepted  
**Date:** 2026-12-28  
**Amends:** [ADR-0013](./ADR-0013-domain-code-web-auth-no-switching-and-customer-only-mobile.md) (compile-time single-`TENANT_CODE` customer mobile build constraint)  
**Extends:** [ADR-0008](./ADR-0008-web-admin-only-and-mobile-customer-portal.md), [ADR-0012](./ADR-0012-separate-platform-and-per-shop-business-databases.md), [ADR-0022](./ADR-0022-hybrid-pooled-shards-and-tenant-promotion.md), [ADR-0023](./ADR-0023-web-only-liquid-mist-and-independent-flutter-design-system.md)

---

## Context

Under [ADR-0013](./ADR-0013-domain-code-web-auth-no-switching-and-customer-only-mobile.md), `apps/mobile` required a compile-time `--dart-define=TENANT_CODE=...` binding the Flutter binary to one single tenant shop (`DUWUNSTAR`). While workable for a single pilot shop, this architecture creates a hard commercial SaaS blocker on Apple App Store and Google Play:

1. **Apple Guideline 4.2.6 (Commercialized Templates / Spam):** Submitting separate cloned apps per tenant (*Duwun Star*, *Urban Cafe*, etc.) under one developer account violates Apple's template/spam rules and requires every tenant to own and pay for a separate Apple Developer Organization account.
2. **Customer Multi-Shop Experience:** A customer shopping at multiple Vela-powered merchants should manage all linked shops inside one consumer wallet app without installing 10 separate binaries.
3. **Store Compliance & Utility (Apple 4.2, 5.1.1(v), Privacy Manifest & Google Play Data Safety):** Shipping to public stores requires non-placeholder Liquid Glass / Adaptive / Monochrome icons, `PrivacyInfo.xcprivacy`, export compliance (`ITSAppUsesNonExemptEncryption`), privacy/support disclosure, self-service portal access deactivation, and tangible native utility (scannable Digital Member Pass + shareable receipt summaries).
4. **Future Offline POS & Staff Mobile Separation:** When Offline-First POS & Staff workflows are introduced (`Vela POS`), combining heavy SQLite/SQLCipher, camera barcode, and Bluetooth/LAN thermal printer SDKs inside the consumer Customer App would bloat the consumer binary, pollute permissions, and risk store review friction.

---

## Decision

1. **Platform Consumer & Merchant Brand Identity (`Vela` & `Vela POS`):**
   - Adopt **`Vela`** as the neutral multi-tenant SaaS consumer brand (preserving **Duwun Star** as flagship pilot Tenant #1, `domainCode = DUWUNSTAR`) and **`Vela POS`** for the upcoming dedicated Offline-First POS & Staff companion app.
   - Export production-ready layered SVGs (`assets/branding/vela/`) supporting Apple iOS 26 Icon Composer (`.icon` across Light, Dark, Clear Light, Clear Dark, Tinted Light, Tinted Dark) and Android 15/16 Adaptive + Monochrome `VectorDrawable`s (`108dp` canvas, `66dp` safe zone), with distinct center geometry (**4-point gold diamond spark** for `Vela` vs. **2×2 sky-cyan POS tile grid** for `Vela POS`).

2. **Multi-Shop Customer Wallet with Optional Enterprise White-Label Lock (`apps/mobile`):**
   - **Default SaaS Mode (`LOCKED_TENANT_CODE` unset):** Customers sign into participating shops using **Shop Code + Phone Number + Passcode**, maintain a local **My Shops** wallet, and switch cleanly between linked shops.
   - **Strict Per-Shop Cryptographic & Cache Isolation:** Each linked shop stores its access/refresh tokens under an isolated Keychain/Keystore slot (`vela_shop_<CODE>_*`). Switching shops invalidates in-flight `ApiClient` refresh epochs, clears active in-memory logs/filters, and relies on Riverpod `${tenantId}:${customerId}` scoping + server-verified `retail-erp:portal` JWTs and PostgreSQL `FORCE ROW LEVEL SECURITY`.
   - **Optional Enterprise White-Label Mode (`--dart-define=LOCKED_TENANT_CODE=<CODE>`):** Preserves single-shop builds for Enterprise clients publishing under their own Apple/Google Developer accounts.

3. **Self-Service Customer Portal Access Deactivation (`POST /api/v1/portal/me/deactivate-access`):**
   - Provide an authenticated `CUSTOMER` endpoint requiring `argon2id` passcode verification (executed outside the DB transaction) followed by a `SYSTEM`-scoped `UnitOfWork` transaction that sets `business.customer_users.is_active = false`, revokes all `business.customer_refresh_tokens`, and writes an immutable `audit_logs` entry (`CUSTOMER_PORTAL_SELF_DEACTIVATED`) while preserving immutable financial invoices, payments, receipts, and loyalty ledgers (`AGENTS.md` #7).

4. **Future Two-App Split (`mobile_core` + `Vela` + `Vela POS`):**
   - Keep `apps/mobile` strictly **Customer-only** (no staff POS screens, Internet-only permission). When Offline-First POS begins, extract shared Dart modules into a local Pub Workspace package (`mobile_core`) and build `Vela POS` as a separate Flutter application with isolated permissions and offline SQLite/hardware dependencies.

---

## Consequences

- **Positive:**
  - Scales to 1,000+ retail/cafe tenants under **one** App Store and Google Play listing for `Vela` with zero Apple 4.2.6 violations.
  - Preserves optional white-label Enterprise flavors from the exact same codebase.
  - Satisfies Apple 5.1.1(v) / Google Play Account Deletion and iOS Privacy Manifest requirements without violating immutable accounting history.
- **Negative / Trade-offs:**
  - Customers in multi-shop SaaS mode must enter their shop's `Shop Code` once per shop on initial sign-in (mitigated by saved **My Shops** wallet cards and future counter QR scan onboarding).
