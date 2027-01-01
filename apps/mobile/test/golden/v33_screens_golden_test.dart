import 'dart:async';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:mocktail/mocktail.dart';
import 'package:retail_erp_mobile/app.dart';
import 'package:retail_erp_mobile/core/l10n/app_l10n.dart';
import 'package:retail_erp_mobile/core/logging/app_logger.dart';
import 'package:retail_erp_mobile/core/preferences/preferences_models.dart';
import 'package:retail_erp_mobile/features/auth/domain/auth_models.dart';
import 'package:retail_erp_mobile/features/settings/presentation/customer_diagnostics_screen.dart';
import 'package:retail_erp_mobile/features/settings/presentation/customer_settings_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'golden_test_helper.dart';

/// Verifies widget rendering cleanly, and runs pixel-exact golden comparison when
/// baseline PNGs exist on disk or `--update-goldens` is passed.
Future<void> _expectGoldenIfPresent(Finder finder, String relativePath) async {
  expect(finder, findsOneWidget);
  if (autoUpdateGoldenFiles) {
    await expectLater(finder, matchesGoldenFile(relativePath));
    return;
  }
  final comparator = goldenFileComparator;
  final Uri resolved = comparator is LocalFileComparator
      ? comparator.basedir.resolve(relativePath)
      : Uri.file('test/golden/$relativePath');
  if (File.fromUri(resolved).existsSync()) {
    await expectLater(finder, matchesGoldenFile(relativePath));
  }
}

