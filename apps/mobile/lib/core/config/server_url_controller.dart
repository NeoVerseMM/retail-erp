import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart'
    show VelaDioConfig, VelaDioFactory, velaApiLogStoreProvider;

import '../errors/app_failure.dart';
import '../logging/app_logger.dart';
import 'app_config.dart';

typedef SharedPreferencesFactory = Future<SharedPreferences> Function();
typedef HealthDioFactory = Dio Function(String baseUrl);

const String devApiBaseUrlPrefsKey = 'dev_api_base_url';

/// Validates and normalizes a development server URL (`http://` or `https://` with non-empty host).
/// Returns `null` when invalid or containing embedded URL userInfo credentials.
String? normalizeDevServerUrl(String raw) {
  final trimmed = raw.trim().replaceAll(RegExp(r'/+$'), '');
  if (trimmed.isEmpty) {
    return null;
  }
  final uri = Uri.tryParse(trimmed);
  if (uri == null || !uri.hasScheme || !uri.hasAuthority) {
    return null;
  }
  final scheme = uri.scheme.toLowerCase();
  if (scheme != 'http' && scheme != 'https') {
    return null;
  }
  if (uri.host.trim().isEmpty || uri.userInfo.isNotEmpty) {
    return null;
  }
  if (uri.hasPort && (uri.port <= 0 || uri.port > 65535)) {
    return null;
  }
  final cleanPath = uri.path.replaceAll(RegExp(r'/+$'), '');
  return Uri(
    scheme: scheme,
    host: uri.host,
    port: uri.hasPort ? uri.port : null,
    path: cleanPath,
  ).toString();
}

/// Resolves active API base URL while strictly locking release builds to compile-time config.
String resolveEffectiveServerUrl({
  required String defaultUrl,
  String? savedOverrideUrl,
  bool isReleaseMode = kReleaseMode,
}) {
  if (isReleaseMode) {
    return defaultUrl;
  }
  final normalizedOverride = savedOverrideUrl == null
      ? null
      : normalizeDevServerUrl(savedOverrideUrl);
  return normalizedOverride ?? defaultUrl;
}

@immutable
class ServerConnectionTestResult {
  const ServerConnectionTestResult({
    required this.ok,
    required this.testedUrl,
    required this.latencyMs,
    required this.detail,
    this.statusCode,
  });

  final bool ok;
  final String testedUrl;
  final int latencyMs;
  final String detail;
  final int? statusCode;
}

@immutable
class ServerUrlState {
  const ServerUrlState({
    required this.activeUrl,
    required this.defaultUrl,
    this.isOverridden = false,
    this.isLoaded = false,
    this.isTesting = false,
    this.lastTestResult,
  });

  final String activeUrl;
  final String defaultUrl;
  final bool isOverridden;
  final bool isLoaded;
  final bool isTesting;
  final ServerConnectionTestResult? lastTestResult;

  ServerUrlState copyWith({
    String? activeUrl,
    String? defaultUrl,
    bool? isOverridden,
    bool? isLoaded,
    bool? isTesting,
    ServerConnectionTestResult? lastTestResult,
    bool clearTestResult = false,
  }) {
    return ServerUrlState(
      activeUrl: activeUrl ?? this.activeUrl,
      defaultUrl: defaultUrl ?? this.defaultUrl,
      isOverridden: isOverridden ?? this.isOverridden,
      isLoaded: isLoaded ?? this.isLoaded,
      isTesting: isTesting ?? this.isTesting,
      lastTestResult: clearTestResult ? null : (lastTestResult ?? this.lastTestResult),
    );
  }
}

final preloadedServerUrlProvider = Provider<String?>((ref) => null);

final serverPrefsFactoryProvider = Provider<SharedPreferencesFactory>(
  (ref) => SharedPreferences.getInstance,
);

final healthDioFactoryProvider = Provider<HealthDioFactory>((ref) {
  final apiLogStore = ref.watch(velaApiLogStoreProvider);
  return (String baseUrl) => VelaDioFactory.create(
    VelaDioConfig(
      baseUrl: baseUrl,
      connectTimeout: const Duration(seconds: 5),
      sendTimeout: const Duration(seconds: 5),
      receiveTimeout: const Duration(seconds: 5),
      clientPlatform: 'mobile',
    ),
    apiLogStore: apiLogStore,
    appName: 'vela',
  );
});

