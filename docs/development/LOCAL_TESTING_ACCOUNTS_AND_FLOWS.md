# Local Testing Accounts, Phone Setup & Testing Flow Guide

> [!IMPORTANT]
> This guide documents **development/local seeded accounts** (`retail_erp_dev`) for Web ERP (`http://localhost:3000`) and Flutter Mobile (`apps/mobile`). Never use dev credentials (`DevAdmin#2026!`, `246810`) in staging or production.

---

## 1. Quick Credentials Directory (`Duwun Star` Pilot Shop)

All **Duwun Star** (`ဓူ၀ံကြယ် လျှပ်စစ်နှင့် အီလက်ထရောနစ် ပစ္စည်းဆိုင်`) accounts share the dev password **`DevAdmin#2026!`** (staff) or passcode **`246810`** (customer) after running `corepack pnpm --filter @retail-erp/api prisma:seed`.

### 1.1 Staff & Admin Accounts (Web ERP + Mobile Staff Mode)

| Role                             | Name                             | Email                      | Password         | Workspaces Assigned                                                         | Where to Sign In                                                        |
| :------------------------------- | :------------------------------- | :------------------------- | :--------------- | :-------------------------------------------------------------------------- | :---------------------------------------------------------------------- |
| **Owner** (`Admin`)              | `U Aung Kyaw (Duwun Star Owner)` | `owner@duwun-star.local`   | `DevAdmin#2026!` | `duwun-star` (`LIVE`), `duwun-star-uat` (`UAT`), `duwun-star-demo` (`DEMO`) | Web `/login/admin` · Mobile **Staff** tab                               |
| **Manager** (`Admin + POS`)      | `Daw Thandar (Shop Manager)`     | `manager@duwun-star.local` | `DevAdmin#2026!` | `duwun-star` (`LIVE`), `duwun-star-uat` (`UAT`), `duwun-star-demo` (`DEMO`) | Web `/login/admin` or `/login/staff` · Mobile **Staff** tab             |
| **Cashier** (`POS Counter Only`) | `Ko Min Htet (Cashier)`          | `cashier@duwun-star.local` | `DevAdmin#2026!` | `duwun-star` (`LIVE`), `duwun-star-uat` (`UAT`), `duwun-star-demo` (`DEMO`) | Web `/login/staff` _(blocked on `/login/admin`)_ · Mobile **Staff** tab |

> [!TIP]
> On **Mobile Staff tab**, leaving **Shop Code (Optional)** blank logs you into workspace selection where you can pick **Duwun Star (`LIVE`)**, **Duwun Star — UAT Sandbox (`UAT`)**, or **Duwun Star — Demo Workspace (`DEMO`)**. Enter `duwun-star-demo` directly if you want rich sample products and stock immediately.

### 1.2 Customer Portal Accounts (Mobile Customer Tab Only)

Per `ADR-0008`, Customer Portal login exists **exclusively on Mobile** (never on Web).

| Shop Workspace                      | Shop Code (`tenantSlug`) | Customer Name            | Phone         | Passcode | Sample Data Included                                |
| :---------------------------------- | :----------------------- | :----------------------- | :------------ | :------- | :-------------------------------------------------- |
| **Duwun Star Demo** _(Recommended)_ | `duwun-star-demo`        | `ဦးကျော်မင်း (လျှပ်စစ်ကန်ထရိုက်)` | `09400000001` | `246810` | Invoices, receipts, credit balance & loyalty points |
| **Duwun Star UAT**                  | `duwun-star-uat`         | `ဦးကျော်မင်း (လျှပ်စစ်ကန်ထရိုက်)` | `09400000001` | `246810` | Catalog + contractor profile for clean UAT testing  |
| **Pilot Electronics** _(Baseline)_  | `pilot-electronics`      | `U Kyaw Contractor`      | `09250000001` | `246810` | Baseline regression tenant data                     |

### 1.3 Additional Baseline Accounts

