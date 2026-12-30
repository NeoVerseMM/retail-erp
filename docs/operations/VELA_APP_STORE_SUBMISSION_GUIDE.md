# Vela — Apple App Store & Google Play Submission Guide

Complete pre-submission checklist, release build commands, and reviewer templates for publishing **Vela** (`apps/mobile`) to the **Apple App Store** and **Google Play Store**.

---

## 1. Pre-Upload One-Time Decisions (Cannot Be Changed After Publishing!)

1. **Application / Bundle IDs (Configured for Testing — Freely Editable Before First Public Store Upload):**
   - `Vela` (Customer App): `com.duwunstar.vela` (configured in `apps/mobile/android/app/build.gradle.kts` and `apps/mobile/ios/Runner.xcodeproj/project.pbxproj`; overridable via `-PappApplicationId=...`).
   - `Vela POS` (Staff & Offline POS App): `com.duwunstar.velapos` (configured in `apps/mobile_pos/android/app/build.gradle.kts` and `apps/mobile_pos/ios/Runner.xcodeproj/project.pbxproj`).
   - Both IDs can be updated freely during development/testing; lock your final domain-owned IDs only before publishing your first live App Store / Google Play production listing.
2. **Host Public Legal URLs (Required by Both Stores):**
   - **Privacy Policy URL** (e.g., `https://<yourdomain>/privacy`)
   - **Support URL** (e.g., `https://<yourdomain>/support`)
   - **Web Account Deletion Request URL** (required for Google Play Data Safety, e.g., `https://<yourdomain>/account-deletion`)
   - Pass all three via `--dart-define` in release builds so the in-app **Privacy & Legal** sheet shows live copyable URLs.
3. **Optional iOS 26 Native `.icon` Bundle (Xcode Icon Composer):**
   - Legacy `AppIcon.appiconset` (all 19 opaque PNGs) is already installed in `apps/mobile/ios/Runner/Assets.xcassets/AppIcon.appiconset/`.
   - For native iOS 26 dynamic Liquid Glass (`Default`, `Dark`, `Clear Light`, `Clear Dark`, `Tinted`), open **Xcode Icon Composer** and import the layered SVGs from `assets/branding/vela/vela/icon-composer/` (`bg-light.svg`, `bg-dark.svg`, `fg-star.svg`, `fg-core-gem.svg`, `mono-silhouette.svg`) as documented in `assets/branding/vela/README.md`.

---

## 2. Production Release Build Commands

### Multi-Shop SaaS Release (Default — Public `Vela` App)

```bash
cd apps/mobile

# Android App Bundle (.aab) for Google Play Console
flutter build appbundle --release \
  -PrequireReleaseSigning=true \
  -PappApplicationId=com.<yourdomain>.vela \
  --dart-define=API_BASE_URL=https://api.<yourdomain> \
  --dart-define=PRIVACY_POLICY_URL=https://<yourdomain>/privacy \
  --dart-define=SUPPORT_URL=https://<yourdomain>/support \
  --dart-define=ACCOUNT_DELETION_URL=https://<yourdomain>/account-deletion \
  --dart-define=APP_VERSION=1.0.0+1

# iOS Archive (.ipa) for App Store Connect
flutter build ipa --release \
  --dart-define=API_BASE_URL=https://api.<yourdomain> \
  --dart-define=PRIVACY_POLICY_URL=https://<yourdomain>/privacy \
  --dart-define=SUPPORT_URL=https://<yourdomain>/support \
  --dart-define=ACCOUNT_DELETION_URL=https://<yourdomain>/account-deletion \
  --dart-define=APP_VERSION=1.0.0+1
```

### Optional Enterprise Single-Shop White-Label Build (Client's Own Developer Account)

Add `--dart-define=LOCKED_TENANT_CODE=DUWUNSTAR` (hides Shop Code field and Multi-Shop switcher):

```bash
flutter build appbundle --release \
  -PrequireReleaseSigning=true \
  -PappApplicationId=com.<clientdomain>.rewards \
  --dart-define=API_BASE_URL=https://api.<yourdomain> \
  --dart-define=LOCKED_TENANT_CODE=DUWUNSTAR
```

---

## 3. Store Listing Metadata & Review Notes Templates

### App Categories (Important!)
- **Primary Category:** `Shopping` (Apple) / `Shopping` or `Lifestyle` (Google Play).
- **Do NOT select `Finance`** — Vela is a retail loyalty, receipt, and customer pass companion, not a bank/lending/crypto product.

### Apple App Store Connect — App Review Notes Template (Guideline 2.1 / 3.2 / 4.2)

> **Demo Account for Reviewers:**
> - **Shop Code:** `DUWUNSTAR` *(or your live demo tenant code)*
> - **Phone Number:** `<demo_customer_phone>`
> - **Passcode:** `<demo_6_digit_passcode>`
>
> **How Users Obtain Accounts:**
> Vela is a multi-merchant retail rewards and digital receipt wallet used by customers of participating shops. Shop staff enable Customer Portal access in-store for consenting customers using the customer's phone number and a 6–12 digit passcode. No in-app payments or digital subscriptions occur in this app.
>
> **Key Features to Verify:**
> 1. Sign in with the demo credentials above (or tap **How to get access?** / **Privacy & Legal** before signing in).
> 2. View account balance, recent invoices, and tap the **Member Pass** QR icon to display the scannable Code-128 counter membership pass.
> 3. Open an invoice or receipt and tap **Copy summary** to export a formatted receipt summary.
> 4. Open **Preferences** (top-right avatar) to switch language (`EN` / `မြန်မာ`), theme (`Light` / `Dark` / `System`), manage **My Shops**, view **Privacy & Legal**, or test **Deactivate Portal Access** *(please do not deactivate the shared reviewer demo account unless testing with a throwaway demo customer)*.

### Google Play Console — Data Safety Declaration Summary

| Question | Answer |
| :--- | :--- |
| Does your app collect or share any required user data types? | **Yes** (Collects only; **Does NOT share** with third parties) |
| Data collected | **Phone number** & **User IDs** (Customer Code / Portal User ID) — strictly for **App Functionality** & **Account Management** |
| Is data encrypted in transit? | **Yes** (HTTPS enforced via `usesCleartextTraffic="false"` and release `https://` startup guard) |
| Do you provide a way for users to request that their data is deleted? | **Yes** — In-app **Preferences → Deactivate Portal Access** (`POST /api/v1/portal/me/deactivate-access`) + Web deletion request URL (note that statutory tax/accounting invoices are retained by the merchant as required by law). |
| Advertising / Tracking SDKs? | **None** (`NSPrivacyTracking = false`) |

---

## 4. Screenshot Capture Tip (Android `FLAG_SECURE`)

Release Android builds enable `WindowManager.LayoutParams.FLAG_SECURE` (`MainActivity.kt`) to prevent sensitive balance screenshots in the OS app switcher. Capture Google Play store listing screenshots from a **debug/profile build** or an **iOS Simulator / Android Emulator** seeded with realistic demo data.
