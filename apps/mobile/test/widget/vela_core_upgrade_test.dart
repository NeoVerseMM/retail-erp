import 'dart:async';

import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:mocktail/mocktail.dart';
import 'package:retail_erp_mobile/app.dart';
import 'package:retail_erp_mobile/core/config/app_config.dart';
import 'package:retail_erp_mobile/core/di/core_providers.dart';
import 'package:retail_erp_mobile/core/errors/app_failure.dart';
import 'package:retail_erp_mobile/core/l10n/app_l10n.dart';
import 'package:retail_erp_mobile/core/preferences/preferences_repository.dart';
import 'package:retail_erp_mobile/core/router/app_router.dart';
import 'package:retail_erp_mobile/core/widgets/app_widgets.dart';
import 'package:retail_erp_mobile/features/auth/domain/auth_models.dart';
import 'package:retail_erp_mobile/features/auth/domain/auth_repository.dart';
import 'package:retail_erp_mobile/features/auth/presentation/login_screen.dart';
import 'package:retail_erp_mobile/features/portal/domain/portal_models.dart';
import 'package:retail_erp_mobile/features/portal/domain/portal_repository.dart';
import 'package:retail_erp_mobile/features/portal/presentation/portal_invoice_filter.dart';
import 'package:retail_erp_mobile/features/portal/presentation/portal_loyalty_screen.dart';
import 'package:retail_erp_mobile/features/settings/presentation/customer_diagnostics_screen.dart';
import 'package:retail_erp_mobile/features/settings/presentation/customer_legal_screen.dart';
import 'package:retail_erp_mobile/features/settings/presentation/customer_profile_screen.dart';
import 'package:retail_erp_mobile/features/settings/presentation/customer_settings_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart' hide VelaBrandMark;

import 'a11y_test_helper.dart';

class _MockAuthRepository extends Mock implements AuthRepository {}

class _MockPortalRepository extends Mock implements PortalRepository {}

class _MockPreferencesRepository extends Mock implements PreferencesRepository {}

AuthSession _customerSession({
  AppThemePreference theme = AppThemePreference.light,
  AppLocaleCode locale = AppLocaleCode.en,
}) => AuthSession(
  actorType: AppActorType.customer,
  audience: 'retail-erp:portal',
  user: const AuthUser(
    id: 'cu-101',
    fullName: 'U Kyaw Min',
    phone: '09400000101',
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
    id: 'c-101',
    code: 'CUST-0101',
    name: 'U Kyaw Min',
    nameSecondary: 'ဦးကျော်မင်း',
    phone: '09400000101',
  ),
  portalPreferences: PortalPreferences(themeMode: theme, locale: locale),
);

PortalProfile _profile({
  AppThemePreference theme = AppThemePreference.light,
  AppLocaleCode locale = AppLocaleCode.en,
}) => PortalProfile(
  customerId: 'c-101',
  customerUserId: 'cu-101',
  tenantId: 't-duwun',
  tenantSlug: 'duwun-star',
  tenantName: 'Duwun Star Electronic Shop',
  tenantNameSecondary: 'ဓူဝံကြယ် လျှပ်စစ်ဆိုင်',
  defaultCurrency: 'MMK',
  currencyScale: 0,
  code: 'CUST-0101',
  name: 'U Kyaw Min',
  nameSecondary: 'ဦးကျော်မင်း',
  phone: '09400000101',
  email: 'kyawmin@example.com',
  address: 'No. 101, Pyay Road, Yangon',
  creditLimit: '500000.00',
  outstandingArBalance: '120000.00',
  loyaltyBalance: '450.0000',
  isActive: true,
  preferences: PortalPreferences(themeMode: theme, locale: locale),
);

PortalInvoiceSummary _invoice({
  required String id,
  required String number,
  required String status,
  required String outstanding,
}) => PortalInvoiceSummary(
  id: id,
  invoiceNumber: number,
  sourceType: 'LIVE_SALE',
  status: status,
  issuedAt: '2026-12-20T10:00:00.000Z',
  subtotal: '120000.00',
  discountTotal: '0.00',
  taxTotal: '0.00',
  grandTotal: '120000.00',
  paidTotal: outstanding == '0.00' ? '120000.00' : '0.00',
  creditedTotal: '0.00',
  returnedTotal: '0.00',
  outstandingAmount: outstanding,
);

