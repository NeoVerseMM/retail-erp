import 'dart:async';

import 'package:dio/dio.dart';
import 'package:uuid/uuid.dart';

import '../config/app_config.dart';
import '../errors/app_failure.dart';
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
    _dio.interceptors.add(InterceptorsWrapper(onRequest: _handleRequest, onError: _handleError));
  }

  final TokenStorage _tokenStorage;
  final Uuid _uuid;
  final SessionExpiredCallback? _onSessionExpired;
  final Dio _dio;
  final Dio _refreshDio;

  Completer<StoredTokens?>? _refreshCompleter;

  Dio get raw => _dio;

  Future<void> _handleRequest(RequestOptions options, RequestInterceptorHandler handler) async {
    options.headers['x-request-id'] = _uuid.v4();
    options.headers['x-client-platform'] = 'mobile';

    final skipAuth = options.extra['skipAuth'] == true;
    if (!skipAuth && !options.headers.containsKey('Authorization')) {
      final tokens = await _tokenStorage.readTokens();
      if (tokens != null && tokens.accessToken.isNotEmpty) {
        options.headers['Authorization'] = 'Bearer ${tokens.accessToken}';
      }
    }
    handler.next(options);
  }

  Future<void> _handleError(DioException err, ErrorInterceptorHandler handler) async {
    final statusCode = err.response?.statusCode;
    final options = err.requestOptions;
    final skipAuth = options.extra['skipAuth'] == true;
    final alreadyRetried = options.extra['isRetryAfterRefresh'] == true;
    final isAuthEndpoint =
        options.path.contains('/auth/refresh') ||
        options.path.contains('/auth/staff/login') ||
        options.path.contains('/auth/portal/login');

    if (statusCode != 401 || skipAuth || alreadyRetried || isAuthEndpoint) {
      handler.reject(err.copyWith(error: mapDioException(err)));
      return;
    }

    final refreshed = await _refreshSingleFlight();
    if (refreshed == null) {
      handler.reject(err.copyWith(error: mapDioException(err)));
      return;
    }

    final retryOptions = options.copyWith(
      headers: <String, Object?>{
        ...options.headers,
        'Authorization': 'Bearer ${refreshed.accessToken}',
        'x-request-id': _uuid.v4(),
        'x-client-platform': 'mobile',
      },
      extra: <String, Object?>{...options.extra, 'isRetryAfterRefresh': true},
    );

    try {
      final response = await _dio.fetch<dynamic>(retryOptions);
      handler.resolve(response);
    } on DioException catch (retryErr) {
      handler.reject(retryErr.copyWith(error: mapDioException(retryErr)));
    }
  }

  Future<StoredTokens?> _refreshSingleFlight() async {
    if (_refreshCompleter != null) {
      return _refreshCompleter!.future;
    }

    final completer = Completer<StoredTokens?>();
    _refreshCompleter = completer;

    try {
      final current = await _tokenStorage.readTokens();
      final refreshToken = current?.refreshToken;
      if (refreshToken == null || refreshToken.isEmpty) {
        await _tokenStorage.clearTokens();
        _onSessionExpired?.call();
        completer.complete(null);
        return null;
      }

      final response = await _refreshDio.post<Map<String, dynamic>>(
        '/api/v1/auth/refresh',
        data: <String, Object?>{'refreshToken': refreshToken},
        options: Options(
          headers: <String, Object?>{'x-request-id': _uuid.v4(), 'x-client-platform': 'mobile'},
        ),
      );
      final body = response.data ?? const <String, dynamic>{};
      final nextAccess = body['accessToken'] as String?;
      final nextRefresh = body['refreshToken'] as String?;

      if (nextAccess == null || nextAccess.isEmpty || nextRefresh == null || nextRefresh.isEmpty) {
        await _tokenStorage.clearTokens();
        _onSessionExpired?.call();
        completer.complete(null);
        return null;
      }

      await _tokenStorage.writeTokens(accessToken: nextAccess, refreshToken: nextRefresh);
      final updated = StoredTokens(accessToken: nextAccess, refreshToken: nextRefresh);
      completer.complete(updated);
      return updated;
    } catch (_) {
      await _tokenStorage.clearTokens();
      _onSessionExpired?.call();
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
