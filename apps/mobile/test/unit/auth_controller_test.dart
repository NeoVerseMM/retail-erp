import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';
import 'package:retail_erp_mobile/core/config/app_config.dart';
import 'package:retail_erp_mobile/core/di/core_providers.dart';
import 'package:retail_erp_mobile/core/errors/app_failure.dart';
import 'package:retail_erp_mobile/core/logging/app_logger.dart';
import 'package:retail_erp_mobile/core/network/api_client.dart';
import 'package:retail_erp_mobile/core/network/network_connectivity.dart';
import 'package:retail_erp_mobile/core/router/app_router.dart';
import 'package:retail_erp_mobile/core/security/token_storage.dart';
import 'package:retail_erp_mobile/features/auth/data/remote_auth_repository.dart';
import 'package:retail_erp_mobile/features/auth/domain/auth_models.dart';
import 'package:retail_erp_mobile/features/auth/domain/auth_repository.dart';
import 'package:retail_erp_mobile/features/auth/presentation/auth_controller.dart';
import 'package:retail_erp_mobile/features/portal/presentation/portal_invoice_filter.dart';

class _MockApiClient extends Mock implements ApiClient {}

class _MockAuthRepository extends Mock implements AuthRepository {}

class _TestAdapter implements HttpClientAdapter {
  _TestAdapter(this._handler);

  final Future<ResponseBody> Function(RequestOptions options) _handler;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) => _handler(options);

  @override
  void close({bool force = false}) {}
}

Map<String, dynamic> _customerSessionJson() => <String, dynamic>{
  'actorType': 'CUSTOMER',
  'audience': 'retail-erp:portal',
  'user': <String, dynamic>{'id': 'cu-1', 'fullName': 'U Kyaw Min', 'phone': '09400000001'},
  'tenant': <String, dynamic>{
    'id': 't-duwun',
    'slug': 'duwun-star',
    'domainCode': 'DUWUNSTAR',
    'name': 'Duwun Star Electronic Shop',
    'status': 'ACTIVE',
    'defaultCurrency': 'MMK',
    'currencyScale': 0,
    'timezone': 'Asia/Yangon',
  },
  'customer': <String, dynamic>{
    'id': 'c-1',
    'code': 'CUST-0001',
    'name': 'U Kyaw Min',
    'phone': '09400000001',
  },
};

AuthSession _customerSession() => AuthSession.fromJson(_customerSessionJson());