void _stubPortalData(
  _MockAuthRepository authRepo,
  _MockPortalRepository portalRepo, {
  AppThemePreference theme = AppThemePreference.light,
  AppLocaleCode locale = AppLocaleCode.en,
}) {
  when(() => authRepo.restoreSession())
      .thenAnswer((_) async => _customerSession(theme: theme, locale: locale));
  when(() => authRepo.logout()).thenAnswer((_) async {});
  when(() => portalRepo.getProfile())
      .thenAnswer((_) async => _profile(theme: theme, locale: locale));
  when(
    () => portalRepo.listInvoices(
      status: any(named: 'status'),
      unpaidOnly: any(named: 'unpaidOnly'),
      page: any(named: 'page'),
      limit: any(named: 'limit'),
    ),
  ).thenAnswer((invocation) async {
    final unpaidOnly = invocation.namedArguments[#unpaidOnly] as bool? ?? false;
    final status = invocation.namedArguments[#status] as String?;
    if (unpaidOnly) {
      return PortalPaginatedList<PortalInvoiceSummary>.singlePage(<PortalInvoiceSummary>[
        _invoice(
          id: 'inv-unpaid',
          number: 'INV-2026-UNPAID',
          status: 'FINALIZED',
          outstanding: '120000.00',
        ),
      ]);
    }
    if (status == 'MIGRATED') {
      return PortalPaginatedList<PortalInvoiceSummary>.singlePage(<PortalInvoiceSummary>[
        _invoice(
          id: 'inv-migrated',
          number: 'INV-2026-MIGRATED',
          status: 'MIGRATED',
          outstanding: '0.00',
        ),
      ]);
    }
    return PortalPaginatedList<PortalInvoiceSummary>.singlePage(<PortalInvoiceSummary>[
      _invoice(id: 'inv-1', number: 'INV-2026-0001', status: 'FINALIZED', outstanding: '120000.00'),
      _invoice(id: 'inv-2', number: 'INV-2026-0002', status: 'MIGRATED', outstanding: '0.00'),
    ]);
  });
  when(
    () => portalRepo.listReceipts(
      page: any(named: 'page'),
      limit: any(named: 'limit'),
    ),
  ).thenAnswer(
    (_) async => const PortalPaginatedList<PortalReceiptSummary>.singlePage(<PortalReceiptSummary>[
      PortalReceiptSummary(
        id: 'rcp-1',
        paymentId: 'pay-1',
        receiptNumber: 'RCP-2026-0001',
        paymentNumber: 'PAY-2026-0001',
        paymentMethod: 'CASH',
        paymentStatus: 'POSTED',
        amount: '50000.00',
        issuedAt: '2026-12-19T09:00:00.000Z',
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
      currentBalance: '450.0000',
      lifetimeEarned: '600.0000',
      lifetimeRedeemed: '150.0000',
      totalItems: 1,
      transactions: <PortalLoyaltyTransaction>[
        PortalLoyaltyTransaction(
          id: 'ltx-1',
          txType: 'EARN',
          pointsDelta: '50.0000',
          balanceAfter: '450.0000',
          referenceType: 'INVOICE',
          createdAt: '2026-12-20T10:00:00.000Z',
        ),
      ],
    ),
  );
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() {
    SharedPreferences.setMockInitialValues(<String, Object>{});
  });

  group('QR Member Pass (VelaQrCodeCard)', () {
    testWidgets(
      'renders QrImageView with vela://member/<CODE> payload, pure white quiet zone in Dark Mode, bilingual counter hint, and working Copy action',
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

        final handle = tester.ensureSemantics();
        try {
          for (final locale in const <AppLocaleCode>[AppLocaleCode.en, AppLocaleCode.my]) {
            final l10n = AppL10n.forLocale(locale);
            copiedClipboardText = null;

            await tester.pumpWidget(
              MaterialApp(
                key: ValueKey<String>('qr-pass-${locale.apiValue}'),
                theme: AppTheme.dark(locale: locale),
                locale: locale.toLocale(),
                supportedLocales: const <Locale>[Locale('en'), Locale('my')],
                localizationsDelegates: const <LocalizationsDelegate<dynamic>>[
                  AppL10n.delegate,
                  ...GlobalMaterialLocalizations.delegates,
                ],
                home: Scaffold(
                  body: MemberPassSheet(profile: _profile(locale: locale)),
                ),
              ),
            );
            await tester.pumpAndSettle();

            final qrCardFinder = find.byType(VelaQrCodeCard);
            expect(qrCardFinder, findsOneWidget);
            final qrCard = tester.widget<VelaQrCodeCard>(qrCardFinder);
            expect(qrCard.data, 'vela://member/CUST-0101');
            expect(qrCard.displayCode, 'CUST-0101');

            // Actual QrImageView renders inside a guaranteed pure white quiet zone even in Dark Mode.
            expect(
              find.byWidgetPredicate((Widget w) => w.runtimeType.toString() == 'QrImageView'),
              findsOneWidget,
            );
            final quietZone = tester.widget<Container>(
              find.byKey(const ValueKey<String>('vela_qr_quiet_zone')),
            );
            expect((quietZone.decoration! as BoxDecoration).color, const Color(0xFFFFFFFF));

            // Bilingual QR counter hint rendered cleanly.
            if (locale == AppLocaleCode.en) {
              expect(find.textContaining('Show this QR code at the shop counter'), findsOneWidget);
            } else {
              expect(find.textContaining('ဆိုင်ကောင်တာတွင် ဤ QR Code ကို ပြသပါ'), findsOneWidget);
            }

            await expectAccessible(tester);

            // Copy action copies member code and surfaces VelaSnackBar feedback.
            final copyBtn = find.byKey(const ValueKey<String>('vela-member-pass-copy-btn'));
            await tester.ensureVisible(copyBtn);
            await tester.pumpAndSettle();
            await tester.tap(copyBtn);
            await tester.pumpAndSettle();

            expect(copiedClipboardText, 'CUST-0101');
            expect(find.text(l10n.memberCodeCopiedMessage), findsOneWidget);
          }
        } finally {
          handle.dispose();
        }
      },
    );
  });

  group('Invoice VelaDropdownFilter', () {
    testWidgets(
      'selecting filter options updates portalInvoiceFilterProvider and filters the invoice list cleanly',
      (WidgetTester tester) async {
        tester.view.physicalSize = const Size(390, 844);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.reset);

        final authRepo = _MockAuthRepository();
        final portalRepo = _MockPortalRepository();
        final prefsRepo = _MockPreferencesRepository();
        _stubPortalData(authRepo, portalRepo);

        final container = ProviderContainer(
          overrides: [
            authRepositoryProvider.overrideWithValue(authRepo),
            portalRepositoryProvider.overrideWithValue(portalRepo),
            preferencesRepositoryProvider.overrideWithValue(prefsRepo),
            tokenStorageProvider.overrideWithValue(InMemoryTokenStorage()),
          ],
        );
        addTearDown(container.dispose);

        await tester.pumpWidget(
          UncontrolledProviderScope(container: container, child: const RetailErpApp()),
        );
        await tester.pumpAndSettle();

        // Navigate to Invoices tab -> VelaDropdownFilter replaces horizontal FilterChip bar.
        await tester.tap(find.text(AppL10n.en.portalNavInvoices).last);
        await tester.pumpAndSettle();

        expect(find.byType(FilterChip), findsNothing);
        final dropdownFinder = find.byKey(const ValueKey<String>('portal-invoice-filter-dropdown'));
        expect(dropdownFinder, findsOneWidget);
        expect(container.read(portalInvoiceFilterProvider), PortalInvoiceFilter.all);
        expect(find.text('INV-2026-0001'), findsOneWidget);
        expect(find.text('INV-2026-0002'), findsOneWidget);

        // Select Unpaid -> provider updates and list refreshes to unpaid invoices only.
        await tester.tap(dropdownFinder);
        await tester.pumpAndSettle();
        await tester.tap(find.text(AppL10n.en.filterUnpaid).last);
        await tester.pumpAndSettle();

        expect(container.read(portalInvoiceFilterProvider), PortalInvoiceFilter.unpaid);
        expect(find.text('INV-2026-UNPAID'), findsOneWidget);
        expect(find.text('INV-2026-0002'), findsNothing);

        // Select Migrated -> provider updates and list refreshes to migrated invoices only.
        await tester.tap(dropdownFinder);
        await tester.pumpAndSettle();
        await tester.tap(find.text(AppL10n.en.filterMigrated).last);
        await tester.pumpAndSettle();

        expect(container.read(portalInvoiceFilterProvider), PortalInvoiceFilter.migrated);
        expect(find.text('INV-2026-MIGRATED'), findsOneWidget);
        expect(find.text('INV-2026-UNPAID'), findsNothing);
      },
    );
  });

  group('Full-Page GoRouter Routes & Auth Redirect Guards', () {
    test('redirectForAuthState enforces strict customer-only guard on /portal/* while allowing public utility routes', () {
      const unauth = AsyncData<AuthSession?>(null);
      const staff = AsyncData<AuthSession?>(
        AuthSession(
          actorType: AppActorType.unknown,
          audience: 'retail-erp:staff',
          user: AuthUser(id: 's-1', fullName: 'Cashier'),
        ),
      );
      final customer = AsyncData<AuthSession?>(_customerSession());
      const splashOfflineErr = AsyncError<AuthSession?>('offline', StackTrace.empty);

      // Unauthenticated user: blocked from /portal/profile and all /portal/* routes!
      expect(redirectForAuthState(unauth, '/portal/profile'), '/login');
      expect(redirectForAuthState(unauth, '/portal/settings'), '/login');
      expect(redirectForAuthState(unauth, '/portal/diagnostics'), '/login');
      expect(redirectForAuthState(unauth, '/portal/legal'), '/login');
      expect(redirectForAuthState(unauth, '/portal'), '/login');

      // Staff session: also blocked from /portal/profile!
      expect(redirectForAuthState(staff, '/portal/profile'), '/login');

      // Public utility routes allowed unauthenticated, on splash recovery error, and authenticated.
      expect(redirectForAuthState(unauth, '/settings'), isNull);
      expect(redirectForAuthState(unauth, '/diagnostics'), isNull);
      expect(redirectForAuthState(unauth, '/legal'), isNull);
      expect(redirectForAuthState(splashOfflineErr, '/settings'), isNull);
      expect(redirectForAuthState(splashOfflineErr, '/diagnostics'), isNull);
      expect(redirectForAuthState(splashOfflineErr, '/legal'), isNull);
      expect(redirectForAuthState(splashOfflineErr, '/portal/profile'), '/splash');

      // Authenticated customer: full access to /portal/settings, /portal/profile, /portal/diagnostics, /portal/legal, /legal.
      expect(redirectForAuthState(customer, '/portal/settings'), isNull);
      expect(redirectForAuthState(customer, '/portal/profile'), isNull);
      expect(redirectForAuthState(customer, '/portal/diagnostics'), isNull);
      expect(redirectForAuthState(customer, '/portal/legal'), isNull);
      expect(redirectForAuthState(customer, '/legal'), isNull);
      expect(redirectForAuthState(customer, '/login'), '/portal');
    });

    testWidgets(
      'unauthenticated user can open /legal, /settings, /diagnostics from LoginScreen and is redirected from /portal/profile to /login',
      (WidgetTester tester) async {
        tester.view.physicalSize = const Size(390, 844);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.reset);

        final authRepo = _MockAuthRepository();
        final portalRepo = _MockPortalRepository();
        when(() => authRepo.restoreSession()).thenAnswer((_) async => null);

        final container = ProviderContainer(
          overrides: [
            appConfigProvider.overrideWithValue(
              const AppConfig(
                apiBaseUrl: 'https://api.example.com',
                privacyPolicyUrl: 'https://vela.example.com/privacy',
                supportUrl: 'https://vela.example.com/support',
              ),
            ),
            authRepositoryProvider.overrideWithValue(authRepo),
            portalRepositoryProvider.overrideWithValue(portalRepo),
            tokenStorageProvider.overrideWithValue(InMemoryTokenStorage()),
          ],
        );
        addTearDown(container.dispose);

        await tester.pumpWidget(
          UncontrolledProviderScope(container: container, child: const RetailErpApp()),
        );
        await tester.pumpAndSettle();
        expect(find.byType(LoginScreen), findsOneWidget);

        // Tap Privacy & Legal -> pushes full-page CustomerLegalScreen (/legal), NOT a bottom sheet!
        final legalBtn = find.text(AppL10n.en.privacyAndLegalLabel);
        await tester.ensureVisible(legalBtn);
        await tester.pumpAndSettle();
        await tester.tap(legalBtn);
        await tester.pumpAndSettle();

        expect(find.byType(CustomerLegalScreen), findsOneWidget);
        expect(find.byType(AppBottomSheetScaffold), findsNothing);
        expect(find.text('https://vela.example.com/privacy'), findsOneWidget);

        await tester.tap(find.byType(BackButton));
        await tester.pumpAndSettle();
        expect(find.byType(LoginScreen), findsOneWidget);

        // Attempting direct GoRouter navigation to /portal/profile redirects back to /login!
        container.read(appRouterProvider).go('/portal/profile');
        await tester.pumpAndSettle();
        expect(find.byType(LoginScreen), findsOneWidget);
        expect(find.byType(CustomerProfileScreen), findsNothing);
      },
    );

    testWidgets(
      'authenticated customer navigates full-page /portal/settings -> /portal/profile, /portal/diagnostics, /portal/legal and confirms Sign Out dialog',
      (WidgetTester tester) async {
        tester.view.physicalSize = const Size(390, 844);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.reset);

        final authRepo = _MockAuthRepository();
        final portalRepo = _MockPortalRepository();
        final prefsRepo = _MockPreferencesRepository();
        _stubPortalData(authRepo, portalRepo);

        await tester.pumpWidget(
          ProviderScope(
            overrides: [
              appConfigProvider.overrideWithValue(
                const AppConfig(
                  apiBaseUrl: 'https://api.example.com',
                  privacyPolicyUrl: 'https://vela.example.com/privacy',
                ),
              ),
              authRepositoryProvider.overrideWithValue(authRepo),
              portalRepositoryProvider.overrideWithValue(portalRepo),
              preferencesRepositoryProvider.overrideWithValue(prefsRepo),
              tokenStorageProvider.overrideWithValue(InMemoryTokenStorage()),
            ],
            child: const RetailErpApp(),
          ),
        );
        await tester.pumpAndSettle();

        // 1. Open /portal/settings
        await tester.tap(find.byTooltip(AppL10n.en.preferencesTooltip));
        await tester.pumpAndSettle();
        expect(find.byType(CustomerSettingsScreen), findsOneWidget);
        expect(find.byType(AppBottomSheetScaffold), findsNothing);

        // 2. Push /portal/profile -> Back
        final profileCard = find.byKey(const ValueKey<String>('vela-open-profile-card'));
        await tester.ensureVisible(profileCard);
        await tester.pumpAndSettle();
        await tester.tap(profileCard);
        await tester.pumpAndSettle();
        expect(find.byType(CustomerProfileScreen), findsOneWidget);
        expect(find.byType(AppBottomSheetScaffold), findsNothing);

        await tester.tap(find.byType(BackButton));
        await tester.pumpAndSettle();
        expect(find.byType(CustomerSettingsScreen), findsOneWidget);

        // 3. Push /portal/diagnostics -> Back
        final diagRow = find.text(AppL10n.en.serverAndErrorLogsLabel);
        await tester.ensureVisible(diagRow);
        await tester.pumpAndSettle();
        await tester.tap(diagRow);
        await tester.pumpAndSettle();
        expect(find.byType(CustomerDiagnosticsScreen), findsOneWidget);

        await tester.tap(find.byType(BackButton));
        await tester.pumpAndSettle();

        // 4. Push /portal/legal -> Back
        final legalRow = find.text(AppL10n.en.privacyAndLegalLabel);
        await tester.ensureVisible(legalRow);
        await tester.pumpAndSettle();
        await tester.tap(legalRow);
        await tester.pumpAndSettle();
        expect(find.byType(CustomerLegalScreen), findsOneWidget);

        await tester.tap(find.byType(BackButton));
        await tester.pumpAndSettle();

        // 5. Sign Out confirmation dialog: Cancel keeps user signed in, Confirm logs out.
        final signOutBtn = find.byKey(const ValueKey<String>('vela-settings-sign-out-btn'));
        await tester.ensureVisible(signOutBtn);
        await tester.pumpAndSettle();
        await tester.tap(signOutBtn);
        await tester.pumpAndSettle();

        expect(find.text(AppL10n.en.signOutConfirmTitle), findsOneWidget);
        await tester.tap(find.text(AppL10n.en.cancelLabel));
        await tester.pumpAndSettle();
        verifyNever(() => authRepo.logout());
        expect(find.byType(CustomerSettingsScreen), findsOneWidget);

        await tester.tap(signOutBtn);
        await tester.pumpAndSettle();
        await tester.tap(
          find.descendant(of: find.byType(Dialog), matching: find.text(AppL10n.en.signOutLabel)),
        );
        await tester.pumpAndSettle();

        verify(() => authRepo.logout()).called(1);
        expect(find.byType(LoginScreen), findsOneWidget);
      },
    );
  });

  group('Responsive Sizing & Skeleton Loaders', () {
    testWidgets(
      'Overview, Invoices, Receipts, Loyalty, Settings, and Profile render across 320dp, 390dp, and 768dp without overflow (including 2.0x textScale on compact 320dp)',
      (WidgetTester tester) async {
        final List<({String name, Size size, double textScale})> viewports =
            <({String name, Size size, double textScale})>[
              (name: 'compact-320-2x', size: const Size(320, 640), textScale: 2.0),
              (name: 'standard-390', size: const Size(390, 844), textScale: 1.0),
              (name: 'tablet-768', size: const Size(768, 1024), textScale: 1.25),
            ];

        for (final vp in viewports) {
          tester.view.physicalSize = vp.size;
          tester.view.devicePixelRatio = 1.0;

          final authRepo = _MockAuthRepository();
          final portalRepo = _MockPortalRepository();
          final prefsRepo = _MockPreferencesRepository();
          _stubPortalData(authRepo, portalRepo);

          await tester.pumpWidget(
            ProviderScope(
              key: ValueKey<String>('resp-${vp.name}'),
              overrides: [
                authRepositoryProvider.overrideWithValue(authRepo),
                portalRepositoryProvider.overrideWithValue(portalRepo),
                preferencesRepositoryProvider.overrideWithValue(prefsRepo),
                tokenStorageProvider.overrideWithValue(InMemoryTokenStorage()),
              ],
              child: MediaQuery(
                data: MediaQueryData(textScaler: TextScaler.linear(vp.textScale)),
                child: const RetailErpApp(),
              ),
            ),
          );
          await tester.pumpAndSettle();
          expect(tester.takeException(), isNull, reason: 'Overview overflow at ${vp.name}');
          expect(find.byType(BackdropFilter), findsNothing);

          // Invoices tab (including VelaDropdownFilter stacked on 320/2x, side-by-side on 390/768)
          await tester.tap(find.text(AppL10n.en.portalNavInvoices).last);
          await tester.pumpAndSettle();
          expect(tester.takeException(), isNull, reason: 'Invoices overflow at ${vp.name}');
          expect(
            find.byKey(const ValueKey<String>('portal-invoice-filter-dropdown')),
            findsOneWidget,
          );

          // Receipts tab
          await tester.tap(find.text(AppL10n.en.portalNavReceipts).last);
          await tester.pumpAndSettle();
          expect(tester.takeException(), isNull, reason: 'Receipts overflow at ${vp.name}');

          // Loyalty tab
          await tester.tap(find.text(AppL10n.en.portalNavLoyalty).last);
          await tester.pumpAndSettle();
          expect(tester.takeException(), isNull, reason: 'Loyalty overflow at ${vp.name}');

          // Settings tab (5th VelaBottomNavBar / NavigationRail destination) + Profile
          await tester.tap(find.text(AppL10n.en.portalNavSettings).last);
          await tester.pumpAndSettle();
          expect(find.byType(PortalSettingsTab), findsOneWidget);
          expect(tester.takeException(), isNull, reason: 'Settings tab overflow at ${vp.name}');

          final profileCard = find.byKey(const ValueKey<String>('vela-open-profile-card'));
          await tester.ensureVisible(profileCard);
          await tester.pumpAndSettle();
          await tester.tap(profileCard);
          await tester.pumpAndSettle();
          expect(tester.takeException(), isNull, reason: 'Profile overflow at ${vp.name}');
        }
        tester.view.reset();
      },
    );

    testWidgets(
      'Invoices, Receipts, and Loyalty show opaque VelaListSkeleton / VelaCardSkeleton while initial load is pending under Reduce Motion',
      (WidgetTester tester) async {
        tester.view.physicalSize = const Size(390, 844);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.reset);

        final authRepo = _MockAuthRepository();
        final portalRepo = _MockPortalRepository();
        final prefsRepo = _MockPreferencesRepository();
        _stubPortalData(authRepo, portalRepo);

        final invoicesCompleter = Completer<PortalPaginatedList<PortalInvoiceSummary>>();
        final receiptsCompleter = Completer<PortalPaginatedList<PortalReceiptSummary>>();
        final loyaltyCompleter = Completer<PortalLoyaltySummary>();

        when(
          () => portalRepo.listInvoices(
            status: any(named: 'status'),
            unpaidOnly: any(named: 'unpaidOnly'),
            page: any(named: 'page'),
            limit: any(named: 'limit'),
          ),
        ).thenAnswer((invocation) {
          final limit = invocation.namedArguments[#limit] as int? ?? 25;
          if (limit == 5) {
            return Future<PortalPaginatedList<PortalInvoiceSummary>>.value(
              const PortalPaginatedList<PortalInvoiceSummary>.singlePage(<PortalInvoiceSummary>[]),
            );
          }
          return invoicesCompleter.future;
        });
        when(
          () => portalRepo.listReceipts(
            page: any(named: 'page'),
            limit: any(named: 'limit'),
          ),
        ).thenAnswer((_) => receiptsCompleter.future);
        when(
          () => portalRepo.getLoyalty(
            page: any(named: 'page'),
            limit: any(named: 'limit'),
          ),
        ).thenAnswer((_) => loyaltyCompleter.future);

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

        // Invoices initial loading renders VelaListSkeleton
        await tester.tap(find.text(AppL10n.en.portalNavInvoices).last);
        await tester.pump();
        expect(find.byType(VelaListSkeleton), findsOneWidget);
        expect(find.byType(BackdropFilter), findsNothing);

        // Receipts initial loading renders VelaListSkeleton
        await tester.tap(find.text(AppL10n.en.portalNavReceipts).last);
        await tester.pump();
        expect(find.byType(VelaListSkeleton), findsAtLeastNWidgets(1));

        // Loyalty initial loading renders VelaCardSkeleton + VelaListSkeleton
        await tester.tap(find.text(AppL10n.en.portalNavLoyalty).last);
        await tester.pump();
        expect(find.byType(VelaCardSkeleton), findsOneWidget);
        expect(find.byType(VelaListSkeleton), findsAtLeastNWidgets(1));

        // Complete pending futures cleanly so no timers/completers remain dangling.
        invoicesCompleter.complete(
          const PortalPaginatedList<PortalInvoiceSummary>.singlePage(<PortalInvoiceSummary>[]),
        );
        receiptsCompleter.complete(
          const PortalPaginatedList<PortalReceiptSummary>.singlePage(<PortalReceiptSummary>[]),
        );
        loyaltyCompleter.complete(
          const PortalLoyaltySummary(
            currentBalance: '0',
            lifetimeEarned: '0',
            lifetimeRedeemed: '0',
            totalItems: 0,
            transactions: <PortalLoyaltyTransaction>[],
          ),
        );
        await tester.pumpAndSettle();
      },
    );
  });

  group('11-Component Vela Core Kit Adoption Inside Customer App Screens', () {
    testWidgets(
      'PortalOverviewScreen renders VelaMetricStrip with tappable Loyalty navigation, Credit Limit privacy masking, and zero overflow at 320dp 2.0x',
      (WidgetTester tester) async {
        tester.view.physicalSize = const Size(390, 844);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.reset);

        final handle = tester.ensureSemantics();
        try {
          final authRepo = _MockAuthRepository();
          final portalRepo = _MockPortalRepository();
          final prefsRepo = _MockPreferencesRepository();
          _stubPortalData(authRepo, portalRepo);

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

          final stripFinder = find.byKey(const ValueKey<String>('vela-overview-metric-strip'));
          expect(stripFinder, findsOneWidget);
          expect(find.byType(VelaMetricStrip), findsOneWidget);
          expect(find.text('450 pts'), findsOneWidget);
          expect(find.text('500,000 MMK'), findsOneWidget);
          expect(find.byType(BackdropFilter), findsNothing);
          await expectAccessible(tester);

          // Toggle Hide Balances -> Credit Limit cell inside VelaMetricStrip masks cleanly.
          await tester.tap(find.byKey(const ValueKey<String>('vela-toggle-balance-visibility')));
          await tester.pumpAndSettle();
          expect(find.text('500,000 MMK'), findsNothing);
          expect(find.text('•••••• MMK'), findsNWidgets(2));
          await expectAccessible(tester);

          // Tapping the Loyalty metric cell navigates directly to /portal/loyalty.
          await tester.tap(find.byKey(const ValueKey<String>('vela-overview-loyalty-metric')));
          await tester.pumpAndSettle();
          expect(find.byType(PortalLoyaltyScreen), findsOneWidget);

          // Compact 320dp at 2.0x textScale stacks VelaMetricStrip cleanly without overflow.
          await tester.tap(find.text(AppL10n.en.portalNavOverview).last);
          await tester.pumpAndSettle();
          tester.view.physicalSize = const Size(320, 640);
          await tester.pumpWidget(
            ProviderScope(
              key: const ValueKey<String>('metric-strip-compact'),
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
          expect(tester.takeException(), isNull);
          expect(find.byType(VelaMetricStrip), findsOneWidget);
          await expectAccessible(tester);
        } finally {
          handle.dispose();
        }
      },
    );

    testWidgets(
      'PortalInvoicesScreen & PortalReceiptsScreen adopt VelaSearchField with animated Clear button, VelaDropdownFilter floating popover, and VelaStatusBadge',
      (WidgetTester tester) async {
        tester.view.physicalSize = const Size(390, 844);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.reset);

        final handle = tester.ensureSemantics();
        try {
          final authRepo = _MockAuthRepository();
          final portalRepo = _MockPortalRepository();
          final prefsRepo = _MockPreferencesRepository();
          _stubPortalData(authRepo, portalRepo);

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

          // Invoices tab: VelaSearchField + VelaDropdownFilter popover + VelaStatusBadge.
          await tester.tap(find.text(AppL10n.en.portalNavInvoices).last);
          await tester.pumpAndSettle();

          expect(find.byType(VelaSearchField), findsOneWidget);
          expect(find.byType(VelaStatusBadge), findsWidgets);
          expect(find.byKey(const ValueKey<String>('vela_search_clear_button')), findsNothing);

          await tester.enterText(
            find.descendant(of: find.byType(VelaSearchField), matching: find.byType(TextField)),
            '0001',
          );
          await tester.pumpAndSettle();
          expect(find.text('INV-2026-0001'), findsOneWidget);
          expect(find.text('INV-2026-0002'), findsNothing);
          expect(find.byKey(const ValueKey<String>('vela_search_clear_button')), findsOneWidget);
          await expectAccessible(tester);

          await tester.tap(find.byKey(const ValueKey<String>('vela_search_clear_button')));
          await tester.pumpAndSettle();
          expect(find.text('INV-2026-0001'), findsOneWidget);
          expect(find.text('INV-2026-0002'), findsOneWidget);

          // Open VelaDropdownFilter -> renders floating 18px popover.
          await tester.tap(find.byKey(const ValueKey<String>('portal-invoice-filter-dropdown')));
          await tester.pumpAndSettle();
          expect(find.byKey(const ValueKey<String>('vela_dropdown_popover')), findsOneWidget);
          await tester.tap(find.text(AppL10n.en.filterUnpaid).last);
          await tester.pumpAndSettle();
          expect(find.text('INV-2026-UNPAID'), findsOneWidget);

          // Receipts tab also renders VelaSearchField + VelaStatusBadge cleanly.
          await tester.tap(find.text(AppL10n.en.portalNavReceipts).last);
          await tester.pumpAndSettle();
          expect(find.byType(VelaSearchField), findsOneWidget);
          expect(find.byType(VelaStatusBadge), findsWidgets);
          await expectAccessible(tester);
        } finally {
          handle.dispose();
        }
      },
    );

    testWidgets(
      'CustomerSettingsScreen adopts gliding VelaSegmentedControl & tactile VelaSwitch with full a11y parity',
      (WidgetTester tester) async {
        tester.view.physicalSize = const Size(390, 844);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.reset);

        final handle = tester.ensureSemantics();
        try {
          final authRepo = _MockAuthRepository();
          final portalRepo = _MockPortalRepository();
          final prefsRepo = _MockPreferencesRepository();
          _stubPortalData(authRepo, portalRepo);
          when(
            () => prefsRepo.updatePortalPreferences(
              themeMode: any(named: 'themeMode'),
              locale: any(named: 'locale'),
            ),
          ).thenAnswer((invocation) async {
            final nextTheme =
                (invocation.namedArguments[#themeMode] as AppThemePreference?) ??
                AppThemePreference.light;
            final nextLocale =
                (invocation.namedArguments[#locale] as AppLocaleCode?) ?? AppLocaleCode.en;
            return PortalPreferences(themeMode: nextTheme, locale: nextLocale);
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

          await tester.tap(find.byTooltip(AppL10n.en.preferencesTooltip));
          await tester.pumpAndSettle();

          expect(find.byType(VelaSegmentedControl<AppThemePreference>), findsOneWidget);
          expect(find.byType(VelaSegmentedControl<AppLocaleCode>), findsOneWidget);
          expect(find.byType(VelaSwitch), findsNWidgets(2));
          expect(find.byType(ChoiceChip), findsNothing);
          expect(find.byType(Switch), findsNothing);
          expect(find.byType(BackdropFilter), findsNothing);
          await expectAccessible(tester);

          // Switch theme via VelaSegmentedControl<AppThemePreference>.
          await tester.tap(find.text(AppL10n.en.themeDark));
          await tester.pumpAndSettle();
          verify(
            () =>
                prefsRepo.updatePortalPreferences(themeMode: AppThemePreference.dark, locale: null),
          ).called(1);

          // Toggle Hide Balances VelaSwitch and verify value updates.
          final hideSwitchRow = find.byKey(const ValueKey<String>('vela-hide-balances-switch'));
          await Scrollable.ensureVisible(
            tester.element(hideSwitchRow),
            alignmentPolicy: ScrollPositionAlignmentPolicy.keepVisibleAtEnd,
          );
          await tester.pumpAndSettle();
          expect(
            tester
                .widget<VelaSwitch>(
                  find.descendant(of: hideSwitchRow, matching: find.byType(VelaSwitch)),
                )
                .value,
            isFalse,
          );
          await tester.tap(hideSwitchRow);
          await tester.pumpAndSettle();
          expect(
            tester
                .widget<VelaSwitch>(
                  find.descendant(of: hideSwitchRow, matching: find.byType(VelaSwitch)),
                )
                .value,
            isTrue,
          );
          await expectAccessible(tester);
        } finally {
          handle.dispose();
        }
      },
    );

    testWidgets(
      'LoginScreen adopts VelaSegmentedControl locale picker, VelaButton, and VelaTextField with live Myanmar digit normalization & built-in password eye toggle',
      (WidgetTester tester) async {
        tester.view.physicalSize = const Size(390, 844);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.reset);

        final handle = tester.ensureSemantics();
        try {
          final authRepo = _MockAuthRepository();
          when(() => authRepo.restoreSession()).thenAnswer((_) async => null);

          await tester.pumpWidget(
            ProviderScope(
              overrides: [
                authRepositoryProvider.overrideWithValue(authRepo),
                tokenStorageProvider.overrideWithValue(InMemoryTokenStorage()),
              ],
              child: const RetailErpApp(),
            ),
          );
          await tester.pumpAndSettle();

          expect(find.byType(VelaSegmentedControl<AppLocaleCode>), findsOneWidget);
          expect(find.byType(VelaTextField), findsNWidgets(3));
          expect(find.byType(VelaButton), findsWidgets);
          expect(find.byType(BackdropFilter), findsNothing);

          // Myanmar digit normalization inside VelaTextField for Phone & Passcode.
          final phoneInput = find.byKey(const ValueKey<String>('vela-login-phone-field'));
          final passcodeInput = find.byKey(const ValueKey<String>('vela-login-passcode-field'));
          await tester.enterText(phoneInput, '၀၉၄၀၀၀၀၀၁၀၁');
          await tester.enterText(passcodeInput, '၈၄၇၂၉၁');
          await tester.pump();

          expect(tester.widget<TextField>(phoneInput).controller?.text, '09400000101');
          expect(tester.widget<TextField>(passcodeInput).controller?.text, '847291');

          // Built-in VelaTextField password toggle reveals & hides passcode.
          expect(tester.widget<TextField>(passcodeInput).obscureText, isTrue);
          final eyeToggle = find.byKey(const ValueKey<String>('vela_text_field_password_toggle'));
          expect(eyeToggle, findsOneWidget);
          await tester.tap(eyeToggle);
          await tester.pumpAndSettle();
          expect(tester.widget<TextField>(passcodeInput).obscureText, isFalse);

          await tester.tap(eyeToggle);
          await tester.pumpAndSettle();
          expect(tester.widget<TextField>(passcodeInput).obscureText, isTrue);

          await expectAccessible(tester);
        } finally {
          handle.dispose();
        }
      },
    );

    testWidgets(
      'AppErrorBanner & AppOfflineBanner delegate to VelaAlert with copyable requestId chip, VelaToast porcelain feedback, and Retry pill',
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

        final handle = tester.ensureSemantics();
        try {
          final authRepo = _MockAuthRepository();
          final portalRepo = _MockPortalRepository();
          final prefsRepo = _MockPreferencesRepository();
          _stubPortalData(authRepo, portalRepo);

          var failProfile = true;
          when(() => portalRepo.getProfile()).thenAnswer((_) async {
            if (failProfile) {
              throw const ServiceUnavailableFailure(
                message: 'Backend unavailable',
                statusCode: 503,
                requestId: 'req-alert-42',
              );
            }
            return _profile();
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

          // VelaAlert danger banner with porcelain disc + copyable requestId chip.
          expect(find.byType(VelaAlert), findsOneWidget);
          expect(find.byKey(const ValueKey<String>('vela_alert_porcelain_disc')), findsOneWidget);
          final idChip = find.byKey(const ValueKey<String>('vela_alert_request_id_chip'));
          expect(idChip, findsOneWidget);
          expect(find.text('ID: req-alert-42'), findsOneWidget);
          await expectAccessible(tester);

          // Tapping requestId chip copies to clipboard and triggers porcelain VelaToast/VelaSnackBar.
          await tester.tap(idChip);
          await tester.pumpAndSettle();
          expect(copiedClipboardText, 'req-alert-42');
          expect(find.byKey(const ValueKey<String>('vela_toast_card')), findsOneWidget);
          expect(find.byKey(const ValueKey<String>('vela_porcelain_icon_disc')), findsOneWidget);
          expect(find.text(AppL10n.en.referenceIdCopiedMessage), findsOneWidget);

          // Retry pill recovers profile cleanly.
          failProfile = false;
          await tester.tap(find.text(AppL10n.en.retryLabel));
          await tester.pumpAndSettle();
          expect(find.byType(VelaMetricStrip), findsOneWidget);

          // AppOfflineBanner delegates cleanly to VelaAlert(tone: VelaStatusTone.warning).
          await tester.pumpWidget(
            MaterialApp(
              theme: AppTheme.light(),
              localizationsDelegates: const <LocalizationsDelegate<dynamic>>[
                AppL10n.delegate,
                ...GlobalMaterialLocalizations.delegates,
              ],
              supportedLocales: const <Locale>[Locale('en'), Locale('my')],
              home: Scaffold(
                body: Padding(
                  padding: const EdgeInsets.all(16),
                  child: AppOfflineBanner(onReconnect: () {}),
                ),
              ),
            ),
          );
          await tester.pumpAndSettle();
          final offlineAlert = tester.widget<VelaAlert>(find.byType(VelaAlert));
          expect(offlineAlert.tone, VelaStatusTone.warning);
          expect(find.text(AppL10n.en.offlineBannerMessage), findsOneWidget);
          expect(find.text(AppL10n.en.reconnectActionLabel), findsOneWidget);
          await expectAccessible(tester);
        } finally {
          handle.dispose();
        }
      },
    );
  });
}