- **Pilot Electronics Owner**: `owner@pilot-electronics.local` / `DevAdmin#2026!` (workspace `pilot-electronics`)
- **Platform Super-Admin** _(API/CLI only)_: `superadmin@retail-erp.local` / `DevAdmin#2026!` (`platformRole: SUPER_ADMIN`)

---

## 2. Workspaces Comparison (`LIVE` vs `UAT` vs `DEMO`)

| Workspace Slug    | Mode   | Purpose                        | Inventory & Transactions                                   | Resettable from Settings?      |
| :---------------- | :----- | :----------------------------- | :--------------------------------------------------------- | :----------------------------- |
| `duwun-star`      | `LIVE` | Production shop setup          | Clean slate (branches & shop settings ready)               | **No** (`403` blocked)         |
| `duwun-star-uat`  | `UAT`  | Safe end-to-end owner/staff QA | Bilingual products + opening stock + 1 contractor          | Yes (Owner only: `RESET UAT`)  |
| `duwun-star-demo` | `DEMO` | Showcase & walkthrough         | Full bilingual catalog, sales, receipts, expenses, loyalty | Yes (Owner only: `RESET DEMO`) |

---

## 3. Physical Phone Wi-Fi Testing & In-App Error Logs

### Why `"Unable to reach server"` Happens & How It Is Fixed

1. `10.0.2.2:4000` only works inside an Android Emulator, while `localhost:4000` on a phone refers to the phone itself.
2. On the same Wi-Fi LAN, the Mac backend must listen on `0.0.0.0:4000` and Android debug builds must permit debug cleartext HTTP (`http://<MAC_LAN_IP>:4000`).

### Checking or Changing Server URL & Reading Error Logs on the Phone

1. Open the app on your phone and either:
   - Tap the **Settings (`tune`) button** in the top-right corner -> **Server & Error Logs**, or
   - Tap **`View Error Logs & Server Settings`** right beneath any login error message.
2. Check your Mac's current Wi-Fi IP (`ipconfig getifaddr en0`) and enter `http://<YOUR_MAC_LAN_IP>:4000` in **Dev Server URL** (not available in release builds, which enforce `https://`).
3. Tap **Save**, then **Test Connection** to verify `GET /api/v1/health` returns `200 OK` + round-trip latency in `ms`.
4. Filter logs by **`All`**, **`Errors`**, or **`HTTP`**, or tap **Copy** to share redacted diagnostics (all `password`, `passcode`, `accessToken`, `refreshToken`, `authorization`, and `cookie` values are automatically replaced with `[REDACTED]`).

> [!NOTE]
> If your Mac Wi-Fi IP changes later, you can update it immediately inside **Server & Error Logs** without reinstalling the APK—or use wireless `adb reverse tcp:4000 tcp:4000` and set the Dev Server URL to `http://localhost:4000`.

---

## 4. Role-Based Login & Surface Routing Diagram

