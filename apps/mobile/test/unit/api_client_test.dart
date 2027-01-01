import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:retail_erp_mobile/core/config/app_config.dart';
import 'package:retail_erp_mobile/core/errors/app_failure.dart';
import 'package:retail_erp_mobile/core/l10n/app_l10n.dart';
import 'package:retail_erp_mobile/core/logging/app_logger.dart';
import 'package:retail_erp_mobile/core/network/api_client.dart';
import 'package:retail_erp_mobile/core/network/network_connectivity.dart';
import 'package:retail_erp_mobile/core/security/token_storage.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart'
    show InMemoryVelaApiLogStore, VelaApiLogFilter;

typedef AdapterHandler = Future<ResponseBody> Function(
  RequestOptions options,
  Stream<Uint8List>? requestStream,
  Future<void>? cancelFuture,
);

class _FakeHttpClientAdapter implements HttpClientAdapter {
  _FakeHttpClientAdapter(this._handler);

  final AdapterHandler _handler;
  final List<RequestOptions> requests = <RequestOptions>[];

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) {
    requests.add(options);
    return _handler(options, requestStream, cancelFuture);
  }

  @override
  void close({bool force = false}) {}
}

ResponseBody _jsonResponse(Map<String, Object?> body, int statusCode) {
  return ResponseBody.fromString(
    jsonEncode(body),
    statusCode,
    headers: <String, List<String>>{
      Headers.contentTypeHeader: <String>['application/json'],
    },
  );
}

