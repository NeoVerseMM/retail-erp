import 'package:flutter/semantics.dart';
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
import 'package:retail_erp_mobile/core/theme/app_theme.dart';
import 'package:retail_erp_mobile/core/widgets/app_widgets.dart';
import 'package:retail_erp_mobile/features/auth/domain/auth_models.dart';
import 'package:retail_erp_mobile/features/auth/domain/auth_repository.dart';
import 'package:retail_erp_mobile/features/portal/domain/portal_models.dart';
import 'package:retail_erp_mobile/features/portal/domain/portal_repository.dart';
import 'package:retail_erp_mobile/features/portal/presentation/portal_overview_screen.dart';
import 'package:retail_erp_mobile/features/settings/presentation/customer_settings_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'a11y_test_helper.dart';

class MockAuthRepository extends Mock implements AuthRepository {}

class MockPortalRepository extends Mock implements PortalRepository {}

class MockPreferencesRepository extends Mock implements PreferencesRepository {}

const String _duwunShopPrimary = 'Duwun Star Electronic Shop';
const String _duwunShopBurmese = 'ဓူ၀ံကြယ် လျှပ်စစ်နှင့် အီလက်ထရောနစ် ပစ္စည်းဆိုင်';
const String _copperCableBurmese = 'ကြေးကြိုး ၂.၅ မီလီ (90m ခွေ)';
const String _copperCableSecondary = '2.5mm Pure Copper Cable (90m Roll)';
const String _contractorBurmese = 'ဦးကျော်မင်း (လျှပ်စစ်ကန်ထရိုက်)';
const String _contractorSecondary = 'U Kyaw Min (Electrical Contractor)';