void main() {
  group('redirectForAuthState', () {
    test('keeps router on /splash during AsyncLoading and cold-start AsyncError', () {
      const loading = AsyncLoading<AuthSession?>();
      expect(redirectForAuthState(loading, '/splash'), isNull);
      expect(redirectForAuthState(loading, '/login'), '/splash');
      expect(redirectForAuthState(loading, '/portal'), '/splash');

      final errorState = AsyncError<AuthSession?>(const NetworkFailure(), StackTrace.current);
      expect(redirectForAuthState(errorState, '/splash'), isNull);
      expect(redirectForAuthState(errorState, '/login'), '/splash');
      expect(redirectForAuthState(errorState, '/portal'), '/splash');
    });

    test('redirects unauthenticated to /login and authenticated customer to /portal', () {
      const unauthenticated = AsyncData<AuthSession?>(null);
      expect(redirectForAuthState(unauthenticated, '/login'), isNull);
      expect(redirectForAuthState(unauthenticated, '/splash'), '/login');
      expect(redirectForAuthState(unauthenticated, '/portal'), '/login');

      final authenticated = AsyncData<AuthSession?>(_customerSession());
      expect(redirectForAuthState(authenticated, '/splash'), '/portal');
      expect(redirectForAuthState(authenticated, '/login'), '/portal');
      expect(redirectForAuthState(authenticated, '/portal'), isNull);
      expect(redirectForAuthState(authenticated, '/portal/invoices'), isNull);
    });
  });

  group('AuthController cold-start session preservation (AUD-P0-05)', () {
    test('NetworkFailure on cold-start preserves stored tokens and puts authControllerProvider into AsyncError', () async {
      final storage = InMemoryTokenStorage();
      await storage.writeTokens(accessToken: 'acc-valid', refreshToken: 'ref-valid');

      final apiClient = _MockApiClient();
      when(() => apiClient.get<Map<String, dynamic>>('/api/v1/auth/me'))
          .thenThrow(const NetworkFailure(message: 'Offline'));

      final repo = RemoteAuthRepository(apiClient: apiClient, tokenStorage: storage);
      final container = ProviderContainer(
        overrides: [
          tokenStorageProvider.overrideWithValue(storage),
          authRepositoryProvider.overrideWithValue(repo),
        ],
      );
      addTearDown(container.dispose);

      await expectLater(
        container.read(authControllerProvider.future),
        throwsA(isA<NetworkFailure>()),
      );

      final state = container.read(authControllerProvider);
      expect(state.hasError, isTrue);
      expect(state.error, isA<NetworkFailure>());
      expect(state.asData?.value, isNull);

      final savedTokens = await storage.readTokens();
      expect(savedTokens?.accessToken, 'acc-valid');
      expect(savedTokens?.refreshToken, 'ref-valid');
    });

    test('ServerFailure on cold-start preserves stored tokens, retryRestore stays AsyncError while offline, then recovers to AsyncData', () async {
      final storage = InMemoryTokenStorage();
      await storage.writeTokens(accessToken: 'acc-valid', refreshToken: 'ref-valid');

      final apiClient = _MockApiClient();
      var shouldSucceed = false;
      var attempt = 0;
      when(() => apiClient.get<Map<String, dynamic>>('/api/v1/auth/me')).thenAnswer((_) async {
        attempt += 1;
        if (!shouldSucceed) {
          if (attempt == 1) {
            throw const ServerFailure(message: 'Service unavailable', statusCode: 503);
          }
          throw const NetworkFailure(message: 'Still offline');
        }
        return Response<Map<String, dynamic>>(
          requestOptions: RequestOptions(path: '/api/v1/auth/me'),
          statusCode: 200,
          data: _customerSessionJson(),
        );
      });

      final repo = RemoteAuthRepository(apiClient: apiClient, tokenStorage: storage);
      final container = ProviderContainer(
        overrides: [
          tokenStorageProvider.overrideWithValue(storage),
          authRepositoryProvider.overrideWithValue(repo),
        ],
      );
      addTearDown(container.dispose);

      await expectLater(
        container.read(authControllerProvider.future),
        throwsA(isA<ServerFailure>()),
      );
      expect(container.read(authControllerProvider).hasError, isTrue);
      expect((await storage.readTokens())?.accessToken, 'acc-valid');

      // Retry while still offline -> transitions back to AsyncError cleanly without throwing.
      await container.read(authControllerProvider.notifier).retryRestore();
      final retryFailedState = container.read(authControllerProvider);
      expect(retryFailedState.isLoading, isFalse);
      expect(retryFailedState.hasError, isTrue);
      expect(retryFailedState.error, isA<NetworkFailure>());
      expect((await storage.readTokens())?.accessToken, 'acc-valid');

      // Retry when network recovers -> transitions to AsyncData(session).
      shouldSucceed = true;
      await container.read(authControllerProvider.notifier).retryRestore();
      final recoveredState = container.read(authControllerProvider);
      expect(recoveredState.hasError, isFalse);
      expect(recoveredState.isLoading, isFalse);
      expect(recoveredState.asData?.value?.user.id, 'cu-1');
      expect((await storage.readTokens())?.accessToken, 'acc-valid');
    });

    test(
      'UnauthorizedFailure and ForbiddenFailure clear stored tokens and resolve to AsyncData(null)',
      () async {
        for (final failure in const <AppFailure>[
          UnauthorizedFailure(message: 'Session revoked'),
          ForbiddenFailure(message: 'Access revoked'),
        ]) {
          final storage = InMemoryTokenStorage();
          await storage.writeTokens(accessToken: 'acc-expired', refreshToken: 'ref-revoked');

          final apiClient = _MockApiClient();
          when(() => apiClient.get<Map<String, dynamic>>('/api/v1/auth/me')).thenThrow(failure);

          final repo = RemoteAuthRepository(apiClient: apiClient, tokenStorage: storage);
          final container = ProviderContainer(
            overrides: [
              tokenStorageProvider.overrideWithValue(storage),
              authRepositoryProvider.overrideWithValue(repo),
            ],
          );

          final session = await container.read(authControllerProvider.future);
          expect(session, isNull);
          final state = container.read(authControllerProvider);
          expect(state.hasError, isFalse);
          expect(state.hasValue, isTrue);
          expect(state.asData?.value, isNull);
          expect(await storage.readTokens(), isNull);
          container.dispose();
        }
      },
    );

    test(
      'logout and portalLogin transition cleanly when starting from cold-start AsyncError',
      () async {
        final storage = InMemoryTokenStorage();
        await storage.writeTokens(accessToken: 'acc-1', refreshToken: 'ref-1');

        final authRepo = _MockAuthRepository();
        when(() => authRepo.restoreSession()).thenThrow(const NetworkFailure());
        when(() => authRepo.logout()).thenAnswer((_) async {});
        when(
          () => authRepo.portalLogin(
            tenantCode: 'DUWUNSTAR',
            phone: '09400000001',
            passcode: '123456',
          ),
        ).thenAnswer((_) async => _customerSession());

        final container = ProviderContainer(
          overrides: [
            appConfigProvider.overrideWithValue(
              const AppConfig(apiBaseUrl: 'http://localhost:4000', tenantCode: 'DUWUNSTAR'),
            ),
            tokenStorageProvider.overrideWithValue(storage),
            authRepositoryProvider.overrideWithValue(authRepo),
          ],
        );
        addTearDown(container.dispose);

        // 1. Cold-start enters AsyncError; tokens preserved.
        await expectLater(
          container.read(authControllerProvider.future),
          throwsA(isA<NetworkFailure>()),
        );
        expect(container.read(authControllerProvider).hasError, isTrue);
        expect(await storage.readTokens(), isNotNull);

        // 2. portalLogin directly from AsyncError succeeds cleanly.
        final loggedIn = await container
            .read(authControllerProvider.notifier)
            .portalLogin(phone: '09400000001', passcode: '123456');
        expect(loggedIn, isTrue);
        expect(container.read(authControllerProvider).hasError, isFalse);
        expect(container.read(authControllerProvider).asData?.value?.user.id, 'cu-1');

        // 3. Re-enter AsyncError via retryRestore while offline, then logout -> AsyncData(null) + tokens cleared.
        await storage.writeTokens(accessToken: 'acc-2', refreshToken: 'ref-2');
        await container.read(authControllerProvider.notifier).retryRestore();
        expect(container.read(authControllerProvider).hasError, isTrue);

        await container.read(authControllerProvider.notifier).logout();
        final signedOut = container.read(authControllerProvider);
        expect(signedOut.hasError, isFalse);
        expect(signedOut.hasValue, isTrue);
        expect(signedOut.asData?.value, isNull);
        expect(await storage.readTokens(), isNull);
      },
    );

    test('Cold-start with expired access token + 502 on /auth/refresh preserves tokens and enters AsyncError(ServiceUnavailableFailure)', () async {
      const config = AppConfig(apiBaseUrl: 'http://localhost:4000', tenantCode: 'DUWUNSTAR');
      final storage = InMemoryTokenStorage();
      await storage.writeTokens(accessToken: 'expired-15m', refreshToken: 'valid-7d-refresh');

      final mainDio = Dio(BaseOptions(baseUrl: config.apiBaseUrl));
      final refreshDio = Dio(BaseOptions(baseUrl: config.apiBaseUrl));
      mainDio.httpClientAdapter = _TestAdapter((_) async {
        return ResponseBody.fromString(
          jsonEncode(const <String, Object?>{'message': 'Token expired'}),
          401,
          headers: const <String, List<String>>{
            Headers.contentTypeHeader: <String>['application/json'],
          },
        );
      });
      refreshDio.httpClientAdapter = _TestAdapter((_) async {
        return ResponseBody.fromString(
          '<html>502 Bad Gateway</html>',
          502,
          headers: const <String, List<String>>{
            'x-request-id': <String>['req-refresh-502'],
          },
        );
      });

      final client = ApiClient(
        config: config,
        tokenStorage: storage,
        dio: mainDio,
        refreshDio: refreshDio,
      );
      final repo = RemoteAuthRepository(apiClient: client, tokenStorage: storage);
      final container = ProviderContainer(
        overrides: [
          appConfigProvider.overrideWithValue(config),
          tokenStorageProvider.overrideWithValue(storage),
          authRepositoryProvider.overrideWithValue(repo),
        ],
      );
      addTearDown(container.dispose);

      await expectLater(
        container.read(authControllerProvider.future),
        throwsA(
          isA<ServiceUnavailableFailure>()
              .having((f) => f.statusCode, 'statusCode', 502)
              .having((f) => f.requestId, 'requestId', 'req-refresh-502'),
        ),
      );

      final state = container.read(authControllerProvider);
      expect(state.hasError, isTrue);
      expect(state.error, isA<ServiceUnavailableFailure>());
      final saved = await storage.readTokens();
      expect(saved?.accessToken, 'expired-15m');
      expect(saved?.refreshToken, 'valid-7d-refresh');
    });

    test('logout and handleSessionExpired wipe AppLogger entries, reset networkConnectivityProvider, and invalidate portalInvoiceFilterProvider (AUD-P2-09)', () async {
      final storage = InMemoryTokenStorage();
      await storage.writeTokens(accessToken: 'acc-customer-a', refreshToken: 'ref-customer-a');
      final logger = AppLogger();
      final authRepo = _MockAuthRepository();
      when(() => authRepo.restoreSession()).thenAnswer((_) async => _customerSession());
      when(() => authRepo.logout()).thenAnswer((_) async {
        logger.info(tag: 'HTTP', message: '<- 200 POST /api/v1/auth/logout', requestId: 'req-out');
      });

      final container = ProviderContainer(
        overrides: [
          appLoggerProvider.overrideWithValue(logger),
          tokenStorageProvider.overrideWithValue(storage),
          authRepositoryProvider.overrideWithValue(authRepo),
        ],
      );
      addTearDown(container.dispose);

      await container.read(authControllerProvider.future);

      // Customer A accumulates diagnostic logs, offline banner state, and Voided invoice filter.
      logger.info(
        tag: 'HTTP',
        message: '<- 200 GET /api/v1/portal/invoices',
        url: 'https://api.duwunstar.com/api/v1/portal/invoices',
        requestId: 'req-customer-a',
      );
      container.read(networkConnectivityProvider.notifier).setOffline(true);
      container.read(portalInvoiceFilterProvider.notifier).setFilter(PortalInvoiceFilter.voided);

      expect(logger.entries, isNotEmpty);
      expect(logger.latestRequestId, 'req-customer-a');
      expect(container.read(networkConnectivityProvider).isOffline, isTrue);
      expect(container.read(portalInvoiceFilterProvider), PortalInvoiceFilter.voided);

      // 1. Explicit logout wipes logs, resets connectivity, and resets filter to PortalInvoiceFilter.all.
      await container.read(authControllerProvider.notifier).logout();
      expect(logger.entries, isEmpty);
      expect(logger.latestRequestId, isNull);
      expect(container.read(networkConnectivityProvider).isOffline, isFalse);
      expect(container.read(portalInvoiceFilterProvider), PortalInvoiceFilter.all);

      // 2. Session expiry also wipes logs, resets connectivity, and resets filter to PortalInvoiceFilter.all.
      logger.error(tag: 'HTTP', message: '401 Unauthorized', requestId: 'req-expired-a');
      container.read(networkConnectivityProvider.notifier).setOffline(true);
      container.read(portalInvoiceFilterProvider.notifier).setFilter(PortalInvoiceFilter.unpaid);

      container.read(authControllerProvider.notifier).handleSessionExpired();
      expect(logger.entries, isEmpty);
      expect(logger.latestRequestId, isNull);
      expect(container.read(networkConnectivityProvider).isOffline, isFalse);
      expect(container.read(portalInvoiceFilterProvider), PortalInvoiceFilter.all);
    });
  });
}
