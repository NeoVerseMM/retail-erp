import 'package:flutter/semantics.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:mocktail/mocktail.dart';
import 'package:retail_erp_mobile/app.dart';
import 'package:retail_erp_mobile/core/di/core_providers.dart';
import 'package:retail_erp_mobile/core/errors/app_failure.dart';
import 'package:retail_erp_mobile/core/l10n/app_l10n.dart';
import 'package:retail_erp_mobile/core/offline/offline_checkout_queue.dart';
import 'package:retail_erp_mobile/core/preferences/preferences_models.dart';
import 'package:retail_erp_mobile/core/router/app_router.dart';
import 'package:retail_erp_mobile/core/security/token_storage.dart';
import 'package:retail_erp_mobile/core/widgets/app_widgets.dart';
import 'package:retail_erp_mobile/features/auth/domain/auth_models.dart';
import 'package:retail_erp_mobile/features/auth/domain/auth_repository.dart';
import 'package:retail_erp_mobile/features/staff/domain/staff_models.dart';
import 'package:retail_erp_mobile/features/staff/domain/staff_repository.dart';
import 'package:retail_erp_mobile/features/staff/presentation/staff_pos_checkout_sheet.dart';
import 'package:retail_erp_mobile/features/staff/presentation/staff_pos_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'a11y_test_helper.dart';

class MockAuthRepository extends Mock implements AuthRepository {}

class MockStaffRepository extends Mock implements StaffRepository {}

