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
import 'package:shared_preferences/shared_preferences.dart';

import 'a11y_test_helper.dart';

class _MockAuthRepository extends Mock implements AuthRepository {}

class _MockPortalRepository extends Mock implements PortalRepository {}

class _MockPreferencesRepository extends Mock implements PreferencesRepository {}

const String _shopMy = 'ဓူဝံကြယ် လျှပ်စစ်ပစ္စည်းဆိုင်';
const String _shopEn = 'Duwun Star Electronic Shop';
const String _customerMy = 'ဦးကျော်မင်း';

AuthSession _session({
  required AppLocaleCode locale,
  AppThemePreference theme = AppThemePreference.light,
}) {
  return AuthSession(
    actorType: AppActorType.customer,
    audience: 'retail-erp:portal',
    user: const AuthUser(id: 'cu-1', fullName: _customerMy, phone: '09400000001'),
    tenant: AuthTenant(
      id: 't-duwun',
      slug: 'duwun-star',
      domainCode: 'DUWUNSTAR',
      name: locale == AppLocaleCode.my ? _shopMy : _shopEn,
      status: 'ACTIVE',
      defaultCurrency: 'MMK',
      currencyScale: 0,
      timezone: 'Asia/Yangon',
    ),
    customer: const AuthCustomerSummary(
      id: 'c-1',
      code: 'CUST-0001',
      name: _customerMy,
      phone: '09400000001',
    ),
    portalPreferences: PortalPreferences(themeMode: theme, locale: locale),
  );
}

