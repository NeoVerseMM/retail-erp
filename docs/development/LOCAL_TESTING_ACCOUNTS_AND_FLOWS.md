# Local Testing Accounts, Phone Setup & Testing Flow Guide

> [!IMPORTANT]
> This guide documents **local development credentials** (`SEED_PROFILE=dev` on `duwunstar_platform_dev` + `duwunstardev`) for Web ERP (`http://localhost:3000`) and Flutter Customer Mobile (`apps/mobile`). Both `SEED_PROFILE=uat` and `SEED_PROFILE=prod` reject dev defaults (`DevAdmin#2026!`, `246810`, `JBSWY3DPEHPK3PXP`) and require explicit secrets in the target environment. Local DB testing is strictly distinct from deployed UAT acceptance and Production release verification.

---

## 1. Quick Credentials Directory (`Duwun Star` — Local `DEV` Defaults Only)

In `SEED_PROFILE=dev`, seeded accounts default to password **`DevAdmin#2026!`** (staff, or `SEED_ADMIN_PASSWORD`) and passcode **`246810`** (customer, or `SEED_CUSTOMER_PASSCODE`). On UAT and Production databases, operators inject environment-specific credentials via the secrets manager (`SEED_PROFILE=uat` / `SEED_PROFILE=prod`).

### 1.1 Staff & Admin Accounts (Web ERP `/login` ONLY — Requires `Domain Code`)

Enter **`Domain Code: DUWUNSTAR`** together with your email and password:

| Role                             | Name                             | Email                      | Password         | Where to Sign In                                               |
| :------------------------------- | :------------------------------- | :------------------------- | :--------------- | :------------------------------------------------------------- |
| **Shop Admin** (`Owner`)         | `Duwun Star Admin`               | `admin@duwunstar.com`      | `DevAdmin#2026!` | Web `/login` or `/login/admin` (`DEV`, `UAT`, `PROD`)          |
| **Owner** (`Admin`)              | `U Aung Kyaw (Duwun Star Owner)` | `owner@duwun-star.local`   | `DevAdmin#2026!` | Web `/login` or `/login/admin` (`DEV`, `UAT`, `PROD`)          |
| **Manager** (`Admin + POS`)      | `Daw Thandar (Shop Manager)`     | `manager@duwun-star.local` | `DevAdmin#2026!` | Web `/login/admin` or `/login/staff` (`DEV`, `UAT`)            |
| **Cashier** (`POS Counter Only`) | `Ko Min Htet (Cashier)`          | `cashier@duwun-star.local` | `DevAdmin#2026!` | Web `/login/staff` _(blocked on `/login/admin`; `DEV`, `UAT`)_ |

> [!NOTE]
> Per `ADR-0013`, there is **no in-app domain/workspace switcher**. Each environment (`DEV`, `UAT`, `PROD`) runs its own physically isolated database pair, and staff members accessing a different shop sign out and log back in with the other shop's `Domain Code`.

### 1.2 Customer Accounts (Flutter Mobile App ONLY — `Phone + Passcode`)

Per `ADR-0008` and `ADR-0013`, the Flutter mobile app is **strictly customer-only** and automatically sends its build-configured `TENANT_CODE` (`--dart-define=TENANT_CODE=DUWUNSTAR`):

| Environment DB | Backend `TENANT_CODE` | Customer Name            | Phone         | Passcode | Sample Data Included                                |
| :------------- | :-------------------- | :----------------------- | :------------ | :------- | :-------------------------------------------------- |
| `duwunstardev` | `DUWUNSTAR`           | `ဦးကျော်မင်း (လျှပ်စစ်ကန်ထရိုက်)` | `09400000001` | `246810` | Invoices, receipts, credit balance & loyalty points |
| `duwunstaruat` | `DUWUNSTAR`           | `ဦးကျော်မင်း (လျှပ်စစ်ကန်ထရိုက်)` | `09400000001` | `246810` | Clean UAT contractor profile for pre-prod testing   |

### 1.3 Automated E2E & Control-Plane Accounts (`DEV` Only)

