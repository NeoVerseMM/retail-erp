import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:mocktail/mocktail.dart';
import 'package:retail_erp_mobile/app.dart';
import 'package:retail_erp_mobile/core/di/core_providers.dart';
import 'package:retail_erp_mobile/core/l10n/app_l10n.dart';
import 'package:retail_erp_mobile/core/preferences/preferences_repository.dart';
import 'package:retail_erp_mobile/core/router/app_router.dart';
import 'package:retail_erp_mobile/core/widgets/preferences_sheet.dart';
import 'package:retail_erp_mobile/features/auth/domain/auth_models.dart';
import 'package:retail_erp_mobile/features/auth/domain/auth_repository.dart';
import 'package:retail_erp_mobile/features/portal/domain/portal_models.dart';
import 'package:retail_erp_mobile/features/portal/domain/portal_nav_permissions.dart';
import 'package:retail_erp_mobile/features/portal/domain/portal_repository.dart';
import 'package:retail_erp_mobile/features/portal/presentation/portal_invoices_screen.dart';
import 'package:retail_erp_mobile/features/portal/presentation/portal_loyalty_screen.dart';
import 'package:retail_erp_mobile/features/settings/presentation/customer_diagnostics_screen.dart';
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
  Set<String>? permissions,
  Set<String>? disabledModules,
}) => AuthSession(
  actorType: AppActorType.customer,
  audience: 'retail-erp:portal',
  user: const AuthUser(id: 'cu-1', fullName: 'U Kyaw Min', phone: '09400000001'),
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
    name: 'U Kyaw Min',
    phone: '09400000001',
  ),
  portalPreferences: PortalPreferences(themeMode: theme, locale: locale),
  permissions: permissions,
  disabledModules: disabledModules,
);

PortalProfile _profile({
  AppThemePreference theme = AppThemePreference.light,
  AppLocaleCode locale = AppLocaleCode.en,
}) => PortalProfile(
  customerId: 'c-1',
  customerUserId: 'cu-1',
  tenantId: 't-duwun',
  tenantSlug: 'duwun-star',
  tenantName: 'Duwun Star Electronic Shop',
  defaultCurrency: 'MMK',
  currencyScale: 0,
  code: 'CUST-0001',
  name: 'U Kyaw Min',
  phone: '09400000001',
  creditLimit: '500000.00',
  outstandingArBalance: '125000.00',
  loyaltyBalance: '340.0000',
  isActive: true,
  preferences: PortalPreferences(themeMode: theme, locale: locale),
);

