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
import 'package:retail_erp_mobile/core/router/app_router.dart';
import 'package:retail_erp_mobile/core/security/token_storage.dart';
import 'package:retail_erp_mobile/core/widgets/app_widgets.dart';
import 'package:retail_erp_mobile/features/auth/domain/auth_models.dart';
import 'package:retail_erp_mobile/features/auth/domain/auth_repository.dart';
import 'package:retail_erp_mobile/features/auth/presentation/login_screen.dart';
import 'package:retail_erp_mobile/features/portal/domain/portal_models.dart';
import 'package:retail_erp_mobile/features/portal/domain/portal_repository.dart';
import 'package:retail_erp_mobile/features/portal/presentation/portal_overview_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'a11y_test_helper.dart';

class _MockAuthRepository extends Mock implements AuthRepository {}

class _MockPortalRepository extends Mock implements PortalRepository {}

class _MockPreferencesRepository extends Mock implements PreferencesRepository {}

AuthSession _customerSession({AppLocaleCode locale = AppLocaleCode.en}) => AuthSession(
  actorType: AppActorType.customer,
  audience: 'retail-erp:portal',
  user: const AuthUser(id: 'cu-1', fullName: 'Min Aung', phone: '09123456789'),
  tenant: const AuthTenant(
    id: 't-1',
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
    code: 'CUST-001',
    name: 'Min Aung',
    phone: '09123456789',
  ),
  portalPreferences: PortalPreferences(themeMode: AppThemePreference.light, locale: locale),
);

