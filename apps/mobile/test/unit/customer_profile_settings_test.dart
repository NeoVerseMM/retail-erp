import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:mocktail/mocktail.dart';
import 'package:retail_erp_mobile/app.dart';
import 'package:retail_erp_mobile/core/di/core_providers.dart';
import 'package:retail_erp_mobile/core/errors/app_failure.dart';
import 'package:retail_erp_mobile/core/l10n/app_l10n.dart';
import 'package:retail_erp_mobile/core/preferences/preferences_controller.dart';
import 'package:retail_erp_mobile/core/preferences/preferences_models.dart';
import 'package:retail_erp_mobile/core/preferences/preferences_repository.dart';
import 'package:retail_erp_mobile/core/security/token_storage.dart';
import 'package:retail_erp_mobile/core/widgets/app_widgets.dart';
import 'package:retail_erp_mobile/features/auth/domain/auth_models.dart';
import 'package:retail_erp_mobile/features/auth/domain/auth_repository.dart';
import 'package:retail_erp_mobile/features/auth/presentation/auth_controller.dart';
import 'package:retail_erp_mobile/features/portal/domain/portal_models.dart';
import 'package:retail_erp_mobile/features/portal/domain/portal_repository.dart';
import 'package:retail_erp_mobile/features/settings/presentation/customer_profile_screen.dart';
import 'package:retail_erp_mobile/features/settings/presentation/customer_settings_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../widget/a11y_test_helper.dart';

class _MockAuthRepository extends Mock implements AuthRepository {}

class _MockPortalRepository extends Mock implements PortalRepository {}

class _MockPreferencesRepository extends Mock implements PreferencesRepository {}

AuthSession _customerSession({
  AppThemePreference themeMode = AppThemePreference.light,
  AppLocaleCode locale = AppLocaleCode.en,
}) => AuthSession(
  actorType: AppActorType.customer,
  audience: 'retail-erp:portal',
  user: const AuthUser(
    id: 'cu-42',
    fullName: 'U Kyaw Min',
    phone: '09400000042',
    email: 'kyawmin@example.com',
  ),
  tenant: const AuthTenant(
    id: 't-duwun',
    slug: 'duwun-star',
    domainCode: 'DUWUNSTAR',
    name: 'Duwun Star Electronic Shop',
    nameSecondary: 'ဓူဝံကြယ် လျှပ်စစ်ဆိုင်',
    status: 'ACTIVE',
    defaultCurrency: 'MMK',
    currencyScale: 0,
    timezone: 'Asia/Yangon',
  ),
  customer: const AuthCustomerSummary(
    id: 'c-42',
    code: 'CUST-0042',
    name: 'U Kyaw Min',
    nameSecondary: 'ဦးကျော်မင်း',
    phone: '09400000042',
  ),
  portalPreferences: PortalPreferences(themeMode: themeMode, locale: locale),
);

PortalProfile _customerProfile({
  AppThemePreference themeMode = AppThemePreference.light,
  AppLocaleCode locale = AppLocaleCode.en,
  String outstanding = '125000.00',
  String? creditLimit = '500000.00',
  String loyaltyBalance = '340.0000',
}) => PortalProfile(
  customerId: 'c-42',
  customerUserId: 'cu-42',
  tenantId: 't-duwun',
  tenantSlug: 'duwun-star',
  tenantName: 'Duwun Star Electronic Shop',
  tenantNameSecondary: 'ဓူဝံကြယ် လျှပ်စစ်ဆိုင်',
  defaultCurrency: 'MMK',
  currencyScale: 0,
  code: 'CUST-0042',
  name: 'U Kyaw Min',
  nameSecondary: 'ဦးကျော်မင်း',
  phone: '09400000042',
  email: 'kyawmin@example.com',
  address: 'No. 42, Pyay Road, Yangon',
  creditLimit: creditLimit,
  outstandingArBalance: outstanding,
  loyaltyBalance: loyaltyBalance,
  isActive: true,
  lastLoginAt: '2026-12-20T09:30:00.000Z',
  preferences: PortalPreferences(themeMode: themeMode, locale: locale),
);