void _stubPortal(
  _MockAuthRepository authRepo,
  _MockPortalRepository portalRepo, {
  AppThemePreference theme = AppThemePreference.light,
  AppLocaleCode locale = AppLocaleCode.en,
  Set<String>? permissions,
  Set<String>? disabledModules,
}) {
  when(() => authRepo.restoreSession()).thenAnswer(
    (_) async => _customerSession(
      theme: theme,
      locale: locale,
      permissions: permissions,
      disabledModules: disabledModules,
    ),
  );
  when(() => portalRepo.getProfile())
      .thenAnswer((_) async => _profile(theme: theme, locale: locale));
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
        invoiceNumber: 'INV-2026-0001',
        sourceType: 'LIVE_SALE',
        status: 'FINALIZED',
        issuedAt: '2026-12-20T10:00:00.000Z',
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
      currentBalance: '340.0000',
      lifetimeEarned: '500.0000',
      lifetimeRedeemed: '160.0000',
      totalItems: 1,
      transactions: <PortalLoyaltyTransaction>[
        PortalLoyaltyTransaction(
          id: 'ltx-1',
          txType: 'EARN',
          pointsDelta: '50.0000',
          balanceAfter: '340.0000',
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

  group('Permission-Driven Portal Navigation Bar & Rail', () {
    testWidgets(
      'dynamically shows/hides destinations in both VelaBottomNavBar and NavigationRail and routes filtered branches accurately with zero BackdropFilter',
      (WidgetTester tester) async {
        tester.view.physicalSize = const Size(390, 844);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.reset);

        final handle = tester.ensureSemantics();
        try {
          final authRepo = _MockAuthRepository();
          final portalRepo = _MockPortalRepository();
          final prefsRepo = _MockPreferencesRepository();
          // Disable Receipts only -> Overview, Invoices, Loyalty, Settings visible
          // (Loyalty at visible index 2 -> branch 3, Settings at visible index 3 -> branch 4).
          _stubPortal(authRepo, portalRepo, disabledModules: const <String>{'receipts'});

          await tester.pumpWidget(
            ProviderScope(
              overrides: [
                authRepositoryProvider.overrideWithValue(authRepo),
                portalRepositoryProvider.overrideWithValue(portalRepo),
                preferencesRepositoryProvider.overrideWithValue(prefsRepo),
                tokenStorageProvider.overrideWithValue(InMemoryTokenStorage()),
                velaApiLogStoreProvider.overrideWithValue(InMemoryVelaApiLogStore()),
              ],
              child: const RetailErpApp(),
            ),
          );
          await tester.pumpAndSettle();

          // Phone VelaBottomNavBar shows 4 items (omits Receipts, retains Settings) with outlined/filled icons.
          final navBar = tester.widget<VelaBottomNavBar>(find.byType(VelaBottomNavBar));
          expect(navBar.destinations, hasLength(4));
          expect(navBar.destinations.map((VelaNavDestination d) => d.label), <String>[
            AppL10n.en.portalNavOverview,
            AppL10n.en.portalNavInvoices,
            AppL10n.en.portalNavLoyalty,
            AppL10n.en.portalNavSettings,
          ]);
          expect(find.byIcon(Icons.home_rounded), findsOneWidget);
          expect(find.byIcon(Icons.settings_outlined), findsOneWidget);
          expect(find.text(AppL10n.en.portalNavReceipts), findsNothing);
          expect(find.byType(BackdropFilter), findsNothing);
          await expectAccessible(tester);

          // Tapping Settings (visible index 3 -> branchIndex 4) renders PortalSettingsTab cleanly.
          await tester.tap(find.text(AppL10n.en.portalNavSettings).last);
          await tester.pumpAndSettle();
          expect(find.byType(PortalSettingsTab), findsOneWidget);
          expect(find.byType(CustomerSettingsBody), findsOneWidget);
          expect(find.byIcon(Icons.settings_rounded), findsOneWidget);
          expect(find.byIcon(Icons.home_outlined), findsOneWidget);
          expect(find.byType(BackdropFilter), findsNothing);
          await expectAccessible(tester);

          // Tapping Loyalty (visible index 2 -> branchIndex 3) opens PortalLoyaltyScreen cleanly.
          await tester.tap(find.text(AppL10n.en.portalNavLoyalty).last);
          await tester.pumpAndSettle();
          expect(find.byType(PortalLoyaltyScreen), findsOneWidget);
          expect(find.byType(BackdropFilter), findsNothing);

          // Tablet portrait width (820x1180, >= 768 dp) switches to NavigationRail matching Vela POS 1:1.
          tester.view.physicalSize = const Size(820, 1180);
          await tester.pumpAndSettle();
          final tabletRail = tester.widget<NavigationRail>(find.byType(NavigationRail));
          expect(tabletRail.destinations, hasLength(4));
          expect(tabletRail.selectedIndex, 2);
          expect(find.byType(VelaBottomNavBar), findsNothing);
          expect(find.byType(BackdropFilter), findsNothing);

          // Tapping Settings on tablet NavigationRail renders PortalSettingsTab cleanly.
          await tester.tap(find.text(AppL10n.en.portalNavSettings).last);
          await tester.pumpAndSettle();
          expect(find.byType(PortalSettingsTab), findsOneWidget);
          expect(find.byType(CustomerSettingsBody), findsOneWidget);
          expect(find.byType(BackdropFilter), findsNothing);

          // Wide tablet/desktop width (1024x768) drives NavigationRail from the exact same 4 visible tabs.
          tester.view.physicalSize = const Size(1024, 768);
          await tester.pumpAndSettle();
          final rail = tester.widget<NavigationRail>(find.byType(NavigationRail));
          expect(rail.destinations, hasLength(4));
          expect(rail.selectedIndex, 3);
          expect(find.byType(VelaBottomNavBar), findsNothing);
          expect(find.byType(BackdropFilter), findsNothing);

          // Tapping Invoices on NavigationRail switches to PortalInvoicesScreen cleanly.
          await tester.tap(find.text(AppL10n.en.portalNavInvoices).last);
          await tester.pumpAndSettle();
          expect(find.byType(PortalInvoicesScreen), findsOneWidget);

          // Single-tab restriction ([overview], settingsEnabled: false) safely omits NavigationRail without assertion error.
          await tester.pumpWidget(
            ProviderScope(
              key: const ValueKey<String>('single-tab-rail'),
              overrides: [
                authRepositoryProvider.overrideWithValue(authRepo),
                portalRepositoryProvider.overrideWithValue(portalRepo),
                preferencesRepositoryProvider.overrideWithValue(prefsRepo),
                tokenStorageProvider.overrideWithValue(InMemoryTokenStorage()),
                velaApiLogStoreProvider.overrideWithValue(InMemoryVelaApiLogStore()),
                portalNavPermissionsProvider.overrideWithValue(
                  const PortalNavPermissions(
                    allowedPermissions: <String>{'portal.overview.view'},
                    settingsEnabled: false,
                  ),
                ),
              ],
              child: const RetailErpApp(),
            ),
          );
          await tester.pumpAndSettle();
          expect(tester.takeException(), isNull);
          expect(find.byType(NavigationRail), findsNothing);
          expect(find.byType(BackdropFilter), findsNothing);
        } finally {
          handle.dispose();
        }
      },
    );
  });

  group('PortalShellScreen Manual Refresh Button', () {
    testWidgets(
      'triggers active tab refresh on tap, shows compact spinner while in-flight, and passes 2.0x a11y with zero BackdropFilter',
      (WidgetTester tester) async {
        tester.view.physicalSize = const Size(390, 844);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.reset);

        final handle = tester.ensureSemantics();
        try {
          final authRepo = _MockAuthRepository();
          final portalRepo = _MockPortalRepository();
          final prefsRepo = _MockPreferencesRepository();
          _stubPortal(authRepo, portalRepo);

          var profileCalls = 0;
          Completer<PortalProfile>? pendingRefreshProfile;
          when(() => portalRepo.getProfile()).thenAnswer((_) {
            profileCalls += 1;
            if (profileCalls == 2 && pendingRefreshProfile != null) {
              return pendingRefreshProfile.future;
            }
            return Future<PortalProfile>.value(_profile());
          });

          var invoiceTabCalls = 0;
          when(
            () => portalRepo.listInvoices(
              status: any(named: 'status'),
              unpaidOnly: any(named: 'unpaidOnly'),
              page: any(named: 'page'),
              limit: any(named: 'limit'),
            ),
          ).thenAnswer((invocation) async {
            final limit = invocation.namedArguments[#limit] as int? ?? 25;
            if (limit == 25) {
              invoiceTabCalls += 1;
            }
            return const PortalPaginatedList<PortalInvoiceSummary>.singlePage(
              <PortalInvoiceSummary>[],
            );
          });

          await tester.pumpWidget(
            ProviderScope(
              overrides: [
                authRepositoryProvider.overrideWithValue(authRepo),
                portalRepositoryProvider.overrideWithValue(portalRepo),
                preferencesRepositoryProvider.overrideWithValue(prefsRepo),
                tokenStorageProvider.overrideWithValue(InMemoryTokenStorage()),
                velaApiLogStoreProvider.overrideWithValue(InMemoryVelaApiLogStore()),
              ],
              child: const MediaQuery(
                data: MediaQueryData(textScaler: TextScaler.linear(2.0), disableAnimations: true),
                child: RetailErpApp(),
              ),
            ),
          );
          await tester.pumpAndSettle();

          final refreshBtn = find.byKey(const ValueKey<String>('portal-manual-refresh-button'));
          expect(refreshBtn, findsOneWidget);
          expect(tester.getSize(refreshBtn).width, greaterThanOrEqualTo(48));
          expect(tester.getSize(refreshBtn).height, greaterThanOrEqualTo(48));
          expect(find.byType(BackdropFilter), findsNothing);
          await expectAccessible(tester);
          expect(profileCalls, 1);

          // Tap manual refresh on Overview -> shows compact spinner while in-flight and calls getProfile().
          pendingRefreshProfile = Completer<PortalProfile>();
          await tester.tap(refreshBtn);
          await tester.pump();

          expect(profileCalls, 2);
          expect(
            find.descendant(of: refreshBtn, matching: find.byType(CircularProgressIndicator)),
            findsOneWidget,
          );

          pendingRefreshProfile.complete(_profile());
          await tester.pumpAndSettle();
          expect(
            find.descendant(of: refreshBtn, matching: find.byType(CircularProgressIndicator)),
            findsNothing,
          );

          // Switch to Invoices tab -> tapping manual refresh refreshes Invoices tab specifically.
          await tester.tap(find.text(AppL10n.en.portalNavInvoices).last);
          await tester.pumpAndSettle();
          expect(invoiceTabCalls, 1);

          await tester.tap(refreshBtn);
          await tester.pumpAndSettle();
          expect(invoiceTabCalls, 2);
          expect(find.byType(BackdropFilter), findsNothing);
        } finally {
          handle.dispose();
        }
      },
    );
  });

  group('API Activity Logs Route & Sanitized Viewer', () {
    test('redirectForAuthState permits /settings/api-logs both pre-auth and post-auth', () {
      const unauth = AsyncData<AuthSession?>(null);
      final authed = AsyncData<AuthSession?>(_customerSession());
      expect(redirectForAuthState(unauth, '/settings/api-logs'), isNull);
      expect(redirectForAuthState(authed, '/settings/api-logs'), isNull);
    });

    testWidgets(
      'tapping customer-open-api-logs-tile and diagnostics quick button opens VelaApiLogsScreen with sanitized logs and zero BackdropFilter',
      (WidgetTester tester) async {
        tester.view.physicalSize = const Size(390, 844);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.reset);

        final authRepo = _MockAuthRepository();
        final portalRepo = _MockPortalRepository();
        final prefsRepo = _MockPreferencesRepository();
        _stubPortal(authRepo, portalRepo);

        final apiLogStore = InMemoryVelaApiLogStore();
        await apiLogStore.insert(
          VelaApiLogRecord(
            timestampMs: DateTime(2026, 12, 20, 10, 30).millisecondsSinceEpoch,
            appName: 'vela',
            method: 'POST',
            endpointPath: '/api/v1/auth/customer/login',
            friendlyTitle: VelaApiLogFormatter.friendlyTitle('POST', '/api/v1/auth/customer/login'),
            statusCode: 200,
            durationMs: 42,
            isError: false,
            requestId: 'req-login-sanitized-1',
            requestPreview: VelaApiLogFormatter.sanitizePayload(const <String, Object?>{
              'tenantCode': 'DUWUNSTAR',
              'phone': '09400000001',
              'passcode': '987654',
            }),
            responsePreview: VelaApiLogFormatter.sanitizePayload(const <String, Object?>{
              'accessToken': 'jwt-secret-should-not-leak',
              'actorType': 'CUSTOMER',
            }),
          ),
        );
        await apiLogStore.insert(
          VelaApiLogRecord(
            timestampMs: DateTime(2026, 12, 20, 10, 31).millisecondsSinceEpoch,
            appName: 'vela',
            method: 'GET',
            endpointPath: '/api/v1/portal/invoices',
            friendlyTitle: VelaApiLogFormatter.friendlyTitle('GET', '/api/v1/portal/invoices'),
            statusCode: 503,
            durationMs: 120,
            isError: true,
            requestId: 'req-inv-err-503',
            errorCode: 'SERVICE_UNAVAILABLE',
            errorMessage: 'Backend temporarily unavailable',
          ),
        );

        await tester.pumpWidget(
          ProviderScope(
            overrides: [
              authRepositoryProvider.overrideWithValue(authRepo),
              portalRepositoryProvider.overrideWithValue(portalRepo),
              preferencesRepositoryProvider.overrideWithValue(prefsRepo),
              tokenStorageProvider.overrideWithValue(InMemoryTokenStorage()),
              velaApiLogStoreProvider.overrideWithValue(apiLogStore),
            ],
            child: const RetailErpApp(),
          ),
        );
        await tester.pumpAndSettle();

        // 1. Open CustomerSettingsScreen -> tap customer-open-api-logs-tile.
        await tester.tap(find.byTooltip(AppL10n.en.preferencesTooltip));
        await tester.pumpAndSettle();
        expect(find.byType(CustomerSettingsScreen), findsOneWidget);

        final apiLogsTile = find.byKey(const ValueKey<String>('customer-open-api-logs-tile'));
        expect(apiLogsTile, findsOneWidget);
        await tester.ensureVisible(apiLogsTile);
        await tester.pumpAndSettle();
        await tester.tap(apiLogsTile);
        await tester.pumpAndSettle();

        expect(find.byType(VelaApiLogsScreen), findsOneWidget);
        expect(find.text('Customer Sign In'), findsOneWidget);
        expect(find.text('Load Customer Invoices'), findsOneWidget);
        expect(find.byType(BackdropFilter), findsNothing);

        // Tap login record to inspect sanitized detail sheet -> secrets are [REDACTED].
        await tester.tap(find.text('Customer Sign In'));
        await tester.pumpAndSettle();
        expect(find.textContaining('[REDACTED]'), findsWidgets);
        expect(find.textContaining('987654'), findsNothing);
        expect(find.textContaining('09400000001'), findsNothing);
        expect(find.textContaining('jwt-secret-should-not-leak'), findsNothing);
        expect(find.byType(BackdropFilter), findsNothing);

        // Dismiss detail sheet, go back to CustomerSettingsScreen, and verify Diagnostics quick button.
        Navigator.of(tester.element(find.byType(VelaApiLogsScreen))).pop();
        await tester.pumpAndSettle();
        await tester.tap(find.byType(BackButton));
        await tester.pumpAndSettle();
        expect(find.byType(CustomerSettingsScreen), findsOneWidget);

        final diagRow = find.text(AppL10n.en.serverAndErrorLogsLabel);
        await tester.ensureVisible(diagRow);
        await tester.pumpAndSettle();
        await tester.tap(diagRow);
        await tester.pumpAndSettle();
        expect(find.byType(CustomerDiagnosticsScreen), findsOneWidget);

        final diagApiLogsBtn = find.byKey(
          const ValueKey<String>('customer-diagnostics-api-logs-button'),
        );
        await tester.ensureVisible(diagApiLogsBtn);
        await tester.pumpAndSettle();
        await tester.tap(diagApiLogsBtn);
        await tester.pumpAndSettle();

        expect(find.byType(VelaApiLogsScreen), findsOneWidget);
        expect(find.byType(BackdropFilter), findsNothing);
      },
    );
  });
}
