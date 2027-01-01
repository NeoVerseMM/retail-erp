import 'dart:async';

import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart' show VoidCallback;
import 'package:uuid/uuid.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart';

import '../config/pos_app_config.dart';

class PosApiException implements Exception {
  const PosApiException({
    required this.message,
    this.statusCode,
    this.code,
    this.isNetworkOffline = false,
    this.details = const <Map<String, dynamic>>[],
  });

  final String message;
  final int? statusCode;
  final String? code;
  final bool isNetworkOffline;
  final List<Map<String, dynamic>> details;

  String? detailForField(String fieldName) {
    for (final item in details) {
      if (item['field']?.toString() == fieldName) {
        final msg = item['message']?.toString().trim();
        if (msg != null && msg.isNotEmpty) return msg;
      }
    }
    return null;
  }

  @override
  String toString() => message;
}

/// Mobile Staff HTTP client (`x-client-platform: mobile`) supporting Bearer JWTs,
/// deterministic `Idempotency-Key` checkout replays, and single-flight refresh rotation
/// against the ADR-0026 native mobile Staff Auth contract.
class PosApiClient {
  PosApiClient({
    required PosAppConfig config,
    required this._tokenStorage,
    this._connectivityTracker,
    this._onSessionExpired,
    AppLogger? logger,
    VelaApiLogStore? apiLogStore,
    String appName = 'vela_pos',
    Dio? dio,
    Dio? refreshDio,
    Uuid? uuid,
  }) : _uuid = uuid ?? const Uuid(),
       _dio =
           dio ??
           VelaDioFactory.create(
             VelaDioConfig(
               baseUrl: config.apiBaseUrl,
               connectTimeout: config.connectTimeout,
               sendTimeout: config.sendTimeout,
               receiveTimeout: config.receiveTimeout,
               clientPlatform: 'mobile',
             ),
             logger: logger,
             apiLogStore: apiLogStore,
             appName: appName,
             uuid: uuid,
           ),
       _refreshDio =
           refreshDio ??
           VelaDioFactory.create(
             VelaDioConfig(
               baseUrl: config.apiBaseUrl,
               connectTimeout: config.connectTimeout,
               sendTimeout: config.sendTimeout,
               receiveTimeout: config.receiveTimeout,
               clientPlatform: 'mobile',
             ),
             logger: logger,
             apiLogStore: apiLogStore,
             appName: appName,
             uuid: uuid,
           ) {
    _dio.interceptors.add(
      InterceptorsWrapper(onRequest: _onRequest, onResponse: _onResponse, onError: _onError),
    );
  }

  final TokenStorage _tokenStorage;
  final NetworkConnectivityTracker? _connectivityTracker;
  final VoidCallback? _onSessionExpired;
  final Uuid _uuid;
  final Dio _dio;
  final Dio _refreshDio;

  Completer<StoredTokens?>? _refreshCompleter;
  int _authEpoch = 0;

  void invalidateAuth() {
    _authEpoch += 1;
  }

