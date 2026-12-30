import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:mocktail/mocktail.dart';
import 'package:retail_erp_mobile/app.dart';
import 'package:retail_erp_mobile/core/di/core_providers.dart';
import 'package:retail_erp_mobile/core/preferences/preferences_models.dart';
import 'package:retail_erp_mobile/core/security/token_storage.dart';
import 'package:retail_erp_mobile/core/theme/app_theme.dart';
import 'package:retail_erp_mobile/core/theme/app_tokens.dart';
import 'package:retail_erp_mobile/core/widgets/app_widgets.dart';
import 'package:retail_erp_mobile/features/auth/domain/auth_models.dart';
import 'package:retail_erp_mobile/features/auth/domain/auth_repository.dart';
import 'package:retail_erp_mobile/features/portal/domain/portal_models.dart';
import 'package:retail_erp_mobile/features/portal/domain/portal_repository.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'a11y_test_helper.dart';

class _MockAuthRepository extends Mock implements AuthRepository {}

class _MockPortalRepository extends Mock implements PortalRepository {}

AuthSession _customerSession() => const AuthSession(
  actorType: AppActorType.customer,
  audience: 'retail-erp:portal',
  user: AuthUser(id: 'cu-1', fullName: 'U Kyaw Min', phone: '09400000001'),
  tenant: AuthTenant(
    id: 't-1',
    slug: 'duwun-star',
    domainCode: 'DUWUNSTAR',
    name: 'Duwun Star Electronic Shop',
    status: 'ACTIVE',
    defaultCurrency: 'MMK',
    currencyScale: 0,
    timezone: 'Asia/Yangon',
  ),
  customer: AuthCustomerSummary(
    id: 'c-1',
    code: 'CUST-0001',
    name: 'U Kyaw Min',
    phone: '09400000001',
  ),
);

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues(<String, Object>{});
  });

  void stubDensePortalData(_MockAuthRepository authRepo, _MockPortalRepository portalRepo) {
    when(() => authRepo.restoreSession()).thenAnswer((_) async => _customerSession());
    when(() => portalRepo.getProfile()).thenAnswer(
      (_) async => const PortalProfile(
        customerId: 'c-1',
        customerUserId: 'cu-1',
        tenantId: 't-1',
        tenantSlug: 'duwun-star',
        tenantName: 'Duwun Star Electronic Shop',
        defaultCurrency: 'MMK',
        currencyScale: 0,
        code: 'CUST-0001',
        name: 'U Kyaw Min',
        phone: '09400000001',
        creditLimit: '500000.0000',
        outstandingArBalance: '125000.0000',
        loyaltyBalance: '340.0000',
        isActive: true,
      ),
    );
    when(
      () => portalRepo.listInvoices(
        status: any(named: 'status'),
        unpaidOnly: any(named: 'unpaidOnly'),
        page: any(named: 'page'),
        limit: any(named: 'limit'),
      ),
    ).thenAnswer(
      (_) async => PortalPaginatedList<PortalInvoiceSummary>.singlePage([
        for (var i = 1; i <= 6; i++)
          PortalInvoiceSummary(
            id: 'inv-$i',
            invoiceNumber: 'INV-2026-000$i',
            sourceType: 'LIVE_SALE',
            status: 'FINALIZED',
            issuedAt: '2026-11-23T10:0$i:00.000Z',
            subtotal: '${i * 15000}.0000',
            discountTotal: '0.0000',
            taxTotal: '0.0000',
            grandTotal: '${i * 15000}.0000',
            paidTotal: '${i * 15000}.0000',
            creditedTotal: '0.0000',
            returnedTotal: '0.0000',
            outstandingAmount: '0.0000',
          ),
      ]),
    );
    when(
      () => portalRepo.listReceipts(
        page: any(named: 'page'),
        limit: any(named: 'limit'),
      ),
    ).thenAnswer(
      (_) async => PortalPaginatedList<PortalReceiptSummary>.singlePage([
        for (var i = 1; i <= 6; i++)
          PortalReceiptSummary(
            id: 'rcp-$i',
            paymentId: 'pay-$i',
            receiptNumber: 'RCP-2026-000$i',
            paymentNumber: 'PAY-2026-000$i',
            paymentMethod: i.isEven ? 'BANK_TRANSFER' : 'CASH',
            paymentStatus: 'POSTED',
            amount: '${i * 10000}.0000',
            issuedAt: '2026-11-23T11:0$i:00.000Z',
          ),
      ]),
    );
    when(
      () => portalRepo.getLoyalty(
        page: any(named: 'page'),
        limit: any(named: 'limit'),
      ),
    ).thenAnswer(
      (_) async => const PortalLoyaltySummary(
        currentBalance: '340.0000',
        lifetimeEarned: '500.0000',
        lifetimeRedeemed: '160.0000',
        totalItems: 1,
        transactions: [
          PortalLoyaltyTransaction(
            id: 'ltx-1',
            txType: 'EARN',
            pointsDelta: '50.0000',
            balanceAfter: '340.0000',
            referenceType: 'INVOICE',
            createdAt: '2026-11-23T10:00:00.000Z',
          ),
        ],
      ),
    );
  }

  Widget buildApp(_MockAuthRepository authRepo, _MockPortalRepository portalRepo) {
    return ProviderScope(
      overrides: [
        authRepositoryProvider.overrideWithValue(authRepo),
        portalRepositoryProvider.overrideWithValue(portalRepo),
        tokenStorageProvider.overrideWithValue(InMemoryTokenStorage()),
      ],
      child: const RetailErpApp(),
    );
  }

  test(
    'uses Royal Indigo & Periwinkle Sky tokens and neutral True Dark 4-tier surface hierarchy',
    () {
      expect(AppPalette.lightPrimary, const Color(0xFF2D43D6));
      expect(AppPalette.darkPrimary, const Color(0xFF2D43D6));
      expect(AppPalette.lightAccent, const Color(0xFF2D43D6));
      expect(AppPalette.darkAccent, const Color(0xFF8EA8FF));
      expect(AppPalette.lightCanvas, const Color(0xFFF3F5F9));
      expect(AppPalette.lightSurface, const Color(0xFFFFFFFF));
      expect(AppPalette.darkCanvas, const Color(0xFF0B0D12));
      expect(AppPalette.darkSurface, const Color(0xFF151821));
      expect(AppPalette.darkSurfaceSubtle, const Color(0xFF1E2230));
      expect(AppPalette.darkSurfaceElevated, const Color(0xFF222736));

      expect(AppPalette.darkCanvas, isNot(AppPalette.darkSurface));
      expect(AppPalette.darkSurface, isNot(AppPalette.darkSurfaceSubtle));
      expect(AppPalette.darkSurfaceSubtle, isNot(AppPalette.darkSurfaceElevated));
      expect(
        AppPalette.darkCanvas.computeLuminance(),
        lessThan(AppPalette.darkSurface.computeLuminance()),
      );
      expect(
        AppPalette.darkSurface.computeLuminance(),
        lessThan(AppPalette.darkSurfaceSubtle.computeLuminance()),
      );
      expect(
        AppPalette.darkSurfaceSubtle.computeLuminance(),
        lessThan(AppPalette.darkSurfaceElevated.computeLuminance()),
      );

      final lightTheme = AppTheme.light();
      final darkTheme = AppTheme.dark();
      final darkMyTheme = AppTheme.dark(locale: AppLocaleCode.my);

      expect(lightTheme.colorScheme.primary, AppPalette.lightPrimary);
      expect(lightTheme.scaffoldBackgroundColor, const Color(0xFFF3F5F9));
      expect(darkTheme.colorScheme.primary, AppPalette.darkPrimary);
      expect(darkTheme.scaffoldBackgroundColor, const Color(0xFF0B0D12));
      expect(lightTheme.navigationBarTheme.height, 68);
      expect(darkMyTheme.navigationBarTheme.height, 76);
    },
  );

  testWidgets(
    'high-density Customer Portal layout fits Invoice/Receipt cards cleanly on 390x844 in Light and Dark modes',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);
      addTearDown(tester.platformDispatcher.clearPlatformBrightnessTestValue);

      final handle = tester.ensureSemantics();
      try {
        final authRepo = _MockAuthRepository();
        final portalRepo = _MockPortalRepository();
        stubDensePortalData(authRepo, portalRepo);

        tester.platformDispatcher.platformBrightnessTestValue = Brightness.light;
        await tester.pumpWidget(buildApp(authRepo, portalRepo));
        await tester.pumpAndSettle();
        await expectAccessible(tester);

        tester.platformDispatcher.platformBrightnessTestValue = Brightness.dark;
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

        tester.platformDispatcher.platformBrightnessTestValue = Brightness.light;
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

        tester.platformDispatcher.platformBrightnessTestValue = Brightness.dark;
        await tester.pumpAndSettle();
        await expectAccessible(tester);
      } finally {
        handle.dispose();
      }
    },
  );

  testWidgets(
    'Material 3 AppTheme and AppBottomSheetScaffold render opaque surfaces with zero BackdropFilters',
    (tester) async {
      for (final ThemeData theme in <ThemeData>[
        AppTheme.light(),
        AppTheme.dark(),
        AppTheme.highContrastLight(),
        AppTheme.highContrastDark(),
      ]) {
        await tester.pumpWidget(
          MaterialApp(
            themeAnimationDuration: Duration.zero,
            theme: theme,
            home: Scaffold(
              appBar: AppBar(title: const Text('Customer Portal')),
              body: const Center(child: AppCard(child: Text('Opaque Content Card'))),
              bottomNavigationBar: NavigationBar(
                selectedIndex: 0,
                onDestinationSelected: (_) {},
                destinations: const <NavigationDestination>[
                  NavigationDestination(icon: Icon(Icons.home_outlined), label: 'Overview'),
                  NavigationDestination(icon: Icon(Icons.receipt_long_outlined), label: 'Invoices'),
                ],
              ),
            ),
          ),
        );
        await tester.pumpAndSettle();

        expect(find.byType(AppBar), findsOneWidget);
        expect(find.byType(NavigationBar), findsOneWidget);
        expect(find.byType(BackdropFilter), findsNothing);
      }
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
      BorderRadius.circular(20),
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
              AppButton(label: 'View Invoices', onPressed: () {}),
              AppSearchField(
                label: 'Search invoices',
                controller: searchController,
                hintText: 'Search number',
              ),
            ],
          ),
        ),
      ),
    );

    final buttonInkWell = tester.widget<InkWell>(
      find.descendant(of: find.byType(AppButton), matching: find.byType(InkWell)),
    );
    expect(buttonInkWell.customBorder, isA<StadiumBorder>());

    final searchPill = tester.widget<AnimatedContainer>(
      find.descendant(of: find.byType(AppSearchField), matching: find.byType(AnimatedContainer)),
    );
    expect((searchPill.decoration as BoxDecoration?)?.borderRadius, BorderRadius.circular(9999));
  });
}
