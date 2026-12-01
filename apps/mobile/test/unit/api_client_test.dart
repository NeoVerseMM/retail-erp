import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:retail_erp_mobile/core/config/app_config.dart';
import 'package:retail_erp_mobile/core/errors/app_failure.dart';
import 'package:retail_erp_mobile/core/logging/app_logger.dart';
import 'package:retail_erp_mobile/core/network/api_client.dart';
import 'package:retail_erp_mobile/core/security/token_storage.dart';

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

  test('timeout during refresh preserves stored tokens and does not fire onSessionExpired', () async {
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
      throwsA(isA<UnauthorizedFailure>()),
    );

    expect(expiredTriggered, isFalse);
    final saved = await storage.readTokens();
    expect(saved?.accessToken, 'expired');
    expect(saved?.refreshToken, 'ref-keep');
  });

  test('502 during refresh preserves stored tokens and does not fire onSessionExpired', () async {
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
      throwsA(isA<UnauthorizedFailure>()),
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

  test(
    'calling invalidateAuth while refresh is in flight prevents writeTokens from resurrecting tokens',
    () async {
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
    },
  );
}