  Future<void> _onRequest(RequestOptions options, RequestInterceptorHandler handler) async {
    final existingId = options.headers['x-request-id']?.toString().trim();
    if (existingId == null || existingId.isEmpty) {
      options.headers['x-request-id'] = _uuid.v4();
    }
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

  void _onResponse(Response<dynamic> response, ResponseInterceptorHandler handler) {
    _connectivityTracker?.reportOnline();
    handler.next(response);
  }

  Future<void> _onError(DioException err, ErrorInterceptorHandler handler) async {
    final statusCode = err.response?.statusCode;
    final options = err.requestOptions;
    final skipAuth = options.extra['skipAuth'] == true;
    final alreadyRetried = options.extra['isRetryAfterRefresh'] == true;
    final isAuthRoute =
        options.path.contains('/auth/refresh') || options.path.contains('/auth/staff/login');

    if (statusCode != 401 || skipAuth || alreadyRetried || isAuthRoute) {
      final mapped = _mapError(err);
      if (mapped.isNetworkOffline) {
        _connectivityTracker?.reportOffline();
      } else if (err.response != null) {
        _connectivityTracker?.reportOnline();
      }
      handler.reject(err.copyWith(error: mapped));
      return;
    }

    final refreshed = await _refreshSingleFlight();
    if (refreshed == null) {
      handler.reject(err.copyWith(error: _mapError(err)));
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
      handler.reject(retryErr.copyWith(error: _mapError(retryErr)));
    }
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

      final response = await _refreshDio.post<Map<String, dynamic>>(
        '/api/v1/auth/refresh',
        data: <String, Object?>{'refreshToken': refreshToken},
        options: Options(
          headers: <String, Object?>{'x-request-id': _uuid.v4(), 'x-client-platform': 'mobile'},
        ),
      );
      final body = response.data ?? const <String, dynamic>{};
      final nextAccess = body['accessToken'] as String? ?? '';
      final nextRefresh = body['refreshToken'] as String? ?? '';
      if (nextAccess.isEmpty || nextRefresh.isEmpty) {
        if (_authEpoch == epoch) {
          await _tokenStorage.clearTokens();
          _onSessionExpired?.call();
        }
        completer.complete(null);
        return null;
      }
      if (_authEpoch != epoch) {
        completer.complete(null);
        return null;
      }
      await _tokenStorage.writeTokens(accessToken: nextAccess, refreshToken: nextRefresh);
      final tokens = StoredTokens(accessToken: nextAccess, refreshToken: nextRefresh);
      completer.complete(tokens);
      return tokens;
    } on DioException catch (err) {
      final status = err.response?.statusCode;
      if ((status == 401 || status == 403) && _authEpoch == epoch) {
        await _tokenStorage.clearTokens();
        _onSessionExpired?.call();
      }
      completer.complete(null);
      return null;
    } catch (_) {
      completer.complete(null);
      return null;
    } finally {
      _refreshCompleter = null;
    }
  }

  PosApiException _mapError(DioException err) {
    if (err.error is PosApiException) {
      return err.error! as PosApiException;
    }

    final parsed = VelaApiErrorParser.parseDioException(
      err,
      offlineMessage: 'No internet connection. Sale can be saved offline and synced later.',
      fallbackMessage: 'Request failed. Please try again.',
    );

    final data = err.response?.data;
    var details = const <Map<String, dynamic>>[];
    if (data is Map && data['details'] is List) {
      details = (data['details'] as List<dynamic>)
          .whereType<Map<dynamic, dynamic>>()
          .map((entry) => entry.map((k, v) => MapEntry(k.toString(), v)))
          .toList(growable: false);
    } else if (parsed.details.isNotEmpty) {
      details = parsed.details
          .map(
            (item) => <String, dynamic>{
              if (item.field != null) 'field': item.field,
              'message': item.message,
              if (item.code != null) 'code': item.code,
            },
          )
          .toList(growable: false);
    }

    return PosApiException(
      message: parsed.message,
      statusCode: err.response?.statusCode ?? parsed.statusCode,
      code: parsed.code,
      isNetworkOffline: parsed.isNetworkOffline,
      details: details,
    );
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
    } on DioException catch (err) {
      throw _mapError(err);
    }
  }

  Future<Response<T>> post<T>(
    String path, {
    Object? data,
    String? idempotencyKey,
    Map<String, Object?>? headers,
    bool skipAuth = false,
  }) async {
    try {
      return await _dio.post<T>(
        path,
        data: data,
        options: Options(
          headers: <String, Object?>{
            ...?headers,
            if (idempotencyKey != null && idempotencyKey.isNotEmpty)
              'Idempotency-Key': idempotencyKey,
          },
          extra: <String, Object?>{'skipAuth': skipAuth},
        ),
      );
    } on DioException catch (err) {
      throw _mapError(err);
    }
  }

  Future<Response<T>> patch<T>(
    String path, {
    Object? data,
    Map<String, Object?>? headers,
    bool skipAuth = false,
  }) async {
    try {
      return await _dio.patch<T>(
        path,
        data: data,
        options: Options(headers: headers, extra: <String, Object?>{'skipAuth': skipAuth}),
      );
    } on DioException catch (err) {
      throw _mapError(err);
    }
  }

  Future<Response<T>> put<T>(
    String path, {
    Object? data,
    Map<String, Object?>? headers,
    bool skipAuth = false,
  }) async {
    try {
      return await _dio.put<T>(
        path,
        data: data,
        options: Options(headers: headers, extra: <String, Object?>{'skipAuth': skipAuth}),
      );
    } on DioException catch (err) {
      throw _mapError(err);
    }
  }
}
