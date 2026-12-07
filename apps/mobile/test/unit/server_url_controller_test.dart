import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:retail_erp_mobile/core/config/server_url_controller.dart';
import 'package:retail_erp_mobile/core/di/core_providers.dart';
import 'package:retail_erp_mobile/core/logging/app_logger.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _HealthHttpAdapter implements HttpClientAdapter {
  _HealthHttpAdapter(this._handler);

  final Future<ResponseBody> Function(RequestOptions options) _handler;
  final List<RequestOptions> requests = <RequestOptions>[];

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) {
    requests.add(options);
    return _handler(options);
  }

  @override
  void close({bool force = false}) {}
}

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues(<String, Object>{});
  });

  group('normalizeDevServerUrl & release lock', () {
    test('normalizes valid http and https URLs and rejects invalid values', () {
      expect(
        normalizeDevServerUrl('  http://192.168.100.43:4000///  '),
        'http://192.168.100.43:4000',
      );
      expect(normalizeDevServerUrl('https://erp.example.com/'), 'https://erp.example.com');
      expect(normalizeDevServerUrl(''), isNull);
      expect(normalizeDevServerUrl('192.168.100.43:4000'), isNull);
      expect(normalizeDevServerUrl('ftp://192.168.100.43:4000'), isNull);
      expect(normalizeDevServerUrl('http://'), isNull);
      expect(normalizeDevServerUrl('http://user:pass@192.168.100.43:4000'), isNull);
    });

    test('resolveEffectiveServerUrl ignores runtime overrides in release mode', () {
      expect(
        resolveEffectiveServerUrl(
          defaultUrl: 'https://api.duwunstar.example.com',
          savedOverrideUrl: 'http://192.168.100.43:4000',
          isReleaseMode: true,
        ),
        'https://api.duwunstar.example.com',
      );
      expect(
        resolveEffectiveServerUrl(
          defaultUrl: 'http://10.0.2.2:4000',
          savedOverrideUrl: 'http://192.168.100.43:4000/',
          isReleaseMode: false,
        ),
        'http://192.168.100.43:4000',
      );
    });
  });

  group('ServerUrlController', () {
    test(
      'saves, propagates to appConfigProvider + apiClientProvider, and resets cleanly',
      () async {
        final logger = AppLogger();
        final container = ProviderContainer(
          overrides: [appLoggerProvider.overrideWithValue(logger)],
        );
        addTearDown(container.dispose);

        final initialConfig = container.read(appConfigProvider);
        expect(initialConfig.apiBaseUrl, isNot('http://192.168.100.43:4000'));

        final saved = await container
            .read(serverUrlControllerProvider.notifier)
            .saveUrl('http://192.168.100.43:4000/');
        expect(saved, isTrue);

        expect(container.read(appConfigProvider).apiBaseUrl, 'http://192.168.100.43:4000');
        expect(container.read(apiClientProvider).raw.options.baseUrl, 'http://192.168.100.43:4000');

        final prefs = await SharedPreferences.getInstance();
        expect(prefs.getString(devApiBaseUrlPrefsKey), 'http://192.168.100.43:4000');

        await container.read(serverUrlControllerProvider.notifier).resetUrl();
        expect(container.read(appConfigProvider).apiBaseUrl, initialConfig.apiBaseUrl);
        expect(prefs.getString(devApiBaseUrlPrefsKey), isNull);
      },
    );

    test('testConnection queries /api/v1/health and logs pass/fail cleanly', () async {
      final logger = AppLogger();
      var shouldFail = false;

      final container = ProviderContainer(
        overrides: [
          appLoggerProvider.overrideWithValue(logger),
          healthDioFactoryProvider.overrideWithValue((baseUrl) {
            final dio = Dio(
              BaseOptions(
                baseUrl: baseUrl,
                headers: const <String, Object?>{
                  'Accept': 'application/json',
                  'x-client-platform': 'mobile',
                },
              ),
            );
            dio.httpClientAdapter = _HealthHttpAdapter((options) async {
              expect(options.path, '/api/v1/health');
              expect(options.headers['x-client-platform'], 'mobile');
              if (shouldFail) {
                throw DioException(
                  requestOptions: options,
                  type: DioExceptionType.connectionError,
                  error: 'SocketException: Connection refused',
                );
              }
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
      );
      addTearDown(container.dispose);

      final passResult = await container
          .read(serverUrlControllerProvider.notifier)
          .testConnection('http://192.168.100.43:4000');
      expect(passResult.ok, isTrue);
      expect(passResult.statusCode, 200);
      expect(logger.entries.any((e) => e.tag == 'HEALTH' && e.level == AppLogLevel.info), isTrue);

      shouldFail = true;
      final failResult = await container
          .read(serverUrlControllerProvider.notifier)
          .testConnection('http://192.168.100.43:4000');
      expect(failResult.ok, isFalse);
      expect(failResult.detail, contains('http://192.168.100.43:4000'));
      final errorEntry = logger.entries.last;
      expect(errorEntry.level, AppLogLevel.error);
      expect(errorEntry.errorDetail, contains('SocketException'));
    });

    test('testConnection ignores candidateUrl when isReleaseMode is true', () async {
      final probedBaseUrls = <String>[];
      final container = ProviderContainer(
        overrides: [
          preloadedServerUrlProvider.overrideWithValue('https://api.duwunstar.com'),
          healthDioFactoryProvider.overrideWithValue((baseUrl) {
            probedBaseUrls.add(baseUrl);
            final dio = Dio(BaseOptions(baseUrl: baseUrl));
            dio.httpClientAdapter = _HealthHttpAdapter((_) async {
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
      );
      addTearDown(container.dispose);

      final activeUrl = container.read(serverUrlControllerProvider).activeUrl;
      final result = await container
          .read(serverUrlControllerProvider.notifier)
          .testConnection('http://192.168.1.250:4000', true);

      expect(result.ok, isTrue);
      expect(result.testedUrl, activeUrl);
      expect(probedBaseUrls, <String>[activeUrl]);
    });
  });
}
