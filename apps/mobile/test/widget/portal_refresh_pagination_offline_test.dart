import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:mocktail/mocktail.dart';
import 'package:retail_erp_mobile/app.dart';
import 'package:retail_erp_mobile/core/di/core_providers.dart';
import 'package:retail_erp_mobile/core/errors/app_failure.dart';
import 'package:retail_erp_mobile/core/l10n/app_l10n.dart';
import 'package:retail_erp_mobile/core/preferences/preferences_models.dart';
import 'package:retail_erp_mobile/core/preferences/preferences_repository.dart';
import 'package:retail_erp_mobile/core/security/token_storage.dart';
import 'package:retail_erp_mobile/core/widgets/app_widgets.dart';
import 'package:retail_erp_mobile/features/auth/domain/auth_models.dart';
import 'package:retail_erp_mobile/features/auth/domain/auth_repository.dart';
import 'package:retail_erp_mobile/features/portal/domain/portal_models.dart';
import 'package:retail_erp_mobile/features/portal/domain/portal_repository.dart';
import 'package:retail_erp_mobile/features/portal/presentation/portal_invoices_screen.dart';
import 'package:retail_erp_mobile/features/portal/presentation/portal_loyalty_screen.dart';
import 'package:retail_erp_mobile/features/portal/presentation/portal_receipts_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'a11y_test_helper.dart';

class _MockAuthRepository extends Mock implements AuthRepository {}

class _MockPortalRepository extends Mock implements PortalRepository {}

class _MockPreferencesRepository extends Mock implements PreferencesRepository {}

AuthSession _customerSession({
  AppLocaleCode locale = AppLocaleCode.en,
  AppThemePreference theme = AppThemePreference.light,
}) => AuthSession(
  actorType: AppActorType.customer,
  audience: 'retail-erp:portal',
  user: const AuthUser(id: 'cu-1', fullName: 'ဦးကျော်မင်း', phone: '09400000001'),
  tenant: const AuthTenant(
    id: 't-duwun',
    slug: 'duwun-star',
    domainCode: 'DUWUNSTAR',
    name: 'Duwun Star Electronic Shop',
    status: 'ACTIVE',
    defaultCurrency: 'MMK',
    currencyScale: 0,
    timezone: 'Asia/Yangon',
  ),
  customer: const AuthCustomerSummary(
    id: 'c-1',
    code: 'CUST-0001',
    name: 'ဦးကျော်မင်း',
    phone: '09400000001',
  ),
  portalPreferences: PortalPreferences(themeMode: theme, locale: locale),
);

PortalProfile _profile({
  AppLocaleCode locale = AppLocaleCode.en,
  AppThemePreference theme = AppThemePreference.light,
}) => PortalProfile(
  customerId: 'c-1',
  customerUserId: 'cu-1',
  tenantId: 't-duwun',
  tenantSlug: 'duwun-star',
  tenantName: 'Duwun Star Electronic Shop',
  defaultCurrency: 'MMK',
  currencyScale: 0,
  code: 'CUST-0001',
  name: 'ဦးကျော်မင်း',
  phone: '09400000001',
  creditLimit: '500000.00',
  outstandingArBalance: '125000.00',
  loyaltyBalance: '340.0',
  isActive: true,
  preferences: PortalPreferences(themeMode: theme, locale: locale),
);

