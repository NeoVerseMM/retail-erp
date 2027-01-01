import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:sqflite_common_ffi/sqflite_ffi.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart';

class _StubAdapter implements HttpClientAdapter {
  _StubAdapter(this._handler);

  final Future<ResponseBody> Function(RequestOptions options) _handler;

  @override
  void close({bool force = false}) {}

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<List<int>>? requestStream,
    Future<void>? cancelFuture,
  ) => _handler(options);
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  sqfliteFfiInit();

  group('VelaApiLogFormatter & SqliteVelaApiLogStore', () {
    test('maps endpoints to friendly titles and strictly redacts credentials/tokens/phones', () {
      expect(VelaApiLogFormatter.friendlyTitle('POST', '/api/v1/sales/checkout'), 'Checkout Sale');
      expect(
        VelaApiLogFormatter.friendlyTitle('GET', '/api/v1/portal/invoices?status=UNPAID'),
        'Load Customer Invoices',
      );
      expect(
        VelaApiLogFormatter.friendlyTitle('POST', '/api/v1/auth/staff/login', isMyanmar: true),
        'ဝန်ထမ်း အကောင့်ဝင်ခြင်း',
      );

      final redacted = VelaApiLogFormatter.sanitizePayload(<String, Object?>{
        'email': 'cashier@duwunstar.com',
        'password': 'SuperSecretPassword!',
        'pin': '654321',
        'accessToken': 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.signature123',
        'phone': '09791234567',
        'total': '25000.00',
      });

      expect(redacted, isNotNull);
      expect(redacted, contains('cashier@duwunstar.com'));
      expect(redacted, contains('25000.00'));
      expect(redacted, isNot(contains('SuperSecretPassword!')));
      expect(redacted, isNot(contains('654321')));
      expect(redacted, isNot(contains('signature123')));
      expect(redacted, isNot(contains('09791234567')));
      expect(redacted, contains('[REDACTED]'));
    });

    test('persists, filters, searches, prunes to maxRecords, and clears in real SQLite', () async {
      final store = SqliteVelaApiLogStore(
        maxRecords: 3,
        databaseFactoryOverride: databaseFactoryFfi,
        databasePathOverride: inMemoryDatabasePath,
      );
      addTearDown(store.close);

      for (var i = 0; i < 4; i++) {
        await store.insert(
          VelaApiLogRecord(
            timestampMs: 1700000000000 + (i * 1000),
            appName: 'vela_pos',
            method: i.isEven ? 'GET' : 'POST',
            endpointPath: i == 2 ? '/api/v1/sales/checkout' : '/api/v1/invoices',
            friendlyTitle: i == 2 ? 'Checkout Sale' : 'Load Invoices',
            statusCode: i == 3 ? 500 : 200,
            durationMs: i == 2 ? 1450 : 120,
            isError: i == 3,
            requestId: 'req-$i',
            errorMessage: i == 3 ? 'Internal server error' : null,
          ),
        );
      }

      // Rolling cap pruned the oldest record (i == 0), leaving 3 newest records.
      final all = await store.query();
      expect(all, hasLength(3));
      expect(all.first.requestId, 'req-3');

      final errors = await store.query(filter: VelaApiLogFilter.errors);
      expect(errors, hasLength(1));
      expect(errors.single.statusCode, 500);

      final slow = await store.query(filter: VelaApiLogFilter.slow);
      expect(slow, hasLength(1));
      expect(slow.single.friendlyTitle, 'Checkout Sale');

      final searched = await store.query(search: 'checkout');
      expect(searched, hasLength(1));
      expect(searched.single.endpointPath, '/api/v1/sales/checkout');

      final stats = await store.getStats();
      expect(stats.total, 3);
      expect(stats.successCount, 2);
      expect(stats.errorCount, 1);

      final report = await store.exportReadableReport(activeServerUrl: 'http://10.0.2.2:4000');
      expect(report, contains('Checkout Sale'));
      expect(report, contains('HTTP 500'));

      await store.clear();
      expect(await store.query(), isEmpty);
    });

    test(
      'VelaDioFactory persists sanitized success and error calls into VelaApiLogStore',
      () async {
        final store = InMemoryVelaApiLogStore();
        final dio = VelaDioFactory.create(
          const VelaDioConfig(baseUrl: 'https://api.example.com'),
          apiLogStore: store,
          appName: 'vela_pos',
          isReleaseMode: true,
        );
        dio.httpClientAdapter = _StubAdapter((RequestOptions options) async {
          if (options.path.contains('fail')) {
            return ResponseBody.fromString(
              '{"statusCode":401,"code":"INVALID_CREDENTIALS","message":"Invalid passcode","requestId":"req-err-1"}',
              401,
              headers: <String, List<String>>{
                Headers.contentTypeHeader: <String>[Headers.jsonContentType],
              },
            );
          }
          return ResponseBody.fromString(
            '{"ok":true,"accessToken":"eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.secret"}',
            200,
            headers: <String, List<String>>{
              Headers.contentTypeHeader: <String>[Headers.jsonContentType],
              'x-request-id': <String>['req-ok-1'],
            },
          );
        });

        await dio.post<dynamic>(
          '/api/v1/auth/staff/login',
          data: <String, Object?>{'email': 'a@b.com', 'password': 'MySecretPassword!'},
        );
        await expectLater(
          () =>
              dio.post<dynamic>('/api/v1/auth/fail', data: <String, Object?>{'passcode': '123456'}),
          throwsA(isA<DioException>()),
        );

        // Wait a microtask for unawaited inserts.
        await Future<void>.delayed(Duration.zero);

        final logs = await store.query();
        expect(logs, hasLength(2));
        expect(logs.first.isError, isTrue);
        expect(logs.first.statusCode, 401);
        expect(logs.first.requestId, 'req-err-1');
        expect(logs.first.requestPreview, isNot(contains('123456')));

        expect(logs.last.isError, isFalse);
        expect(logs.last.friendlyTitle, 'Staff Sign In');
        expect(logs.last.requestPreview, isNot(contains('MySecretPassword!')));
        expect(logs.last.responsePreview, isNot(contains('.secret')));
      },
    );

    testWidgets('VelaApiLogsScreen renders friendly logs, filters errors, and opens detail sheet', (
      WidgetTester tester,
    ) async {
      final store = InMemoryVelaApiLogStore();
      await store.insert(
        VelaApiLogRecord(
          timestampMs: DateTime(2027, 1, 1, 14, 30).millisecondsSinceEpoch,
          appName: 'vela_pos',
          method: 'POST',
          endpointPath: '/api/v1/sales/checkout',
          friendlyTitle: 'Checkout Sale',
          statusCode: 200,
          durationMs: 145,
          isError: false,
          requestId: 'req-sale-1',
          requestPreview: '{"total": "15000"}',
        ),
      );
      await store.insert(
        VelaApiLogRecord(
          timestampMs: DateTime(2027, 1, 1, 14, 31).millisecondsSinceEpoch,
          appName: 'vela_pos',
          method: 'GET',
          endpointPath: '/api/v1/invoices',
          friendlyTitle: 'Load Invoices',
          statusCode: 503,
          durationMs: 1500,
          isError: true,
          requestId: 'req-inv-err',
          errorMessage: 'Service temporarily unavailable',
        ),
      );

      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.light(),
          home: VelaApiLogsScreen(store: store, activeServerUrl: 'http://10.0.2.2:4000'),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.byType(BackdropFilter), findsNothing);
      expect(find.text('Checkout Sale'), findsOneWidget);
      expect(find.text('Load Invoices'), findsOneWidget);
      expect(find.text('200 OK'), findsOneWidget);
      expect(find.text('503'), findsOneWidget);

      // Filter to Errors only.
      await tester.tap(find.text('Errors').last);
      await tester.pumpAndSettle();
      expect(find.text('Load Invoices'), findsOneWidget);
      expect(find.text('Checkout Sale'), findsNothing);

      // Tap log entry -> opens user-friendly detail sheet with Request ID.
      await tester.tap(find.text('Load Invoices'));
      await tester.pumpAndSettle();
      expect(find.text('req-inv-err'), findsOneWidget);
      expect(find.text('Service temporarily unavailable'), findsWidgets);
    });
  });
}
