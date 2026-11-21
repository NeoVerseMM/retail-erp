import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:retail_erp_mobile/core/config/app_config.dart';
import 'package:retail_erp_mobile/core/errors/app_failure.dart';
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
}
