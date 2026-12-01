import 'dart:async';

import 'package:dio/dio.dart';
import 'package:uuid/uuid.dart';

import '../config/app_config.dart';
import '../errors/app_failure.dart';
import '../logging/app_logger.dart';
import '../security/token_storage.dart';

typedef SessionExpiredCallback = void Function();

/// HTTP transport for NestJS `/api/v1` REST endpoints.
/// - Attaches `Authorization: Bearer <token>`, `x-request-id`, and `x-client-platform: mobile`.
/// - Never attaches client-supplied `x-tenant-id` headers (tenant is derived server-side).
/// - Uses a single-flight `Completer` to coalesce concurrent 401 refresh calls cleanly.
class ApiClient {
  ApiClient({
    required AppConfig config,
    required this._tokenStorage,
    this._logger,
    Dio? dio,
    Dio? refreshDio,
    Uuid? uuid,
    this._onSessionExpired,
  }) : _uuid = uuid ?? const Uuid(),
       _dio =
           dio ??
           Dio(
             BaseOptions(
               baseUrl: config.apiBaseUrl,
               connectTimeout: config.connectTimeout,
               receiveTimeout: config.receiveTimeout,
               headers: const <String, Object?>{
                 'Accept': 'application/json',
                 'x-client-platform': 'mobile',
               },
             ),
           ),
       _refreshDio =
           refreshDio ??
           Dio(
             BaseOptions(
               baseUrl: config.apiBaseUrl,
               connectTimeout: config.connectTimeout,
               receiveTimeout: config.receiveTimeout,
               headers: const <String, Object?>{
                 'Accept': 'application/json',
                 'x-client-platform': 'mobile',
               },
             ),
           ) {
    _dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: _handleRequest,
        onResponse: _handleResponse,
        onError: _handleError,
      ),
    );
  }

  final AppLogger? _logger;
  final TokenStorage _tokenStorage;
  final Uuid _uuid;
  final SessionExpiredCallback? _onSessionExpired;
  final Dio _dio;
  final Dio _refreshDio;

  Completer<StoredTokens?>? _refreshCompleter;
  int _authEpoch = 0;

  Dio get raw => _dio;

  /// Invalidates any in-flight token refresh so logout cannot be resurrected.
  void invalidateAuth() {
    _authEpoch += 1;
  }

  Future<void> _handleRequest(RequestOptions options, RequestInterceptorHandler handler) async {
    final requestId = _uuid.v4();
    options.headers['x-request-id'] = requestId;
    options.headers['x-client-platform'] = 'mobile';
    options.extra['_stopwatch'] = Stopwatch()..start();

    final skipAuth = options.extra['skipAuth'] == true;
    if (!skipAuth && !options.headers.containsKey('Authorization')) {
      final tokens = await _tokenStorage.readTokens();
      if (tokens != null && tokens.accessToken.isNotEmpty) {
        options.headers['Authorization'] = 'Bearer ${tokens.accessToken}';
      }
    }

    _logger?.debug(
      tag: 'HTTP',
      message: '-> ${options.method} ${options.path}',
      method: options.method,
      url: sanitizeUriForLog(options.uri),
      requestId: requestId,
    );
    handler.next(options);
  }

  void _handleResponse(Response<dynamic> response, ResponseInterceptorHandler handler) {
    final stopwatch = response.requestOptions.extra['_stopwatch'] as Stopwatch?;
    stopwatch?.stop();
    final durationMs = stopwatch?.elapsedMilliseconds;
    final requestId =
        response.headers.value('x-request-id') ??
        response.requestOptions.headers['x-request-id']?.toString();

    _logger?.info(
      tag: 'HTTP',
      message:
          '<- ${response.statusCode ?? 200} ${response.requestOptions.method} ${response.requestOptions.path}',
      method: response.requestOptions.method,
      url: sanitizeUriForLog(response.requestOptions.uri),
      statusCode: response.statusCode,
      durationMs: durationMs,
      requestId: requestId,
    );
    handler.next(response);
  }

  Future<void> _handleError(DioException err, ErrorInterceptorHandler handler) async {
    final statusCode = err.response?.statusCode;
    final options = err.requestOptions;
    final stopwatch = options.extra['_stopwatch'] as Stopwatch?;
    stopwatch?.stop();
    final durationMs = stopwatch?.elapsedMilliseconds;

    final skipAuth = options.extra['skipAuth'] == true;
    final alreadyRetried = options.extra['isRetryAfterRefresh'] == true;
    final isAuthEndpoint =
        options.path.contains('/auth/refresh') || options.path.contains('/auth/portal/login');

    if (statusCode != 401 || skipAuth || alreadyRetried || isAuthEndpoint) {
      final mapped = mapDioException(err);
      _logDioFailure(err, mapped, durationMs: durationMs);
      handler.reject(err.copyWith(error: mapped));
      return;
    }

    _logger?.warn(
      tag: 'HTTP',
      message: '401 on ${options.method} ${options.path}; attempting token refresh',
      method: options.method,
      url: sanitizeUriForLog(options.uri),
      statusCode: statusCode,
      durationMs: durationMs,
      requestId:
          err.response?.headers.value('x-request-id') ??
          options.headers['x-request-id']?.toString(),
    );

    final refreshed = await _refreshSingleFlight();
    if (refreshed == null) {
      final mapped = mapDioException(err);
      _logDioFailure(err, mapped, durationMs: durationMs);
      handler.reject(err.copyWith(error: mapped));
      return;
    }

    final retryOptions = options.copyWith(
      headers: <String, Object?>{
        ...options.headers,
        'Authorization': 'Bearer ${refreshed.accessToken}',
        'x-request-id': _uuid.v4(),
        'x-client-platform': 'mobile',
      },
      extra: <String, Object?>{
        ...options.extra,
        'isRetryAfterRefresh': true,
        '_stopwatch': Stopwatch()..start(),
      },
    );

    try {
      final response = await _dio.fetch<dynamic>(retryOptions);
      handler.resolve(response);
    } on DioException catch (retryErr) {
      final retryStopwatch = retryErr.requestOptions.extra['_stopwatch'] as Stopwatch?;
      retryStopwatch?.stop();
      final mapped = mapDioException(retryErr);
      _logDioFailure(retryErr, mapped, durationMs: retryStopwatch?.elapsedMilliseconds);
      handler.reject(retryErr.copyWith(error: mapped));
    }
  }

  void _logDioFailure(DioException err, AppFailure mapped, {int? durationMs}) {
    final options = err.requestOptions;
    final requestId =
        err.response?.headers.value('x-request-id') ??
        mapped.requestId ??
        options.headers['x-request-id']?.toString();

    final detailParts = <String>[
      if (err.error != null && err.error is! AppFailure) err.error.toString(),
      if (err.message != null && err.message!.trim().isNotEmpty) err.message!.trim(),
      if (err.response?.data != null) err.response!.data.toString(),
    ];

    _logger?.error(
      tag: 'HTTP',
      message: mapped.message,
      method: options.method,
      url: sanitizeUriForLog(options.uri),
      statusCode: err.response?.statusCode ?? mapped.statusCode,
      durationMs: durationMs,
      requestId: requestId,
      errorType: err.type.name,
      errorDetail: detailParts.isEmpty ? null : detailParts.join(' | '),
    );
  }

  Future<StoredTokens?> _refreshSingleFlight() async {
    if (_refreshCompleter != null) {
      return _refreshCompleter!.future;
    }

    final epoch = _authEpoch;
    final completer = Completer<StoredTokens?>();
    _refreshCompleter = completer;

    try {
      final current = await _tokenStorage.readTokens();
      final refreshToken = current?.refreshToken;
      if (refreshToken == null || refreshToken.isEmpty) {
        if (_authEpoch == epoch) {
          await _tokenStorage.clearTokens();
          _onSessionExpired?.call();
        }
        completer.complete(null);
        return null;
      }

      final refreshRequestId = _uuid.v4();
      final refreshStopwatch = Stopwatch()..start();
      _logger?.debug(
        tag: 'HTTP',
        message: '-> POST /api/v1/auth/refresh',
        method: 'POST',
        url: '${_refreshDio.options.baseUrl}/api/v1/auth/refresh',
        requestId: refreshRequestId,
      );
      final response = await _refreshDio.post<Map<String, dynamic>>(
        '/api/v1/auth/refresh',
        data: <String, Object?>{'refreshToken': refreshToken},
        options: Options(
          headers: <String, Object?>{
            'x-request-id': refreshRequestId,
            'x-client-platform': 'mobile',
          },
        ),
      );
      refreshStopwatch.stop();
      final body = response.data ?? const <String, dynamic>{};
      final nextAccess = body['accessToken'] as String?;
      final nextRefresh = body['refreshToken'] as String?;

      if (nextAccess == null || nextAccess.isEmpty || nextRefresh == null || nextRefresh.isEmpty) {
        _logger?.error(
          tag: 'HTTP',
          message: 'Token refresh response omitted rotated tokens',
          method: 'POST',
          url: '${_refreshDio.options.baseUrl}/api/v1/auth/refresh',
          statusCode: response.statusCode,
          durationMs: refreshStopwatch.elapsedMilliseconds,
          requestId: refreshRequestId,
        );
        if (_authEpoch == epoch) {
          await _tokenStorage.clearTokens();
          _onSessionExpired?.call();
        }
        completer.complete(null);
        return null;
      }

      _logger?.info(
        tag: 'HTTP',
        message: '<- ${response.statusCode ?? 200} POST /api/v1/auth/refresh',
        method: 'POST',
        url: '${_refreshDio.options.baseUrl}/api/v1/auth/refresh',
        statusCode: response.statusCode,
        durationMs: refreshStopwatch.elapsedMilliseconds,
        requestId: response.headers.value('x-request-id') ?? refreshRequestId,
      );
      if (_authEpoch != epoch) {
        completer.complete(null);
        return null;
      }
      await _tokenStorage.writeTokens(accessToken: nextAccess, refreshToken: nextRefresh);
      final updated = StoredTokens(accessToken: nextAccess, refreshToken: nextRefresh);
      completer.complete(updated);
      return updated;
    } catch (err) {
      final statusCode = err is DioException ? err.response?.statusCode : null;
      final errorMessage = err is DioException ? mapDioException(err).message : err.toString();
      _logger?.error(
        tag: 'HTTP',
        message: 'Token refresh failed',
        method: 'POST',
        url: '${_refreshDio.options.baseUrl}/api/v1/auth/refresh',
        statusCode: statusCode,
        errorType: err is DioException ? err.type.name : err.runtimeType.toString(),
        errorDetail: errorMessage,
      );
      if ((statusCode == 401 || statusCode == 403) && _authEpoch == epoch) {
        await _tokenStorage.clearTokens();
        _onSessionExpired?.call();
      }
      completer.complete(null);
      return null;
    } finally {
      _refreshCompleter = null;
    }
  }

  Future<Response<T>> get<T>(
    String path, {
    Map<String, Object?>? queryParameters,
    bool skipAuth = false,
  }) async {
    try {
      return await _dio.get<T>(
        path,
        queryParameters: queryParameters,
        options: Options(extra: <String, Object?>{'skipAuth': skipAuth}),
      );
    } on DioException catch (e) {
      throw mapDioException(e);
    }
  }

  Future<Response<T>> post<T>(
    String path, {
    Object? data,
    String? idempotencyKey,
    bool skipAuth = false,
  }) async {
    try {
      return await _dio.post<T>(
        path,
        data: data,
        options: Options(
          headers: <String, Object?>{
            if (idempotencyKey != null && idempotencyKey.isNotEmpty)
              'Idempotency-Key': idempotencyKey,
          },
          extra: <String, Object?>{'skipAuth': skipAuth},
        ),
      );
    } on DioException catch (e) {
      throw mapDioException(e);
    }
  }

  Future<Response<T>> patch<T>(String path, {Object? data, bool skipAuth = false}) async {
    try {
      return await _dio.patch<T>(
        path,
        data: data,
        options: Options(extra: <String, Object?>{'skipAuth': skipAuth}),
      );
    } on DioException catch (e) {
      throw mapDioException(e);
    }
  }
}
