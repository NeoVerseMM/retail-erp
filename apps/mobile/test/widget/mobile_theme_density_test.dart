import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:mocktail/mocktail.dart';
import 'package:retail_erp_mobile/app.dart';
import 'package:retail_erp_mobile/core/di/core_providers.dart';
import 'package:retail_erp_mobile/core/offline/offline_checkout_queue.dart';
import 'package:retail_erp_mobile/core/preferences/preferences_models.dart';
import 'package:retail_erp_mobile/core/security/token_storage.dart';
import 'package:retail_erp_mobile/core/theme/app_theme.dart';
import 'package:retail_erp_mobile/core/theme/app_tokens.dart';
import 'package:retail_erp_mobile/core/widgets/app_widgets.dart';
import 'package:retail_erp_mobile/features/auth/domain/auth_models.dart';
import 'package:retail_erp_mobile/features/auth/domain/auth_repository.dart';
import 'package:retail_erp_mobile/features/staff/domain/staff_models.dart';
import 'package:retail_erp_mobile/features/staff/domain/staff_repository.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'a11y_test_helper.dart';

class _MockAuthRepository extends Mock implements AuthRepository {}

class _MockStaffRepository extends Mock implements StaffRepository {}

AuthSession _staffSession() => const AuthSession(
  actorType: AppActorType.staff,
  audience: 'staff_erp',
  requiresTenantSelection: false,
  user: AuthUser(id: 'u-1', fullName: 'Ko Min Htet', email: 'cashier@duwun.local'),
  tenant: AuthTenant(
    id: 't-1',
    slug: 'duwun-star-demo',
    name: 'Duwun Star — Demo',
    status: 'ACTIVE',
    workspaceMode: AppWorkspaceMode.demo,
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

  void stubDenseStaffData(_MockAuthRepository authRepo, _MockStaffRepository staffRepo) {
    when(() => authRepo.restoreSession()).thenAnswer((_) async => _staffSession());
    when(() => staffRepo.listBranches()).thenAnswer(
      (_) async => const [
        StaffBranch(
          id: 'b-1',
          code: 'MAIN',
          name: 'Main Showroom',
          isDefault: true,
          isActive: true,
        ),
      ],
    );
    when(() => staffRepo.listCustomers(search: any(named: 'search'))).thenAnswer(
      (_) async => const [
        StaffCustomer(
          id: 'c-1',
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
      (_) async => [
        for (var i = 1; i <= 6; i++)
          StaffProduct(
            id: 'prod-$i',
            sku: 'DW-SKU-0$i',
            name: 'Product $i',
            nameSecondary: 'ပစ္စည်း $i',
            baseUnitId: 'u-pcs',
            baseUnitCode: 'PCS',
            baseUnitAllowsDecimal: false,
            defaultSellingPrice: '${i * 2500}.0000',
            averageCost: '${i * 1800}.0000',
            taxRate: '0.00',
            isActive: true,
          ),
      ],
    );
    when(
      () => staffRepo.listInventory(
        branchId: any(named: 'branchId'),
        search: any(named: 'search'),
        lowStockOnly: any(named: 'lowStockOnly'),
      ),
    ).thenAnswer(
      (_) async => [
        for (var i = 1; i <= 4; i++)
          InventoryBalanceItem(
            id: 'ib-$i',
            branchId: 'b-1',
            branchCode: 'MAIN',
            branchName: 'Main Showroom',
            productId: 'prod-$i',
            sku: 'DW-SKU-0$i',
            productName: 'Stock Item $i',
            productNameSecondary: 'ကုန်ပစ္စည်း $i',
            baseUnitId: 'u-pcs',
            baseUnitCode: 'PCS',
            baseUnitAllowsDecimal: false,
            quantityOnHand: '${i * 4}.0000',
            reservedQuantity: '0.0000',
            averageCost: '${i * 1800}.0000',
            reorderLevel: '10.0000',
            isLowStock: i <= 2,
          ),
      ],
    );
    when(() => staffRepo.listInvoices(status: any(named: 'status'))).thenAnswer(
      (_) async => [
        for (var i = 1; i <= 6; i++)
          StaffInvoiceSummary(
            id: 'inv-$i',
            branchCode: 'MAIN',
            branchName: 'Main Showroom',
            customerCode: 'CUST-00$i',
            customerName: 'Customer $i',
            invoiceNumber: 'INV-2026-000$i',
            sourceType: 'LIVE_SALE',
            status: 'FINALIZED',
            issuedAt: '2026-11-23T10:0$i:00.000Z',
            grandTotal: '${i * 15000}.0000',
            paidTotal: '${i * 15000}.0000',
            outstandingAmount: '0.0000',
          ),
      ],
    );
    when(() => staffRepo.listReceipts()).thenAnswer(
      (_) async => [
        for (var i = 1; i <= 6; i++)
          StaffReceiptSummary(
            id: 'rcp-$i',
            paymentId: 'pay-$i',
            paymentNumber: 'PAY-2026-000$i',
            paymentMethod: i.isEven ? 'BANK_TRANSFER' : 'CASH',
            paymentStatus: 'POSTED',
            branchCode: 'MAIN',
            customerCode: 'CUST-00$i',
            customerName: 'Customer $i',
            receiptNumber: 'RCP-2026-000$i',
            issuedAt: '2026-11-23T11:0$i:00.000Z',
            amount: '${i * 10000}.0000',
          ),
      ],
    );
  }

  Widget buildApp(_MockAuthRepository authRepo, _MockStaffRepository staffRepo) {
    return ProviderScope(
      overrides: [
        authRepositoryProvider.overrideWithValue(authRepo),
        staffRepositoryProvider.overrideWithValue(staffRepo),
        tokenStorageProvider.overrideWithValue(InMemoryTokenStorage()),
        offlineQueueProvider.overrideWithValue(
          OfflineCheckoutQueue(prefsFactory: SharedPreferences.getInstance),
        ),
      ],
      child: const RetailErpApp(),
    );
  }

  test(
    'uses Royal Indigo & Periwinkle Sky tokens and 3-tier Deep Slate dark surface hierarchy',
    () {
      expect(AppPalette.lightPrimary, const Color(0xFF2D43D6));
      expect(AppPalette.darkPrimary, const Color(0xFF2D43D6));
      expect(AppPalette.lightAccent, const Color(0xFF2D43D6));
      expect(AppPalette.darkAccent, const Color(0xFF6898F9));

      expect(AppPalette.darkCanvas, isNot(AppPalette.darkSurface));
      expect(AppPalette.darkSurface, isNot(AppPalette.darkSurfaceSubtle));
      expect(
        AppPalette.darkCanvas.computeLuminance(),
        lessThan(AppPalette.darkSurface.computeLuminance()),
      );
      expect(
        AppPalette.darkSurface.computeLuminance(),
        lessThan(AppPalette.darkSurfaceSubtle.computeLuminance()),
      );

      final lightTheme = AppTheme.light();
      final darkTheme = AppTheme.dark();
      final darkMyTheme = AppTheme.dark(locale: AppLocaleCode.my);

      expect(lightTheme.colorScheme.primary, AppPalette.lightPrimary);
      expect(darkTheme.colorScheme.primary, AppPalette.darkPrimary);
      expect(lightTheme.navigationBarTheme.height, 62);
      expect(darkMyTheme.navigationBarTheme.height, 72);
    },
  );

  testWidgets(
    'high-density mobile layout fits 5+ POS/Invoice/Receipt rows & 3+ Stock rows on 390x844 in Light and Dark modes',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);
      addTearDown(tester.platformDispatcher.clearPlatformBrightnessTestValue);

      final handle = tester.ensureSemantics();
      try {
        final authRepo = _MockAuthRepository();
        final staffRepo = _MockStaffRepository();
        stubDenseStaffData(authRepo, staffRepo);

        tester.platformDispatcher.platformBrightnessTestValue = Brightness.light;
        await tester.pumpWidget(buildApp(authRepo, staffRepo));
        await tester.pumpAndSettle();

        // POS catalog density: 5th product fits within 844px viewport and card height < 110dp.
        expect(tester.getRect(find.text('Product 5')).bottom, lessThanOrEqualTo(844));
        final firstProductCard = find.ancestor(
          of: find.text('Product 1'),
          matching: find.byType(AppCard),
        );
        expect(tester.getSize(firstProductCard).height, lessThan(110));
        await expectAccessible(tester);

        // Dark mode POS accessibility
        tester.platformDispatcher.platformBrightnessTestValue = Brightness.dark;
        await tester.pumpAndSettle();
        await expectAccessible(tester);

        // Stock density: 3rd stock item fits comfortably in 844px viewport.
        await tester.tap(find.text('Stock'));
        await tester.pumpAndSettle();
        expect(tester.getRect(find.text('Stock Item 3')).bottom, lessThanOrEqualTo(844));
        await expectAccessible(tester);

        tester.platformDispatcher.platformBrightnessTestValue = Brightness.light;
        await tester.pumpAndSettle();
        await expectAccessible(tester);

        // Invoices density: 5th invoice fits within 844px viewport and card height < 110dp.
        await tester.tap(find.text('Invoices').last);
        await tester.pumpAndSettle();
        expect(tester.getRect(find.text('INV-2026-0005')).bottom, lessThanOrEqualTo(844));
        final firstInvoiceCard = find.ancestor(
          of: find.text('INV-2026-0001'),
          matching: find.byType(AppCard),
        );
        expect(tester.getSize(firstInvoiceCard).height, lessThan(110));
        await expectAccessible(tester);

        tester.platformDispatcher.platformBrightnessTestValue = Brightness.dark;
        await tester.pumpAndSettle();
        await expectAccessible(tester);

        // Receipts density: 5th receipt fits within 844px viewport and card height < 110dp.
        await tester.tap(find.text('Receipts').last);
        await tester.pumpAndSettle();
        expect(tester.getRect(find.text('RCP-2026-0005')).bottom, lessThanOrEqualTo(844));
        final firstReceiptCard = find.ancestor(
          of: find.text('RCP-2026-0001'),
          matching: find.byType(AppCard),
        );
        expect(tester.getSize(firstReceiptCard).height, lessThan(110));
        await expectAccessible(tester);

        tester.platformDispatcher.platformBrightnessTestValue = Brightness.light;
        await tester.pumpAndSettle();
        await expectAccessible(tester);
      } finally {
        handle.dispose();
      }
    },
  );

  testWidgets(
    'AppGlassSurface renders bounded BackdropFilter and falls back opaque on highContrast/disableAnimations',
    (tester) async {
      Future<void> pumpGlass({bool highContrast = false, bool disableAnimations = false}) {
        return tester.pumpWidget(
          MaterialApp(
            theme: AppTheme.light(),
            home: MediaQuery(
              data: MediaQueryData(
                highContrast: highContrast,
                disableAnimations: disableAnimations,
              ),
              child: const Scaffold(
                body: Center(
                  child: AppGlassSurface(
                    tier: AppGlassTier.floating,
                    child: Padding(padding: EdgeInsets.all(12), child: Text('Floating Cart')),
                  ),
                ),
              ),
            ),
          ),
        );
      }

      await pumpGlass();
      expect(find.byType(BackdropFilter), findsOneWidget);

      await pumpGlass(highContrast: true);
      expect(find.byType(BackdropFilter), findsNothing);

      await pumpGlass(disableAnimations: true);
      expect(find.byType(BackdropFilter), findsNothing);
    },
  );

  testWidgets('AppCard wires explicit semanticLabel into accessibility tree', (tester) async {
    final handle = tester.ensureSemantics();
    try {
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.light(),
          home: Scaffold(
            body: AppCard(
              semanticLabel: 'Invoice INV-1001',
              onTap: () {},
              child: const Text('INV-1001'),
            ),
          ),
        ),
      );
      expect(find.bySemanticsLabel(RegExp('Invoice INV-1001')), findsOneWidget);
    } finally {
      handle.dispose();
    }
  });

  testWidgets('AppTheme, AppButton, and AppSearchField enforce Global Rounded Geometry shapes', (
    tester,
  ) async {
    final lightTheme = AppTheme.light();
    expect(
      (lightTheme.cardTheme.shape! as RoundedRectangleBorder).borderRadius,
      BorderRadius.circular(18),
    );
    expect(
      (lightTheme.dialogTheme.shape! as RoundedRectangleBorder).borderRadius,
      BorderRadius.circular(24),
    );
    expect(
      (lightTheme.bottomSheetTheme.shape! as RoundedRectangleBorder).borderRadius,
      const BorderRadius.vertical(top: Radius.circular(28)),
    );
    expect(lightTheme.chipTheme.shape, isA<StadiumBorder>());
    expect(lightTheme.navigationBarTheme.indicatorShape, isA<StadiumBorder>());
    expect(
      (lightTheme.checkboxTheme.shape! as RoundedRectangleBorder).borderRadius,
      BorderRadius.circular(6),
    );

    final searchController = TextEditingController();
    addTearDown(searchController.dispose);

    await tester.pumpWidget(
      MaterialApp(
        theme: lightTheme,
        home: Scaffold(
          body: Column(
            children: <Widget>[
              AppButton(label: 'Checkout', onPressed: () {}),
              AppSearchField(
                label: 'Search catalog',
                controller: searchController,
                hintText: 'Search SKU',
              ),
            ],
          ),
        ),
      ),
    );

    final filledButton = tester.widget<FilledButton>(find.byType(FilledButton));
    expect(filledButton.style?.shape?.resolve(<WidgetState>{}), isA<StadiumBorder>());

    final searchField = tester.widget<TextField>(find.byType(TextField));
    expect(
      (searchField.decoration?.border as OutlineInputBorder?)?.borderRadius,
      BorderRadius.circular(9999),
    );
  });
}
