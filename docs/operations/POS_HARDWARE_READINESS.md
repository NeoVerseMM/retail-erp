# Counter POS Hardware Readiness Guide — Duwun Star Operations

This guide covers counter tablet setup, 80mm/58mm thermal printing, optional HID barcode scanning, and checkout retry resilience for the Staff Admin ERP Web Portal (`/admin/pos` and `/counter`).

> **Hardware Validation Disclaimer:** Physical peripheral behavior depends on the specific Android tablet OS build, installed Android Print Service bridge, and barcode scanner HID firmware used at the shop counter. **Always perform an end-to-end test print and test scan on the actual counter hardware before go-live.**

---

## 1. Counter Android Tablet Setup (PWA / Kiosk Mode)

1. Open Chrome on the counter Android tablet and sign into `/counter` with **Terminal Binding** (`Domain Code` + Branch + Cash Drawer).
2. Tap Chrome menu (`⋮`) → **Add to Home screen** / **Install app** to launch the POS in full-screen PWA mode without browser chrome.
3. Staff switch shifts using their individual **Counter POS PIN** (`/counter`) rather than staying logged into an Owner account:
   - Landscape (`>= 1024px × 600px`) uses the two-pane workspace (catalog on left, live register + checkout dock on right).
   - Portrait / compact screens automatically switch to the bottom cart pill + full-height Cart / Pay sheet.
4. Enable Android **Screen Timeout ≥ 15–30 minutes** (or Guided Access / Kiosk screen pinning) during active shifts, and lock/switch staff immediately when stepping away from the counter.

---

## 2. 80mm / 58mm Thermal Receipt Printer Setup

The ERP prints invoices (`InvoicePrintDialog`) and customer credit payment receipts (`ReceiptPrintDialog`) via browser print stylesheets (`@page { margin: 4mm; }` and `.thermal-receipt-sheet[data-paper-width="80"|"58"|"210"]` in `apps/web/src/app/globals.css`).

> **Important:** The web application does **not** embed a direct WebUSB or raw Bluetooth ESC/POS driver. On Android tablets, browser `window.print()` relies on an installed Android Print Service plugin or ESC/POS print bridge app.

### Recommended Android Setup Steps

1. Pair the 80mm (or 58mm) thermal printer via Bluetooth or USB OTG/LAN.
2. Install and enable an **Android Print Service** compatible with your printer (e.g., the printer vendor's official Android Print Service plugin or an ESC/POS Android print bridge such as RawBT registered as an Android Print Service).
3. Configure the Android Print Service paper size to **80mm** (or **58mm**) continuous roll and disable extra header/footer chrome in the Android print preview.
4. In the POS print dialog (`InvoicePrintDialog` or `ReceiptPrintDialog`):
   - Select **80mm Thermal** (default), **58mm Thermal**, or **A4 Sheet** before clicking **Print**.
   - Original copy (#1) prints immediately and writes an immutable row to `business.document_print_logs`.
   - Subsequent reprints display `*** REPRINT #N ***` and require either `receipts.reprint` permission or a single-use **Manager PIN Approval** (`RECEIPT_REPRINT`).

---

## 3. USB / Bluetooth HID Barcode Scanner (Optional)

Most shop USB or Bluetooth barcode scanners operate in **HID Keyboard-Wedge** mode with an **Enter (`\r` / `\n`)** suffix:

1. Pair or plug in the scanner and verify in any plain text box that scanning a barcode outputs the digits followed immediately by `Enter`.
2. In `/admin/pos`, `useBarcodeScanner` listens for rapid HID keystroke bursts (`<= 65ms` inter-key interval, minimum length `4`, `Enter`-terminated) while automatically ignoring:
   - Modals (`dialog[open]`), numeric price/quantity inputs, and other editable controls.
   - Slow manual typing.
3. When focus is inside `#pos-catalog-search`, pressing `Enter` looks up exact SKU or barcode locally first and falls back to `GET /api/v1/products/lookup`:
   - **Single exact match:** Adds or increments the default selling unit directly in the cart.
   - **Multiple matches:** Opens `PosBarcodePickerModal` so the cashier can tap the right item.
4. **Products without manufacturer barcodes** (e.g., loose screws, nails, clips, bulk PVC accessories) remain searchable in `#pos-catalog-search` by SKU, English/Myanmar product name, or category pills.

---

## 4. Network Resilience & Checkout Idempotency

- POS checkout (`POST /api/v1/sales/checkout`) uses a **per-cart `Idempotency-Key`** (`nextCheckoutIdempotencyKey` in `apps/web/src/features/pos/pos-helpers.ts`).
- If counter Wi-Fi drops mid-request and the cashier taps **Complete Sale** again without altering the cart/tenders, the exact same `Idempotency-Key` is sent so the backend replays the original finalized sale instead of charging twice or deducting stock twice.
- Any modification to cart lines, customer, discount, or tender amounts mints a fresh `Idempotency-Key`.

---

## 5. Counter Cash Opening & Closing (Simple Cash Count Only)

- Counter shift opening and closing use **Simple Cash Count Only** (single physical cash total in MMK without per-denomination note entry).
- Drawers may configure a default opening float, and `END_OF_DAY` closings may record a designated next opening float; `actualClosingCash` is never auto-suggested or pre-filled as Expected Closing Cash.
- MMQR, KPay, Bank/Card, and Customer Credit sales remain excluded from physical drawer cash and are reconciled separately in the session summary and Daily Closing report.