```mermaid
flowchart TD
    Start["User Opens Duwun Star ERP"] --> Surface{"Platform Surface"}

    Surface -->|"Web Portal (:3000)"| WebTabs{"Select Web Login Mode"}
    WebTabs -->|"Admin / Owner (/login/admin)"| WebAdminAuth["Email + Password -> /api/v1/auth/staff/login"]
    WebAdminAuth --> CheckAdmin{"Has Management Permissions?"}
    CheckAdmin -->|"Yes (Owner / Manager)"| WebDash["Web Shop Overview (/admin)"]
    CheckAdmin -->|"No (Cashier Only)"| CashierReject["Auto Logout + Preserve Email -> 1-Click Switch to Staff Login"]

    WebTabs -->|"Staff / Cashier (/login/staff)"| WebStaffAuth["Email + Password -> /api/v1/auth/staff/login"]
    WebStaffAuth --> CheckPOS{"Has sales.create?"}
    CheckPOS -->|"Yes (Cashier / Counter Staff)"| WebPOS["Web POS Counter (/admin/pos)"]
    CheckPOS -->|"View Only"| WebDash

    Surface -->|"Flutter Mobile App (iOS / Android)"| MobileTabs{"Select Mobile Tab"}
    MobileTabs -->|"Staff Tab"| MobStaffAuth["Work Email + Password + Optional Shop Code"]
    MobStaffAuth --> CheckTenant{"Workspace Selected?"}
    CheckTenant -->|"Blank & Multi-Workspace"| TenantPicker["Workspace Picker (/select-tenant: LIVE / UAT / DEMO)"]
    TenantPicker --> MobStaffShell["Staff Mobile Shell (/staff/pos, Inventory, Invoices, Receipts)"]
    CheckTenant -->|"Shop Code Entered / Single Tenant"| MobStaffShell

    MobileTabs -->|"Customer Tab"| MobCustAuth["Shop Code + Phone (09400000001) + Passcode (246810)"]
    MobCustAuth -->|"Token Audience: CUSTOMER"| MobCustPortal["Customer Portal (/portal: Overview, Invoices, Receipts, Loyalty)"]
```

---

## 5. Recommended End-to-End Testing Flow Diagram

```mermaid
flowchart TD
    F1["Step 1: Owner Login on Web (/login/admin)"] --> F2["Step 2: Switch to UAT or DEMO Workspace & Customize Shop Profile (/admin/settings)"]
    F2 --> F3["Verify Burmese/EN UI, Dark Mode, & View & Display Dropdown"]
    F3 --> F4["Step 3: Cashier Login on Web (/login/staff -> cashier@duwun-star.local)"]
    F4 --> F5["Confirm Cashier Rejection Guard on /login/admin + POS Quick Pay (KBZPay/WavePay & Change Due) + Receipt"]
    F5 --> F6["Step 4: Self-Service Profile & Password Check (/admin/profile)"]
    F6 --> F7["Step 5: Open Mobile App (Same Wi-Fi) -> Verify Health via Server & Error Logs"]
    F7 --> F8["Step 6: Mobile Staff Tab -> Login owner/cashier -> Select duwun-star-demo -> Create Mobile POS Sale & Inspect Invoices/Receipts"]
    F8 --> F9["Step 7: Mobile Customer Tab -> Login 09400000001 / 246810 on duwun-star-demo -> Check Balance, Invoices, Receipts & Loyalty"]
    F9 --> F10["Step 8: Owner Web Review -> Check Activity Logs (/admin/audit-logs) & Reports -> Optional RESET DEMO"]
```

---

## 6. Quick Manual QA Checklist

1. **Web Admin (`/login/admin` -> `owner@duwun-star.local`)**:
   - Edit **Shop Settings -> Shop Profile & Receipt Branding** (KBZPay/WavePay receiver numbers, Burmese shop name, receipt header/footer notes) and inspect **Live Receipt Header Preview**.
   - Test top-right **`View & Display`** dropdown (`Sidebar` / `Top Menu` / `Tiles`, `Light` / `Dark` / `System`, `EN` / `မြန်မာ`) and reload to verify PostgreSQL persistence.
2. **Web Cashier Guard (`/login/admin` -> `cashier@duwun-star.local`)**:
   - Confirm `/login/admin` declines Admin login, keeps email filled, and **`Switch to Staff / Cashier Login`** navigates to `/login/staff`, landing straight on `/admin/pos`.
   - Complete a split/over-tender checkout (`Cash` or `KBZPay / WavePay`) and verify printed receipt metadata.
3. **Mobile Connectivity & Diagnostics (`apps/mobile`)**:
   - Open **Settings gear -> Server & Error Logs**, run **Test Connection** (`200 OK`), intentionally test a bad password or wrong URL to verify sanitized error logs + **`Copy`**, then sign in cleanly as Staff (`cashier@duwun-star.local`, Shop Code `duwun-star-demo`) and Customer (`duwun-star-demo`, `09400000001`, `246810`).
