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
import 'package:vela_mobile_core/vela_mobile_core.dart' show AppLocaleCode, VelaSegmentedControl;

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
    'renders customer-only Vela multi-shop login (shop code + phone + passcode, zero staff toggle)',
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
      // Customer mobile app strictly shows Shop Code + Phone Number + Passcode (zero Staff toggle).
      expect(find.byType(TextField), findsNWidgets(3));
      expect(find.text('Staff'), findsNothing);
      expect(find.text('Shop Code'), findsOneWidget);
      expect(find.byType(SegmentedButton<Object>), findsNothing);

      await tester.enterText(find.byType(TextField).at(1), '09123456789');
      await tester.enterText(find.byType(TextField).at(2), '123456');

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

    await tester.enterText(find.byType(TextField).at(1), '09123456789');
    await tester.enterText(find.byType(TextField).at(2), '000000');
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
        expect(find.byType(VelaSegmentedControl<AppLocaleCode>), findsOneWidget);
        await expectAccessible(tester);

        final myChip = find.descendant(
          of: find.byType(VelaSegmentedControl<AppLocaleCode>),
          matching: find.text('မြန်မာ'),
        );
        await Scrollable.ensureVisible(tester.element(myChip), alignment: 0.5);
        await tester.pumpAndSettle();
        await tester.tap(myChip);
        await tester.pumpAndSettle();

        expect(find.text(AppL10n.my.appTitle), findsOneWidget);
        expect(find.text(AppL10n.my.customerPortalSignIn), findsOneWidget);
        await expectAccessible(tester);

        final enChip = find.descendant(
          of: find.byType(VelaSegmentedControl<AppLocaleCode>),
          matching: find.text('EN'),
        );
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

    await tester.enterText(find.byType(TextField).at(1), '09123456789');
    await tester.enterText(find.byType(TextField).at(2), '12345');

    await tester.ensureVisible(find.text(AppL10n.en.signInCustomerPortal));
    await tester.tap(find.text(AppL10n.en.signInCustomerPortal));
    await tester.pumpAndSettle();

    expect(find.text(AppL10n.en.passcodeInvalidError), findsOneWidget);
    expect(AppL10n.en.passcodeInvalidError, 'Passcode must be 6 to 12 digits');
    expect(
      AppL10n.my.passcodeInvalidError,
      'လျှို့ဝှက်ကုဒ်သည် ဂဏန်း ၆ လုံးမှ ၁၂ လုံးအတွင်း ရှိရမည်',
    );
    verifyNever(
      () => repo.portalLogin(
        tenantCode: any(named: 'tenantCode'),
        phone: any(named: 'phone'),
        passcode: any(named: 'passcode'),
      ),
    );
  });

  testWidgets('normalizes Myanmar digits in phone & passcode fields and submits ASCII values', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);

    final repo = MockAuthRepository();
    when(() => repo.restoreSession()).thenAnswer((_) async => null);
    when(
      () =>
          repo.portalLogin(tenantCode: 'DUWUNSTAR', phone: '+95 9-250-000-001', passcode: '246810'),
    ).thenAnswer((_) async => _customerSession());

    await tester.pumpWidget(buildHarness(repo));
    await tester.pumpAndSettle();

    final phoneField = find.byType(TextField).at(1);
    final passcodeField = find.byType(TextField).at(2);

    // Phone allows +, spaces, hyphens while normalizing Myanmar digits (၀-၉ -> 0-9).
    await tester.enterText(phoneField, '+၉၅ ၉-၂၅၀-၀၀၀-၀၀၁');
    // Passcode normalizes Myanmar digits first and strips non-digits.
    await tester.enterText(passcodeField, '၂၄-၆၈a၁၀');
    await tester.pump();

    final phoneEditable = tester.widget<EditableText>(
      find.descendant(of: phoneField, matching: find.byType(EditableText)),
    );
    final passcodeEditable = tester.widget<EditableText>(
      find.descendant(of: passcodeField, matching: find.byType(EditableText)),
    );
    expect(phoneEditable.controller.text, '+95 9-250-000-001');
    expect(passcodeEditable.controller.text, '246810');

    await tester.ensureVisible(find.text(AppL10n.en.signInCustomerPortal));
    await tester.tap(find.text(AppL10n.en.signInCustomerPortal));
    await tester.pumpAndSettle();

    verify(
      () =>
          repo.portalLogin(tenantCode: 'DUWUNSTAR', phone: '+95 9-250-000-001', passcode: '246810'),
    ).called(1);
  });

  testWidgets('caps passcode input at 12 digits and validates > 12 digit passcodes', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);

    final repo = MockAuthRepository();
    when(() => repo.restoreSession()).thenAnswer((_) async => null);

    await tester.pumpWidget(buildHarness(repo));
    await tester.pumpAndSettle();

    final phoneField = find.byType(TextField).at(1);
    final passcodeField = find.byType(TextField).at(2);
    final passcodeEditable = tester.widget<EditableText>(
      find.descendant(of: passcodeField, matching: find.byType(EditableText)),
    );

    await tester.enterText(phoneField, '၀၉၂၅၀၀၀၀၀၀၁');
    // Entering 14 Myanmar digits caps cleanly at 12 ASCII digits.
    await tester.enterText(passcodeField, '၁၂၃၄၅၆၇၈၉၀၁၂၃၄');
    await tester.pump();
    expect(passcodeEditable.controller.text, '123456789012');

    // Programmatic/autofill >12 digit value is rejected by the validator before portalLogin.
    passcodeEditable.controller.text = '1234567890123';
    await tester.pump();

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

  testWidgets('caps phone input at 32 characters and rejects > 32 character phone numbers', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);

    final repo = MockAuthRepository();
    when(() => repo.restoreSession()).thenAnswer((_) async => null);

    await tester.pumpWidget(buildHarness(repo));
    await tester.pumpAndSettle();

    final phoneField = find.byType(TextField).at(1);
    final passcodeField = find.byType(TextField).at(2);
    final phoneEditable = tester.widget<EditableText>(
      find.descendant(of: phoneField, matching: find.byType(EditableText)),
    );

    // Entering >32 characters (with Myanmar digits) normalizes and caps cleanly at 32 characters.
    await tester.enterText(phoneField, '+၉၅ ၉-၂၅၀-၀၀၀-၀၀၁-၁၂၃၄၅၆၇၈၉၀-၁၂၃၄၅၆၇၈၉၀');
    await tester.enterText(passcodeField, '123456');
    await tester.pump();
    expect(phoneEditable.controller.text.length, 32);
    expect(phoneEditable.controller.text, '+95 9-250-000-001-1234567890-123');

    // Programmatic/autofill >32 character value fails validation before calling portalLogin.
    phoneEditable.controller.text = '+95 9-250-000-001-1234567890-1234';
    expect(phoneEditable.controller.text.length, 33);
    await tester.pump();

    await tester.ensureVisible(find.text(AppL10n.en.signInCustomerPortal));
    await tester.tap(find.text(AppL10n.en.signInCustomerPortal));
    await tester.pumpAndSettle();

    expect(find.text(AppL10n.en.phoneInvalidError), findsOneWidget);
    verifyNever(
      () => repo.portalLogin(
        tenantCode: any(named: 'tenantCode'),
        phone: any(named: 'phone'),
        passcode: any(named: 'passcode'),
      ),
    );
  });
}