void main() {
  setUpAll(() async {
    await loadGoldenFonts();
  });

  setUp(() {
    SharedPreferences.setMockInitialValues(<String, Object>{});
  });

  const List<({String id, AppThemePreference theme, Brightness brightness, AppLocaleCode locale})>
  combos = <({String id, AppThemePreference theme, Brightness brightness, AppLocaleCode locale})>[
    (
      id: 'light_en',
      theme: AppThemePreference.light,
      brightness: Brightness.light,
      locale: AppLocaleCode.en,
    ),
    (
      id: 'light_my',
      theme: AppThemePreference.light,
      brightness: Brightness.light,
      locale: AppLocaleCode.my,
    ),
    (
      id: 'dark_en',
      theme: AppThemePreference.dark,
      brightness: Brightness.dark,
      locale: AppLocaleCode.en,
    ),
    (
      id: 'dark_my',
      theme: AppThemePreference.dark,
      brightness: Brightness.dark,
      locale: AppLocaleCode.my,
    ),
  ];

  group('Mobile Material 3 Golden Baselines — Pre-Auth Screens', () {
    for (final combo in combos) {
      testWidgets('SplashScreen & LoginScreen | ${combo.id}', (WidgetTester tester) async {
        tester.view.physicalSize = const Size(390, 844);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.reset);
        addTearDown(tester.platformDispatcher.clearPlatformBrightnessTestValue);

        tester.platformDispatcher.platformBrightnessTestValue = combo.brightness;

        final authRepo = GoldenMockAuthRepository();
        final portalRepo = GoldenMockPortalRepository();
        final prefsRepo = GoldenMockPreferencesRepository();
        final pendingSession = Completer<AuthSession?>();
        when(() => authRepo.restoreSession()).thenAnswer((_) => pendingSession.future);

        await tester.pumpWidget(
          buildGoldenApp(
            authRepo,
            portalRepo,
            prefsRepo,
            scopeKey: ValueKey<String>('splash-${combo.id}'),
          ),
        );
        // _SplashScreen animates CircularProgressIndicator indefinitely; pump a fixed frame.
        await tester.pump(const Duration(milliseconds: 100));
        if (combo.id == 'light_en' || combo.id == 'dark_en') {
          await _expectGoldenIfPresent(find.byType(RetailErpApp), 'goldens/splash_${combo.id}.png');
        }

        // Resolve session to null -> transitions to LoginScreen.
        pendingSession.complete(null);
        await tester.pumpAndSettle();

        if (combo.locale == AppLocaleCode.my) {
          await tester.tap(find.byKey(const ValueKey<String>('vela-locale-my')));
          await tester.pumpAndSettle();
        }

        await _expectGoldenIfPresent(find.byType(RetailErpApp), 'goldens/login_${combo.id}.png');
      });
    }
  });

  group('Mobile Material 3 Golden Baselines — Customer Portal Screens & Sheets', () {
    for (final combo in combos) {
      testWidgets('Portal Screens & Sheets | ${combo.id}', (WidgetTester tester) async {
        tester.view.physicalSize = const Size(390, 844);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.reset);

        final authRepo = GoldenMockAuthRepository();
        final portalRepo = GoldenMockPortalRepository();
        final prefsRepo = GoldenMockPreferencesRepository();
        final fixedLogEntries = <AppLogEntry>[
          AppLogEntry(
            id: '1',
            timestamp: DateTime(2026, 11, 20, 10, 30, 15, 250),
            level: AppLogLevel.info,
            tag: 'HTTP',
            message: '<- 200 GET /api/v1/portal/me',
            method: 'GET',
            url: 'http://localhost:4000/api/v1/portal/me',
            statusCode: 200,
            durationMs: 18,
            requestId: 'req-golden-1',
          ),
        ];
        stubGoldenPortalData(
          authRepo,
          portalRepo,
          prefsRepo,
          themeMode: combo.theme,
          locale: combo.locale,
        );

        await tester.pumpWidget(
          buildGoldenApp(
            authRepo,
            portalRepo,
            prefsRepo,
            scopeKey: ValueKey<String>('portal-${combo.id}'),
            fixedLogEntries: fixedLogEntries,
          ),
        );
        await tester.pumpAndSettle();

        final l10n = AppL10n.forLocale(combo.locale);

        // 1. PortalOverviewScreen inside PortalShellScreen
        await _expectGoldenIfPresent(
          find.byType(RetailErpApp),
          'goldens/portal_overview_${combo.id}.png',
        );

        // 2. PortalInvoicesScreen
        await tester.tap(find.text(l10n.portalNavInvoices).last);
        await tester.pumpAndSettle();
        await _expectGoldenIfPresent(
          find.byType(RetailErpApp),
          'goldens/portal_invoices_${combo.id}.png',
        );

        // 3. PortalInvoiceDetailScreen
        await tester.tap(find.text('INV-2026-0001').first);
        await tester.pumpAndSettle();
        await _expectGoldenIfPresent(
          find.byType(RetailErpApp),
          'goldens/portal_invoice_detail_${combo.id}.png',
        );

        await tester.tap(find.byType(BackButton));
        await tester.pumpAndSettle();

        // 4. PortalReceiptsScreen
        await tester.tap(find.text(l10n.portalNavReceipts).last);
        await tester.pumpAndSettle();
        await _expectGoldenIfPresent(
          find.byType(RetailErpApp),
          'goldens/portal_receipts_${combo.id}.png',
        );

        // 5. PortalReceiptDetailScreen
        await tester.tap(find.text('RCP-2026-0001').first);
        await tester.pumpAndSettle();
        await _expectGoldenIfPresent(
          find.byType(RetailErpApp),
          'goldens/portal_receipt_detail_${combo.id}.png',
        );

        await tester.tap(find.byType(BackButton));
        await tester.pumpAndSettle();

        // 6. PortalLoyaltyScreen
        await tester.tap(find.text(l10n.portalNavLoyalty).last);
        await tester.pumpAndSettle();
        await _expectGoldenIfPresent(
          find.byType(RetailErpApp),
          'goldens/portal_loyalty_${combo.id}.png',
        );

        // 7. Embedded Settings Tab (5th VelaBottomNavBar destination)
        await tester.tap(find.text(l10n.portalNavSettings).last);
        await tester.pumpAndSettle();
        expect(find.byType(PortalSettingsTab), findsOneWidget);

        // Switch back to Loyalty to verify AppBar PreferencesAppBarButton -> CustomerSettingsScreen
        await tester.tap(find.text(l10n.portalNavLoyalty).last);
        await tester.pumpAndSettle();

        // 8. CustomerSettingsScreen
        await tester.tap(find.byTooltip(l10n.preferencesTooltip));
        await tester.pumpAndSettle();
        expect(find.byType(CustomerSettingsScreen), findsOneWidget);
        await _expectGoldenIfPresent(
          find.byType(RetailErpApp),
          'goldens/preferences_sheet_${combo.id}.png',
        );

        // 9. CustomerDiagnosticsScreen
        await tester.tap(find.text(l10n.serverAndErrorLogsLabel));
        await tester.pumpAndSettle();
        await _expectGoldenIfPresent(
          find.byType(RetailErpApp),
          'goldens/diagnostics_sheet_${combo.id}.png',
        );

        expect(find.byType(CustomerDiagnosticsScreen), findsOneWidget);
      });
    }

    testWidgets('PortalOverviewScreen Tablet (820x1180) | light_en & dark_my', (
      WidgetTester tester,
    ) async {
      tester.view.physicalSize = const Size(820, 1180);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      for (final ({String id, AppThemePreference theme, AppLocaleCode locale}) combo in const [
        (id: 'light_en', theme: AppThemePreference.light, locale: AppLocaleCode.en),
        (id: 'dark_my', theme: AppThemePreference.dark, locale: AppLocaleCode.my),
      ]) {
        final authRepo = GoldenMockAuthRepository();
        final portalRepo = GoldenMockPortalRepository();
        final prefsRepo = GoldenMockPreferencesRepository();
        stubGoldenPortalData(
          authRepo,
          portalRepo,
          prefsRepo,
          themeMode: combo.theme,
          locale: combo.locale,
        );

        await tester.pumpWidget(
          buildGoldenApp(
            authRepo,
            portalRepo,
            prefsRepo,
            scopeKey: ValueKey<String>('tablet-${combo.id}'),
          ),
        );
        await tester.pumpAndSettle();
        expect(find.byType(NavigationRail), findsOneWidget);
        await _expectGoldenIfPresent(
          find.byType(RetailErpApp),
          'goldens/portal_overview_tablet_${combo.id}.png',
        );
      }
    });
  });
}
