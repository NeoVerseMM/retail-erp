import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:mocktail/mocktail.dart';
import 'package:retail_erp_mobile/app.dart';
import 'package:retail_erp_mobile/core/di/core_providers.dart';
import 'package:retail_erp_mobile/core/errors/app_failure.dart';
import 'package:retail_erp_mobile/core/l10n/app_l10n.dart';
import 'package:retail_erp_mobile/core/offline/offline_checkout_queue.dart';
import 'package:retail_erp_mobile/core/security/token_storage.dart';
import 'package:retail_erp_mobile/core/theme/app_theme.dart';
import 'package:retail_erp_mobile/core/widgets/app_widgets.dart';
import 'package:retail_erp_mobile/features/auth/domain/auth_models.dart';
import 'package:retail_erp_mobile/features/auth/domain/auth_repository.dart';
import 'package:retail_erp_mobile/features/auth/presentation/login_screen.dart';
import 'package:retail_erp_mobile/features/auth/presentation/tenant_select_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'a11y_test_helper.dart';

class MockAuthRepository extends Mock implements AuthRepository {}

AuthSession _customerSession() => const AuthSession(
  actorType: AppActorType.customer,
  audience: 'customer_portal',
  requiresTenantSelection: false,
  user: AuthUser(id: 'cu-1', fullName: 'Min Aung', phone: '09123456789'),
  tenant: AuthTenant(
    id: 't-1',
    slug: 'demo-shop',
    name: 'Demo Electronics',
    status: 'ACTIVE',
    defaultCurrency: 'MMK',
    currencyScale: 0,
    timezone: 'Asia/Yangon',
  ),
  customer: AuthCustomerSummary(
    id: 'c-1',
    code: 'CUST-001',
    name: 'Min Aung',
    phone: '09123456789',
  ),
);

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

  Widget buildHarness(AuthRepository repo, {double textScale = 1.0, ThemeData? theme}) {
    return ProviderScope(
      overrides: [
        authRepositoryProvider.overrideWithValue(repo),
        tokenStorageProvider.overrideWithValue(InMemoryTokenStorage()),
        offlineQueueProvider.overrideWithValue(
          OfflineCheckoutQueue(prefsFactory: SharedPreferences.getInstance),
        ),
      ],
      child: MaterialApp(
        theme: theme ?? AppTheme.light(),
        home: MediaQuery(
          data: MediaQueryData(textScaler: TextScaler.linear(textScale)),
          child: const LoginScreen(),
        ),
      ),
    );
  }

  testWidgets('defaults to Customer Portal login, validates & submits credentials', (tester) async {
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);

    final repo = MockAuthRepository();
    when(() => repo.restoreSession()).thenAnswer((_) async => null);
    when(() => repo.portalLogin(tenantSlug: 'demo-shop', phone: '09123456789', passcode: '123456'))
        .thenAnswer((_) async => _customerSession());

    await tester.pumpWidget(buildHarness(repo));
    await tester.pumpAndSettle();

    expect(find.text('Customer Portal Sign In'), findsOneWidget);
    expect(find.text('Sign In to Customer Portal'), findsOneWidget);

    await tester.enterText(find.byType(TextFormField).at(0), 'demo-shop');
    await tester.enterText(find.byType(TextFormField).at(1), '09123456789');
    await tester.enterText(find.byType(TextFormField).at(2), '123456');

    await tester.ensureVisible(find.text('Sign In to Customer Portal'));
    await tester.tap(find.text('Sign In to Customer Portal'));
    await tester.pumpAndSettle();

    verify(
      () => repo.portalLogin(tenantSlug: 'demo-shop', phone: '09123456789', passcode: '123456'),
    ).called(1);
  });

  testWidgets('switches to Staff mode and surfaces AppFailure banner cleanly', (tester) async {
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);

    final repo = MockAuthRepository();
    when(() => repo.restoreSession()).thenAnswer((_) async => null);
    when(
      () =>
          repo.staffLogin(email: 'owner@demo.local', password: 'wrong-password', tenantSlug: null),
    ).thenThrow(const UnauthorizedFailure(message: 'Invalid email or password.'));

    await tester.pumpWidget(buildHarness(repo));
    await tester.pumpAndSettle();

    await tester.tap(find.text('Staff'));
    await tester.pumpAndSettle();

    expect(find.text('Staff Mobile Workspace'), findsOneWidget);

    await tester.enterText(find.byType(TextFormField).at(0), 'owner@demo.local');
    await tester.enterText(find.byType(TextFormField).at(1), 'wrong-password');
    await tester.ensureVisible(find.text('Sign In to Staff Mode'));
    await tester.tap(find.text('Sign In to Staff Mode'));
    await tester.pumpAndSettle();

    expect(find.text('Invalid email or password.'), findsOneWidget);

    when(
      () =>
          repo.staffLogin(email: 'owner@demo.local', password: 'wrong-password', tenantSlug: null),
    ).thenAnswer((_) async => _staffSession());
    await tester.ensureVisible(find.text('Sign In to Staff Mode'));
    await tester.tap(find.text('Sign In to Staff Mode'));
    await tester.pumpAndSettle();
  });

  testWidgets('meets accessibility guidelines at 2.0x scale in light and dark modes', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    final handle = tester.ensureSemantics();
    try {
      final repo = MockAuthRepository();
      when(() => repo.restoreSession()).thenAnswer((_) async => null);

      await tester.pumpWidget(buildHarness(repo, textScale: 2.0, theme: AppTheme.light()));
      await tester.pumpAndSettle();
      await expectAccessible(tester);

      await tester.pumpWidget(buildHarness(repo, textScale: 2.0, theme: AppTheme.dark()));
      await tester.pumpAndSettle();
      await expectAccessible(tester);
    } finally {
      handle.dispose();
    }
  });

  testWidgets('destructive AppButton and TenantSelectScreen pass dark mode a11y guidelines', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    final handle = tester.ensureSemantics();
    try {
      final repo = MockAuthRepository();
      when(() => repo.restoreSession()).thenAnswer(
        (_) async => const AuthSession(
          actorType: AppActorType.preTenantStaff,
          audience: 'staff_erp',
          requiresTenantSelection: true,
          user: AuthUser(id: 'u-1', fullName: 'Kyaw Thu', email: 'owner@demo.local'),
          memberships: [
            StaffMembership(
              membershipId: 'm-1',
              tenantId: 't-1',
              tenantSlug: 'demo-shop',
              tenantName: 'Demo Electronics',
              tenantStatus: 'ACTIVE',
              defaultCurrency: 'MMK',
              currencyScale: 0,
              timezone: 'Asia/Yangon',
              isOwner: true,
              status: 'ACTIVE',
            ),
          ],
        ),
      );

      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            authRepositoryProvider.overrideWithValue(repo),
            tokenStorageProvider.overrideWithValue(InMemoryTokenStorage()),
          ],
          child: MaterialApp(
            theme: AppTheme.dark(),
            home: MediaQuery(
              data: const MediaQueryData(textScaler: TextScaler.linear(2.0)),
              child: Stack(
                children: [
                  const TenantSelectScreen(),
                  Align(
                    alignment: Alignment.bottomCenter,
                    child: Padding(
                      padding: const EdgeInsets.all(16),
                      child: AppButton(
                        label: 'Delete Draft',
                        variant: AppButtonVariant.destructive,
                        onPressed: () {},
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text(AppL10n.en.workspaceLiveTagHint), findsOneWidget);
      await expectAccessible(tester);
    } finally {
      handle.dispose();
    }
  });

  testWidgets(
    'Login displays Duwun Star Shop ERP branding & pre-login EN/MY chip toggles locale cleanly',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);
      addTearDown(tester.platformDispatcher.clearPlatformBrightnessTestValue);
      final handle = tester.ensureSemantics();
      try {
        final repo = MockAuthRepository();
        when(() => repo.restoreSession()).thenAnswer((_) async => null);

        tester.platformDispatcher.platformBrightnessTestValue = Brightness.dark;
        await tester.pumpWidget(
          ProviderScope(
            overrides: [
              authRepositoryProvider.overrideWithValue(repo),
              tokenStorageProvider.overrideWithValue(InMemoryTokenStorage()),
              offlineQueueProvider.overrideWithValue(
                OfflineCheckoutQueue(prefsFactory: SharedPreferences.getInstance),
              ),
            ],
            child: const MediaQuery(
              data: MediaQueryData(textScaler: TextScaler.linear(2.0)),
              child: RetailErpApp(),
            ),
          ),
        );
        await tester.pumpAndSettle();

        expect(find.text(AppL10n.en.appTitle), findsOneWidget);
        expect(find.text(AppL10n.en.loginBrandSubtitle), findsOneWidget);
        expect(find.byTooltip(AppL10n.en.languageEnglish), findsOneWidget);
        await expectAccessible(tester);

        final myChip = find.widgetWithText(ChoiceChip, 'မြန်မာ');
        await Scrollable.ensureVisible(tester.element(myChip), alignment: 0.5);
        await tester.pumpAndSettle();
        await tester.tap(myChip);
        await tester.pumpAndSettle();

        expect(find.text(AppL10n.my.appTitle), findsOneWidget);
        expect(find.text(AppL10n.my.customerPortalSignIn), findsOneWidget);
        await expectAccessible(tester);

        final enChip = find.widgetWithText(ChoiceChip, 'EN');
        await Scrollable.ensureVisible(tester.element(enChip), alignment: 0.5);
        await tester.pumpAndSettle();
        await tester.tap(enChip);
        await tester.pumpAndSettle();
        expect(find.text(AppL10n.en.customerPortalSignIn), findsOneWidget);
      } finally {
        handle.dispose();
      }
    },
  );
}