PortalProfile _profile({
  required AppLocaleCode locale,
  AppThemePreference theme = AppThemePreference.light,
}) {
  return PortalProfile(
    customerId: 'c-1',
    customerUserId: 'cu-1',
    tenantId: 't-duwun',
    tenantSlug: 'duwun-star',
    tenantName: locale == AppLocaleCode.my ? _shopMy : _shopEn,
    defaultCurrency: 'MMK',
    currencyScale: 0,
    code: 'CUST-0001',
    name: _customerMy,
    phone: '09400000001',
    creditLimit: '500000.00',
    outstandingArBalance: '125000.00',
    loyaltyBalance: '340.0',
    isActive: true,
    preferences: PortalPreferences(themeMode: theme, locale: locale),
  );
}

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues(<String, Object>{});
  });

  testWidgets(
    'PortalOverviewScreen & PortalInvoicesScreen in Myanmar (MY) render localized Burmese errors + requestId and recover on Retry at 2.0x scale',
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
          (_) async => _session(locale: AppLocaleCode.my, theme: AppThemePreference.dark),
        );

        var profileShouldFail = true;
        var invoicesShouldFail = true;

        when(() => portalRepo.getProfile()).thenAnswer((_) async {
          if (profileShouldFail) {
            throw const ServiceUnavailableFailure(
              message: 'Service temporarily unavailable on server',
              errorCode: 'DATABASE_UNAVAILABLE',
              statusCode: 503,
              requestId: 'req-prof-503',
            );
          }
          return _profile(locale: AppLocaleCode.my, theme: AppThemePreference.dark);
        });

        when(
          () => portalRepo.listInvoices(
            status: any(named: 'status'),
            unpaidOnly: any(named: 'unpaidOnly'),
            page: any(named: 'page'),
            limit: any(named: 'limit'),
          ),
        ).thenAnswer((_) async {
          if (invoicesShouldFail) {
            throw const RateLimitFailure(
              message: 'Too many requests from this IP',
              requestId: 'req-inv-429',
              retryAfterSeconds: 30,
            );
          }
          return const PortalPaginatedList<PortalInvoiceSummary>.singlePage(<PortalInvoiceSummary>[
            PortalInvoiceSummary(
              id: 'inv-1',
              invoiceNumber: 'INV-2026-0099',
              sourceType: 'LIVE_SALE',
              status: 'FINALIZED',
              issuedAt: '2026-11-20T10:00:00.000Z',
              subtotal: '125000.00',
              discountTotal: '0.00',
              taxTotal: '0.00',
              grandTotal: '125000.00',
              paidTotal: '0.00',
              creditedTotal: '0.00',
              returnedTotal: '0.00',
              outstandingAmount: '125000.00',
            ),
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

        // Overview profile error shows Burmese 503 copy + Burmese Reference ID (zero raw English!).
        expect(find.text(AppL10n.my.errorServiceUnavailable), findsOneWidget);
        expect(find.text('${AppL10n.my.requestIdLabel}: req-prof-503'), findsOneWidget);
        expect(find.text('Service temporarily unavailable on server'), findsNothing);
        expect(find.text('Too many requests from this IP'), findsNothing);
        await expectAccessible(tester);

        // Recover Overview profile via Retry button.
        profileShouldFail = false;
        final overviewRetry = find.text(AppL10n.my.retryLabel).first;
        await Scrollable.ensureVisible(tester.element(overviewRetry), alignment: 0.5);
        await tester.pumpAndSettle();
        await tester.tap(overviewRetry);
        await tester.pumpAndSettle();
        expect(find.text('${AppL10n.my.requestIdLabel}: req-prof-503'), findsNothing);
        expect(find.text('125,000 MMK'), findsWidgets);

        // Switch to Invoices tab -> verifies Burmese 429 Retry-After copy + req-inv-429 + Retry recovery.
        await tester.tap(find.text(AppL10n.my.portalNavInvoices).last);
        await tester.pumpAndSettle();

        expect(find.text(AppL10n.my.rateLimitedWithSeconds(30)), findsOneWidget);
        expect(find.text('${AppL10n.my.requestIdLabel}: req-inv-429'), findsOneWidget);
        expect(find.text('Too many requests from this IP'), findsNothing);
        await expectAccessible(tester);

        invoicesShouldFail = false;
        final invoicesRetry = find.descendant(
          of: find.byType(AppErrorBanner),
          matching: find.text(AppL10n.my.retryLabel),
        );
        await Scrollable.ensureVisible(tester.element(invoicesRetry), alignment: 0.5);
        await tester.pumpAndSettle();
        await tester.tap(invoicesRetry);
        await tester.pumpAndSettle();

        expect(find.text('INV-2026-0099'), findsOneWidget);
        expect(find.byType(AppErrorBanner), findsNothing);
        await expectAccessible(tester);
      } finally {
        handle.dispose();
      }
    },
  );

  testWidgets(
    'PortalInvoicesScreen in English (EN) renders localized error + Reference ID and recovers on Retry at 2.0x scale',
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
          (_) async => _session(locale: AppLocaleCode.en, theme: AppThemePreference.light),
        );
        when(() => portalRepo.getProfile()).thenAnswer(
          (_) async => _profile(locale: AppLocaleCode.en, theme: AppThemePreference.light),
        );

        var failList = true;
        when(
          () => portalRepo.listInvoices(
            status: any(named: 'status'),
            unpaidOnly: any(named: 'unpaidOnly'),
            page: any(named: 'page'),
            limit: any(named: 'limit'),
          ),
        ).thenAnswer((_) async {
          if (failList) {
            throw const ServiceUnavailableFailure(
              message: '<html>502 Bad Gateway</html>',
              statusCode: 502,
              requestId: 'req-en-502',
            );
          }
          return const PortalPaginatedList<PortalInvoiceSummary>.singlePage(<PortalInvoiceSummary>[
            PortalInvoiceSummary(
              id: 'inv-en-1',
              invoiceNumber: 'INV-2026-0100',
              sourceType: 'LIVE_SALE',
              status: 'FINALIZED',
              issuedAt: '2026-11-20T10:00:00.000Z',
              subtotal: '50000.00',
              discountTotal: '0.00',
              taxTotal: '0.00',
              grandTotal: '50000.00',
              paidTotal: '50000.00',
              creditedTotal: '0.00',
              returnedTotal: '0.00',
              outstandingAmount: '0.00',
            ),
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

        await tester.tap(find.text(AppL10n.en.portalNavInvoices).last);
        await tester.pumpAndSettle();

        expect(find.text(AppL10n.en.errorServiceUnavailable), findsOneWidget);
        expect(find.text('${AppL10n.en.requestIdLabel}: req-en-502'), findsOneWidget);
        expect(find.textContaining('<html>'), findsNothing);
        await expectAccessible(tester);

        failList = false;
        final retryBtn = find.descendant(
          of: find.byType(AppErrorBanner),
          matching: find.text(AppL10n.en.retryLabel),
        );
        await Scrollable.ensureVisible(tester.element(retryBtn), alignment: 0.5);
        await tester.pumpAndSettle();
        await tester.tap(retryBtn);
        await tester.pumpAndSettle();

        expect(find.text('INV-2026-0100'), findsOneWidget);
        expect(find.byType(AppErrorBanner), findsNothing);
        await expectAccessible(tester);
      } finally {
        handle.dispose();
      }
    },
  );
}