class ServerUrlController extends Notifier<ServerUrlState> {
  @override
  ServerUrlState build() {
    final defaultUrl = AppConfig.fromEnvironment().apiBaseUrl;
    if (kReleaseMode) {
      return ServerUrlState(
        activeUrl: defaultUrl,
        defaultUrl: defaultUrl,
        isOverridden: false,
        isLoaded: true,
      );
    }

    final preloaded = ref.watch(preloadedServerUrlProvider);
    final resolved = resolveEffectiveServerUrl(
      defaultUrl: defaultUrl,
      savedOverrideUrl: preloaded,
      isReleaseMode: false,
    );

    if (preloaded == null) {
      Future<void>.microtask(_loadSavedUrl);
    }

    return ServerUrlState(
      activeUrl: resolved,
      defaultUrl: defaultUrl,
      isOverridden: resolved != defaultUrl,
      isLoaded: preloaded != null,
    );
  }

  Future<void> _loadSavedUrl() async {
    if (kReleaseMode) {
      return;
    }
    final prefsFactory = ref.read(serverPrefsFactoryProvider);
    final logger = ref.read(appLoggerProvider);
    try {
      final prefs = await prefsFactory();
      if (!ref.mounted) {
        return;
      }
      final saved = prefs.getString(devApiBaseUrlPrefsKey);
      final resolved = resolveEffectiveServerUrl(
        defaultUrl: state.defaultUrl,
        savedOverrideUrl: saved,
        isReleaseMode: false,
      );
      if (resolved != state.activeUrl || !state.isLoaded) {
        state = state.copyWith(
          activeUrl: resolved,
          isOverridden: resolved != state.defaultUrl,
          isLoaded: true,
        );
      }
      if (resolved != state.defaultUrl) {
        logger.info(tag: 'CONFIG', message: 'Loaded saved dev API base URL', url: resolved);
      }
    } catch (err) {
      logger.warn(
        tag: 'CONFIG',
        message: 'Failed to read saved dev API base URL',
        errorType: err.runtimeType.toString(),
        errorDetail: err.toString(),
      );
      if (ref.mounted && !state.isLoaded) {
        state = state.copyWith(isLoaded: true);
      }
    }
  }

  Future<bool> saveUrl(String rawUrl) async {
    final logger = ref.read(appLoggerProvider);
    if (kReleaseMode) {
      logger.warn(tag: 'CONFIG', message: 'Ignored runtime server URL override in release build.');
      return false;
    }

    final normalized = normalizeDevServerUrl(rawUrl);
    if (normalized == null) {
      return false;
    }

    final prefsFactory = ref.read(serverPrefsFactoryProvider);
    final prefs = await prefsFactory();
    if (normalized == state.defaultUrl) {
      await prefs.remove(devApiBaseUrlPrefsKey);
    } else {
      await prefs.setString(devApiBaseUrlPrefsKey, normalized);
    }
    if (!ref.mounted) {
      return false;
    }

    state = state.copyWith(
      activeUrl: normalized,
      isOverridden: normalized != state.defaultUrl,
      isLoaded: true,
      clearTestResult: true,
    );
    logger.info(tag: 'CONFIG', message: 'Saved dev API base URL', url: normalized);
    return true;
  }

  Future<void> resetUrl() async {
    if (kReleaseMode) {
      return;
    }
    final logger = ref.read(appLoggerProvider);
    final prefsFactory = ref.read(serverPrefsFactoryProvider);
    final prefs = await prefsFactory();
    await prefs.remove(devApiBaseUrlPrefsKey);
    if (!ref.mounted) {
      return;
    }
    state = state.copyWith(
      activeUrl: state.defaultUrl,
      isOverridden: false,
      isLoaded: true,
      clearTestResult: true,
    );
    logger.info(
      tag: 'CONFIG',
      message: 'Reset dev API base URL to build default',
      url: state.defaultUrl,
    );
  }