AuthSession _staffSession() => const AuthSession(
  actorType: AppActorType.staff,
  audience: 'staff_erp',
  requiresTenantSelection: false,
  user: AuthUser(id: 'u-1', fullName: 'Kyaw Thu', email: 'owner@demo.local'),
  tenant: AuthTenant(
    id: 't-1',
    slug: 'demo-shop',
    name: 'Demo Electronics',
    status: 'ACTIVE',
    defaultCurrency: 'MMK',
    currencyScale: 0,
    timezone: 'Asia/Yangon',
  ),
  permissions: <String>['sales.create', 'inventory.adjust'],
);

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues(<String, Object>{});
  });

  void stubStaff(MockAuthRepository authRepo, MockStaffRepository staffRepo) {
    when(() => authRepo.restoreSession()).thenAnswer((_) async => _staffSession());
    when(() => staffRepo.listBranches()).thenAnswer(
      (_) async => const [
        StaffBranch(
          id: 'branch-1',
          code: 'MAIN',
          name: 'Main Shop',
          isDefault: true,
          isActive: true,
        ),
      ],
    );
    when(() => staffRepo.listCustomers(search: any(named: 'search'))).thenAnswer(
      (_) async => const [
        StaffCustomer(
          id: 'cust-walkin',
          code: 'WALKIN',
          name: 'Walk-In Customer',
          isWalkIn: true,
          isActive: true,
          outstandingArBalance: '0.0000',
        ),
      ],
    );
    when(() => staffRepo.listCategories()).thenAnswer((_) async => const []);
    when(() => staffRepo.getShopProfile()).thenAnswer((_) async => null);
    when(() => staffRepo.listProducts(search: any(named: 'search'))).thenAnswer(
      (_) async => const [
        StaffProduct(
          id: 'prod-1',
          sku: 'LED-9W',
          name: 'LED Bulb 9W',
          baseUnitId: 'unit-pcs',
          baseUnitCode: 'PCS',
          baseUnitAllowsDecimal: false,
          defaultSellingPrice: '5000.0000',
          averageCost: '3200.0000',
          taxRate: '0.00',
          isActive: true,
        ),
      ],
    );
    when(
      () => staffRepo.calculateCart(
        branchId: any(named: 'branchId'),
        customerId: any(named: 'customerId'),
        items: any(named: 'items'),
      ),
    ).thenAnswer(
      (_) async => const CalculatedCartPreview(
        branchId: 'branch-1',
        customerId: 'cust-walkin',
        customerIsWalkIn: true,
        catalogSubtotal: '5000.0000',
        subtotal: '5000.0000',
        discountTotal: '0.0000',
        taxTotal: '0.0000',
        grandTotal: '5000.0000',
        effectiveDiscountPercent: '0.00',
        requiresDiscountOverride: false,
        lines: [
          CalculatedCartLine(
            productId: 'prod-1',
            sku: 'LED-9W',
            unitId: 'unit-pcs',
            unitCode: 'PCS',
            descriptionSnapshot: 'LED Bulb 9W',
            quantity: '1.0000',
            actualUnitPrice: '5000.0000',
            lineTotal: '5000.0000',
            availableBranchStock: '12.0000',
            hasSufficientStock: true,
          ),
        ],
      ),
    );
    when(
      () => staffRepo.listInventory(
        branchId: any(named: 'branchId'),
        search: any(named: 'search'),
        lowStockOnly: any(named: 'lowStockOnly'),
      ),
    ).thenAnswer(
      (_) async => const [
        InventoryBalanceItem(
          id: 'invb-1',
          branchId: 'branch-1',
          branchCode: 'MAIN',
          branchName: 'Main Shop',
          productId: 'prod-1',
          sku: 'LED-9W',
          productName: 'LED Bulb 9W',
          baseUnitId: 'unit-pcs',
          baseUnitCode: 'PCS',
          baseUnitAllowsDecimal: false,
          quantityOnHand: '4.0000',
          reservedQuantity: '0.0000',
          averageCost: '3200.0000',
          reorderLevel: '5.0000',
          isLowStock: true,
        ),
      ],
    );
    when(() => staffRepo.listInvoices(status: any(named: 'status'))).thenAnswer(
      (_) async => const [
        StaffInvoiceSummary(
          id: 'inv-1',
          branchCode: 'MAIN',
          branchName: 'Main Shop',
          customerCode: 'WALKIN',
          customerName: 'Walk-In Customer',
          invoiceNumber: 'INV-2026-0001',
          sourceType: 'LIVE_SALE',
          status: 'FINALIZED',
          issuedAt: '2026-11-20T10:00:00.000Z',
          grandTotal: '5000.0000',
          paidTotal: '5000.0000',
          outstandingAmount: '0.0000',
        ),
      ],
    );
    when(() => staffRepo.getInvoiceDetail('inv-1')).thenAnswer(
      (_) async => const StaffInvoiceDetail(
        id: 'inv-1',
        branchCode: 'MAIN',
        branchName: 'Main Shop',
        customerCode: 'WALKIN',
        customerName: 'Walk-In Customer',
        invoiceNumber: 'INV-2026-0001',
        sourceType: 'LIVE_SALE',
        status: 'FINALIZED',
        issuedAt: '2026-11-20T10:00:00.000Z',
        subtotal: '5000.0000',
        discountTotal: '0.0000',
        taxTotal: '0.0000',
        grandTotal: '5000.0000',
        paidTotal: '5000.0000',
        outstandingAmount: '0.0000',
        items: [
          StaffInvoiceItem(
            id: 'item-1',
            descriptionSnapshot: 'LED Bulb 9W',
            unitCode: 'PCS',
            quantity: '1.0000',
            actualUnitPrice: '5000.0000',
            discountAmount: '0.0000',
            taxAmount: '0.0000',
            lineTotal: '5000.0000',
          ),
        ],
      ),
    );
    when(() => staffRepo.listReceipts()).thenAnswer(
      (_) async => const [
        StaffReceiptSummary(
          id: 'rcp-1',
          paymentId: 'pay-1',
          paymentNumber: 'PAY-2026-0001',
          paymentMethod: 'CASH',
          paymentStatus: 'POSTED',
          branchCode: 'MAIN',
          customerCode: 'WALKIN',
          customerName: 'Walk-In Customer',
          receiptNumber: 'RCP-2026-0001',
          issuedAt: '2026-11-20T10:05:00.000Z',
          amount: '5000.0000',
        ),
      ],
    );
    when(() => staffRepo.getReceiptDetail('rcp-1')).thenAnswer(
      (_) async => const StaffReceiptDetail(
        id: 'rcp-1',
        paymentId: 'pay-1',
        paymentNumber: 'PAY-2026-0001',
        paymentMethod: 'CASH',
        paymentStatus: 'POSTED',
        branchCode: 'MAIN',
        customerCode: 'WALKIN',
        customerName: 'Walk-In Customer',
        receiptNumber: 'RCP-2026-0001',
        issuedAt: '2026-11-20T10:05:00.000Z',
        amount: '5000.0000',
        branchName: 'Main Shop',
        tenantName: 'Demo Electronics',
        defaultCurrency: 'MMK',
        currencyScale: 0,
        allocatedInvoices: [
          StaffReceiptAllocation(
            invoiceId: 'inv-1',
            invoiceNumber: 'INV-2026-0001',
            allocatedAmount: '5000.0000',
          ),
        ],
      ),
    );
  }

  Widget buildApp(
    MockAuthRepository authRepo,
    MockStaffRepository staffRepo, {
    double textScale = 1.0,
  }) {
    return ProviderScope(
      overrides: [
        authRepositoryProvider.overrideWithValue(authRepo),
        staffRepositoryProvider.overrideWithValue(staffRepo),
        tokenStorageProvider.overrideWithValue(InMemoryTokenStorage()),
        offlineQueueProvider.overrideWithValue(
          OfflineCheckoutQueue(prefsFactory: SharedPreferences.getInstance),
        ),
      ],
      child: MediaQuery(
        data: MediaQueryData(textScaler: TextScaler.linear(textScale)),
        child: const RetailErpApp(),
      ),
    );
  }

  testWidgets(
    'POS queues offline checkout on NetworkFailure and replays with preserved Idempotency-Key',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);
      final handle = tester.ensureSemantics();
      try {
        final authRepo = MockAuthRepository();
        final staffRepo = MockStaffRepository();
        stubStaff(authRepo, staffRepo);

        // Pure redirect check enforces staff audience boundary away from customer portal.
        expect(
          redirectForAuthState(AsyncData<AuthSession?>(_staffSession()), '/portal'),
          '/staff/pos',
        );

        String? capturedKey;
        when(
          () => staffRepo.checkout(
            idempotencyKey: any(named: 'idempotencyKey'),
            payload: any(named: 'payload'),
          ),
        ).thenAnswer((invocation) {
          capturedKey = invocation.namedArguments[#idempotencyKey] as String;
          throw const NetworkFailure();
        });

        await tester.pumpWidget(buildApp(authRepo, staffRepo, textScale: 2.0));
        await tester.pumpAndSettle();

        final posListView = find.descendant(
          of: find.byType(StaffPosScreen),
          matching: find.byType(ListView),
        );

        await tester.dragUntilVisible(find.text('Add'), posListView, const Offset(0, -250));
        await tester.pumpAndSettle();
        await tester.tap(find.text('Add'));
        await tester.pumpAndSettle();

        await tester.dragUntilVisible(
          find.text('Review & Checkout'),
          posListView,
          const Offset(0, -300),
        );
        await tester.pumpAndSettle();
        await tester.tap(find.text('Review & Checkout'));
        await tester.pumpAndSettle();
        await expectAccessible(tester);

        await tester.ensureVisible(find.text('Complete Sale'));
        await tester.pumpAndSettle();
        await tester.tap(find.text('Complete Sale'));
        await tester.pumpAndSettle();

        final closeBtn = find.widgetWithText(FilledButton, 'Close');
        await tester.ensureVisible(closeBtn);
        await tester.tap(closeBtn);
        await tester.pumpAndSettle();

        expect(capturedKey, isNotNull);
        await tester.dragUntilVisible(
          find.text('1 queued offline checkout'),
          posListView,
          const Offset(0, 300),
        );
        await tester.pumpAndSettle();
        expect(find.text('1 queued offline checkout'), findsOneWidget);
        await expectAccessible(tester);

        when(
          () => staffRepo.checkout(
            idempotencyKey: any(named: 'idempotencyKey'),
            payload: any(named: 'payload'),
          ),
        ).thenAnswer(
          (_) async => const StaffCheckoutResponse(
            saleNumber: 'SAL-1',
            invoice: StaffInvoiceDetail(
              id: 'inv-new',
              branchCode: 'MAIN',
              branchName: 'Main Shop',
              customerCode: 'WALKIN',
              customerName: 'Walk-In Customer',
              invoiceNumber: 'INV-NEW',
              sourceType: 'LIVE_SALE',
              status: 'FINALIZED',
              issuedAt: '2026-11-20T12:00:00.000Z',
              subtotal: '5000.0000',
              discountTotal: '0.0000',
              taxTotal: '0.0000',
              grandTotal: '5000.0000',
              paidTotal: '5000.0000',
              outstandingAmount: '0.0000',
            ),
          ),
        );

        await tester.dragUntilVisible(find.text('Sync Now'), posListView, const Offset(0, 300));
        await tester.pumpAndSettle();
        await tester.tap(find.text('Sync Now'));
        await tester.pumpAndSettle();

        verify(
          () => staffRepo.checkout(
            idempotencyKey: capturedKey!,
            payload: any(named: 'payload'),
          ),
        ).called(2);
        await tester.dragUntilVisible(
          find.textContaining('Synced 1 queued checkout'),
          posListView,
          const Offset(0, 300),
        );
        await tester.pumpAndSettle();
        expect(find.textContaining('Synced 1 queued checkout'), findsOneWidget);
      } finally {
        handle.dispose();
      }
    },
  );

  testWidgets(
    'inventory stock adjustment submits UUID Idempotency-Key & all staff screens pass a11y at 2.0x scale',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);
      addTearDown(tester.platformDispatcher.clearPlatformBrightnessTestValue);
      final handle = tester.ensureSemantics();
      try {
        final authRepo = MockAuthRepository();
        final staffRepo = MockStaffRepository();
        stubStaff(authRepo, staffRepo);

        when(
          () => staffRepo.adjustStock(
            idempotencyKey: any(named: 'idempotencyKey'),
            branchId: 'branch-1',
            productId: 'prod-1',
            reasonCode: 'COUNT_CORRECTION',
            quantityDelta: '-1',
            unitCost: any(named: 'unitCost'),
            notes: any(named: 'notes'),
          ),
        ).thenAnswer((_) async {});

        tester.platformDispatcher.platformBrightnessTestValue = Brightness.light;
        await tester.pumpWidget(buildApp(authRepo, staffRepo, textScale: 2.0));
        await tester.pumpAndSettle();
        await expectAccessible(tester);

        // Add product to cart, verify POS cart & dark mode, plus Quantity Dialog a11y.
        final posListView = find.descendant(
          of: find.byType(StaffPosScreen),
          matching: find.byType(ListView),
        );
        await tester.dragUntilVisible(find.text('Add'), posListView, const Offset(0, -250));
        await tester.pumpAndSettle();
        expect(
          tester
              .getSemantics(find.bySemanticsLabel('Add LED Bulb 9W to cart'))
              .getSemanticsData()
              .hasAction(SemanticsAction.tap),
          isTrue,
        );
        await tester.tap(find.text('Add'));
        await tester.pumpAndSettle();

        tester.platformDispatcher.platformBrightnessTestValue = Brightness.dark;
        await tester.pumpAndSettle();
        await expectAccessible(tester);

        await tester.dragUntilVisible(
          find.widgetWithText(OutlinedButton, '1'),
          posListView,
          const Offset(0, -250),
        );
        await tester.pumpAndSettle();
        expect(
          tester
              .getSemantics(find.bySemanticsLabel('Edit quantity for LED Bulb 9W, 1 PCS'))
              .getSemanticsData()
              .hasAction(SemanticsAction.tap),
          isTrue,
        );
        await tester.tap(find.widgetWithText(OutlinedButton, '1'));
        await tester.pumpAndSettle();
        await expectAccessible(tester);
        await tester.tap(find.text('Cancel'));
        await tester.pumpAndSettle();

        // Check Stock tab and _StockAdjustSheet accessibility.
        await tester.tap(find.text('Stock'));
        await tester.pumpAndSettle();
        expect(find.text('LED Bulb 9W'), findsOneWidget);
        await expectAccessible(tester);

        await tester.dragUntilVisible(
          find.text('Adjust Stock'),
          find.byType(ListView).last,
          const Offset(0, -250),
        );
        await tester.pumpAndSettle();
        await tester.tap(find.text('Adjust Stock'));
        await tester.pumpAndSettle();
        await expectAccessible(tester);

        // Target the Quantity Delta field inside the bottom sheet cleanly.
        final deltaField = find.descendant(
          of: find.widgetWithText(AppTextField, 'Quantity Delta (PCS)'),
          matching: find.byType(TextFormField),
        );
        await tester.enterText(deltaField, '-1');
        await tester.ensureVisible(find.text('Submit'));
        await tester.tap(find.text('Submit'));
        await tester.pumpAndSettle();

        verify(
          () => staffRepo.adjustStock(
            idempotencyKey: any(named: 'idempotencyKey', that: isNotEmpty),
            branchId: 'branch-1',
            productId: 'prod-1',
            reasonCode: 'COUNT_CORRECTION',
            quantityDelta: '-1',
            unitCost: any(named: 'unitCost'),
            notes: any(named: 'notes'),
          ),
        ).called(1);

        // Check Staff Invoices + Detail & Staff Receipts + Detail in light mode.
        tester.platformDispatcher.platformBrightnessTestValue = Brightness.light;
        await tester.tap(find.text('Invoices').last);
        await tester.pumpAndSettle();
        await expectAccessible(tester);

        await tester.tap(find.text('INV-2026-0001').first);
        await tester.pumpAndSettle();
        await expectAccessible(tester);
        await tester.pageBack();
        await tester.pumpAndSettle();

        await tester.tap(find.text('Receipts').last);
        await tester.pumpAndSettle();
        await expectAccessible(tester);

        await tester.tap(find.text('RCP-2026-0001').first);
        await tester.pumpAndSettle();
        await expectAccessible(tester);
      } finally {
        handle.dispose();
      }
    },
  );

  testWidgets(
    'LIVE shell badge, category chips, 2-step PosCheckoutSheet (wallets + exact Decimal change) & enriched receipt',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);
      addTearDown(tester.platformDispatcher.clearPlatformBrightnessTestValue);
      final handle = tester.ensureSemantics();
      try {
        final authRepo = MockAuthRepository();
        final staffRepo = MockStaffRepository();
        stubStaff(authRepo, staffRepo);

        when(() => authRepo.restoreSession()).thenAnswer(
          (_) async => const AuthSession(
            actorType: AppActorType.staff,
            audience: 'staff_erp',
            requiresTenantSelection: false,
            user: AuthUser(id: 'u-1', fullName: 'Kyaw Thu', email: 'owner@demo.local'),
            tenant: AuthTenant(
              id: 't-1',
              slug: 'duwun-live',
              name: 'Duwun Star',
              nameSecondary: 'ဓူဝံကြယ်',
              status: 'ACTIVE',
              workspaceMode: AppWorkspaceMode.live,
              defaultCurrency: 'MMK',
              currencyScale: 0,
              timezone: 'Asia/Yangon',
            ),
            permissions: <String>['sales.create', 'inventory.adjust'],
          ),
        );

        when(() => staffRepo.listCategories()).thenAnswer(
          (_) async => const [
            StaffCategory(id: 'cat-light', tenantId: 't-1', name: 'Lighting', isActive: true),
            StaffCategory(id: 'cat-cable', tenantId: 't-1', name: 'Cables', isActive: true),
          ],
        );
        when(() => staffRepo.listProducts(search: any(named: 'search'))).thenAnswer(
          (_) async => const [
            StaffProduct(
              id: 'prod-1',
              sku: 'LED-9W',
              name: 'LED Bulb 9W',
              categoryId: 'cat-light',
              categoryName: 'Lighting',
              baseUnitId: 'unit-pcs',
              baseUnitCode: 'PCS',
              baseUnitAllowsDecimal: false,
              defaultSellingPrice: '5000.0000',
              averageCost: '3200.0000',
              taxRate: '0.00',
              isActive: true,
            ),
            StaffProduct(
              id: 'prod-2',
              sku: 'DW-CBL',
              name: '2.5mm Cable',
              categoryId: 'cat-cable',
              categoryName: 'Cables',
              baseUnitId: 'unit-roll',
              baseUnitCode: 'ROLL',
              baseUnitAllowsDecimal: false,
              defaultSellingPrice: '85000.0000',
              averageCost: '70000.0000',
              taxRate: '0.00',
              isActive: true,
            ),
          ],
        );
        when(() => staffRepo.getShopProfile()).thenAnswer(
          (_) async => const StaffShopProfile(
            tenantId: 't-1',
            slug: 'duwun-live',
            name: 'Duwun Star',
            nameSecondary: 'ဓူဝံကြယ်',
            workspaceMode: 'LIVE',
            defaultCurrency: 'MMK',
            currencyScale: 0,
            timezone: 'Asia/Yangon',
            phone: '09777000111',
            address: 'Hlaing Township, Yangon',
            kbzPayPhone: '09777111222',
            kbzPayName: 'U Zaw Min',
            wavePayPhone: '09444555666',
          ),
        );
        when(() => staffRepo.getReceiptDetail('rcp-1')).thenAnswer(
          (_) async => const StaffReceiptDetail(
            id: 'rcp-1',
            paymentId: 'pay-1',
            paymentNumber: 'PAY-2026-0001',
            paymentMethod: 'BANK_TRANSFER',
            paymentStatus: 'POSTED',
            branchCode: 'MAIN',
            branchName: 'Main Showroom',
            customerCode: 'WALKIN',
            customerName: 'Walk-In Customer',
            tenantName: 'Duwun Star',
            tenantNameSecondary: 'ဓူဝံကြယ်',
            receiptNumber: 'RCP-2026-0001',
            issuedAt: '2026-11-20T10:05:00.000Z',
            amount: '5000.0000',
            defaultCurrency: 'MMK',
            currencyScale: 0,
            shopTagline: 'ဓူဝံကြယ်',
            shopPhone: '09777000111',
            shopAddress: 'Hlaing Township, Yangon',
            kbzPayPhone: '09777111222',
            kbzPayName: 'U Zaw Min',
            wavePayPhone: '09444555666',
            receiptHeaderNote: 'Official Duwun Receipt',
          ),
        );
        when(
          () => staffRepo.checkout(
            idempotencyKey: any(named: 'idempotencyKey'),
            payload: any(named: 'payload'),
          ),
        ).thenAnswer(
          (_) async => const StaffCheckoutResponse(
            saleNumber: 'SAL-LIVE-1',
            invoice: StaffInvoiceDetail(
              id: 'inv-1',
              branchCode: 'MAIN',
              branchName: 'Main Showroom',
              customerCode: 'WALKIN',
              customerName: 'Walk-In Customer',
              invoiceNumber: 'INV-2026-0001',
              sourceType: 'LIVE_SALE',
              status: 'FINALIZED',
              issuedAt: '2026-11-23T08:00:00.000Z',
              subtotal: '5000.0000',
              discountTotal: '0.0000',
              taxTotal: '0.0000',
              grandTotal: '5000.0000',
              paidTotal: '5000.0000',
              outstandingAmount: '0.0000',
            ),
          ),
        );

        tester.platformDispatcher.platformBrightnessTestValue = Brightness.light;
        await tester.pumpWidget(buildApp(authRepo, staffRepo, textScale: 1.0));
        await tester.pumpAndSettle();

        // LIVE badge sits compactly inside AppBar without the full-width top banner stripe.
        expect(find.text('LIVE'), findsOneWidget);
        expect(find.bySemanticsLabel(AppL10n.en.workspaceLiveDesc), findsOneWidget);
        expect(find.textContaining('duwun-live'), findsNothing);

        // Filter by Lighting category chip -> hides Cables product cleanly.
        expect(find.text('2.5mm Cable'), findsOneWidget);
        await tester.tap(find.text('Lighting'));
        await tester.pumpAndSettle();
        expect(find.text('LED Bulb 9W'), findsOneWidget);
        expect(find.text('2.5mm Cable'), findsNothing);

        // Add product -> catalog card highlights and displays inline stepper + sticky bar.
        await tester.tap(find.text('Add'));
        await tester.pumpAndSettle();
        expect(find.text('1 in cart'), findsOneWidget);
        expect(find.text('1 item'), findsOneWidget);
        expect(find.text('Review & Checkout'), findsOneWidget);
        expect(find.bySemanticsLabel('1 item, 5,000 MMK'), findsOneWidget);
        expect(
          tester
              .getSemantics(find.widgetWithText(FilledButton, 'Review & Checkout'))
              .getSemanticsData()
              .hasAction(SemanticsAction.tap),
          isTrue,
        );

        // Open Step 2 PosCheckoutSheet via sticky bar.
        await tester.tap(find.text('Review & Checkout'));
        await tester.pumpAndSettle();
        expect(find.byType(PosCheckoutSheet), findsOneWidget);
        await expectAccessible(tester);

        // Switch to KBZPay / WavePay / Bank -> inline shop receiver wallets appear.
        await tester.ensureVisible(find.text(AppL10n.en.paymentBankTransfer));
        await tester.tap(find.text(AppL10n.en.paymentBankTransfer));
        await tester.pumpAndSettle();
        expect(find.text(AppL10n.en.shopWalletReceiverTitle), findsOneWidget);
        expect(find.text('KBZPay (U Zaw Min)'), findsOneWidget);
        expect(find.text('09777111222'), findsOneWidget);
        expect(find.text('09444555666'), findsOneWidget);

        // Switch back to Cash -> tap Exact chip -> enter 10000 -> Change Due 5,000 MMK.
        await tester.ensureVisible(find.text(AppL10n.en.paymentCash));
        await tester.tap(find.text(AppL10n.en.paymentCash));
        await tester.pumpAndSettle();
        final exactChip = find.textContaining(AppL10n.en.exactAmountLabel);
        await tester.ensureVisible(exactChip);
        await tester.tap(exactChip);
        await tester.pumpAndSettle();
        expect(find.text('0 MMK'), findsWidgets);

        final cashField = find.descendant(
          of: find.widgetWithText(AppTextField, AppL10n.en.cashTenderedOptionalLabel),
          matching: find.byType(TextFormField),
        );
        await tester.enterText(cashField, '10000');
        await tester.pumpAndSettle();
        expect(find.text(AppL10n.en.changeDueLabel), findsOneWidget);
        expect(find.text('5,000 MMK'), findsWidgets);

        // Complete sale and close confirmation sheet.
        await tester.ensureVisible(find.text(AppL10n.en.completeSaleLabel));
        await tester.tap(find.text(AppL10n.en.completeSaleLabel));
        await tester.pumpAndSettle();
        expect(
          find.descendant(
            of: find.byType(PosCheckoutSheet),
            matching: find.text(AppL10n.en.viewInvoiceLabel),
          ),
          findsOneWidget,
        );

        final closeBtn = find.widgetWithText(OutlinedButton, AppL10n.en.closeTooltip);
        await tester.ensureVisible(closeBtn);
        await tester.tap(closeBtn);
        await tester.pumpAndSettle();

        // Check enriched StaffReceiptDetailScreen in Dark Mode.
        tester.platformDispatcher.platformBrightnessTestValue = Brightness.dark;
        await tester.tap(find.text('Receipts').last);
        await tester.pumpAndSettle();
        await tester.tap(find.text('RCP-2026-0001').first);
        await tester.pumpAndSettle();

        expect(find.text('KBZPay / WavePay / Bank'), findsOneWidget);
        expect(find.text('09777000111'), findsOneWidget);
        expect(find.textContaining('Hlaing Township, Yangon'), findsOneWidget);
        expect(find.text('09777111222 (U Zaw Min)'), findsOneWidget);
        expect(find.text('09444555666'), findsOneWidget);
        expect(find.text('Official Duwun Receipt'), findsOneWidget);
        // shopTagline matching tenantNameSecondary must NOT duplicate.
        expect(find.text('ဓူဝံကြယ်'), findsOneWidget);
        await expectAccessible(tester);
      } finally {
        handle.dispose();
      }
    },
  );
}