void _stubPortalOverview(_MockPortalRepository portalRepo) {
  when(() => portalRepo.getProfile()).thenAnswer(
    (_) async => const PortalProfile(
      customerId: 'c-1',
      customerUserId: 'cu-1',
      tenantId: 't-1',
      tenantSlug: 'duwun-star',
      tenantName: 'Duwun Star Electronic Shop',
      defaultCurrency: 'MMK',
      currencyScale: 0,
      code: 'CUST-001',
      name: 'Min Aung',
      phone: '09123456789',
      creditLimit: '500000.00',
      outstandingArBalance: '0.00',
      loyaltyBalance: '120.0',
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
    (_) async =>
        const PortalPaginatedList<PortalInvoiceSummary>.singlePage(<PortalInvoiceSummary>[]),
  );
}

Widget _buildApp({
  required AuthRepository authRepo,
  required PortalRepository portalRepo,
  required PreferencesRepository prefsRepo,
  required TokenStorage tokenStorage,
  double textScale = 1.0,
}) {
  return ProviderScope(
    overrides: [
      authRepositoryProvider.overrideWithValue(authRepo),
      portalRepositoryProvider.overrideWithValue(portalRepo),
      preferencesRepositoryProvider.overrideWithValue(prefsRepo),
      tokenStorageProvider.overrideWithValue(tokenStorage),
    ],
    child: MediaQuery(
      data: MediaQueryData(textScaler: TextScaler.linear(textScale)),
      child: const RetailErpApp(),
    ),
  );
}

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues(<String, Object>{});
  });

  testWidgets(
    'Cold-start NetworkFailure keeps tokens, stays on SplashScreen with EN/MY recovery UI at 2.0x scale, and Retry navigates to /portal',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);
      addTearDown(tester.platformDispatcher.clearPlatformBrightnessTestValue);

      final handle = tester.ensureSemantics();
      try {
        final storage = InMemoryTokenStorage();
        await storage.writeTokens(accessToken: 'acc-offline', refreshToken: 'ref-offline');

        final authRepo = _MockAuthRepository();
        final portalRepo = _MockPortalRepository();
        final prefsRepo = _MockPreferencesRepository();
        _stubPortalOverview(portalRepo);

        var isOnline = false;
        when(() => authRepo.restoreSession()).thenAnswer((_) async {
          if (!isOnline) {
            throw const NetworkFailure(message: 'Unable to reach server.');
          }
          return _customerSession();
        });

        await tester.pumpWidget(
          _buildApp(
            authRepo: authRepo,
            portalRepo: portalRepo,
            prefsRepo: prefsRepo,
            tokenStorage: storage,
            textScale: 2.0,
          ),
        );
        await tester.pumpAndSettle();

        // Remains on /splash (never redirected to /login) and preserves tokens.
        expect(find.byType(SplashScreen), findsOneWidget);
        expect(find.byType(LoginScreen), findsNothing);
        expect((await storage.readTokens())?.accessToken, 'acc-offline');
        expect((await storage.readTokens())?.refreshToken, 'ref-offline');

        // Renders EN localized recovery message + Retry + Back to Sign In and passes 2.0x a11y.
        expect(find.byType(AppErrorBanner), findsOneWidget);
        expect(find.text(AppL10n.en.sessionRestoreOfflineMessage), findsOneWidget);
        expect(find.text(AppL10n.en.retryLabel), findsOneWidget);
        expect(find.text(AppL10n.en.backToSignInLabel), findsOneWidget);
        expect(find.byType(BackdropFilter), findsNothing);
        await expectAccessible(tester);

        // Switch locale to Myanmar (MY) at 2.0x scale -> zero English leaked on recovery screen.
        final myChip = find.byKey(const ValueKey<String>('vela-splash-locale-my'));
        await Scrollable.ensureVisible(tester.element(myChip), alignment: 0.5);
        await tester.pumpAndSettle();
        await tester.tap(myChip);
        await tester.pumpAndSettle();

        expect(find.text(AppL10n.my.appTitle), findsOneWidget);
        expect(find.text(AppL10n.my.sessionRestoreFailedTitle), findsOneWidget);
        expect(find.text(AppL10n.my.sessionRestoreOfflineMessage), findsOneWidget);
        expect(find.text(AppL10n.my.retryLabel), findsOneWidget);
        expect(find.text(AppL10n.my.backToSignInLabel), findsOneWidget);
        expect(find.text(AppL10n.en.sessionRestoreOfflineMessage), findsNothing);
        await expectAccessible(tester);

        // Also verify Dark mode Myanmar a11y at 2.0x scale via CustomerSettingsScreen (/settings).
        await tester.tap(find.byTooltip(AppL10n.my.preferencesTooltip));
        await tester.pumpAndSettle();
        await tester.tap(find.text(AppL10n.my.themeDark));
        await tester.pumpAndSettle();
        await tester.tap(find.byType(BackButton));
        await tester.pumpAndSettle();
        await expectAccessible(tester);

        // Retry while still offline -> remains on SplashScreen with tokens intact.
        final retryBtn = find.text(AppL10n.my.retryLabel);
        await Scrollable.ensureVisible(tester.element(retryBtn), alignment: 0.5);
        await tester.pumpAndSettle();
        await tester.tap(retryBtn);
        await tester.pumpAndSettle();
        expect(find.byType(SplashScreen), findsOneWidget);
        expect((await storage.readTokens())?.accessToken, 'acc-offline');

        // Network recovers -> tapping Retry restores session and navigates to /portal.
        isOnline = true;
        await Scrollable.ensureVisible(tester.element(retryBtn), alignment: 0.5);
        await tester.pumpAndSettle();
        await tester.tap(retryBtn);
        await tester.pumpAndSettle();

        expect(find.byType(PortalOverviewScreen), findsOneWidget);
        expect(find.byType(SplashScreen), findsNothing);
        expect((await storage.readTokens())?.accessToken, 'acc-offline');
      } finally {
        handle.dispose();
      }
    },
  );

  testWidgets(
    'Tapping Back to Sign In on cold-start recovery clears stored tokens and navigates to /login',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final storage = InMemoryTokenStorage();
      await storage.writeTokens(accessToken: 'acc-503', refreshToken: 'ref-503');

      final authRepo = _MockAuthRepository();
      final portalRepo = _MockPortalRepository();
      final prefsRepo = _MockPreferencesRepository();
      when(() => authRepo.restoreSession())
          .thenThrow(const ServerFailure(message: 'Bad Gateway', statusCode: 502));
      when(() => authRepo.logout()).thenAnswer((_) async {});

      await tester.pumpWidget(
        _buildApp(
          authRepo: authRepo,
          portalRepo: portalRepo,
          prefsRepo: prefsRepo,
          tokenStorage: storage,
        ),
      );
      await tester.pumpAndSettle();

      expect(find.byType(SplashScreen), findsOneWidget);
      expect(find.text(AppL10n.en.sessionRestoreUnavailableMessage), findsOneWidget);
      expect((await storage.readTokens())?.accessToken, 'acc-503');

      final backToSignInBtn = find.text(AppL10n.en.backToSignInLabel);
      await tester.ensureVisible(backToSignInBtn);
      await tester.tap(backToSignInBtn);
      await tester.pumpAndSettle();

      verify(() => authRepo.logout()).called(1);
      expect(await storage.readTokens(), isNull);
      expect(find.byType(LoginScreen), findsOneWidget);
      expect(find.byType(SplashScreen), findsNothing);
    },
  );

  testWidgets(
    'Cold-start with UnauthorizedFailure clears stored tokens and redirects directly to /login',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final storage = InMemoryTokenStorage();
      await storage.writeTokens(accessToken: 'acc-expired', refreshToken: 'ref-revoked');

      final authRepo = _MockAuthRepository();
      final portalRepo = _MockPortalRepository();
      final prefsRepo = _MockPreferencesRepository();
      when(() => authRepo.restoreSession())
          .thenThrow(const UnauthorizedFailure(message: 'Refresh token expired'));

      await tester.pumpWidget(
        _buildApp(
          authRepo: authRepo,
          portalRepo: portalRepo,
          prefsRepo: prefsRepo,
          tokenStorage: storage,
        ),
      );
      await tester.pumpAndSettle();

      expect(await storage.readTokens(), isNull);
      expect(find.byType(LoginScreen), findsOneWidget);
      expect(find.byType(SplashScreen), findsNothing);
    },
  );
}