void _stubPortalApp(
  _MockAuthRepository authRepo,
  _MockPortalRepository portalRepo,
  _MockPreferencesRepository prefsRepo, {
  AppThemePreference themeMode = AppThemePreference.light,
  AppLocaleCode locale = AppLocaleCode.en,
}) {
  when(() => authRepo.restoreSession())
      .thenAnswer((_) async => _customerSession(themeMode: themeMode, locale: locale));
  when(() => portalRepo.getProfile())
      .thenAnswer((_) async => _customerProfile(themeMode: themeMode, locale: locale));
  when(
    () => portalRepo.listInvoices(
      status: any(named: 'status'),
      unpaidOnly: any(named: 'unpaidOnly'),
      page: any(named: 'page'),
      limit: any(named: 'limit'),
    ),
  ).thenAnswer(
    (_) async => const PortalPaginatedList<PortalInvoiceSummary>.singlePage(<PortalInvoiceSummary>[
      PortalInvoiceSummary(
        id: 'inv-1',
        invoiceNumber: 'INV-2026-0042',
        sourceType: 'LIVE_SALE',
        status: 'FINALIZED',
        issuedAt: '2026-12-20T09:00:00.000Z',
        subtotal: '125000.00',
        discountTotal: '0.00',
        taxTotal: '0.00',
        grandTotal: '125000.00',
        paidTotal: '0.00',
        creditedTotal: '0.00',
        returnedTotal: '0.00',
        outstandingAmount: '125000.00',
      ),
    ]),
  );
  when(
    () => prefsRepo.updatePortalPreferences(
      themeMode: any(named: 'themeMode'),
      locale: any(named: 'locale'),
    ),
  ).thenAnswer((invocation) async {
    final nextTheme = (invocation.namedArguments[#themeMode] as AppThemePreference?) ?? themeMode;
    final nextLocale = (invocation.namedArguments[#locale] as AppLocaleCode?) ?? locale;
    return PortalPreferences(themeMode: nextTheme, locale: nextLocale);
  });
}

Widget _buildPortalApp(
  _MockAuthRepository authRepo,
  _MockPortalRepository portalRepo,
  _MockPreferencesRepository prefsRepo, {
  Key? scopeKey,
  double textScale = 1.0,
}) {
  return ProviderScope(
    key: scopeKey,
    overrides: [
      authRepositoryProvider.overrideWithValue(authRepo),
      portalRepositoryProvider.overrideWithValue(portalRepo),
      preferencesRepositoryProvider.overrideWithValue(prefsRepo),
      tokenStorageProvider.overrideWithValue(InMemoryTokenStorage()),
    ],
    child: MediaQuery(
      data: MediaQueryData(textScaler: TextScaler.linear(textScale)),
      child: const RetailErpApp(),
    ),
  );
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() {
    SharedPreferences.setMockInitialValues(<String, Object>{});
  });

  group('PreferencesController — Local SharedPreferences + Server Sync', () {
    test(
      'persists themeMode, locale, hideBalances, and hapticsEnabled across container rebuilds',
      () async {
        final authRepo = _MockAuthRepository();
        final prefsRepo = _MockPreferencesRepository();
        when(() => authRepo.restoreSession()).thenAnswer((_) async => null);

        final firstContainer = ProviderContainer(
          overrides: [
            authRepositoryProvider.overrideWithValue(authRepo),
            preferencesRepositoryProvider.overrideWithValue(prefsRepo),
            tokenStorageProvider.overrideWithValue(InMemoryTokenStorage()),
          ],
        );
        addTearDown(firstContainer.dispose);

        await firstContainer.read(authControllerProvider.future);
        final firstNotifier = firstContainer.read(preferencesControllerProvider.notifier);
        await firstNotifier.ensureLocalPreferencesLoaded();

        expect(firstContainer.read(preferencesControllerProvider).hideBalances, isFalse);
        expect(firstContainer.read(preferencesControllerProvider).hapticsEnabled, isTrue);

        expect(
          await firstNotifier.updatePreferences(
            themeMode: AppThemePreference.dark,
            locale: AppLocaleCode.my,
          ),
          isTrue,
        );
        await firstNotifier.toggleHideBalances();
        await firstNotifier.setHapticsEnabled(false);

        final stored = await SharedPreferences.getInstance();
        expect(stored.getString(customerThemePrefsKey), 'DARK');
        expect(stored.getString(customerLocalePrefsKey), 'MY');
        expect(stored.getBool(customerHideBalancesPrefsKey), isTrue);
        expect(stored.getBool(customerHapticsPrefsKey), isFalse);

        // Simulate a cold restart with a fresh ProviderContainer reading SharedPreferences.
        final coldStartContainer = ProviderContainer(
          overrides: [
            authRepositoryProvider.overrideWithValue(authRepo),
            preferencesRepositoryProvider.overrideWithValue(prefsRepo),
            tokenStorageProvider.overrideWithValue(InMemoryTokenStorage()),
          ],
        );
        addTearDown(coldStartContainer.dispose);

        await coldStartContainer.read(authControllerProvider.future);
        coldStartContainer.read(preferencesControllerProvider);
        await coldStartContainer
            .read(preferencesControllerProvider.notifier)
            .ensureLocalPreferencesLoaded();

        final hydrated = coldStartContainer.read(preferencesControllerProvider);
        expect(hydrated.themeMode, AppThemePreference.dark);
        expect(hydrated.locale, AppLocaleCode.my);
        expect(hydrated.hideBalances, isTrue);
        expect(hydrated.hapticsEnabled, isFalse);

        verifyNever(
          () => prefsRepo.updatePortalPreferences(
            themeMode: any(named: 'themeMode'),
            locale: any(named: 'locale'),
          ),
        );
      },
    );

    test(
      'syncs theme/locale via PATCH, caches locally, and preserves device-only toggles on rollback',
      () async {
        SharedPreferences.setMockInitialValues(<String, Object>{
          customerHideBalancesPrefsKey: true,
          customerHapticsPrefsKey: false,
        });

        final authRepo = _MockAuthRepository();
        final prefsRepo = _MockPreferencesRepository();
        when(() => authRepo.restoreSession()).thenAnswer(
          (_) async =>
              _customerSession(themeMode: AppThemePreference.light, locale: AppLocaleCode.en),
        );
        when(
          () => prefsRepo.updatePortalPreferences(
            themeMode: AppThemePreference.dark,
            locale: AppLocaleCode.my,
          ),
        ).thenAnswer(
          (_) async =>
              const PortalPreferences(themeMode: AppThemePreference.dark, locale: AppLocaleCode.my),
        );
        when(
          () =>
              prefsRepo.updatePortalPreferences(themeMode: AppThemePreference.light, locale: null),
        ).thenThrow(const NetworkFailure(message: 'Offline during sync'));

        final container = ProviderContainer(
          overrides: [
            authRepositoryProvider.overrideWithValue(authRepo),
            preferencesRepositoryProvider.overrideWithValue(prefsRepo),
            tokenStorageProvider.overrideWithValue(InMemoryTokenStorage()),
          ],
        );
        addTearDown(container.dispose);

        await container.read(authControllerProvider.future);
        final notifier = container.read(preferencesControllerProvider.notifier);
        await notifier.ensureLocalPreferencesLoaded();

        expect(container.read(preferencesControllerProvider).hideBalances, isTrue);
        expect(container.read(preferencesControllerProvider).hapticsEnabled, isFalse);

        // Successful PATCH updates server + local cache while preserving device toggles.
        final ok = await notifier.updatePreferences(
          themeMode: AppThemePreference.dark,
          locale: AppLocaleCode.my,
        );
        expect(ok, isTrue);
        final afterPatch = container.read(preferencesControllerProvider);
        expect(afterPatch.themeMode, AppThemePreference.dark);
        expect(afterPatch.locale, AppLocaleCode.my);
        expect(afterPatch.hideBalances, isTrue);
        expect(afterPatch.hapticsEnabled, isFalse);

        final stored = await SharedPreferences.getInstance();
        expect(stored.getString(customerThemePrefsKey), 'DARK');
        expect(stored.getString(customerLocalePrefsKey), 'MY');

        // Failed PATCH rolls back theme/locale cleanly without resetting device toggles.
        final failed = await notifier.updatePreferences(themeMode: AppThemePreference.light);
        expect(failed, isFalse);
        final afterRollback = container.read(preferencesControllerProvider);
        expect(afterRollback.themeMode, AppThemePreference.dark);
        expect(afterRollback.locale, AppLocaleCode.my);
        expect(afterRollback.hideBalances, isTrue);
        expect(afterRollback.hapticsEnabled, isFalse);
        expect(afterRollback.errorMessage, isNotNull);

        // Toggle back off persists cleanly.
        await notifier.toggleHideBalances();
        expect(container.read(preferencesControllerProvider).hideBalances, isFalse);
        expect(stored.getBool(customerHideBalancesPrefsKey), isFalse);
      },
    );
  });

  group('CustomerProfileSheet & PreferencesSheet — Profile, Settings & 2.0x A11y', () {
    testWidgets(
      'PreferencesSheet opens CustomerProfileSheet, toggles privacy/haptics, and shows version + server sync badge',
      (WidgetTester tester) async {
        tester.view.physicalSize = const Size(390, 844);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.reset);

        String? copiedClipboardText;
        TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(
          SystemChannels.platform,
          (MethodCall call) async {
            if (call.method == 'Clipboard.setData') {
              copiedClipboardText = (call.arguments as Map<dynamic, dynamic>)['text'] as String?;
            }
            return null;
          },
        );
        addTearDown(
          () => TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
              .setMockMethodCallHandler(SystemChannels.platform, null),
        );

        final authRepo = _MockAuthRepository();
        final portalRepo = _MockPortalRepository();
        final prefsRepo = _MockPreferencesRepository();
        _stubPortalApp(authRepo, portalRepo, prefsRepo);

        await tester.pumpWidget(_buildPortalApp(authRepo, portalRepo, prefsRepo));
        await tester.pumpAndSettle();

        // Open full-page CustomerSettingsScreen from AppBar button.
        await tester.tap(find.byTooltip(AppL10n.en.preferencesTooltip));
        await tester.pumpAndSettle();

        expect(find.byType(CustomerSettingsScreen), findsOneWidget);
        expect(find.text(AppL10n.en.syncedWithServerLabel), findsOneWidget);
        expect(find.text(AppL10n.en.memberPassQrShortcutLabel), findsOneWidget);
        expect(find.text('Vela · v1.0.0+1'), findsOneWidget);
        expect(find.byType(BackdropFilter), findsNothing);

        // Toggle Hide Balances & Haptic Feedback switches and verify SharedPreferences persistence.
        final hideSwitch = find.byKey(const ValueKey<String>('vela-hide-balances-switch'));
        final hapticsSwitch = find.byKey(const ValueKey<String>('vela-haptics-switch'));
        await tester.ensureVisible(hideSwitch);
        await tester.pumpAndSettle();
        await tester.tap(hideSwitch);
        await tester.pumpAndSettle();
        await tester.ensureVisible(hapticsSwitch);
        await tester.pumpAndSettle();
        await tester.tap(hapticsSwitch);
        await tester.pumpAndSettle();

        final stored = await SharedPreferences.getInstance();
        expect(stored.getBool(customerHideBalancesPrefsKey), isTrue);
        expect(stored.getBool(customerHapticsPrefsKey), isFalse);

        // Tap Account Profile card -> pushes full-page CustomerProfileScreen.
        final openProfileCard = find.byKey(const ValueKey<String>('vela-open-profile-card'));
        await tester.ensureVisible(openProfileCard);
        await tester.pumpAndSettle();
        await tester.tap(openProfileCard);
        await tester.pumpAndSettle();

        expect(find.byType(CustomerProfileScreen), findsOneWidget);
        expect(find.text('U Kyaw Min'), findsWidgets);
        expect(find.text('ဦးကျော်မင်း'), findsWidgets);
        expect(find.text('CUST-0042'), findsWidgets);
        expect(find.text('09400000042'), findsWidgets);
        expect(find.text('kyawmin@example.com'), findsOneWidget);
        expect(find.text('No. 42, Pyay Road, Yangon'), findsOneWidget);
        expect(find.text('Duwun Star Electronic Shop'), findsWidgets);
        expect(find.text('500,000 MMK'), findsOneWidget);
        expect(find.text('375,000 MMK'), findsOneWidget);
        expect(find.text('125,000 MMK'), findsWidgets);
        expect(find.text('340 pts'), findsWidgets);
        expect(find.byType(BackdropFilter), findsNothing);

        // 1-tap Copy Member Code writes CUST-0042 to clipboard and shows SnackBar.
        await tester.tap(find.byKey(const ValueKey<String>('vela-profile-copy-code')));
        await tester.pumpAndSettle();
        expect(copiedClipboardText, 'CUST-0042');
        expect(find.text(AppL10n.en.memberCodeCopiedMessage), findsOneWidget);

        // Quick Refresh Profile triggers portalRepo.getProfile() again.
        final refreshBtn = find.byKey(const ValueKey<String>('vela-profile-refresh-btn'));
        await tester.ensureVisible(refreshBtn);
        await tester.pumpAndSettle();
        await tester.tap(refreshBtn);
        await tester.pumpAndSettle();
        verify(() => portalRepo.getProfile()).called(greaterThanOrEqualTo(2));

        // Show Member Pass QR launches MemberPassSheet with barcode.
        final passBtn = find.byKey(const ValueKey<String>('vela-profile-member-pass-btn'));
        await tester.ensureVisible(passBtn);
        await tester.pumpAndSettle();
        await tester.tap(passBtn);
        await tester.pumpAndSettle();

        expect(find.byType(MemberPassSheet), findsOneWidget);
        expect(find.text('CUST-0042'), findsWidgets);
        expect(find.byType(CustomPaint), findsWidgets);
      },
    );

    testWidgets(
      'PreferencesSheet and CustomerProfileSheet pass WCAG a11y at 2.0x textScale in EN Light and MY Dark',
      (WidgetTester tester) async {
        tester.view.physicalSize = const Size(390, 844);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.reset);

        final handle = tester.ensureSemantics();
        try {
          for (final ({String id, AppThemePreference theme, AppLocaleCode locale}) combo in const [
            (id: 'en-light', theme: AppThemePreference.light, locale: AppLocaleCode.en),
            (id: 'my-dark', theme: AppThemePreference.dark, locale: AppLocaleCode.my),
          ]) {
            final l10n = AppL10n.forLocale(combo.locale);
            final authRepo = _MockAuthRepository();
            final portalRepo = _MockPortalRepository();
            final prefsRepo = _MockPreferencesRepository();
            _stubPortalApp(
              authRepo,
              portalRepo,
              prefsRepo,
              themeMode: combo.theme,
              locale: combo.locale,
            );

            await tester.pumpWidget(
              _buildPortalApp(
                authRepo,
                portalRepo,
                prefsRepo,
                scopeKey: ValueKey<String>('a11y-${combo.id}'),
                textScale: 2.0,
              ),
            );
            await tester.pumpAndSettle();

            await tester.tap(find.byTooltip(l10n.preferencesTooltip));
            await tester.pumpAndSettle();
            expect(find.byType(CustomerSettingsScreen), findsOneWidget);
            expect(find.byType(BackdropFilter), findsNothing);
            await expectAccessible(tester);

            final profileCard = find.byKey(const ValueKey<String>('vela-open-profile-card'));
            await tester.ensureVisible(profileCard);
            await tester.pumpAndSettle();
            await tester.tap(profileCard);
            await tester.pumpAndSettle();
            expect(find.byType(CustomerProfileScreen), findsOneWidget);
            expect(find.byType(BackdropFilter), findsNothing);
            await expectAccessible(tester);

            await tester.tap(find.byType(BackButton));
            await tester.pumpAndSettle();
            await tester.tap(find.byType(BackButton));
            await tester.pumpAndSettle();
          }
        } finally {
          handle.dispose();
        }
      },
    );

    testWidgets(
      'PreferencesSheet preserves isReleaseMode diagnostics hiding and launches Member Pass QR shortcut',
      (WidgetTester tester) async {
        tester.view.physicalSize = const Size(390, 844);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.reset);

        final authRepo = _MockAuthRepository();
        final portalRepo = _MockPortalRepository();
        final prefsRepo = _MockPreferencesRepository();
        _stubPortalApp(authRepo, portalRepo, prefsRepo);

        final container = ProviderContainer(
          overrides: [
            authRepositoryProvider.overrideWithValue(authRepo),
            portalRepositoryProvider.overrideWithValue(portalRepo),
            preferencesRepositoryProvider.overrideWithValue(prefsRepo),
            tokenStorageProvider.overrideWithValue(InMemoryTokenStorage()),
          ],
        );
        addTearDown(container.dispose);
        await container.read(authControllerProvider.future);

        await tester.pumpWidget(
          UncontrolledProviderScope(
            container: container,
            child: MaterialApp(
              localizationsDelegates: const <LocalizationsDelegate<dynamic>>[
                AppL10n.delegate,
                ...GlobalMaterialLocalizations.delegates,
              ],
              supportedLocales: const <Locale>[Locale('en'), Locale('my')],
              home: Scaffold(
                body: Builder(
                  builder: (context) => Center(
                    child: AppButton(
                      label: 'Open Release Prefs',
                      onPressed: () => showPreferencesSheet(context, isReleaseMode: true),
                    ),
                  ),
                ),
              ),
            ),
          ),
        );
        await tester.pumpAndSettle();

        await tester.tap(find.text('Open Release Prefs'));
        await tester.pumpAndSettle();

        expect(find.text(AppL10n.en.supportInfoTitle), findsOneWidget);
        expect(find.text(AppL10n.en.serverAndErrorLogsLabel), findsNothing);

        final memberPassRow = find.byKey(const ValueKey<String>('vela-prefs-member-pass-row'));
        await tester.ensureVisible(memberPassRow);
        await tester.pumpAndSettle();
        await tester.tap(memberPassRow);
        await tester.pumpAndSettle();

        expect(find.byType(MemberPassSheet), findsOneWidget);
        expect(find.text('CUST-0042'), findsWidgets);
      },
    );

    testWidgets('CustomerProfileSheet handles missing creditLimit and error retry recovery', (
      WidgetTester tester,
    ) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final authRepo = _MockAuthRepository();
      final portalRepo = _MockPortalRepository();
      final prefsRepo = _MockPreferencesRepository();
      _stubPortalApp(authRepo, portalRepo, prefsRepo);

      var attempts = 0;
      when(() => portalRepo.getProfile()).thenAnswer((_) async {
        attempts += 1;
        if (attempts == 1) {
          throw const NetworkFailure(message: 'Temporary profile network error');
        }
        return _customerProfile(creditLimit: null, outstanding: '0.00');
      });

      await tester.pumpWidget(_buildPortalApp(authRepo, portalRepo, prefsRepo));
      await tester.pumpAndSettle();

      await tester.tap(find.byTooltip(AppL10n.en.preferencesTooltip));
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const ValueKey<String>('vela-open-profile-card')));
      await tester.pumpAndSettle();

      expect(find.byType(CustomerProfileScreen), findsOneWidget);
      expect(
        find.descendant(
          of: find.byType(CustomerProfileScreen),
          matching: find.text('Temporary profile network error'),
        ),
        findsOneWidget,
      );

      final retryBtn = find.text(AppL10n.en.retryLabel).last;
      await tester.ensureVisible(retryBtn);
      await tester.pumpAndSettle();
      await tester.tap(retryBtn);
      await tester.pumpAndSettle();

      expect(find.text(AppL10n.en.noCreditLimitLabel), findsOneWidget);
      expect(find.text('0 MMK'), findsWidgets);
    });
  });

  group('PortalOverviewScreen — Balance Privacy Masking', () {
    testWidgets(
      'masks and reveals Outstanding Balance & Credit Limit on 1-tap eye toggle with a11y parity',
      (WidgetTester tester) async {
        tester.view.physicalSize = const Size(390, 844);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.reset);

        final handle = tester.ensureSemantics();
        try {
          final authRepo = _MockAuthRepository();
          final portalRepo = _MockPortalRepository();
          final prefsRepo = _MockPreferencesRepository();
          _stubPortalApp(authRepo, portalRepo, prefsRepo);

          await tester.pumpWidget(_buildPortalApp(authRepo, portalRepo, prefsRepo, textScale: 2.0));
          await tester.pumpAndSettle();

          // Visible by default: real amounts rendered.
          expect(find.text('125,000 MMK'), findsWidgets);
          expect(find.text('500,000 MMK'), findsOneWidget);
          expect(find.text('•••••• MMK'), findsNothing);
          expect(find.byIcon(Icons.visibility_outlined), findsOneWidget);
          await expectAccessible(tester);

          // 1-tap eye toggle masks hero Outstanding Balance & Credit Limit KPI cleanly.
          final toggleBtn = find.byKey(const ValueKey<String>('vela-toggle-balance-visibility'));
          expect(toggleBtn, findsOneWidget);
          await tester.tap(toggleBtn);
          await tester.pumpAndSettle();

          expect(find.text('•••••• MMK'), findsNWidgets(2));
          expect(find.text('500,000 MMK'), findsNothing);
          expect(find.bySemanticsLabel(AppL10n.en.balanceHiddenSemanticLabel), findsWidgets);
          expect(find.byIcon(Icons.visibility_off_outlined), findsOneWidget);
          await expectAccessible(tester);

          final stored = await SharedPreferences.getInstance();
          expect(stored.getBool(customerHideBalancesPrefsKey), isTrue);

          // Tap again to reveal real figures.
          await tester.tap(toggleBtn);
          await tester.pumpAndSettle();

          expect(find.text('•••••• MMK'), findsNothing);
          expect(find.text('125,000 MMK'), findsWidgets);
          expect(find.text('500,000 MMK'), findsOneWidget);
          expect(find.byIcon(Icons.visibility_outlined), findsOneWidget);
          await expectAccessible(tester);
        } finally {
          handle.dispose();
        }
      },
    );
  });
}