- **Pilot Electronics Owner (`DEV` Playwright suite)**: Domain Code `PILOT`, `owner@pilot-electronics.local` / `DevAdmin#2026!`
- **Platform Super-Admin (`API/CLI`)**: `superadmin@retail-erp.local` / `DevAdmin#2026!` (`platformRole: SUPER_ADMIN`)

---

## 2. Six-Database Environment Matrix (`ADR-0012`)

| Environment     | Platform DB              | Business DB    | `SEED_PROFILE` | Seeded Content                                                         |
| :-------------- | :----------------------- | :------------- | :------------- | :--------------------------------------------------------------------- |
| **Development** | `duwunstar_platform_dev` | `duwunstardev` | `dev`          | Bilingual catalog + opening stock + PO/GRN/SINV + POS sales + expenses |
| **UAT**         | `duwunstar_platform_uat` | `duwunstaruat` | `uat`          | Bilingual electrical catalog + staff + customer portal user (0 txns)   |
| **Production**  | `duwunstar_platform`     | `duwunstar`    | `prod`         | Branches, RBAC, units, sequences, Shop Admin/Owner (`0` demo records)  |

---

## 3. Role-Based Login & Surface Routing Diagram

```mermaid
flowchart TD
    Start["User Opens Duwun Star ERP"] --> Surface{"Platform Surface"}

    Surface -->|"Next.js Web Portal (:3000)"| WebTabs{"Select Web Login Mode"}
    WebTabs -->|"Admin / Owner (/login/admin)"| WebAdminAuth["Domain Code (DUWUNSTAR) + Email + Password -> /api/v1/auth/staff/login"]
    WebAdminAuth --> CheckAdmin{"Has Management Permissions?"}
    CheckAdmin -->|"Yes (Admin / Owner / Manager)"| WebDash["Web Shop Overview (/admin)"]
    CheckAdmin -->|"No (Cashier Only)"| CashierReject["Auto Logout + Preserve Domain & Email -> Switch to Staff Login"]

    WebTabs -->|"Staff / Cashier (/login/staff)"| WebStaffAuth["Domain Code (DUWUNSTAR) + Email + Password -> /api/v1/auth/staff/login"]
    WebStaffAuth --> CheckPOS{"Has sales.create?"}
    CheckPOS -->|"Yes (Cashier / Counter Staff)"| WebPOS["Web POS Counter (/admin/pos)"]
    CheckPOS -->|"View Only"| WebDash

    Surface -->|"Flutter Mobile App (iOS / Android — Customer Only)"| MobCustAuth["Phone (09400000001) + Passcode (246810) + build TENANT_CODE=DUWUNSTAR"]
    MobCustAuth -->|"Token Audience: retail-erp:portal"| MobCustPortal["Customer Portal (Profile, Invoices, Receipts, Loyalty)"]
```

---

## 4. Recommended End-to-End Verification Checklist

1. **Web Admin (`/login/admin` -> `DUWUNSTAR` / `admin@duwunstar.com`)**:
   - Inspect **Dashboard** (`Shop Overview`), **Catalog** (`DW-CBL-25` product attachment & `M:N` suppliers), **Purchases** (`PO-2026-00001`, `GRN-2026-00001`, `SINV-2026-00001`), and **Settings -> Shop Profile**.
   - Test top-right user menu (`Sidebar` / `Top Menu` / `Tiles`, `Light` / `Dark`, `EN` / `မြန်မာ`) and verify PostgreSQL preference persistence across reload.
2. **Web Cashier Guard (`/login/admin` -> `DUWUNSTAR` / `cashier@duwun-star.local`)**:
   - Confirm `/login/admin` declines Admin login, preserves `Domain Code` and `Email`, and **`Switch to Staff / Cashier Login`** navigates to `/login/staff`, landing straight on `/admin/pos`.
3. **Customer-Only Mobile (`apps/mobile`, `--dart-define=TENANT_CODE=DUWUNSTAR`)**:
   - Verify only customer login (`Phone + Passcode`, zero domain input, zero staff screens) and inspect personal invoices, receipts, and loyalty balance (`09400000001` / `246810`).
