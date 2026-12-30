import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/semantics.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:mocktail/mocktail.dart';
import 'package:retail_erp_mobile/app.dart';
import 'package:retail_erp_mobile/core/config/server_url_controller.dart';
import 'package:retail_erp_mobile/core/di/core_providers.dart';
import 'package:retail_erp_mobile/core/errors/app_failure.dart';
import 'package:retail_erp_mobile/core/l10n/app_l10n.dart';
import 'package:retail_erp_mobile/core/logging/app_logger.dart';
import 'package:retail_erp_mobile/core/security/token_storage.dart';
import 'package:retail_erp_mobile/core/theme/app_theme.dart';
import 'package:retail_erp_mobile/core/widgets/app_widgets.dart';
import 'package:retail_erp_mobile/features/auth/domain/auth_repository.dart';
import 'package:retail_erp_mobile/features/auth/presentation/login_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'a11y_test_helper.dart';

class _MockAuthRepository extends Mock implements AuthRepository {}

class _FakeHealthAdapter implements HttpClientAdapter {
  _FakeHealthAdapter(this.handler);

  final Future<ResponseBody> Function(RequestOptions options) handler;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) => handler(options);

  @override
  void close({bool force = false}) {}
}

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues(<String, Object>{});
  });

  testWidgets(
    'DiagnosticsSheet filters logs, copies redacted clipboard text, updates/tests server URL & passes Light/Dark a11y at 2.0x scale',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      String? copiedClipboardText;
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(
        SystemChannels.platform,
        (call) async {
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
        final logger = AppLogger();
        logger.info(
          tag: 'HTTP',
          message: '<- 200 GET /api/v1/portal/me',
          method: 'GET',
          url: 'http://localhost:4000/api/v1/portal/me',
          statusCode: 200,
          durationMs: 24,
          requestId: 'req-ok-1',
        );
        logger.error(
          tag: 'FLUTTER',
          message: 'Unhandled UI error password="hidden-password"',
          errorType: 'StateError',
          errorDetail: 'Bad state token=super-secret-token',
        );

        Widget buildTestApp({required ThemeData theme, required double textScale}) {
          return ProviderScope(
            key: ValueKey<Brightness>(theme.brightness),
            overrides: [
              appLoggerProvider.overrideWithValue(logger),
              healthDioFactoryProvider.overrideWithValue((baseUrl) {
                final dio = Dio(BaseOptions(baseUrl: baseUrl));
                dio.httpClientAdapter = _FakeHealthAdapter((options) async {
                  return ResponseBody.fromString(
                    jsonEncode(<String, Object?>{'status': 'ok'}),
                    200,
                    headers: <String, List<String>>{
                      Headers.contentTypeHeader: <String>['application/json'],
                    },
                  );
                });
                return dio;
              }),
            ],
            child: MaterialApp(
              theme: theme,
              localizationsDelegates: const [AppL10n.delegate],
              home: MediaQuery(
                data: MediaQueryData(textScaler: TextScaler.linear(textScale)),
                child: Scaffold(
                  body: Builder(
                    builder: (context) => Center(
                      child: AppButton(
                        label: 'Open Diagnostics',
                        onPressed: () => showDiagnosticsSheet(context),
                      ),
                    ),
                  ),
                ),
              ),
            ),
          );
        }

        await tester.pumpWidget(buildTestApp(theme: AppTheme.light(), textScale: 2.0));
        await tester.pumpAndSettle();

        await tester.tap(find.text('Open Diagnostics'));
        await tester.pumpAndSettle();
        expect(find.text('${AppL10n.en.configuredTenantCodeLabel}: DUWUNSTAR'), findsOneWidget);
        await expectAccessible(tester);

        // Save new LAN URL and test /api/v1/health connection
        final urlField = find.byType(TextFormField).first;
        await tester.enterText(urlField, 'http://192.168.100.43:4000');
        await tester.pumpAndSettle();

        await tester.ensureVisible(find.text(AppL10n.en.saveLabel));
        await tester.tap(find.text(AppL10n.en.saveLabel));
        await tester.pumpAndSettle();
        expect(find.text(AppL10n.en.serverUrlSavedMessage), findsOneWidget);

        await tester.ensureVisible(find.text(AppL10n.en.testConnectionLabel));
        await tester.tap(find.text(AppL10n.en.testConnectionLabel));
        await tester.pumpAndSettle();
        expect(find.textContaining(AppL10n.en.connectionSuccessLabel), findsOneWidget);

        // Filter to Errors -> hides HTTP 200 entry, keeps Flutter error with redacted secrets
        final errorsChip = find.textContaining(AppL10n.en.logFilterErrors);
        await tester.ensureVisible(errorsChip);
        await tester.tap(errorsChip);
        await tester.pumpAndSettle();

        expect(find.textContaining('Unhandled UI error'), findsOneWidget);
        expect(find.text('<- 200 GET /api/v1/portal/me'), findsNothing);
        expect(find.textContaining('hidden-password'), findsNothing);
        expect(find.textContaining('super-secret-token'), findsNothing);

        // Switch back to All -> Copy logs to Clipboard and verify redaction
        final allChip = find.textContaining(AppL10n.en.logFilterAll);
        await tester.ensureVisible(allChip);
        await tester.tap(allChip);
        await tester.pumpAndSettle();

        await tester.ensureVisible(find.text(AppL10n.en.copyLogsLabel));
        await tester.tap(find.text(AppL10n.en.copyLogsLabel));
        await tester.pumpAndSettle();

        expect(copiedClipboardText, isNotNull);
        expect(copiedClipboardText, contains('http://192.168.100.43:4000'));
        expect(copiedClipboardText, contains('[REDACTED]'));
        expect(copiedClipboardText, isNot(contains('hidden-password')));
        expect(copiedClipboardText, isNot(contains('super-secret-token')));
        expect(find.text(AppL10n.en.logsCopiedMessage), findsWidgets);

        // Reset server URL back to build default cleanly
        await tester.ensureVisible(find.text(AppL10n.en.resetLabel));
        await tester.tap(find.text(AppL10n.en.resetLabel));
        await tester.pumpAndSettle();
        expect(find.text(AppL10n.en.serverUrlResetMessage), findsOneWidget);

        // Close Light sheet and check Dark mode a11y at 2.0x scale
        await tester.ensureVisible(find.byTooltip(AppL10n.en.closeTooltip));
        await tester.tap(find.byTooltip(AppL10n.en.closeTooltip));
        await tester.pumpAndSettle();

        await tester.pumpWidget(buildTestApp(theme: AppTheme.dark(), textScale: 2.0));
        await tester.pumpAndSettle();
        await tester.tap(find.text('Open Diagnostics'));
        await tester.pumpAndSettle();
        expect(find.text('${AppL10n.en.configuredTenantCodeLabel}: DUWUNSTAR'), findsOneWidget);
        await expectAccessible(tester);

        // Clear logs cleanly
        await tester.ensureVisible(find.text(AppL10n.en.clearLogsLabel));
        await tester.tap(find.text(AppL10n.en.clearLogsLabel));
        await tester.pumpAndSettle();
        expect(find.text(AppL10n.en.noLogsTitle), findsOneWidget);
      } finally {
        handle.dispose();
      }
    },
  );

  testWidgets(
    'LoginScreen displays View Error Logs button on failure and opens DiagnosticsSheet via Login and PreferencesSheet',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final handle = tester.ensureSemantics();
      try {
        final authRepo = _MockAuthRepository();
        final logger = AppLogger();
        when(() => authRepo.restoreSession()).thenAnswer((_) async => null);
        when(
          () => authRepo.portalLogin(
            tenantCode: 'DUWUNSTAR',
            phone: '09400000001',
            passcode: '123456',
          ),
        ).thenAnswer((_) async {
          logger.error(
            tag: 'HTTP',
            message: 'Unable to reach server at http://10.0.2.2:4000. Open Server & Error Logs to set your computer LAN IP.',
            method: 'POST',
            url: 'http://10.0.2.2:4000/api/v1/auth/portal/login',
            errorType: 'connectionError',
            errorDetail: 'SocketException: Connection timed out',
          );
          throw const NetworkFailure(
            message:
                'Emulator address http://10.0.2.2:4000 is not reachable from a physical phone.',
          );
        });

        await tester.pumpWidget(
          ProviderScope(
            overrides: [
              authRepositoryProvider.overrideWithValue(authRepo),
              appLoggerProvider.overrideWithValue(logger),
              tokenStorageProvider.overrideWithValue(InMemoryTokenStorage()),
            ],
            child: const MediaQuery(
              data: MediaQueryData(textScaler: TextScaler.linear(2.0)),
              child: RetailErpApp(),
            ),
          ),
        );
        await tester.pumpAndSettle();

        // First open Diagnostics from CustomerSettingsScreen -> Server & Error Logs button
        await tester.tap(find.byTooltip(AppL10n.en.preferencesTooltip));
        await tester.pumpAndSettle();
        final prefsDiagBtn = find.text(AppL10n.en.serverAndErrorLogsLabel);
        await tester.ensureVisible(prefsDiagBtn);
        await tester.tap(prefsDiagBtn);
        await tester.pumpAndSettle();
        expect(find.text(AppL10n.en.diagnosticsTitle), findsOneWidget);
        await expectAccessible(tester);

        await tester.tap(find.byType(BackButton));
        await tester.pumpAndSettle();
        await tester.tap(find.byType(BackButton));
        await tester.pumpAndSettle();

        // Trigger login error -> View Error Logs & Server Settings appears below AppErrorBanner
        await tester.enterText(find.byType(TextFormField).at(1), '09400000001');
        await tester.enterText(find.byType(TextFormField).at(2), '123456');
        final signInBtn = find.text(AppL10n.en.signInCustomerPortal);
        await tester.ensureVisible(signInBtn);
        await tester.tap(signInBtn);
        await tester.pumpAndSettle();

        final loginDiagBtn = find.text(AppL10n.en.viewErrorLogsAndServerSettings);
        expect(loginDiagBtn, findsOneWidget);
        expect(
          tester
              .getSemantics(
                find.widgetWithText(OutlinedButton, AppL10n.en.viewErrorLogsAndServerSettings),
              )
              .getSemanticsData()
              .hasAction(SemanticsAction.tap),
          isTrue,
        );
        await expectAccessible(tester);

        // One tap opens DiagnosticsSheet showing the recorded SocketException detail
        await tester.ensureVisible(loginDiagBtn);
        await tester.tap(loginDiagBtn);
        await tester.pumpAndSettle();
        expect(find.text(AppL10n.en.diagnosticsTitle), findsOneWidget);
        expect(find.textContaining('SocketException: Connection timed out'), findsOneWidget);
      } finally {
        handle.dispose();
      }
    },
  );

  testWidgets(
    'Release mode scopes LoginScreen & DiagnosticsSheet to safe support info (version, tenantCode, latestRequestId) and hides raw HTTP logs & Server URL controls (EN & MY, 2.0x a11y)',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      String? copiedClipboardText;
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(
        SystemChannels.platform,
        (call) async {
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
        final logger = AppLogger(isReleaseMode: true);
        when(() => authRepo.restoreSession()).thenAnswer((_) async => null);
        when(
          () => authRepo.portalLogin(
            tenantCode: 'DUWUNSTAR',
            phone: '09400000001',
            passcode: '123456',
          ),
        ).thenAnswer((_) async {
          logger.error(
            tag: 'HTTP',
            message: 'Service unavailable',
            method: 'POST',
            url: 'https://api.duwunstar.com/api/v1/auth/portal/login',
            statusCode: 503,
            requestId: 'req-prod-9988',
          );
          throw const ServiceUnavailableFailure(
            message: 'Temporarily unavailable',
            statusCode: 503,
            requestId: 'req-prod-9988',
          );
        });

        for (final locale in const <Locale>[Locale('en'), Locale('my')]) {
          final l10n = locale.languageCode == 'my' ? AppL10n.my : AppL10n.en;
          await tester.pumpWidget(
            ProviderScope(
              key: ValueKey<String>('release-${locale.languageCode}'),
              overrides: [
                authRepositoryProvider.overrideWithValue(authRepo),
                appLoggerProvider.overrideWithValue(logger),
                tokenStorageProvider.overrideWithValue(InMemoryTokenStorage()),
              ],
              child: MaterialApp(
                locale: locale,
                supportedLocales: const <Locale>[Locale('en'), Locale('my')],
                localizationsDelegates: const <LocalizationsDelegate<dynamic>>[
                  AppL10n.delegate,
                  ...GlobalMaterialLocalizations.delegates,
                ],
                theme: locale.languageCode == 'my' ? AppTheme.dark() : AppTheme.light(),
                home: const MediaQuery(
                  data: MediaQueryData(textScaler: TextScaler.linear(2.0)),
                  child: LoginScreen(isReleaseMode: true),
                ),
              ),
            ),
          );
          await tester.pumpAndSettle();

          await tester.enterText(find.byType(TextFormField).at(1), '09400000001');
          await tester.enterText(find.byType(TextFormField).at(2), '123456');
          final signInBtn = find.text(l10n.signInCustomerPortal);
          await tester.ensureVisible(signInBtn);
          await tester.tap(signInBtn);
          await tester.pumpAndSettle();

          // Release LoginScreen does NOT claim "Server Settings" — shows support label instead.
          expect(find.text(l10n.viewErrorLogsAndServerSettings), findsNothing);
          final supportBtn = find.text(l10n.viewSupportInfoLabel);
          expect(supportBtn, findsOneWidget);
          await expectAccessible(tester);

          await tester.ensureVisible(supportBtn);
          await tester.tap(supportBtn);
          await tester.pumpAndSettle();

          // Release DiagnosticsSheet shows ONLY version, tenantCode, and latestRequestId.
          expect(find.text(l10n.supportInfoTitle), findsOneWidget);
          expect(find.text('1.0.0+1'), findsOneWidget);
          expect(
            find.descendant(of: find.byType(DiagnosticsSheet), matching: find.text('DUWUNSTAR')),
            findsOneWidget,
          );
          expect(find.text('req-prod-9988'), findsOneWidget);

          // Raw HTTP URLs, Server URL controls, filter chips, and Copy All Logs are hidden!
          expect(find.text(l10n.serverConnectionTitle), findsNothing);
          expect(find.text(l10n.serverUrlInputLabel), findsNothing);
          expect(find.text(l10n.errorAndNetworkLogsTitle), findsNothing);
          expect(find.text(l10n.copyLogsLabel), findsNothing);
          expect(
            find.textContaining('https://api.duwunstar.com/api/v1/auth/portal/login'),
            findsNothing,
          );
          await expectAccessible(tester);

          // Copy Reference ID copies ONLY req-prod-9988.
          copiedClipboardText = null;
          final copyRefBtn = find.text(l10n.copyReferenceIdLabel);
          await tester.ensureVisible(copyRefBtn);
          await tester.tap(copyRefBtn);
          await tester.pumpAndSettle();
          expect(copiedClipboardText, 'req-prod-9988');

          await tester.tap(find.byTooltip(l10n.closeTooltip));
          await tester.pumpAndSettle();
        }
      } finally {
        handle.dispose();
      }
    },
  );

  testWidgets(
    'AppLifecyclePrivacyVeil masks screen on inactive/hidden/paused lifecycle states and clears on resumed',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);
      addTearDown(() {
        final current = tester.binding.lifecycleState;
        if (current == AppLifecycleState.paused) {
          tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.hidden);
          tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.inactive);
          tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
        } else if (current == AppLifecycleState.hidden) {
          tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.inactive);
          tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
        } else if (current == AppLifecycleState.inactive) {
          tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
        }
      });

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

      // Default / resumed state shows zero privacy veil.
      expect(find.byKey(AppLifecyclePrivacyVeil.veilKey), findsNothing);

      // Step through Flutter's valid lifecycle state machine:
      // resumed -> inactive -> hidden -> paused -> hidden -> inactive -> resumed.
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.inactive);
      await tester.pump();
      expect(find.byKey(AppLifecyclePrivacyVeil.veilKey), findsOneWidget);

      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.hidden);
      await tester.pump();
      expect(find.byKey(AppLifecyclePrivacyVeil.veilKey), findsOneWidget);

      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
      await tester.pump();
      expect(find.byKey(AppLifecyclePrivacyVeil.veilKey), findsOneWidget);

      // Returning through hidden -> inactive -> resumed keeps veil up until resumed.
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.hidden);
      await tester.pump();
      expect(find.byKey(AppLifecyclePrivacyVeil.veilKey), findsOneWidget);

      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.inactive);
      await tester.pump();
      expect(find.byKey(AppLifecyclePrivacyVeil.veilKey), findsOneWidget);

      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
      await tester.pump();
      expect(find.byKey(AppLifecyclePrivacyVeil.veilKey), findsNothing);
    },
  );
}