PortalInvoiceSummary _invoice(int n, {String status = 'FINALIZED'}) => PortalInvoiceSummary(
  id: 'inv-$n',
  invoiceNumber: 'INV-2026-${n.toString().padLeft(4, '0')}',
  sourceType: 'LIVE_SALE',
  status: status,
  issuedAt: '2026-11-20T10:00:00.000Z',
  subtotal: '10000.00',
  discountTotal: '0.00',
  taxTotal: '0.00',
  grandTotal: '10000.00',
  paidTotal: '10000.00',
  creditedTotal: '0.00',
  returnedTotal: '0.00',
  outstandingAmount: '0.00',
);

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues(<String, Object>{});
  });

  testWidgets(
    'Empty/short PortalInvoicesScreen supports pull-to-refresh drag, and offline pull-to-refresh preserves loaded items + shows localized SnackBar + non-blocking AppOfflineBanner (EN & MY at 2.0x scale)',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final handle = tester.ensureSemantics();
      try {
        final authRepo = _MockAuthRepository();
        final portalRepo = _MockPortalRepository();
        final prefsRepo = _MockPreferencesRepository();

        when(() => authRepo.restoreSession()).thenAnswer(
          (_) async => _customerSession(locale: AppLocaleCode.my, theme: AppThemePreference.dark),
        );
        when(() => portalRepo.getProfile()).thenAnswer(
          (_) async => _profile(locale: AppLocaleCode.my, theme: AppThemePreference.dark),
        );

        var stage = 0; // 0 = empty, 1 = 1 item loaded, 2 = offline error, 3 = online recovered
        when(
          () => portalRepo.listInvoices(
            status: any(named: 'status'),
            unpaidOnly: any(named: 'unpaidOnly'),
            page: any(named: 'page'),
            limit: any(named: 'limit'),
          ),
        ).thenAnswer((_) async {
          if (stage == 0) {
            return const PortalPaginatedList<PortalInvoiceSummary>.singlePage(
              <PortalInvoiceSummary>[],
            );
          }
          if (stage == 2) {
            throw const NetworkFailure(message: 'SocketException: Network unreachable');
          }
          return PortalPaginatedList<PortalInvoiceSummary>.singlePage(<PortalInvoiceSummary>[
            _invoice(1),
          ]);
        });

        await tester.pumpWidget(
          ProviderScope(
            overrides: [
              authRepositoryProvider.overrideWithValue(authRepo),
              portalRepositoryProvider.overrideWithValue(portalRepo),
              preferencesRepositoryProvider.overrideWithValue(prefsRepo),
              tokenStorageProvider.overrideWithValue(InMemoryTokenStorage()),
            ],
            child: const MediaQuery(
              data: MediaQueryData(textScaler: TextScaler.linear(2.0)),
              child: RetailErpApp(),
            ),
          ),
        );
        await tester.pumpAndSettle();

        // Navigate to Invoices tab -> empty list initially.
        await tester.tap(find.text(AppL10n.my.portalNavInvoices).last);
        await tester.pumpAndSettle();
        expect(find.text(AppL10n.my.noMatchingInvoicesTitle), findsOneWidget);

        // 1. Pull-to-refresh on EMPTY list works because AlwaysScrollableScrollPhysics is set!
        stage = 1;
        await tester.fling(
          find.descendant(of: find.byType(PortalInvoicesScreen), matching: find.byType(ListView)),
          const Offset(0, 320),
          1000,
        );
        await tester.pumpAndSettle();
        expect(find.text('INV-2026-0001'), findsOneWidget);

        // 2. Pull-to-refresh while OFFLINE keeps INV-2026-0001 visible, shows Burmese SnackBar,
        //    and surfaces the non-blocking AppOfflineBanner in PortalShellScreen!
        stage = 2;
        await tester.fling(
          find.descendant(of: find.byType(PortalInvoicesScreen), matching: find.byType(ListView)),
          const Offset(0, 320),
          1000,
        );
        await tester.pumpAndSettle();

        expect(tester.takeException(), isNull);
        expect(find.byType(SnackBar), findsOneWidget);
        expect(find.text(AppL10n.my.errorNetworkOffline), findsOneWidget);
        expect(find.byType(AppOfflineBanner), findsOneWidget);
        expect(find.text(AppL10n.my.offlineBannerMessage), findsOneWidget);
        expect(find.text(AppL10n.my.reconnectActionLabel), findsOneWidget);
        expect(
          find.descendant(of: find.byType(AppOfflineBanner), matching: find.byType(BackdropFilter)),
          findsNothing,
        );

        // Dismiss SnackBar so we can verify preserved INV-2026-0001 and 2.0x Dark MY accessibility.
        ScaffoldMessenger.of(tester.element(find.byType(PortalInvoicesScreen))).clearSnackBars();
        await tester.pumpAndSettle();
        await expectAccessible(tester);

        await tester.dragUntilVisible(
          find.text('INV-2026-0001'),
          find.descendant(of: find.byType(PortalInvoicesScreen), matching: find.byType(ListView)),
          const Offset(0, -150),
        );
        await tester.pumpAndSettle();
        expect(find.text('INV-2026-0001'), findsOneWidget);
        await expectAccessible(tester);

        // Non-blocking: user can switch back to Overview tab while AppOfflineBanner stays visible!
        await tester.tap(find.text(AppL10n.my.portalNavOverview).last);
        await tester.pumpAndSettle();
        expect(find.byType(AppOfflineBanner), findsOneWidget);
        await expectAccessible(tester);

        // 3. Network recovers -> tapping Reconnect refreshes active tab and clears AppOfflineBanner!
        stage = 3;
        await tester.tap(find.text(AppL10n.my.reconnectActionLabel));
        await tester.pumpAndSettle();
        expect(find.byType(AppOfflineBanner), findsNothing);
      } finally {
        handle.dispose();
      }
    },
  );

  testWidgets('Overview Recent Invoices stays decoupled from Invoices tab Voided filter', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);

    final authRepo = _MockAuthRepository();
    final portalRepo = _MockPortalRepository();
    final prefsRepo = _MockPreferencesRepository();

    when(() => authRepo.restoreSession()).thenAnswer((_) async => _customerSession());
    when(() => portalRepo.getProfile()).thenAnswer((_) async => _profile());

    when(
      () => portalRepo.listInvoices(
        status: any(named: 'status'),
        unpaidOnly: any(named: 'unpaidOnly'),
        page: any(named: 'page'),
        limit: any(named: 'limit'),
      ),
    ).thenAnswer((invocation) async {
      final status = invocation.namedArguments[#status] as String?;
      if (status == 'VOIDED') {
        return PortalPaginatedList<PortalInvoiceSummary>.singlePage(<PortalInvoiceSummary>[
          _invoice(999, status: 'VOIDED'),
        ]);
      }
      return PortalPaginatedList<PortalInvoiceSummary>.singlePage(<PortalInvoiceSummary>[
        _invoice(1, status: 'FINALIZED'),
      ]);
    });

    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          authRepositoryProvider.overrideWithValue(authRepo),
          portalRepositoryProvider.overrideWithValue(portalRepo),
          preferencesRepositoryProvider.overrideWithValue(prefsRepo),
          tokenStorageProvider.overrideWithValue(InMemoryTokenStorage()),
        ],
        child: const RetailErpApp(),
      ),
    );
    await tester.pumpAndSettle();

    // Overview initially shows unfiltered INV-2026-0001.
    expect(find.text('INV-2026-0001'), findsOneWidget);

    // Switch to Invoices tab and select Voided filter -> Invoices tab shows INV-2026-0999.
    await tester.tap(find.text(AppL10n.en.portalNavInvoices).last);
    await tester.pumpAndSettle();
    final filterDropdown = find.byKey(const ValueKey<String>('portal-invoice-filter-dropdown'));
    await tester.ensureVisible(filterDropdown);
    await tester.pumpAndSettle();
    await tester.tap(filterDropdown);
    await tester.pumpAndSettle();
    await tester.tap(find.text(AppL10n.en.filterVoided).last);
    await tester.pumpAndSettle();
    expect(find.text('INV-2026-0999'), findsOneWidget);

    // Switch back to Overview tab -> Recent Invoices STILL shows INV-2026-0001 (never INV-2026-0999)!
    await tester.tap(find.text(AppL10n.en.portalNavOverview).last);
    await tester.pumpAndSettle();
    expect(find.text('INV-2026-0001'), findsOneWidget);
    expect(find.text('INV-2026-0999'), findsNothing);
  });

  testWidgets('Pagination (>25 items) renders Load More and appends page 2 cleanly in EN and MY', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);

    for (final locale in const <AppLocaleCode>[AppLocaleCode.en, AppLocaleCode.my]) {
      final l10n = AppL10n.forLocale(locale);
      final authRepo = _MockAuthRepository();
      final portalRepo = _MockPortalRepository();
      final prefsRepo = _MockPreferencesRepository();

      when(() => authRepo.restoreSession())
          .thenAnswer((_) async => _customerSession(locale: locale));
      when(() => portalRepo.getProfile()).thenAnswer((_) async => _profile(locale: locale));

      final page1Invoices = List<PortalInvoiceSummary>.generate(25, (i) => _invoice(i + 1));
      final page2Invoices = List<PortalInvoiceSummary>.generate(3, (i) => _invoice(26 + i));

      when(
        () => portalRepo.listInvoices(
          status: any(named: 'status'),
          unpaidOnly: any(named: 'unpaidOnly'),
          page: any(named: 'page'),
          limit: any(named: 'limit'),
        ),
      ).thenAnswer((invocation) async {
        final page = invocation.namedArguments[#page] as int? ?? 1;
        final limit = invocation.namedArguments[#limit] as int? ?? 25;
        if (limit == 5) {
          return PortalPaginatedList<PortalInvoiceSummary>(
            items: page1Invoices.take(5).toList(growable: false),
            meta: const PortalPageMeta(page: 1, limit: 5, totalItems: 28, totalPages: 6),
          );
        }
        if (page == 1) {
          return PortalPaginatedList<PortalInvoiceSummary>(
            items: page1Invoices,
            meta: const PortalPageMeta(
              page: 1,
              limit: 25,
              totalItems: 28,
              totalPages: 2,
              hasNextPage: true,
            ),
          );
        }
        return PortalPaginatedList<PortalInvoiceSummary>(
          items: page2Invoices,
          meta: const PortalPageMeta(
            page: 2,
            limit: 25,
            totalItems: 28,
            totalPages: 2,
            hasNextPage: false,
          ),
        );
      });

      await tester.pumpWidget(
        ProviderScope(
          key: ValueKey<String>('paging-${locale.apiValue}'),
          overrides: [
            authRepositoryProvider.overrideWithValue(authRepo),
            portalRepositoryProvider.overrideWithValue(portalRepo),
            preferencesRepositoryProvider.overrideWithValue(prefsRepo),
            tokenStorageProvider.overrideWithValue(InMemoryTokenStorage()),
          ],
          child: const RetailErpApp(),
        ),
      );
      await tester.pumpAndSettle();

      await tester.tap(find.text(l10n.portalNavInvoices).last);
      await tester.pumpAndSettle();

      // Lazy ListView.builder: item 1 is built, while item 25 is off-screen and not eagerly built yet.
      expect(find.text('INV-2026-0001'), findsOneWidget);
      expect(find.text('INV-2026-0025'), findsNothing);

      final invoiceList = find.descendant(
        of: find.byType(PortalInvoicesScreen),
        matching: find.byType(ListView),
      );

      // Scroll down to reveal Load More button at bottom of page 1.
      await tester.dragUntilVisible(
        find.text(l10n.loadMoreLabel),
        invoiceList,
        const Offset(0, -400),
      );
      await tester.pumpAndSettle();
      expect(find.text('INV-2026-0025'), findsOneWidget);
      expect(find.text(l10n.loadMoreLabel), findsOneWidget);

      // Tap Load More -> fetches page 2 and appends INV-2026-0026..0028, removing Load More button.
      await tester.tap(find.text(l10n.loadMoreLabel));
      await tester.pumpAndSettle();

      await tester.dragUntilVisible(find.text('INV-2026-0028'), invoiceList, const Offset(0, -300));
      await tester.pumpAndSettle();
      expect(find.text('INV-2026-0028'), findsOneWidget);
      expect(find.text(l10n.loadMoreLabel), findsNothing);
    }
  });

  testWidgets(
    'Receipts & Loyalty pagination (>25 items) handle offline Load More failure gracefully with SnackBar and append page 2 on retry',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final authRepo = _MockAuthRepository();
      final portalRepo = _MockPortalRepository();
      final prefsRepo = _MockPreferencesRepository();

      when(() => authRepo.restoreSession()).thenAnswer((_) async => _customerSession());
      when(() => portalRepo.getProfile()).thenAnswer((_) async => _profile());
      when(
        () => portalRepo.listInvoices(
          status: any(named: 'status'),
          unpaidOnly: any(named: 'unpaidOnly'),
          page: any(named: 'page'),
          limit: any(named: 'limit'),
        ),
      ).thenAnswer(
        (_) async =>
            const PortalPaginatedList<PortalInvoiceSummary>.singlePage(<PortalInvoiceSummary>[]),
      );

      var failReceiptPage2 = true;
      when(
        () => portalRepo.listReceipts(
          page: any(named: 'page'),
          limit: any(named: 'limit'),
        ),
      ).thenAnswer((invocation) async {
        final page = invocation.namedArguments[#page] as int? ?? 1;
        if (page == 1) {
          return PortalPaginatedList<PortalReceiptSummary>(
            items: List<PortalReceiptSummary>.generate(
              25,
              (i) => PortalReceiptSummary(
                id: 'rcp-${i + 1}',
                paymentId: 'pay-${i + 1}',
                receiptNumber: 'RCP-2026-${(i + 1).toString().padLeft(4, '0')}',
                paymentNumber: 'PAY-2026-${(i + 1).toString().padLeft(4, '0')}',
                paymentMethod: 'CASH',
                paymentStatus: 'POSTED',
                amount: '15000.00',
                issuedAt: '2026-11-20T09:00:00.000Z',
              ),
            ),
            meta: const PortalPageMeta(
              page: 1,
              limit: 25,
              totalItems: 26,
              totalPages: 2,
              hasNextPage: true,
            ),
          );
        }
        if (failReceiptPage2) {
          throw const NetworkFailure(message: 'Unable to reach server.');
        }
        return const PortalPaginatedList<PortalReceiptSummary>(
          items: <PortalReceiptSummary>[
            PortalReceiptSummary(
              id: 'rcp-26',
              paymentId: 'pay-26',
              receiptNumber: 'RCP-2026-0026',
              paymentNumber: 'PAY-2026-0026',
              paymentMethod: 'BANK_TRANSFER',
              paymentStatus: 'POSTED',
              amount: '30000.00',
              issuedAt: '2026-11-19T09:00:00.000Z',
            ),
          ],
          meta: PortalPageMeta(
            page: 2,
            limit: 25,
            totalItems: 26,
            totalPages: 2,
            hasNextPage: false,
          ),
        );
      });

      when(
        () => portalRepo.getLoyalty(
          page: any(named: 'page'),
          limit: any(named: 'limit'),
        ),
      ).thenAnswer((invocation) async {
        final page = invocation.namedArguments[#page] as int? ?? 1;
        if (page == 1) {
          return PortalLoyaltySummary(
            currentBalance: '500.0',
            lifetimeEarned: '700.0',
            lifetimeRedeemed: '200.0',
            totalItems: 26,
            page: 1,
            limit: 25,
            totalPages: 2,
            hasNextPage: true,
            transactions: List<PortalLoyaltyTransaction>.generate(
              25,
              (i) => PortalLoyaltyTransaction(
                id: 'ltx-${i + 1}',
                txType: 'EARN',
                pointsDelta: '10.0',
                balanceAfter: '${100 + i}.0',
                referenceType: 'INVOICE',
                notes: 'LoyaltyEntry#${i + 1}',
                createdAt: '2026-11-20T10:00:00.000Z',
              ),
            ),
          );
        }
        return const PortalLoyaltySummary(
          currentBalance: '500.0',
          lifetimeEarned: '700.0',
          lifetimeRedeemed: '200.0',
          totalItems: 26,
          page: 2,
          limit: 25,
          totalPages: 2,
          hasNextPage: false,
          transactions: <PortalLoyaltyTransaction>[
            PortalLoyaltyTransaction(
              id: 'ltx-26',
              txType: 'REDEEM',
              pointsDelta: '-20.0',
              balanceAfter: '80.0',
              referenceType: 'INVOICE',
              notes: 'LoyaltyEntry#26',
              createdAt: '2026-11-18T10:00:00.000Z',
            ),
          ],
        );
      });

      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            authRepositoryProvider.overrideWithValue(authRepo),
            portalRepositoryProvider.overrideWithValue(portalRepo),
            preferencesRepositoryProvider.overrideWithValue(prefsRepo),
            tokenStorageProvider.overrideWithValue(InMemoryTokenStorage()),
          ],
          child: const RetailErpApp(),
        ),
      );
      await tester.pumpAndSettle();

      // Receipts pagination: offline page 2 shows SnackBar while keeping RCP-2026-0025 visible, then succeeds!
      await tester.tap(find.text(AppL10n.en.portalNavReceipts).last);
      await tester.pumpAndSettle();
      final receiptsList = find.descendant(
        of: find.byType(PortalReceiptsScreen),
        matching: find.byType(ListView),
      );
      await tester.dragUntilVisible(
        find.text(AppL10n.en.loadMoreLabel),
        receiptsList,
        const Offset(0, -400),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.text(AppL10n.en.loadMoreLabel));
      await tester.pumpAndSettle();

      expect(find.byType(SnackBar), findsOneWidget);
      expect(find.text('RCP-2026-0025'), findsOneWidget);
      ScaffoldMessenger.of(tester.element(find.byType(PortalReceiptsScreen))).clearSnackBars();
      await tester.pumpAndSettle();

      failReceiptPage2 = false;
      await tester.dragUntilVisible(
        find.text(AppL10n.en.loadMoreLabel),
        receiptsList,
        const Offset(0, -150),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.text(AppL10n.en.loadMoreLabel));
      await tester.pumpAndSettle();
      await tester.dragUntilVisible(
        find.text('RCP-2026-0026'),
        receiptsList,
        const Offset(0, -300),
      );
      await tester.pumpAndSettle();
      expect(find.text('RCP-2026-0026'), findsOneWidget);

      // Loyalty pagination: appends page 2 cleanly!
      await tester.tap(find.text(AppL10n.en.portalNavLoyalty).last);
      await tester.pumpAndSettle();
      final loyaltyList = find.descendant(
        of: find.byType(PortalLoyaltyScreen),
        matching: find.byType(ListView),
      );
      await tester.dragUntilVisible(
        find.text(AppL10n.en.loadMoreLabel),
        loyaltyList,
        const Offset(0, -400),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.text(AppL10n.en.loadMoreLabel));
      await tester.pumpAndSettle();
      await tester.dragUntilVisible(
        find.text('LoyaltyEntry#26'),
        loyaltyList,
        const Offset(0, -300),
      );
      await tester.pumpAndSettle();
      expect(find.text('LoyaltyEntry#26'), findsOneWidget);
    },
  );

  testWidgets(
    'Switching invoice filter chips keeps prior items visible with non-blocking LinearProgressIndicator (no blank-list flash) and respects reduce motion',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final authRepo = _MockAuthRepository();
      final portalRepo = _MockPortalRepository();
      final prefsRepo = _MockPreferencesRepository();

      when(() => authRepo.restoreSession()).thenAnswer((_) async => _customerSession());
      when(() => portalRepo.getProfile()).thenAnswer((_) async => _profile());

      final unpaidCompleter = Completer<PortalPaginatedList<PortalInvoiceSummary>>();
      final voidedCompleter = Completer<PortalPaginatedList<PortalInvoiceSummary>>();

      when(
        () => portalRepo.listInvoices(
          status: any(named: 'status'),
          unpaidOnly: any(named: 'unpaidOnly'),
          page: any(named: 'page'),
          limit: any(named: 'limit'),
        ),
      ).thenAnswer((invocation) {
        final unpaidOnly = invocation.namedArguments[#unpaidOnly] as bool? ?? false;
        final status = invocation.namedArguments[#status] as String?;
        if (unpaidOnly) {
          return unpaidCompleter.future;
        }
        if (status == 'VOIDED') {
          return voidedCompleter.future;
        }
        return Future<PortalPaginatedList<PortalInvoiceSummary>>.value(
          PortalPaginatedList<PortalInvoiceSummary>(
            items: <PortalInvoiceSummary>[_invoice(1)],
            meta: const PortalPageMeta(
              page: 1,
              limit: 25,
              totalItems: 30,
              totalPages: 2,
              hasNextPage: true,
            ),
          ),
        );
      });

      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            authRepositoryProvider.overrideWithValue(authRepo),
            portalRepositoryProvider.overrideWithValue(portalRepo),
            preferencesRepositoryProvider.overrideWithValue(prefsRepo),
            tokenStorageProvider.overrideWithValue(InMemoryTokenStorage()),
          ],
          child: const MediaQuery(
            data: MediaQueryData(disableAnimations: true),
            child: RetailErpApp(),
          ),
        ),
      );
      await tester.pumpAndSettle();

      await tester.tap(find.text(AppL10n.en.portalNavInvoices).last);
      await tester.pumpAndSettle();

      // Initially loaded with INV-2026-0001 and Load More button visible.
      expect(find.text('INV-2026-0001'), findsOneWidget);
      expect(find.text(AppL10n.en.loadMoreLabel), findsOneWidget);
      expect(find.byType(LinearProgressIndicator), findsNothing);

      // Select Unpaid from dropdown while request is pending -> NO blank flash, prior item stays visible,
      // Load More is suppressed, and non-blocking LinearProgressIndicator renders with static 0.72 under reduce motion!
      final filterDropdown = find.byKey(const ValueKey<String>('portal-invoice-filter-dropdown'));
      await tester.tap(filterDropdown);
      await tester.pumpAndSettle();
      await tester.tap(find.text(AppL10n.en.filterUnpaid).last);
      await tester.pump();
      await tester.pump();

      expect(find.text('INV-2026-0001'), findsOneWidget);
      expect(find.text(AppL10n.en.noMatchingInvoicesTitle), findsNothing);
      expect(find.text(AppL10n.en.loadMoreLabel), findsNothing);
      final indicatorFinder = find.descendant(
        of: find.byType(PortalInvoicesScreen),
        matching: find.byType(LinearProgressIndicator),
      );
      expect(indicatorFinder, findsOneWidget);
      expect(tester.widget<LinearProgressIndicator>(indicatorFinder).value, 0.72);

      // Complete Unpaid request -> progress bar clears and new unpaid invoice appears cleanly.
      unpaidCompleter.complete(
        PortalPaginatedList<PortalInvoiceSummary>.singlePage(<PortalInvoiceSummary>[_invoice(77)]),
      );
      await tester.pumpAndSettle();

      expect(indicatorFinder, findsNothing);
      expect(find.text('INV-2026-0077'), findsOneWidget);
      expect(find.text('INV-2026-0001'), findsNothing);

      // Switching to Voided filter and encountering a network error surfaces AppErrorBanner cleanly.
      await tester.ensureVisible(filterDropdown);
      await tester.pumpAndSettle();
      await tester.tap(filterDropdown);
      await tester.pumpAndSettle();
      await tester.tap(find.text(AppL10n.en.filterVoided).last);
      await tester.pump();
      await tester.pump();

      expect(indicatorFinder, findsOneWidget);
      expect(find.text('INV-2026-0077'), findsOneWidget);

      voidedCompleter.completeError(const NetworkFailure(message: 'Network unavailable'));
      await tester.pumpAndSettle();

      expect(indicatorFinder, findsNothing);
      expect(find.byType(AppErrorBanner), findsOneWidget);
    },
  );
}