void main() {
  const testConfig = AppConfig(apiBaseUrl: 'http://localhost:4000');

  test('attaches mobile/auth headers without x-tenant-id and preserves Idempotency-Key', () async {
    final storage = InMemoryTokenStorage();
    await storage.writeTokens(accessToken: 'acc-1', refreshToken: 'ref-1');

    final mainDio = Dio(BaseOptions(baseUrl: testConfig.apiBaseUrl));
    final adapter = _FakeHttpClientAdapter((options, _, _) async {
      return _jsonResponse(<String, Object?>{'ok': true}, 200);
    });
    mainDio.httpClientAdapter = adapter;

    final client = ApiClient(
      config: testConfig,
      tokenStorage: storage,
      dio: mainDio,
      refreshDio: Dio(BaseOptions(baseUrl: testConfig.apiBaseUrl)),
    );

    await client.post<Map<String, dynamic>>(
      '/api/v1/sales/checkout',
      idempotencyKey: 'idem-uuid-1',
      data: const <String, Object?>{},
    );

    expect(adapter.requests, hasLength(1));
    final headers = adapter.requests.single.headers;
    expect(headers['Authorization'], 'Bearer acc-1');
    expect(headers['x-client-platform'], 'mobile');
    expect(headers['x-request-id'], isNotEmpty);
    expect(headers['Idempotency-Key'], 'idem-uuid-1');
    expect(headers.containsKey('x-tenant-id'), isFalse);
  });

  test('patch sends PATCH with auth and mobile headers without x-tenant-id', () async {
    final storage = InMemoryTokenStorage();
    await storage.writeTokens(accessToken: 'acc-patch', refreshToken: 'ref-patch');

    final mainDio = Dio(BaseOptions(baseUrl: testConfig.apiBaseUrl));
    final adapter = _FakeHttpClientAdapter((options, _, _) async {
      return _jsonResponse(<String, Object?>{'themeMode': 'DARK', 'locale': 'MY'}, 200);
    });
    mainDio.httpClientAdapter = adapter;

    final client = ApiClient(
      config: testConfig,
      tokenStorage: storage,
      dio: mainDio,
      refreshDio: Dio(BaseOptions(baseUrl: testConfig.apiBaseUrl)),
    );

    final response = await client.patch<Map<String, dynamic>>(
      '/api/v1/portal/me/preferences',
      data: const <String, Object?>{'themeMode': 'DARK', 'locale': 'MY'},
    );

    expect(adapter.requests, hasLength(1));
    final req = adapter.requests.single;
    expect(req.method, 'PATCH');
    expect(req.path, '/api/v1/portal/me/preferences');
    expect(req.headers['Authorization'], 'Bearer acc-patch');
    expect(req.headers['x-client-platform'], 'mobile');
    expect(req.headers.containsKey('x-tenant-id'), isFalse);
    expect(response.data?['locale'], 'MY');
  });

  test('coalesces concurrent 401 responses into one refresh call and rotates tokens', () async {
    final storage = InMemoryTokenStorage();
    await storage.writeTokens(accessToken: 'expired-token', refreshToken: 'ref-old');

    final mainDio = Dio(BaseOptions(baseUrl: testConfig.apiBaseUrl));
    final refreshDio = Dio(BaseOptions(baseUrl: testConfig.apiBaseUrl));

    var refreshCalls = 0;
    mainDio.httpClientAdapter = _FakeHttpClientAdapter((options, _, _) async {
      if (options.headers['Authorization'] == 'Bearer acc-new') {
        return _jsonResponse(<String, Object?>{'path': options.path}, 200);
      }
      return _jsonResponse(<String, Object?>{'message': 'Expired'}, 401);
    });

    refreshDio.httpClientAdapter = _FakeHttpClientAdapter((options, _, _) async {
      refreshCalls += 1;
      await Future<void>.delayed(const Duration(milliseconds: 20));
      return _jsonResponse(<String, Object?>{
        'accessToken': 'acc-new',
        'refreshToken': 'ref-new',
      }, 200);
    });

    final client = ApiClient(
      config: testConfig,
      tokenStorage: storage,
      dio: mainDio,
      refreshDio: refreshDio,
    );

    final results = await Future.wait([
      client.get<Map<String, dynamic>>('/api/v1/portal/me'),
      client.get<Map<String, dynamic>>('/api/v1/portal/invoices'),
    ]);

    expect(refreshCalls, 1);
    expect(results[0].data?['path'], '/api/v1/portal/me');
    expect(results[1].data?['path'], '/api/v1/portal/invoices');

    final saved = await storage.readTokens();
    expect(saved?.accessToken, 'acc-new');
    expect(saved?.refreshToken, 'ref-new');
  });

  test(
    'clears tokens and triggers sessionExpired when refresh omits rotated refreshToken',
    () async {
      final storage = InMemoryTokenStorage();
      await storage.writeTokens(accessToken: 'expired', refreshToken: 'ref-old');
      var expiredTriggered = false;

      final mainDio = Dio(BaseOptions(baseUrl: testConfig.apiBaseUrl));
      final refreshDio = Dio(BaseOptions(baseUrl: testConfig.apiBaseUrl));

      mainDio.httpClientAdapter = _FakeHttpClientAdapter((_, _, _) async {
        return _jsonResponse(<String, Object?>{'message': 'Unauthorized'}, 401);
      });
      refreshDio.httpClientAdapter = _FakeHttpClientAdapter((_, _, _) async {
        // Missing rotated refreshToken must fail closed.
        return _jsonResponse(<String, Object?>{'accessToken': 'acc-only'}, 200);
      });

      final client = ApiClient(
        config: testConfig,
        tokenStorage: storage,
        dio: mainDio,
        refreshDio: refreshDio,
        onSessionExpired: () => expiredTriggered = true,
      );

      await expectLater(
        client.get<Map<String, dynamic>>('/api/v1/portal/me'),
        throwsA(isA<UnauthorizedFailure>()),
      );

      expect(expiredTriggered, isTrue);
      expect(await storage.readTokens(), isNull);
    },
  );

  test('logs HTTP latency and sanitized error detail when transport fails', () async {
    final logger = AppLogger();
    final storage = InMemoryTokenStorage();
    await storage.writeTokens(accessToken: 'super-secret-jwt', refreshToken: 'ref');
    final lanConfig = const AppConfig(apiBaseUrl: 'http://192.168.100.43:4000');

    final mainDio = Dio(BaseOptions(baseUrl: lanConfig.apiBaseUrl));
    mainDio.httpClientAdapter = _FakeHttpClientAdapter((options, _, _) async {
      throw DioException(
        requestOptions: options,
        type: DioExceptionType.connectionError,
        error: 'SocketException: Connection refused (Authorization: Bearer super-secret-jwt)',
      );
    });

    final client = ApiClient(
      config: lanConfig,
      tokenStorage: storage,
      logger: logger,
      dio: mainDio,
      refreshDio: Dio(BaseOptions(baseUrl: lanConfig.apiBaseUrl)),
    );

    await expectLater(
      client.get<Map<String, dynamic>>('/api/v1/health'),
      throwsA(
        isA<NetworkFailure>().having(
          (f) => f.message,
          'message',
          allOf(contains('http://192.168.100.43:4000'), contains('Server & Error Logs')),
        ),
      ),
    );

    final errorLogs = logger.entries.where((e) => e.level == AppLogLevel.error).toList();
    expect(errorLogs, hasLength(1));
    expect(errorLogs.single.url, 'http://192.168.100.43:4000/api/v1/health');
    expect(errorLogs.single.errorDetail, contains('SocketException'));
    expect(errorLogs.single.errorDetail, isNot(contains('super-secret-jwt')));
  });

  test('mapDioException provides actionable hints for 10.0.2.2, cleartext, and LAN URLs', () {
    expect(
      const NetworkFailure().message,
      'Unable to reach server. Check your connection and try again.',
    );

    final emulatorErr = mapDioException(
      DioException(
        requestOptions: RequestOptions(path: 'http://10.0.2.2:4000/api/v1/auth/portal/login'),
        type: DioExceptionType.connectionError,
      ),
    );
    expect(emulatorErr, isA<NetworkFailure>());
    expect(emulatorErr.message, contains('10.0.2.2'));
    expect(emulatorErr.message, contains('LAN IP'));

    final cleartextErr = mapDioException(
      DioException(
        requestOptions: RequestOptions(path: 'http://192.168.100.43:4000/api/v1/health'),
        type: DioExceptionType.connectionError,
        error: 'ERR_CLEARTEXT_NOT_PERMITTED',
      ),
    );
    expect(cleartextErr, isA<NetworkFailure>());
    expect(cleartextErr.message.toLowerCase(), contains('cleartext'));

    final lanTimeoutErr = mapDioException(
      DioException(
        requestOptions: RequestOptions(path: 'http://192.168.100.43:4000/api/v1/health'),
        type: DioExceptionType.connectionTimeout,
      ),
    );
    expect(lanTimeoutErr, isA<NetworkFailure>());
    expect(lanTimeoutErr.message, contains('http://192.168.100.43:4000'));
    expect(lanTimeoutErr.message.toLowerCase(), contains('timed out'));
  });

  test('timeout during refresh preserves stored tokens, skips onSessionExpired, and propagates transient NetworkFailure', () async {
    final storage = InMemoryTokenStorage();
    await storage.writeTokens(accessToken: 'expired', refreshToken: 'ref-keep');
    var expiredTriggered = false;

    final mainDio = Dio(BaseOptions(baseUrl: testConfig.apiBaseUrl));
    final refreshDio = Dio(BaseOptions(baseUrl: testConfig.apiBaseUrl));

    mainDio.httpClientAdapter = _FakeHttpClientAdapter((_, _, _) async {
      return _jsonResponse(<String, Object?>{'message': 'Unauthorized'}, 401);
    });
    refreshDio.httpClientAdapter = _FakeHttpClientAdapter((options, _, _) async {
      throw DioException(requestOptions: options, type: DioExceptionType.receiveTimeout);
    });

    final client = ApiClient(
      config: testConfig,
      tokenStorage: storage,
      dio: mainDio,
      refreshDio: refreshDio,
      onSessionExpired: () => expiredTriggered = true,
    );

    await expectLater(
      client.get<Map<String, dynamic>>('/api/v1/portal/me'),
      throwsA(isA<NetworkFailure>().having((f) => f.kind, 'kind', NetworkErrorKind.timeout)),
    );

    expect(expiredTriggered, isFalse);
    final saved = await storage.readTokens();
    expect(saved?.accessToken, 'expired');
    expect(saved?.refreshToken, 'ref-keep');
  });

  test('502 during refresh preserves stored tokens, skips onSessionExpired, and propagates ServiceUnavailableFailure', () async {
    final storage = InMemoryTokenStorage();
    await storage.writeTokens(accessToken: 'expired', refreshToken: 'ref-keep');
    var expiredTriggered = false;

    final mainDio = Dio(BaseOptions(baseUrl: testConfig.apiBaseUrl));
    final refreshDio = Dio(BaseOptions(baseUrl: testConfig.apiBaseUrl));

    mainDio.httpClientAdapter = _FakeHttpClientAdapter((_, _, _) async {
      return _jsonResponse(<String, Object?>{'message': 'Unauthorized'}, 401);
    });
    refreshDio.httpClientAdapter = _FakeHttpClientAdapter((_, _, _) async {
      return _jsonResponse(<String, Object?>{'message': 'Bad Gateway'}, 502);
    });

    final client = ApiClient(
      config: testConfig,
      tokenStorage: storage,
      dio: mainDio,
      refreshDio: refreshDio,
      onSessionExpired: () => expiredTriggered = true,
    );

    await expectLater(
      client.get<Map<String, dynamic>>('/api/v1/portal/me'),
      throwsA(isA<ServiceUnavailableFailure>().having((f) => f.statusCode, 'statusCode', 502)),
    );

    expect(expiredTriggered, isFalse);
    final saved = await storage.readTokens();
    expect(saved?.accessToken, 'expired');
    expect(saved?.refreshToken, 'ref-keep');
  });

  test('401 from refresh clears tokens and fires onSessionExpired', () async {
    final storage = InMemoryTokenStorage();
    await storage.writeTokens(accessToken: 'expired', refreshToken: 'ref-revoked');
    var expiredTriggered = false;

    final mainDio = Dio(BaseOptions(baseUrl: testConfig.apiBaseUrl));
    final refreshDio = Dio(BaseOptions(baseUrl: testConfig.apiBaseUrl));

    mainDio.httpClientAdapter = _FakeHttpClientAdapter((_, _, _) async {
      return _jsonResponse(<String, Object?>{'message': 'Unauthorized'}, 401);
    });
    refreshDio.httpClientAdapter = _FakeHttpClientAdapter((_, _, _) async {
      return _jsonResponse(<String, Object?>{'message': 'Refresh token invalid'}, 401);
    });

    final client = ApiClient(
      config: testConfig,
      tokenStorage: storage,
      dio: mainDio,
      refreshDio: refreshDio,
      onSessionExpired: () => expiredTriggered = true,
    );

    await expectLater(
      client.get<Map<String, dynamic>>('/api/v1/portal/me'),
      throwsA(isA<UnauthorizedFailure>()),
    );

    expect(expiredTriggered, isTrue);
    expect(await storage.readTokens(), isNull);
  });

  test('calling invalidateAuth while refresh is in flight prevents writeTokens from resurrecting tokens', () async {
    final storage = InMemoryTokenStorage();
    await storage.writeTokens(accessToken: 'expired', refreshToken: 'ref-old');
    var expiredTriggered = false;

    final mainDio = Dio(BaseOptions(baseUrl: testConfig.apiBaseUrl));
    final refreshDio = Dio(BaseOptions(baseUrl: testConfig.apiBaseUrl));
    final refreshStarted = Completer<void>();
    final allowRefreshFinish = Completer<void>();

    mainDio.httpClientAdapter = _FakeHttpClientAdapter((_, _, _) async {
      return _jsonResponse(<String, Object?>{'message': 'Unauthorized'}, 401);
    });
    refreshDio.httpClientAdapter = _FakeHttpClientAdapter((_, _, _) async {
      refreshStarted.complete();
      await allowRefreshFinish.future;
      return _jsonResponse(<String, Object?>{
        'accessToken': 'acc-resurrected',
        'refreshToken': 'ref-resurrected',
      }, 200);
    });

    final client = ApiClient(
      config: testConfig,
      tokenStorage: storage,
      dio: mainDio,
      refreshDio: refreshDio,
      onSessionExpired: () => expiredTriggered = true,
    );

    final requestFuture = client.get<Map<String, dynamic>>('/api/v1/portal/me');
    final expectation = expectLater(requestFuture, throwsA(isA<UnauthorizedFailure>()));

    await refreshStarted.future;
    client.invalidateAuth();
    await storage.clearTokens();
    allowRefreshFinish.complete();

    await expectation;
    expect(expiredTriggered, isFalse);
    expect(await storage.readTokens(), isNull);
  });

  test('AppConfig and ApiClient wire 15s sendTimeout alongside connect/receive timeouts', () {
    expect(testConfig.connectTimeout, const Duration(seconds: 10));
    expect(testConfig.sendTimeout, const Duration(seconds: 15));
    expect(testConfig.receiveTimeout, const Duration(seconds: 20));

    final custom = testConfig.copyWith(sendTimeout: const Duration(seconds: 18));
    expect(custom.sendTimeout, const Duration(seconds: 18));

    final defaultClient = ApiClient(config: testConfig, tokenStorage: InMemoryTokenStorage());
    expect(defaultClient.raw.options.connectTimeout, const Duration(seconds: 10));
    expect(defaultClient.raw.options.sendTimeout, const Duration(seconds: 15));
    expect(defaultClient.raw.options.receiveTimeout, const Duration(seconds: 20));
  });

  test('mapDioException maps 429+Retry-After, 503, 403/404/422, sendTimeout/badCertificate/cancel, and HTML 502 header x-request-id fallback', () {
    final reqOpts = RequestOptions(
      path: 'https://api.duwunstar.com/api/v1/portal/invoices',
      headers: <String, Object?>{'x-request-id': 'req-client-sent-1'},
    );

    // 429 with Retry-After header + JSON envelope
    final rateLimit = mapDioException(
      DioException(
        requestOptions: reqOpts,
        type: DioExceptionType.badResponse,
        response: Response<Map<String, dynamic>>(
          requestOptions: reqOpts,
          statusCode: 429,
          headers: Headers.fromMap(<String, List<String>>{
            'retry-after': <String>['45'],
            'x-request-id': <String>['req-hdr-429'],
          }),
          data: const <String, dynamic>{
            'code': 'RATE_LIMIT_EXCEEDED',
            'message': 'Too many requests',
            'requestId': 'req-body-429',
          },
        ),
      ),
    );
    expect(rateLimit, isA<RateLimitFailure>());
    final rl = rateLimit as RateLimitFailure;
    expect(rl.statusCode, 429);
    expect(rl.errorCode, 'RATE_LIMIT_EXCEEDED');
    expect(rl.retryAfterSeconds, 45);
    expect(rl.requestId, 'req-body-429');
    expect(rl.localizedMessage(AppL10n.en), contains('45 seconds'));
    expect(rl.localizedMessage(AppL10n.my), contains('45 စက္ကန့်'));

    // 503 maintenance JSON
    final unavailable = mapDioException(
      DioException(
        requestOptions: reqOpts,
        type: DioExceptionType.badResponse,
        response: Response<Map<String, dynamic>>(
          requestOptions: reqOpts,
          statusCode: 503,
          data: const <String, dynamic>{
            'code': 'DATABASE_UNAVAILABLE',
            'message': 'Service temporarily unavailable',
          },
        ),
      ),
    );
    expect(unavailable, isA<ServiceUnavailableFailure>());
    expect(unavailable.statusCode, 503);
    expect(unavailable.errorCode, 'DATABASE_UNAVAILABLE');
    // Body lacked requestId -> falls back to requestOptions x-request-id!
    expect(unavailable.requestId, 'req-client-sent-1');
    expect(unavailable.localizedMessage(AppL10n.my), AppL10n.my.errorServiceUnavailable);

    // Non-JSON HTML 502 gateway response -> preserves response header x-request-id
    final html502 = mapDioException(
      DioException(
        requestOptions: reqOpts,
        type: DioExceptionType.badResponse,
        response: Response<String>(
          requestOptions: reqOpts,
          statusCode: 502,
          headers: Headers.fromMap(<String, List<String>>{
            'x-request-id': <String>['req-gateway-502'],
          }),
          data: '<html><body>502 Bad Gateway</body></html>',
        ),
      ),
    );
    expect(html502, isA<ServiceUnavailableFailure>());
    expect(html502.statusCode, 502);
    expect(html502.requestId, 'req-gateway-502');
    expect(html502.localizedMessage(AppL10n.en), AppL10n.en.errorServiceUnavailable);

    // 403 TENANT_SUSPENDED, 404 RESOURCE_NOT_FOUND, 422 VALIDATION_ERROR
    final forbidden = mapDioException(
      DioException(
        requestOptions: reqOpts,
        type: DioExceptionType.badResponse,
        response: Response<Map<String, dynamic>>(
          requestOptions: reqOpts,
          statusCode: 403,
          data: const <String, dynamic>{
            'code': 'TENANT_SUSPENDED',
            'message': 'Tenant suspended',
            'requestId': 'req-403',
          },
        ),
      ),
    );
    expect(forbidden, isA<ForbiddenFailure>());
    expect(forbidden.errorCode, 'TENANT_SUSPENDED');
    expect(forbidden.localizedMessage(AppL10n.en), AppL10n.en.errorTenantSuspended);
    expect(forbidden.localizedMessage(AppL10n.my), AppL10n.my.errorTenantSuspended);

    final notFound = mapDioException(
      DioException(
        requestOptions: reqOpts,
        type: DioExceptionType.badResponse,
        response: Response<Map<String, dynamic>>(
          requestOptions: reqOpts,
          statusCode: 404,
          data: const <String, dynamic>{
            'code': 'RESOURCE_NOT_FOUND',
            'message': 'Invoice not found',
          },
        ),
      ),
    );
    expect(notFound, isA<NotFoundFailure>());
    expect(notFound.localizedMessage(AppL10n.my), AppL10n.my.errorNotFound);

    final validation = mapDioException(
      DioException(
        requestOptions: reqOpts,
        type: DioExceptionType.badResponse,
        response: Response<Map<String, dynamic>>(
          requestOptions: reqOpts,
          statusCode: 422,
          data: const <String, dynamic>{
            'code': 'VALIDATION_ERROR',
            'message': 'Phone number format is invalid.',
          },
        ),
      ),
    );
    expect(validation, isA<ValidationFailure>());
    expect(validation.localizedMessage(AppL10n.en), 'Phone number format is invalid.');
    expect(validation.localizedMessage(AppL10n.my), AppL10n.my.errorValidation);

    // sendTimeout, badCertificate, cancel -> NetworkFailure with exact NetworkErrorKind + requestId
    final sendTimeoutErr = mapDioException(
      DioException(requestOptions: reqOpts, type: DioExceptionType.sendTimeout),
    );
    expect(
      sendTimeoutErr,
      isA<NetworkFailure>()
          .having((f) => f.kind, 'kind', NetworkErrorKind.timeout)
          .having((f) => f.requestId, 'requestId', 'req-client-sent-1'),
    );
    expect(sendTimeoutErr.localizedMessage(AppL10n.my), AppL10n.my.errorNetworkTimeout);

    final certErr = mapDioException(
      DioException(requestOptions: reqOpts, type: DioExceptionType.badCertificate),
    );
    expect(
      certErr,
      isA<NetworkFailure>().having((f) => f.kind, 'kind', NetworkErrorKind.badCertificate),
    );
    expect(certErr.localizedMessage(AppL10n.my), AppL10n.my.errorNetworkCertificate);

    final cancelErr = mapDioException(
      DioException(requestOptions: reqOpts, type: DioExceptionType.cancel),
    );
    expect(
      cancelErr,
      isA<NetworkFailure>().having((f) => f.kind, 'kind', NetworkErrorKind.cancelled),
    );
    expect(cancelErr.localizedMessage(AppL10n.my), AppL10n.my.errorRequestCancelled);
  });

  test('ApiClient updates NetworkConnectivityTracker to offline on connection/timeout errors and back to online on HTTP responses', () async {
    final tracker = NetworkConnectivityTracker();
    expect(tracker.isOffline, isFalse);

    var failNetwork = true;
    final mainDio = Dio(BaseOptions(baseUrl: testConfig.apiBaseUrl));
    mainDio.httpClientAdapter = _FakeHttpClientAdapter((options, _, _) async {
      if (failNetwork) {
        throw DioException(requestOptions: options, type: DioExceptionType.connectionError);
      }
      return _jsonResponse(<String, Object?>{'status': 'ok'}, 200);
    });

    final client = ApiClient(
      config: testConfig,
      tokenStorage: InMemoryTokenStorage(),
      dio: mainDio,
      refreshDio: Dio(BaseOptions(baseUrl: testConfig.apiBaseUrl)),
      connectivityTracker: tracker,
    );

    await expectLater(
      client.get<Map<String, dynamic>>('/api/v1/health', skipAuth: true),
      throwsA(isA<NetworkFailure>()),
    );
    expect(tracker.isOffline, isTrue);

    failNetwork = false;
    final res = await client.get<Map<String, dynamic>>('/api/v1/health', skipAuth: true);
    expect(res.statusCode, 200);
    expect(tracker.isOffline, isFalse);
  });

  test('_logDioFailure logs structured statusCode/code/requestId and omits non-token customer PII from response body', () async {
    final logger = AppLogger();
    final mainDio = Dio(BaseOptions(baseUrl: testConfig.apiBaseUrl));
    mainDio.httpClientAdapter = _FakeHttpClientAdapter((_, _, _) async {
      return _jsonResponse(<String, Object?>{
        'statusCode': 422,
        'code': 'CUSTOMER_CREDIT_HOLD',
        'message': 'Invoice lookup rejected.',
        'requestId': 'req-safe-422',
        'customerName': 'Daw Mya Mya',
        'customerPhone': '09450011223',
        'outstandingBalance': '1850000',
      }, 422);
    });

    final client = ApiClient(
      config: testConfig,
      tokenStorage: InMemoryTokenStorage(),
      logger: logger,
      dio: mainDio,
      refreshDio: Dio(BaseOptions(baseUrl: testConfig.apiBaseUrl)),
    );

    await expectLater(
      client.get<Map<String, dynamic>>('/api/v1/portal/invoices'),
      throwsA(isA<ValidationFailure>()),
    );

    final errorEntry = logger.entries.singleWhere((e) => e.level == AppLogLevel.error);
    expect(errorEntry.requestId, 'req-safe-422');
    expect(errorEntry.errorDetail, contains('statusCode=422'));
    expect(errorEntry.errorDetail, contains('code=CUSTOMER_CREDIT_HOLD'));
    expect(errorEntry.errorDetail, contains('requestId=req-safe-422'));
    expect(errorEntry.errorDetail, isNot(contains('Daw Mya Mya')));
    expect(errorEntry.errorDetail, isNot(contains('09450011223')));
    expect(errorEntry.errorDetail, isNot(contains('1850000')));
  });

  test('records sanitized API activity logs into VelaApiLogStore with appName vela and redacted secrets', () async {
    final apiLogStore = InMemoryVelaApiLogStore();
    final storage = InMemoryTokenStorage();
    await storage.writeTokens(accessToken: 'secret-jwt-access', refreshToken: 'secret-refresh');

    final client = ApiClient(
      config: testConfig,
      tokenStorage: storage,
      apiLogStore: apiLogStore,
      appName: 'vela',
    );
    client.raw.httpClientAdapter = _FakeHttpClientAdapter((options, _, _) async {
      if (options.path.contains('/login')) {
        return _jsonResponse(<String, Object?>{
          'accessToken': 'leaked-access-jwt',
          'refreshToken': 'leaked-refresh-jwt',
          'status': 'ok',
        }, 200);
      }
      return _jsonResponse(<String, Object?>{
        'statusCode': 503,
        'code': 'SERVICE_UNAVAILABLE',
        'message': 'Temporary outage',
        'requestId': 'req-log-503',
      }, 503);
    });

    await client.post<Map<String, dynamic>>(
      '/api/v1/auth/customer/login',
      skipAuth: true,
      data: <String, Object?>{
        'tenantCode': 'DUWUNSTAR',
        'phone': '09400000101',
        'passcode': '847291',
      },
    );

    await expectLater(
      client.get<Map<String, dynamic>>('/api/v1/portal/invoices'),
      throwsA(isA<ServiceUnavailableFailure>()),
    );

    // Allow unawaited async inserts to complete cleanly.
    await Future<void>.delayed(Duration.zero);

    final allLogs = await apiLogStore.query(filter: VelaApiLogFilter.all);
    expect(allLogs, hasLength(2));

    final errorLog = allLogs.first;
    expect(errorLog.appName, 'vela');
    expect(errorLog.endpointPath, '/api/v1/portal/invoices');
    expect(errorLog.isError, isTrue);
    expect(errorLog.statusCode, 503);
    expect(errorLog.requestId, 'req-log-503');

    final loginLog = allLogs.last;
    expect(loginLog.appName, 'vela');
    expect(loginLog.friendlyTitle, 'Customer Sign In');
    expect(loginLog.isError, isFalse);
    expect(loginLog.statusCode, 200);
    expect(loginLog.requestPreview, contains('[REDACTED]'));
    expect(loginLog.requestPreview, isNot(contains('847291')));
    expect(loginLog.requestPreview, isNot(contains('09400000101')));
    expect(loginLog.responsePreview, contains('[REDACTED]'));
    expect(loginLog.responsePreview, isNot(contains('leaked-access-jwt')));
    expect(loginLog.responsePreview, isNot(contains('leaked-refresh-jwt')));
  });
}
