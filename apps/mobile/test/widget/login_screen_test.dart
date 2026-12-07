import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:mocktail/mocktail.dart';
import 'package:retail_erp_mobile/app.dart';
import 'package:retail_erp_mobile/core/di/core_providers.dart';
import 'package:retail_erp_mobile/core/errors/app_failure.dart';
import 'package:retail_erp_mobile/core/l10n/app_l10n.dart';
import 'package:retail_erp_mobile/core/security/token_storage.dart';
import 'package:retail_erp_mobile/core/theme/app_theme.dart';
import 'package:retail_erp_mobile/core/widgets/app_widgets.dart';
import 'package:retail_erp_mobile/features/auth/domain/auth_models.dart';
import 'package:retail_erp_mobile/features/auth/domain/auth_repository.dart';
import 'package:retail_erp_mobile/features/auth/presentation/login_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'a11y_test_helper.dart';

class MockAuthRepository extends Mock implements AuthRepository {}

AuthSession _customerSession() => const AuthSession(
  actorType: AppActorType.customer,
  audience: 'retail-erp:portal',
  user: AuthUser(id: 'cu-1', fullName: 'Min Aung', phone: '09123456789'),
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
    code: 'CUST-001',
    name: 'Min Aung',
    phone: '09123456789',
  ),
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

  testWidgets(
    'renders customer-only login with phone + passcode and submits configured tenantCode',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final repo = MockAuthRepository();
      when(() => repo.restoreSession()).thenAnswer((_) async => null);
      when(
        () => repo.portalLogin(tenantCode: 'DUWUNSTAR', phone: '09123456789', passcode: '123456'),
      ).thenAnswer((_) async => _customerSession());

      await tester.pumpWidget(buildHarness(repo));
      await tester.pumpAndSettle();

      expect(find.text('Customer Portal Sign In'), findsOneWidget);
      expect(find.text('Sign In to Customer Portal'), findsOneWidget);
      // Customer mobile app strictly shows Phone Number + Passcode only (no shop/domain field or Staff toggle).
      expect(find.byType(TextFormField), findsNWidgets(2));
      expect(find.text('Staff'), findsNothing);
      expect(find.text('Shop Code'), findsNothing);
      expect(find.byType(SegmentedButton<Object>), findsNothing);

      await tester.enterText(find.byType(TextFormField).at(0), '09123456789');
      await tester.enterText(find.byType(TextFormField).at(1), '123456');

      await tester.ensureVisible(find.text('Sign In to Customer Portal'));
      await tester.tap(find.text('Sign In to Customer Portal'));
      await tester.pumpAndSettle();

      verify(
        () => repo.portalLogin(tenantCode: 'DUWUNSTAR', phone: '09123456789', passcode: '123456'),
      ).called(1);
    },
  );

  testWidgets('surfaces AppFailure banner on customer login error and recovers on retry', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);

    final repo = MockAuthRepository();
    when(() => repo.restoreSession()).thenAnswer((_) async => null);
    when(() => repo.portalLogin(tenantCode: 'DUWUNSTAR', phone: '09123456789', passcode: '000000'))
        .thenThrow(const UnauthorizedFailure(message: 'Invalid phone number or passcode.'));

    await tester.pumpWidget(buildHarness(repo));
    await tester.pumpAndSettle();

    await tester.enterText(find.byType(TextFormField).at(0), '09123456789');
    await tester.enterText(find.byType(TextFormField).at(1), '000000');
    await tester.ensureVisible(find.text('Sign In to Customer Portal'));
    await tester.tap(find.text('Sign In to Customer Portal'));
    await tester.pumpAndSettle();

    expect(find.text('Invalid phone number or passcode.'), findsOneWidget);

    when(() => repo.portalLogin(tenantCode: 'DUWUNSTAR', phone: '09123456789', passcode: '000000'))
        .thenAnswer((_) async => _customerSession());
    await tester.ensureVisible(find.text('Sign In to Customer Portal'));
    await tester.tap(find.text('Sign In to Customer Portal'));
    await tester.pumpAndSettle();

    verify(
      () => repo.portalLogin(tenantCode: 'DUWUNSTAR', phone: '09123456789', passcode: '000000'),
    ).called(2);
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

  testWidgets('destructive AppButton passes dark mode a11y guidelines at 2.0x scale', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    final handle = tester.ensureSemantics();
    try {
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.dark(),
          home: MediaQuery(
            data: const MediaQueryData(textScaler: TextScaler.linear(2.0)),
            child: Scaffold(
              body: Center(
                child: AppButton(
                  label: 'Remove Item',
                  variant: AppButtonVariant.destructive,
                  onPressed: () {},
                ),
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      await expectAccessible(tester);
    } finally {
      handle.dispose();
    }
  });

  testWidgets(
    'Login displays Duwun Star Customer branding & pre-login EN/MY chip toggles locale cleanly',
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

  testWidgets('rejects passcodes shorter than 6 digits before calling portalLogin (AUD-P3-04)', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);

    final repo = MockAuthRepository();
    when(() => repo.restoreSession()).thenAnswer((_) async => null);

    await tester.pumpWidget(buildHarness(repo));
    await tester.pumpAndSettle();

    await tester.enterText(find.byType(TextFormField).at(0), '09123456789');
    await tester.enterText(find.byType(TextFormField).at(1), '12345');

    await tester.ensureVisible(find.text(AppL10n.en.signInCustomerPortal));
    await tester.tap(find.text(AppL10n.en.signInCustomerPortal));
    await tester.pumpAndSettle();

    expect(find.text(AppL10n.en.passcodeInvalidError), findsOneWidget);
    verifyNever(
      () => repo.portalLogin(
        tenantCode: any(named: 'tenantCode'),
        phone: any(named: 'phone'),
        passcode: any(named: 'passcode'),
      ),
    );
  });
}
