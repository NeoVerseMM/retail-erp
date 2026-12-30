import 'dart:convert';
import 'dart:io' show SocketException;
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart' show TargetPlatform;
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:permission_handler/permission_handler.dart' as ph;
import 'package:vela_mobile_core/format/date_formatter.dart';
import 'package:vela_mobile_core/logging/app_logger.dart';
import 'package:vela_mobile_core/network/vela_dio_factory.dart';
import 'package:vela_mobile_core/permissions/vela_permission_service.dart';
import 'package:vela_mobile_core/state/vela_async_state.dart';

class _StubHttpClientAdapter implements HttpClientAdapter {
  _StubHttpClientAdapter(this._handler);

  final Future<ResponseBody> Function(RequestOptions options) _handler;
  RequestOptions? lastOptions;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    lastOptions = options;
    return _handler(options);
  }

  @override
  void close({bool force = false}) {}
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  group('VelaPermissionService', () {
    test('already-granted fast path skips rationale and OS prompt', () async {
      final service = InMemoryVelaPermissionService(
        initialStatuses: const <VelaAppPermission, VelaPermissionStatus>{
          VelaAppPermission.camera: VelaPermissionStatus.granted,
        },
      );

      var rationaleCalled = false;
      final result = await service.request(
        VelaAppPermission.camera,
        showRationale: () async {
          rationaleCalled = true;
          return true;
        },
      );

      expect(result.isGranted, isTrue);
      expect(result.needsAppSettings, isFalse);
      expect(result.rationaleShown, isFalse);
      expect(result.status, VelaPermissionStatus.granted);
      expect(rationaleCalled, isFalse);
      expect(service.osPromptedPermissions, isEmpty);
      expect(service.requestedPermissions, const <VelaAppPermission>[VelaAppPermission.camera]);
    });

    test('rationale accept prompts OS and updates stored status to granted', () async {
      final service = InMemoryVelaPermissionService(
        initialStatuses: const <VelaAppPermission, VelaPermissionStatus>{
          VelaAppPermission.bluetoothConnect: VelaPermissionStatus.denied,
        },
        grantOnRequest: true,
      );

      var rationaleCalled = false;
      final result = await service.request(
        VelaAppPermission.bluetoothConnect,
        showRationale: () async {
          rationaleCalled = true;
          return true;
        },
      );

      expect(rationaleCalled, isTrue);
      expect(result.isGranted, isTrue);
      expect(result.rationaleShown, isTrue);
      expect(service.osPromptedPermissions, const <VelaAppPermission>[
        VelaAppPermission.bluetoothConnect,
      ]);
      expect(await service.check(VelaAppPermission.bluetoothConnect), VelaPermissionStatus.granted);
    });

    test('rationale cancel returns denied without triggering OS prompt', () async {
      final service = InMemoryVelaPermissionService(
        initialStatuses: const <VelaAppPermission, VelaPermissionStatus>{
          VelaAppPermission.bluetoothScan: VelaPermissionStatus.denied,
        },
        grantOnRequest: true,
      );

      final result = await service.request(
        VelaAppPermission.bluetoothScan,
        showRationale: () async => false,
      );

      expect(result.isGranted, isFalse);
      expect(result.needsAppSettings, isFalse);
      expect(result.status, VelaPermissionStatus.denied);
      expect(result.rationaleShown, isTrue);
      expect(service.osPromptedPermissions, isEmpty);
      expect(await service.check(VelaAppPermission.bluetoothScan), VelaPermissionStatus.denied);
    });

    test(
      'permanentlyDenied and restricted report needsAppSettings and openSettings tracks calls',
      () async {
        final service = InMemoryVelaPermissionService(
          initialStatuses: const <VelaAppPermission, VelaPermissionStatus>{
            VelaAppPermission.camera: VelaPermissionStatus.permanentlyDenied,
            VelaAppPermission.bluetoothConnect: VelaPermissionStatus.restricted,
          },
          requestOutcomes: const <VelaAppPermission, VelaPermissionStatus>{
            VelaAppPermission.bluetoothScan: VelaPermissionStatus.permanentlyDenied,
          },
        );

        var rationaleCalled = false;
        final permDenied = await service.request(
          VelaAppPermission.camera,
          showRationale: () async {
            rationaleCalled = true;
            return true;
          },
        );
        expect(permDenied.status, VelaPermissionStatus.permanentlyDenied);
        expect(permDenied.isGranted, isFalse);
        expect(permDenied.needsAppSettings, isTrue);
        expect(permDenied.rationaleShown, isFalse);
        expect(rationaleCalled, isFalse);

        final restricted = await service.request(VelaAppPermission.bluetoothConnect);
        expect(restricted.status, VelaPermissionStatus.restricted);
        expect(restricted.needsAppSettings, isTrue);

        final transitioned = await service.request(VelaAppPermission.bluetoothScan);
        expect(transitioned.status, VelaPermissionStatus.permanentlyDenied);
        expect(transitioned.needsAppSettings, isTrue);

        expect(await service.openSettings(), isTrue);
        expect(service.openSettingsCallCount, 1);

        service.resetHistory();
        expect(service.checkedPermissions, isEmpty);
        expect(service.requestedPermissions, isEmpty);
        expect(service.osPromptedPermissions, isEmpty);
        expect(service.openSettingsCallCount, 0);
      },
    );

    test('PlatformVelaPermissionService falls back gracefully on headless test host', () async {
      const platformService = PlatformVelaPermissionService();

      for (final permission in VelaAppPermission.values) {
        final status = await platformService.check(permission);
        expect(status, VelaPermissionStatus.unsupported);

        var rationaleCalled = false;
        final result = await platformService.request(
          permission,
          showRationale: () async {
            rationaleCalled = true;
            return true;
          },
        );
        expect(result.status, VelaPermissionStatus.unsupported);
        expect(result.isGranted, isFalse);
        expect(result.needsAppSettings, isFalse);
        expect(rationaleCalled, isFalse);
      }

      expect(await platformService.openSettings(), isFalse);
    });

    test('velaPermissionServiceProvider exposes platform default and supports overrides', () async {
      final defaultContainer = ProviderContainer();
      addTearDown(defaultContainer.dispose);
      expect(
        defaultContainer.read(velaPermissionServiceProvider),
        isA<PlatformVelaPermissionService>(),
      );

      final fake = InMemoryVelaPermissionService(
        initialStatuses: const <VelaAppPermission, VelaPermissionStatus>{
          VelaAppPermission.camera: VelaPermissionStatus.granted,
        },
      );
      final testContainer = ProviderContainer(
        overrides: [velaPermissionServiceProvider.overrideWithValue(fake)],
      );
      addTearDown(testContainer.dispose);

      final status = await testContainer
          .read(velaPermissionServiceProvider)
          .check(VelaAppPermission.camera);
      expect(status, VelaPermissionStatus.granted);
    });
  });

  group('VelaDioFactory & VelaRequestIdInterceptor', () {
    test(
      'attaches x-request-id, x-client-platform, default headers, and extra interceptors',
      () async {
        final logger = AppLogger(isReleaseMode: true);
        addTearDown(logger.dispose);

        var extraInterceptorHit = false;
        final dio = VelaDioFactory.create(
          const VelaDioConfig(
            baseUrl: 'https://api.duwunstar.test',
            connectTimeout: Duration(seconds: 10),
            sendTimeout: Duration(seconds: 12),
            receiveTimeout: Duration(seconds: 18),
            defaultHeaders: <String, Object?>{'X-App-Client': 'vela-pos'},
          ),
          logger: logger,
          isReleaseMode: false,
          extraInterceptors: <Interceptor>[
            InterceptorsWrapper(
              onRequest: (options, handler) {
                extraInterceptorHit = true;
                handler.next(options);
              },
            ),
          ],
        );

        final adapter = _StubHttpClientAdapter((options) async {
          return ResponseBody.fromString(
            jsonEncode(<String, Object?>{'ok': true}),
            200,
            headers: <String, List<String>>{
              Headers.contentTypeHeader: <String>[Headers.jsonContentType],
            },
          );
        });
        dio.httpClientAdapter = adapter;

        expect(dio.options.baseUrl, 'https://api.duwunstar.test');
        expect(dio.options.connectTimeout, const Duration(seconds: 10));
        expect(dio.options.sendTimeout, const Duration(seconds: 12));
        expect(dio.options.receiveTimeout, const Duration(seconds: 18));
        expect(dio.options.headers['Accept'], 'application/json');
        expect(dio.options.headers['x-client-platform'], 'mobile');
        expect(dio.options.headers['X-App-Client'], 'vela-pos');

        final response = await dio.get<Map<String, dynamic>>('/api/v1/health');
        expect(response.statusCode, 200);
        expect(extraInterceptorHit, isTrue);

        final sentHeaders = adapter.lastOptions!.headers;
        final requestId = sentHeaders['x-request-id'] as String?;
        expect(requestId, isNotNull);
        expect(
          RegExp(
            r'^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$',
            caseSensitive: false,
          ).hasMatch(requestId!),
          isTrue,
        );
        expect(sentHeaders['x-client-platform'], 'mobile');
        expect(logger.latestRequestId, requestId);
        expect(logger.entries.length, 2);
        expect(logger.entries.last.statusCode, 200);
        expect(logger.entries.last.durationMs, isNotNull);
      },
    );

    test(
      'never logs Authorization, Cookie, x-approval-token, or request/response bodies',
      () async {
        final logger = AppLogger(isReleaseMode: true);
        addTearDown(logger.dispose);

        final dio = VelaDioFactory.create(
          const VelaDioConfig(baseUrl: 'https://api.duwunstar.test'),
          logger: logger,
          isReleaseMode: false,
        );

        dio.httpClientAdapter = _StubHttpClientAdapter((options) async {
          if (options.path.contains('fail')) {
            return ResponseBody.fromString(
              jsonEncode(<String, Object?>{
                'statusCode': 403,
                'code': 'APPROVAL_DENIED',
                'message': 'Manager approval rejected with secret-body-leak-777',
                'requestId': 'srv-req-403',
              }),
              403,
              headers: <String, List<String>>{
                Headers.contentTypeHeader: <String>[Headers.jsonContentType],
                'set-cookie': <String>['refresh=super-secret-set-cookie'],
              },
            );
          }
          return ResponseBody.fromString(
            jsonEncode(<String, Object?>{'accessToken': 'eyJhbGciOiJIUzI1NiJ9.payload.sig'}),
            200,
            headers: <String, List<String>>{
              Headers.contentTypeHeader: <String>[Headers.jsonContentType],
            },
          );
        });

        await dio.post<Map<String, dynamic>>(
          '/api/v1/auth/staff/login?token=query-secret-abc&page=1',
          data: const <String, Object?>{
            'email': 'cashier@duwunstar.test',
            'password': 'SuperSecretPassword!99',
            'pin': '482910',
          },
          options: Options(
            headers: const <String, Object?>{
              'Authorization': 'Bearer jwt-access-secret-xyz',
              'Cookie': 'sid=cookie-secret-999',
              'x-approval-token': 'mgr-approval-token-555',
            },
          ),
        );

        await expectLater(
          () => dio.post<Map<String, dynamic>>(
            '/api/v1/pos/discounts/fail',
            data: const <String, Object?>{'passcode': '998877'},
            options: Options(
              headers: const <String, Object?>{
                'Authorization': 'Bearer jwt-access-secret-xyz',
                'Cookie': 'sid=cookie-secret-999',
                'x-approval-token': 'mgr-approval-token-555',
              },
            ),
          ),
          throwsA(isA<DioException>()),
        );

        final exported = logger.exportPlainText();
        for (final forbidden in const <String>[
          'jwt-access-secret-xyz',
          'cookie-secret-999',
          'mgr-approval-token-555',
          'query-secret-abc',
          'SuperSecretPassword!99',
          '482910',
          '998877',
          'super-secret-set-cookie',
          'secret-body-leak-777',
          'eyJhbGciOiJIUzI1NiJ9',
        ]) {
          expect(exported, isNot(contains(forbidden)), reason: 'Log must never leak $forbidden');
        }

        // Safe diagnostics must still be captured
        expect(exported, contains('APPROVAL_DENIED'));
        expect(exported, contains('srv-req-403'));
        expect(exported, contains('page=1'));
      },
    );

    test('release mode records latestRequestId without verbose debug logs or error URLs', () async {
      final logger = AppLogger(isReleaseMode: true);
      addTearDown(logger.dispose);

      final dio = VelaDioFactory.create(
        const VelaDioConfig(baseUrl: 'https://api.duwunstar.test'),
        logger: logger,
        isReleaseMode: true,
      );

      dio.httpClientAdapter = _StubHttpClientAdapter((options) async {
        return ResponseBody.fromString(
          jsonEncode(<String, Object?>{'statusCode': 500, 'code': 'INTERNAL_SERVER_ERROR'}),
          500,
          headers: <String, List<String>>{
            Headers.contentTypeHeader: <String>[Headers.jsonContentType],
            'x-request-id': <String>['rel-req-500'],
          },
        );
      });

      await expectLater(
        () => dio.get<Map<String, dynamic>>('/api/v1/orders'),
        throwsA(isA<DioException>()),
      );

      expect(logger.entries, hasLength(1));
      expect(logger.entries.single.level, AppLogLevel.error);
      expect(logger.entries.single.url, isNull);
      expect(logger.latestRequestId, 'rel-req-500');
    });
  });

  group('VelaApiErrorParser', () {
    test('parses full NestJS ApiErrorEnvelope including field details and Retry-After', () {
      final requestOptions = RequestOptions(
        path: '/api/v1/pos/sales',
        headers: <String, Object?>{'x-request-id': 'client-req-1'},
      );
      final response = Response<Map<String, Object?>>(
        requestOptions: requestOptions,
        statusCode: 422,
        headers: Headers.fromMap(<String, List<String>>{
          'x-request-id': <String>['header-req-2'],
          'retry-after': <String>['30'],
        }),
        data: <String, Object?>{
          'statusCode': 422,
          'code': 'INSUFFICIENT_STOCK',
          'message': 'Available stock is less than requested.',
          'requestId': 'body-req-3',
          'details': <Map<String, Object?>>[
            <String, Object?>{
              'field': 'lines[0].quantity',
              'message': 'Only 5.00 units remain in stock.',
              'code': 'MAX_STOCK_EXCEEDED',
            },
            <String, Object?>{'field': 'customerId', 'message': 'Customer is inactive.'},
          ],
        },
      );
      final dioError = DioException(
        requestOptions: requestOptions,
        response: response,
        type: DioExceptionType.badResponse,
      );

      final parsed = VelaApiErrorParser.parseDioException(dioError);
      expect(parsed.statusCode, 422);
      expect(parsed.code, 'INSUFFICIENT_STOCK');
      expect(parsed.message, 'Available stock is less than requested.');
      expect(parsed.requestId, 'body-req-3');
      expect(parsed.isNetworkOffline, isFalse);
      expect(parsed.retryAfterSeconds, 30);
      expect(parsed.details, hasLength(2));
      expect(parsed.detailForField('lines[0].quantity'), 'Only 5.00 units remain in stock.');
      expect(parsed.detailForField('customerId'), 'Customer is inactive.');
      expect(parsed.detailForField('unknownField'), isNull);
      expect(
        VelaApiErrorParser.detailForField(parsed.details, 'customerId'),
        'Customer is inactive.',
      );
    });

    test('handles list messages and falls back to response/request x-request-id headers', () {
      final reqOptions = RequestOptions(
        path: '/api/v1/customers',
        headers: <String, Object?>{'x-request-id': 'client-fallback-id'},
      );
      final err = DioException(
        requestOptions: reqOptions,
        response: Response<Map<String, Object?>>(
          requestOptions: reqOptions,
          statusCode: 400,
          data: <String, Object?>{
            'code': 'VALIDATION_ERROR',
            'message': <String>['phone must be valid', 'name should not be empty'],
          },
        ),
        type: DioExceptionType.badResponse,
      );

      final parsed = VelaApiErrorParser.parseDioException(err);
      expect(parsed.statusCode, 400);
      expect(parsed.code, 'VALIDATION_ERROR');
      expect(parsed.message, 'phone must be valid; name should not be empty');
      expect(parsed.requestId, 'client-fallback-id');
    });

    test('detects offline and timeout transport errors accurately', () {
      final opts = RequestOptions(path: '/api/v1/health');

      for (final offlineType in const <DioExceptionType>[
        DioExceptionType.connectionError,
        DioExceptionType.connectionTimeout,
        DioExceptionType.sendTimeout,
        DioExceptionType.receiveTimeout,
        DioExceptionType.transformTimeout,
      ]) {
        final err = DioException(requestOptions: opts, type: offlineType);
        expect(VelaApiErrorParser.isNetworkOffline(err), isTrue);
        final parsed = VelaApiErrorParser.parseDioException(err);
        expect(parsed.isNetworkOffline, isTrue);
        expect(parsed.message, VelaApiErrorParser.defaultOfflineMessage);
      }

      final socketErr = DioException(
        requestOptions: opts,
        type: DioExceptionType.unknown,
        error: const SocketException('Network is unreachable'),
      );
      expect(VelaApiErrorParser.isNetworkOffline(socketErr), isTrue);

      final cancelled = DioException(requestOptions: opts, type: DioExceptionType.cancel);
      expect(VelaApiErrorParser.isNetworkOffline(cancelled), isFalse);

      final serverErr = DioException(
        requestOptions: opts,
        type: DioExceptionType.badResponse,
        response: Response<Object?>(requestOptions: opts, statusCode: 500),
      );
      expect(VelaApiErrorParser.isNetworkOffline(serverErr), isFalse);

      expect(VelaApiErrorParser.parseRetryAfterSeconds('12'), 12);
      expect(VelaApiErrorParser.parseRetryAfterSeconds('2.3'), 3);
      expect(VelaApiErrorParser.parseRetryAfterSeconds('0'), isNull);
      expect(VelaApiErrorParser.parseRetryAfterSeconds('invalid'), isNull);
    });
  });

  group('DateFormatter', () {
    test('preserves backwards-compatible formatDate and formatDateTime behavior', () {
      expect(DateFormatter.formatDate(null), '-');
      expect(DateFormatter.formatDate('   '), '-');
      expect(DateFormatter.formatDate('not-a-date'), 'not-a-date');
      expect(DateFormatter.formatDate('2026-12-29T10:30:00'), '2026-12-29');

      expect(DateFormatter.formatDateTime(null), '-');
      expect(DateFormatter.formatDateTime(''), '-');
      expect(DateFormatter.formatDateTime('bad-iso'), 'bad-iso');
      expect(DateFormatter.formatDateTime('2026-12-29T14:05:00'), '2026-12-29 14:05');
    });

    test('parseIsoSafe handles valid, blank, null, and malformed strings', () {
      expect(DateFormatter.parseIsoSafe(null), isNull);
      expect(DateFormatter.parseIsoSafe('   '), isNull);
      expect(DateFormatter.parseIsoSafe('invalid-iso'), isNull);
      final parsed = DateFormatter.parseIsoSafe('  2026-12-29T15:30:00Z  ');
      expect(parsed, isNotNull);
      expect(parsed!.isUtc, isTrue);
      expect(parsed.year, 2026);
      expect(parsed.month, 12);
      expect(parsed.day, 29);
    });

    test('formatBusinessDate formats local and UTC calendar dates as YYYY-MM-DD', () {
      expect(DateFormatter.formatBusinessDate(DateTime(2026, 12, 29)), '2026-12-29');
      expect(DateFormatter.formatBusinessDate(DateTime(2026, 1, 5)), '2026-01-05');
      expect(DateFormatter.formatBusinessDate(DateTime.utc(2026, 7, 4)), '2026-07-04');
    });

    test('formatTimeOnly formats 12-hour clock with AM/PM and safe fallbacks', () {
      expect(DateFormatter.formatTimeOnly(null), '-');
      expect(DateFormatter.formatTimeOnly(' '), '-');
      expect(DateFormatter.formatTimeOnly('bad-time'), 'bad-time');
      expect(DateFormatter.formatTimeOnly('2026-12-29T21:42:00'), '09:42 PM');
      expect(DateFormatter.formatTimeOnly('2026-12-29T08:05:00'), '08:05 AM');
      expect(DateFormatter.formatTimeOnly('2026-12-29T00:15:00'), '12:15 AM');
      expect(DateFormatter.formatTimeOnly('2026-12-29T12:00:00'), '12:00 PM');
    });

    test('formatRelativeTime supports English and Myanmar output across all thresholds', () {
      final now = DateTime(2026, 12, 29, 15, 0, 0);

      // Null / blank / invalid
      expect(DateFormatter.formatRelativeTime(null, now: now), '-');
      expect(DateFormatter.formatRelativeTime('   ', now: now), '-');
      expect(DateFormatter.formatRelativeTime('not-iso', now: now), 'not-iso');

      // Just now (< 60s)
      final thirtySecondsAgo = now.subtract(const Duration(seconds: 30)).toIso8601String();
      expect(DateFormatter.formatRelativeTime(thirtySecondsAgo, now: now), 'Just now');
      expect(
        DateFormatter.formatRelativeTime(thirtySecondsAgo, now: now, isMyanmar: true),
        'ယခုလေးတင်',
      );

      // Slight future clock skew (-10s)
      final slightFuture = now.add(const Duration(seconds: 10)).toIso8601String();
      expect(DateFormatter.formatRelativeTime(slightFuture, now: now), 'Just now');
      expect(
        DateFormatter.formatRelativeTime(slightFuture, now: now, isMyanmar: true),
        'ယခုလေးတင်',
      );

      // Minutes ago
      final fiveMinutesAgo = now.subtract(const Duration(minutes: 5)).toIso8601String();
      expect(DateFormatter.formatRelativeTime(fiveMinutesAgo, now: now), '5m ago');
      expect(
        DateFormatter.formatRelativeTime(fiveMinutesAgo, now: now, isMyanmar: true),
        '၅ မိနစ်အကြာ',
      );

      // Hours ago (single and multi-digit)
      final twoHoursAgo = now.subtract(const Duration(hours: 2)).toIso8601String();
      expect(DateFormatter.formatRelativeTime(twoHoursAgo, now: now), '2h ago');
      expect(
        DateFormatter.formatRelativeTime(twoHoursAgo, now: now, isMyanmar: true),
        '၂ နာရီအကြာ',
      );

      final twelveHoursAgo = now.subtract(const Duration(hours: 12)).toIso8601String();
      expect(DateFormatter.formatRelativeTime(twelveHoursAgo, now: now), '12h ago');
      expect(
        DateFormatter.formatRelativeTime(twelveHoursAgo, now: now, isMyanmar: true),
        '၁၂ နာရီအကြာ',
      );

      // Yesterday (>= 24h and previous calendar day)
      final yesterday = now.subtract(const Duration(hours: 25)).toIso8601String();
      expect(DateFormatter.formatRelativeTime(yesterday, now: now), 'Yesterday');
      expect(DateFormatter.formatRelativeTime(yesterday, now: now, isMyanmar: true), 'မနေ့က');

      // Older dates fall back to yyyy-MM-dd
      final fiveDaysAgo = now.subtract(const Duration(days: 5)).toIso8601String();
      expect(DateFormatter.formatRelativeTime(fiveDaysAgo, now: now), '2026-12-24');
      expect(
        DateFormatter.formatRelativeTime(fiveDaysAgo, now: now, isMyanmar: true),
        '2026-12-24',
      );
    });

    test('formatDateRange handles same-year, same-day, cross-year, and reversed dates', () {
      expect(
        DateFormatter.formatDateRange(DateTime(2026, 12, 1), DateTime(2026, 12, 29)),
        'Dec 1 – Dec 29, 2026',
      );
      expect(
        DateFormatter.formatDateRange(DateTime(2026, 11, 15), DateTime(2026, 12, 29)),
        'Nov 15 – Dec 29, 2026',
      );
      expect(
        DateFormatter.formatDateRange(DateTime(2026, 12, 29), DateTime(2026, 12, 29)),
        'Dec 29, 2026',
      );
      expect(
        DateFormatter.formatDateRange(DateTime(2026, 12, 28), DateTime(2027, 1, 5)),
        'Dec 28, 2026 – Jan 5, 2027',
      );
      // Reversed start/end auto-normalizes
      expect(
        DateFormatter.formatDateRange(DateTime(2026, 12, 29), DateTime(2026, 12, 1)),
        'Dec 1 – Dec 29, 2026',
      );
    });
  });

  group('VelaPaginatedState & VelaActionResult', () {
    test('VelaPaginatedState manages loading, pagination, error clearing, and immutability', () {
      const initial = VelaPaginatedState<String>();
      expect(initial.isEmpty, isTrue);
      expect(initial.hasError, isFalse);
      expect(initial.isBusy, isFalse);
      expect(initial.canLoadMore, isFalse);
      expect(initial.page, 1);
      expect(initial.totalItems, 0);

      final loaded = initial.copyWith(
        items: <String>['INV-001', 'INV-002'],
        page: 1,
        totalItems: 5,
        hasMore: true,
        isLoadingInitial: false,
      );
      expect(loaded.isEmpty, isFalse);
      expect(loaded.canLoadMore, isTrue);
      expect(() => loaded.items.add('INV-003'), throwsUnsupportedError);

      final loadingMore = loaded.copyWith(isLoadingMore: true);
      expect(loadingMore.isBusy, isTrue);
      expect(loadingMore.canLoadMore, isFalse);

      final withError = loaded.copyWith(errorMessage: 'Network timeout', errorRequestId: 'req-778');
      expect(withError.hasError, isTrue);
      expect(withError.errorMessage, 'Network timeout');
      expect(withError.errorRequestId, 'req-778');

      final cleared = withError.copyWith(clearError: true);
      expect(cleared.hasError, isFalse);
      expect(cleared.errorMessage, isNull);
      expect(cleared.errorRequestId, isNull);
      expect(cleared, equals(loaded));
      expect(cleared.hashCode, equals(loaded.hashCode));
    });

    test('VelaActionResult encapsulates success and failure outcomes cleanly', () {
      const okVoid = VelaActionResult<void>.success();
      expect(okVoid.ok, isTrue);
      expect(okVoid.isSuccess, isTrue);
      expect(okVoid.isFailure, isFalse);
      expect(okVoid.errorMessage, isNull);

      const okData = VelaActionResult<int>.success(42);
      expect(okData.ok, isTrue);
      expect(okData.data, 42);
      expect(
        okData.when(success: (data) => 'value=$data', failure: (msg, code, reqId) => 'error=$msg'),
        'value=42',
      );

      const failed = VelaActionResult<int>.failure(
        'Insufficient stock',
        errorCode: 'INSUFFICIENT_STOCK',
        requestId: 'req-991',
      );
      expect(failed.ok, isFalse);
      expect(failed.isSuccess, isFalse);
      expect(failed.isFailure, isTrue);
      expect(failed.data, isNull);
      expect(failed.errorMessage, 'Insufficient stock');
      expect(failed.errorCode, 'INSUFFICIENT_STOCK');
      expect(failed.requestId, 'req-991');
      expect(
        failed.when(success: (data) => 'ok', failure: (msg, code, reqId) => '$code:$msg:$reqId'),
        'INSUFFICIENT_STOCK:Insufficient stock:req-991',
      );

      expect(
        failed,
        equals(
          const VelaActionResult<int>.failure(
            'Insufficient stock',
            errorCode: 'INSUFFICIENT_STOCK',
            requestId: 'req-991',
          ),
        ),
      );
      expect(
        failed.hashCode,
        equals(
          const VelaActionResult<int>.failure(
            'Insufficient stock',
            errorCode: 'INSUFFICIENT_STOCK',
            requestId: 'req-991',
          ).hashCode,
        ),
      );
    });

    test('PlatformVelaPermissionService maps Bluetooth correctly on iOS vs Android', () {
      expect(
        PlatformVelaPermissionService.resolvePlatformPermission(
          VelaAppPermission.bluetoothConnect,
          platform: TargetPlatform.iOS,
        ),
        ph.Permission.bluetooth,
      );
      expect(
        PlatformVelaPermissionService.resolvePlatformPermission(
          VelaAppPermission.bluetoothScan,
          platform: TargetPlatform.iOS,
        ),
        ph.Permission.bluetooth,
      );
      expect(
        PlatformVelaPermissionService.resolvePlatformPermission(
          VelaAppPermission.bluetoothConnect,
          platform: TargetPlatform.android,
        ),
        ph.Permission.bluetoothConnect,
      );
      expect(
        PlatformVelaPermissionService.resolvePlatformPermission(
          VelaAppPermission.bluetoothScan,
          platform: TargetPlatform.android,
        ),
        ph.Permission.bluetoothScan,
      );
    });

    test('VelaApiErrorParser sanitizes multiline stack traces and bearer tokens in envelopes', () {
      final parsed = VelaApiErrorParser.parseEnvelope(<String, Object?>{
        'statusCode': 500,
        'code': 'UPSTREAM_ERROR',
        'message':
            'Upstream failed for Bearer eyJhbGciOiJIUzI1NiJ9.a.b\nat Server.handle (line 42)',
      });
      expect(parsed.message.contains('eyJhbGciOiJIUzI1NiJ9'), isFalse);
      expect(parsed.message.contains('\n'), isFalse);
      expect(parsed.message.contains('Server.handle'), isFalse);
    });
  });
}