  Future<ServerConnectionTestResult> testConnection([
    String? candidateUrl,
    bool isReleaseMode = kReleaseMode,
  ]) async {
    final logger = ref.read(appLoggerProvider);
    final dioFactory = ref.read(healthDioFactoryProvider);
    final effective = isReleaseMode ? state.activeUrl : (candidateUrl ?? state.activeUrl);
    final target = (isReleaseMode || candidateUrl == null)
        ? effective
        : normalizeDevServerUrl(effective);

    if (target == null) {
      const invalidResult = ServerConnectionTestResult(
        ok: false,
        testedUrl: '',
        latencyMs: 0,
        detail: 'Enter a valid http:// or https:// URL before testing.',
      );
      state = state.copyWith(lastTestResult: invalidResult, isTesting: false);
      return invalidResult;
    }

    state = state.copyWith(isTesting: true);
    final stopwatch = Stopwatch()..start();
    final endpointUrl = '$target/api/v1/health';
    if (!isReleaseMode) {
      logger.debug(
        tag: 'HEALTH',
        message: 'Testing server health endpoint',
        method: 'GET',
        url: endpointUrl,
      );
    }

    final dio = dioFactory(target);
    try {
      final response = await dio.get<dynamic>('/api/v1/health');
      stopwatch.stop();
      final status = response.statusCode ?? 200;
      final ok = status >= 200 && status < 300;
      final detail = ok
          ? 'HTTP $status OK (${stopwatch.elapsedMilliseconds} ms)'
          : 'Unexpected HTTP $status (${stopwatch.elapsedMilliseconds} ms)';
      final result = ServerConnectionTestResult(
        ok: ok,
        testedUrl: target,
        statusCode: status,
        latencyMs: stopwatch.elapsedMilliseconds,
        detail: detail,
      );
      if (ok) {
        logger.info(
          tag: 'HEALTH',
          message: detail,
          method: 'GET',
          url: isReleaseMode ? null : endpointUrl,
          statusCode: status,
          durationMs: stopwatch.elapsedMilliseconds,
          requestId: response.headers.value('x-request-id'),
        );
      } else {
        logger.warn(
          tag: 'HEALTH',
          message: detail,
          method: 'GET',
          url: isReleaseMode ? null : endpointUrl,
          statusCode: status,
          durationMs: stopwatch.elapsedMilliseconds,
          requestId: response.headers.value('x-request-id'),
        );
      }
      if (ref.mounted) {
        state = state.copyWith(isTesting: false, lastTestResult: result);
      }
      return result;
    } on DioException catch (err) {
      stopwatch.stop();
      final failure = mapDioException(err);
      final envelopeParts = <String>[
        if (err.response?.statusCode != null) 'statusCode=${err.response!.statusCode}',
        if (failure.errorCode != null) 'code=${failure.errorCode}',
        if (failure.requestId != null) 'requestId=${failure.requestId}',
      ];
      final rawDetail = <String>[
        if (err.error != null && err.error is! AppFailure) err.error.toString(),
        if (err.message != null && err.message!.trim().isNotEmpty) err.message!.trim(),
        if (envelopeParts.isNotEmpty) envelopeParts.join(', '),
      ].join(' | ');
      logger.error(
        tag: 'HEALTH',
        message: failure.message,
        method: 'GET',
        url: isReleaseMode ? null : endpointUrl,
        statusCode: err.response?.statusCode,
        durationMs: stopwatch.elapsedMilliseconds,
        requestId: err.response?.headers.value('x-request-id') ?? failure.requestId,
        errorType: err.type.name,
        errorDetail: rawDetail.isEmpty ? failure.message : rawDetail,
      );
      final result = ServerConnectionTestResult(
        ok: false,
        testedUrl: target,
        statusCode: err.response?.statusCode,
        latencyMs: stopwatch.elapsedMilliseconds,
        detail: failure.message,
      );
      if (ref.mounted) {
        state = state.copyWith(isTesting: false, lastTestResult: result);
      }
      return result;
    } catch (err) {
      stopwatch.stop();
      logger.error(
        tag: 'HEALTH',
        message: 'Unexpected error testing server connection',
        method: 'GET',
        url: isReleaseMode ? null : endpointUrl,
        durationMs: stopwatch.elapsedMilliseconds,
        errorType: err.runtimeType.toString(),
        errorDetail: err.toString(),
      );
      final result = ServerConnectionTestResult(
        ok: false,
        testedUrl: target,
        latencyMs: stopwatch.elapsedMilliseconds,
        detail: err.toString(),
      );
      if (ref.mounted) {
        state = state.copyWith(isTesting: false, lastTestResult: result);
      }
      return result;
    } finally {
      dio.close();
    }
  }
}

final serverUrlControllerProvider = NotifierProvider<ServerUrlController, ServerUrlState>(
  ServerUrlController.new,
);