AuthSession _myanmarCustomerSession({
  AppThemePreference themeMode = AppThemePreference.light,
  AppLocaleCode locale = AppLocaleCode.my,
}) => AuthSession(
  actorType: AppActorType.customer,
  audience: 'retail-erp:portal',
  user: const AuthUser(id: 'cu-1', fullName: _contractorBurmese, phone: '09400000001'),
  tenant: const AuthTenant(
    id: 't-duwun',
    slug: 'duwun-star',
    domainCode: 'DUWUNSTAR',
    name: _duwunShopBurmese,
    nameSecondary: _duwunShopPrimary,
    status: 'ACTIVE',
    defaultCurrency: 'MMK',
    currencyScale: 0,
    timezone: 'Asia/Yangon',
  ),
  customer: const AuthCustomerSummary(
    id: 'c-1',
    code: 'CUST-0001',
    name: _contractorBurmese,
    nameSecondary: _contractorSecondary,
    phone: '09400000001',
  ),
  portalPreferences: PortalPreferences(themeMode: themeMode, locale: locale),
);

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues(<String, Object>{});
  });

  test('Myanmar theme applies relaxed line height (>= 1.55) while preserving tabular figures', () {
    final lightMy = AppTheme.light(locale: AppLocaleCode.my);
    final darkMy = AppTheme.dark(locale: AppLocaleCode.my);

    expect(lightMy.textTheme.bodyMedium?.height, greaterThanOrEqualTo(1.55));
    expect(lightMy.textTheme.titleLarge?.height, greaterThanOrEqualTo(1.55));
    expect(darkMy.textTheme.bodyMedium?.height, greaterThanOrEqualTo(1.55));
    expect(
      lightMy.textTheme.headlineMedium?.fontFeatures,
      contains(const FontFeature.tabularFigures()),
    );
    expect(
      darkMy.textTheme.headlineMedium?.fontFeatures,
      contains(const FontFeature.tabularFigures()),
    );
  });

  testWidgets(
    'Login & PreferencesSheet support EN/MY toggle and Light/Dark a11y at 2.0x textScale',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final handle = tester.ensureSemantics();
      try {
        final authRepo = MockAuthRepository();
        final prefsRepo = MockPreferencesRepository();
        when(() => authRepo.restoreSession()).thenAnswer((_) async => null);

        await tester.pumpWidget(
          ProviderScope(
            overrides: [
              authRepositoryProvider.overrideWithValue(authRepo),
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

        // Open CustomerSettingsScreen from Login AppBar and switch to Myanmar + Dark.
        await tester.tap(find.byTooltip(AppL10n.en.preferencesTooltip));
        await tester.pumpAndSettle();
        expect(
          find.descendant(
            of: find.byType(CustomerSettingsScreen),
            matching: find.byKey(const ValueKey<String>('vela_segmented_thumb')),
          ),
          findsNWidgets(2),
        );
        await expectAccessible(tester);

        await tester.tap(
          find.descendant(of: find.byType(CustomerSettingsScreen), matching: find.text('မြန်မာ')),
        );
        await tester.pumpAndSettle();
        await tester.tap(find.text(AppL10n.my.themeDark));
        await tester.pumpAndSettle();
        await expectAccessible(tester);

        await tester.tap(find.byType(BackButton));
        await tester.pumpAndSettle();

        expect(find.text(AppL10n.my.customerPortalSignIn), findsOneWidget);
        expect(find.text(AppL10n.my.signInCustomerPortal), findsOneWidget);
        expect(
          tester
              .getSemantics(find.widgetWithText(AppButton, AppL10n.my.signInCustomerPortal))
              .getSemanticsData()
              .hasAction(SemanticsAction.tap),
          isTrue,
        );
        await expectAccessible(tester);
      } finally {
        handle.dispose();
      }
    },
  );

  testWidgets(
    'Customer Portal in Myanmar (MY) locale passes Light & Dark a11y at 2.0x scale and handles preference PATCH rollback',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final handle = tester.ensureSemantics();
      try {
        final authRepo = MockAuthRepository();
        final portalRepo = MockPortalRepository();
        final prefsRepo = MockPreferencesRepository();

        when(() => authRepo.restoreSession())
            .thenAnswer((_) async => _myanmarCustomerSession(themeMode: AppThemePreference.light));
        when(
          () => prefsRepo.updatePortalPreferences(themeMode: AppThemePreference.dark, locale: null),
        ).thenAnswer(
          (_) async =>
              const PortalPreferences(themeMode: AppThemePreference.dark, locale: AppLocaleCode.my),
        );
        when(
          () =>
              prefsRepo.updatePortalPreferences(themeMode: AppThemePreference.light, locale: null),
        ).thenThrow(const NetworkFailure(message: 'Network offline during preference sync.'));

        when(() => portalRepo.getProfile()).thenAnswer(
          (_) async => const PortalProfile(
            customerId: 'c-1',
            customerUserId: 'cu-1',
            tenantId: 't-duwun',
            tenantSlug: 'duwun-star',
            tenantName: _duwunShopBurmese,
            tenantNameSecondary: _duwunShopPrimary,
            defaultCurrency: 'MMK',
            currencyScale: 0,
            code: 'CUST-0001',
            name: _contractorBurmese,
            nameSecondary: _contractorSecondary,
            phone: '09400000001',
            creditLimit: '500000.0000',
            outstandingArBalance: '125000.0000',
            loyaltyBalance: '340.0000',
            isActive: true,
            preferences: PortalPreferences(
              themeMode: AppThemePreference.light,
              locale: AppLocaleCode.my,
            ),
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
          (_) async => const PortalPaginatedList<PortalInvoiceSummary>.singlePage([
            PortalInvoiceSummary(
              id: 'inv-1',
              invoiceNumber: 'INV-2026-0001',
              sourceType: 'LIVE_SALE',
              status: 'FINALIZED',
              issuedAt: '2026-11-20T10:00:00.000Z',
              subtotal: '108000.0000',
              discountTotal: '0.0000',
              taxTotal: '0.0000',
              grandTotal: '108000.0000',
              paidTotal: '0.0000',
              creditedTotal: '0.0000',
              returnedTotal: '0.0000',
              outstandingAmount: '108000.0000',
            ),
          ]),
        );
        when(() => portalRepo.getInvoiceDetail('inv-1')).thenAnswer(
          (_) async => const PortalInvoiceDetail(
            id: 'inv-1',
            invoiceNumber: 'INV-2026-0001',
            sourceType: 'LIVE_SALE',
            status: 'FINALIZED',
            issuedAt: '2026-11-20T10:00:00.000Z',
            subtotal: '108000.0000',
            discountTotal: '0.0000',
            taxTotal: '0.0000',
            grandTotal: '108000.0000',
            paidTotal: '0.0000',
            creditedTotal: '0.0000',
            returnedTotal: '0.0000',
            outstandingAmount: '108000.0000',
            items: [
              PortalInvoiceItem(
                id: 'item-1',
                descriptionSnapshot: '$_copperCableBurmese / $_copperCableSecondary',
                quantity: '90.0000',
                unitPrice: '1200.0000',
                discountAmount: '0.0000',
                taxRate: '0.00',
                taxAmount: '0.0000',
                lineTotal: '108000.0000',
              ),
            ],
          ),
        );
        when(
          () => portalRepo.listReceipts(
            page: any(named: 'page'),
            limit: any(named: 'limit'),
          ),
        ).thenAnswer(
          (_) async => const PortalPaginatedList<PortalReceiptSummary>.singlePage([
            PortalReceiptSummary(
              id: 'rcp-1',
              paymentId: 'pay-1',
              receiptNumber: 'RCP-2026-0001',
              paymentNumber: 'PAY-2026-0001',
              paymentMethod: 'CASH',
              paymentStatus: 'POSTED',
              amount: '50000.0000',
              issuedAt: '2026-11-19T09:00:00.000Z',
            ),
          ]),
        );
        when(() => portalRepo.getReceiptDetail('rcp-1')).thenAnswer(
          (_) async => const PortalReceiptDetail(
            id: 'rcp-1',
            paymentId: 'pay-1',
            receiptNumber: 'RCP-2026-0001',
            paymentNumber: 'PAY-2026-0001',
            paymentMethod: 'CASH',
            paymentStatus: 'POSTED',
            amount: '50000.0000',
            issuedAt: '2026-11-19T09:00:00.000Z',
            unallocatedAmount: '0.0000',
            allocations: [
              PortalReceiptAllocation(
                invoiceId: 'inv-1',
                invoiceNumber: 'INV-2026-0001',
                allocatedAmount: '50000.0000',
                invoiceGrandTotal: '108000.0000',
              ),
            ],
          ),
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
                createdAt: '2026-11-20T10:00:00.000Z',
              ),
            ],
          ),
        );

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

        // Light mode Myanmar overview checks
        expect(find.text(_duwunShopBurmese), findsWidgets);
        expect(find.text(_contractorSecondary), findsOneWidget);
        expect(find.text(AppL10n.my.portalNavOverview), findsOneWidget);
        await expectAccessible(tester);

        final overviewScroll = find.descendant(
          of: find.byType(PortalOverviewScreen),
          matching: find.byType(Scrollable),
        );
        await tester.dragUntilVisible(
          find.text(AppL10n.my.statusFinalized),
          overviewScroll,
          const Offset(0, -250),
        );
        await tester.ensureVisible(find.text(AppL10n.my.statusFinalized));
        await tester.pumpAndSettle();
        expect(find.text(AppL10n.my.statusFinalized), findsOneWidget);
        await expectAccessible(tester);

        // Open CustomerSettingsScreen, switch to Dark mode via PATCH /api/v1/portal/me/preferences
        await tester.tap(find.byTooltip(AppL10n.my.preferencesTooltip));
        await tester.pumpAndSettle();
        await expectAccessible(tester);

        await tester.tap(find.text(AppL10n.my.themeDark));
        await tester.pumpAndSettle();
        verify(
          () => prefsRepo.updatePortalPreferences(themeMode: AppThemePreference.dark, locale: null),
        ).called(1);

        // Trigger failing PATCH back to Light and verify rollback + localized MY AppErrorBanner
        await tester.tap(find.text(AppL10n.my.themeLight));
        await tester.pumpAndSettle();
        expect(
          find.descendant(
            of: find.byType(CustomerSettingsScreen),
            matching: find.text(AppL10n.my.errorNetworkOffline),
          ),
          findsOneWidget,
        );
        await expectAccessible(tester);

        await tester.tap(find.byType(BackButton));
        await tester.pumpAndSettle();
        await expectAccessible(tester);

        // Dismiss the shell preference sync error banner before inspecting tabs
        await tester.tap(find.byTooltip(AppL10n.my.dismissErrorTooltip));
        await tester.pumpAndSettle();

        // Verify all Portal tabs & detail pages in Dark Myanmar mode at 2.0x scale
        await tester.tap(find.text(AppL10n.my.portalNavInvoices).last);
        await tester.pumpAndSettle();
        await expectAccessible(tester);

        final portalInvoiceList = find.byType(ListView).last;
        await tester.dragUntilVisible(
          find.text('INV-2026-0001').first,
          portalInvoiceList,
          const Offset(0, -200),
        );
        await tester.ensureVisible(find.text('INV-2026-0001').first);
        await tester.pumpAndSettle();
        await tester.tap(find.text('INV-2026-0001').first);
        await tester.pumpAndSettle();
        await expectAccessible(tester);

        final detailList = find.byType(ListView).last;
        await tester.dragUntilVisible(
          find.text('$_copperCableBurmese / $_copperCableSecondary'),
          detailList,
          const Offset(0, -250),
        );
        await tester.ensureVisible(find.text('$_copperCableBurmese / $_copperCableSecondary'));
        await tester.pumpAndSettle();
        expect(find.text('$_copperCableBurmese / $_copperCableSecondary'), findsOneWidget);
        await expectAccessible(tester);
        await tester.tap(find.byType(BackButton));
        await tester.pumpAndSettle();

        await tester.tap(find.text(AppL10n.my.portalNavReceipts).last);
        await tester.pumpAndSettle();
        await expectAccessible(tester);

        await tester.ensureVisible(find.text('RCP-2026-0001').first);
        await tester.pumpAndSettle();
        await tester.tap(find.text('RCP-2026-0001').first);
        await tester.pumpAndSettle();
        await expectAccessible(tester);
        await tester.tap(find.byType(BackButton));
        await tester.pumpAndSettle();

        await tester.tap(find.text(AppL10n.my.portalNavLoyalty).last);
        await tester.pumpAndSettle();
        await expectAccessible(tester);
      } finally {
        handle.dispose();
      }
    },
  );

  for (final scenario in const [
    (locale: AppLocaleCode.en, scale: 1.15),
    (locale: AppLocaleCode.en, scale: 1.2),
    (locale: AppLocaleCode.my, scale: 1.15),
    (locale: AppLocaleCode.my, scale: 1.2),
  ]) {
    testWidgets(
      'Two-line AppBar on Customer Portal does not overflow at ${scenario.scale}x in ${scenario.locale.apiValue}',
      (tester) async {
        tester.view.physicalSize = const Size(390, 844);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.reset);

        final handle = tester.ensureSemantics();
        try {
          final portalAuthRepo = MockAuthRepository();
          final portalRepo = MockPortalRepository();
          final prefsRepo = MockPreferencesRepository();
          when(() => portalAuthRepo.restoreSession())
              .thenAnswer((_) async => _myanmarCustomerSession(locale: scenario.locale));
          when(() => portalRepo.getProfile()).thenAnswer(
            (_) async => PortalProfile(
              customerId: 'c-1',
              customerUserId: 'cu-1',
              tenantId: 't-duwun',
              tenantSlug: 'duwun-star',
              tenantName: _duwunShopBurmese,
              tenantNameSecondary: _duwunShopPrimary,
              defaultCurrency: 'MMK',
              currencyScale: 0,
              code: 'CUST-0001',
              name: _contractorBurmese,
              nameSecondary: _contractorSecondary,
              phone: '09400000001',
              creditLimit: '500000.0000',
              outstandingArBalance: '0.0000',
              loyaltyBalance: '0.0000',
              isActive: true,
              preferences: PortalPreferences(
                themeMode: AppThemePreference.light,
                locale: scenario.locale,
              ),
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
            (_) async => const PortalPaginatedList<PortalInvoiceSummary>.singlePage(
              <PortalInvoiceSummary>[],
            ),
          );

          await tester.pumpWidget(
            ProviderScope(
              key: ValueKey<String>('portal-${scenario.locale.apiValue}-${scenario.scale}'),
              overrides: [
                authRepositoryProvider.overrideWithValue(portalAuthRepo),
                portalRepositoryProvider.overrideWithValue(portalRepo),
                preferencesRepositoryProvider.overrideWithValue(prefsRepo),
                tokenStorageProvider.overrideWithValue(InMemoryTokenStorage()),
              ],
              child: MediaQuery(
                data: MediaQueryData(textScaler: TextScaler.linear(scenario.scale)),
                child: const RetailErpApp(),
              ),
            ),
          );
          await tester.pumpAndSettle();
          expect(tester.takeException(), isNull);
          await expectAccessible(tester);
        } finally {
          handle.dispose();
        }
      },
    );
  }

  testWidgets('AppKeyValueRow enforces >= 1.55 line height for Myanmar script in EN mode', (
    tester,
  ) async {
    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.light(),
        home: const Scaffold(
          body: AppKeyValueRow(label: 'KBZPay', value: 'ဦးဇော်မင်း'),
        ),
      ),
    );
    final valueText = tester.widget<Text>(find.text('ဦးဇော်မင်း'));
    expect(valueText.style?.height, greaterThanOrEqualTo(1.55));
  });
}
