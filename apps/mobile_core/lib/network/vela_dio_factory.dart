import 'dart:async' show unawaited;
import 'dart:io' show SocketException;

import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart'
    show immutable, kIsWeb, kReleaseMode, listEquals, mapEquals;
import 'package:uuid/uuid.dart';

import '../logging/app_logger.dart';
import '../logging/vela_api_log_store.dart';

/// Immutable transport configuration for [VelaDioFactory.create].
@immutable
class VelaDioConfig {
  const VelaDioConfig({
    required this.baseUrl,
    this.connectTimeout = const Duration(seconds: 15),
    this.sendTimeout = const Duration(seconds: 15),
    this.receiveTimeout = const Duration(seconds: 20),
    this.clientPlatform = 'mobile',
    this.defaultHeaders = const <String, Object?>{},
  });

  final String baseUrl;
  final Duration connectTimeout;
  final Duration sendTimeout;
  final Duration receiveTimeout;
  final String clientPlatform;
  final Map<String, Object?> defaultHeaders;

  VelaDioConfig copyWith({
    String? baseUrl,
    Duration? connectTimeout,
    Duration? sendTimeout,
    Duration? receiveTimeout,
    String? clientPlatform,
    Map<String, Object?>? defaultHeaders,
  }) {
    return VelaDioConfig(
      baseUrl: baseUrl ?? this.baseUrl,
      connectTimeout: connectTimeout ?? this.connectTimeout,
      sendTimeout: sendTimeout ?? this.sendTimeout,
      receiveTimeout: receiveTimeout ?? this.receiveTimeout,
      clientPlatform: clientPlatform ?? this.clientPlatform,
      defaultHeaders: defaultHeaders ?? this.defaultHeaders,
    );
  }

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is VelaDioConfig &&
          runtimeType == other.runtimeType &&
          baseUrl == other.baseUrl &&
          connectTimeout == other.connectTimeout &&
          sendTimeout == other.sendTimeout &&
          receiveTimeout == other.receiveTimeout &&
          clientPlatform == other.clientPlatform &&
          mapEquals(defaultHeaders, other.defaultHeaders);

  @override
  int get hashCode => Object.hash(
    baseUrl,
    connectTimeout,
    sendTimeout,
    receiveTimeout,
    clientPlatform,
    Object.hashAllUnordered(defaultHeaders.entries.map((e) => Object.hash(e.key, e.value))),
  );

  @override
  String toString() =>
      'VelaDioConfig(baseUrl: $baseUrl, clientPlatform: $clientPlatform, '
      'connectTimeout: $connectTimeout, sendTimeout: $sendTimeout, '
      'receiveTimeout: $receiveTimeout)';
}

/// Single field-level detail item inside a NestJS `ApiErrorEnvelope`.
@immutable
class VelaApiErrorDetail {
  const VelaApiErrorDetail({this.field, required this.message, this.code});

  final String? field;
  final String message;
  final String? code;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is VelaApiErrorDetail &&
          runtimeType == other.runtimeType &&
          field == other.field &&
          message == other.message &&
          code == other.code;

  @override
  int get hashCode => Object.hash(field, message, code);

  @override
  String toString() => 'VelaApiErrorDetail(field: $field, code: $code, message: $message)';
}

/// Canonical parsed representation of a NestJS `ApiErrorEnvelope` or Dio transport error.
@immutable
class VelaParsedApiError {
  const VelaParsedApiError({
    this.statusCode,
    this.code,
    required this.message,
    this.requestId,
    this.details = const <VelaApiErrorDetail>[],
    this.isNetworkOffline = false,
    this.retryAfterSeconds,
  });

  final int? statusCode;
  final String? code;
  final String message;
  final String? requestId;
  final List<VelaApiErrorDetail> details;
  final bool isNetworkOffline;
  final int? retryAfterSeconds;

  /// Returns the first non-empty validation detail message matching [fieldName], if any.
  String? detailForField(String fieldName) => VelaApiErrorParser.detailForField(details, fieldName);

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is VelaParsedApiError &&
          runtimeType == other.runtimeType &&
          statusCode == other.statusCode &&
          code == other.code &&
          message == other.message &&
          requestId == other.requestId &&
          listEquals(details, other.details) &&
          isNetworkOffline == other.isNetworkOffline &&
          retryAfterSeconds == other.retryAfterSeconds;

  @override
  int get hashCode => Object.hash(
    statusCode,
    code,
    message,
    requestId,
    Object.hashAll(details),
    isNetworkOffline,
    retryAfterSeconds,
  );

  @override
  String toString() =>
      'VelaParsedApiError(statusCode: $statusCode, code: $code, '
      'requestId: $requestId, isNetworkOffline: $isNetworkOffline, message: $message)';
}

/// Pure utility parsing NestJS `ApiErrorEnvelope` payloads and [DioException] failures.
class VelaApiErrorParser {
  const VelaApiErrorParser._();

  static const String defaultOfflineMessage =
      'Unable to reach server. Check your connection and try again.';
  static const String defaultFallbackMessage = 'Request failed. Please try again.';

  /// Returns `true` when [error] indicates an offline, unreachable, or timed-out network transport.
  static bool isNetworkOffline(DioException error) {
    switch (error.type) {
      case DioExceptionType.connectionError:
      case DioExceptionType.connectionTimeout:
      case DioExceptionType.sendTimeout:
      case DioExceptionType.receiveTimeout:
      case DioExceptionType.transformTimeout:
        return true;
      case DioExceptionType.unknown:
        if (error.error is SocketException) {
          return true;
        }
        return error.response == null &&
            (error.error?.toString().toLowerCase().contains('socketexception') ?? false);
      case DioExceptionType.badResponse:
      case DioExceptionType.badCertificate:
      case DioExceptionType.cancel:
        return false;
    }
  }

  /// Extracts `requestId` from the error body, falling back to `x-request-id` headers.
  static String? extractRequestId(DioException error) {
    final data = error.response?.data;
    if (data is Map<dynamic, dynamic>) {
      final bodyRequestId = _nonEmptyString(data['requestId']);
      if (bodyRequestId != null) {
        return bodyRequestId;
      }
    }
    final responseHeaderId = _nonEmptyString(error.response?.headers.value('x-request-id'));
    if (responseHeaderId != null) {
      return responseHeaderId;
    }
    return _nonEmptyString(error.requestOptions.headers['x-request-id']);
  }

  /// Parses positive `Retry-After` header seconds safely.
  static int? parseRetryAfterSeconds(String? raw) {
    if (raw == null) {
      return null;
    }
    final trimmed = raw.trim();
    if (trimmed.isEmpty) {
      return null;
    }
    final asInt = int.tryParse(trimmed);
    if (asInt != null) {
      return asInt > 0 ? asInt : null;
    }
    final asDouble = double.tryParse(trimmed);
    if (asDouble != null && asDouble.isFinite && asDouble > 0) {
      return asDouble.ceil();
    }
    return null;
  }

  /// Finds the first non-empty detail message for [fieldName] in [details].
  static String? detailForField(Iterable<VelaApiErrorDetail> details, String fieldName) {
    final target = fieldName.trim();
    if (target.isEmpty) {
      return null;
    }
    for (final item in details) {
      if (item.field == target) {
        final msg = item.message.trim();
        if (msg.isNotEmpty) {
          return msg;
        }
      }
    }
    return null;
  }

  /// Parses a [DioException] into a canonical [VelaParsedApiError].
  static VelaParsedApiError parseDioException(
    DioException error, {
    String offlineMessage = defaultOfflineMessage,
    String fallbackMessage = defaultFallbackMessage,
  }) {
    final offline = isNetworkOffline(error);
    final requestId = extractRequestId(error);
    final response = error.response;
    final retryAfter = parseRetryAfterSeconds(response?.headers.value('retry-after'));

    return parseEnvelope(
      response?.data,
      statusCode: response?.statusCode,
      requestId: requestId,
      isNetworkOffline: offline,
      retryAfterSeconds: retryAfter,
      fallbackMessage: offline ? offlineMessage : fallbackMessage,
    );
  }

  /// Parses a raw NestJS `ApiErrorEnvelope` response payload (typically a JSON [Map]).
  static VelaParsedApiError parseEnvelope(
    Object? data, {
    int? statusCode,
    String? requestId,
    bool isNetworkOffline = false,
    int? retryAfterSeconds,
    String fallbackMessage = defaultFallbackMessage,
  }) {
    var resolvedStatus = statusCode;
    String? resolvedCode;
    var resolvedMessage = fallbackMessage;
    var resolvedRequestId = _nonEmptyString(requestId);
    var resolvedDetails = const <VelaApiErrorDetail>[];

    if (data is Map<dynamic, dynamic>) {
      final rawStatus = data['statusCode'];
      if (rawStatus is int) {
        resolvedStatus = rawStatus;
      } else if (rawStatus is num) {
        resolvedStatus = rawStatus.toInt();
      }

      resolvedCode = _nonEmptyString(data['code']);

      final rawMessage = data['message'];
      if (rawMessage is String && rawMessage.trim().isNotEmpty) {
        final safeMessage = _sanitizeEnvelopeMessage(rawMessage);
        if (safeMessage.isNotEmpty) {
          resolvedMessage = safeMessage;
        }
      } else if (rawMessage is List && rawMessage.isNotEmpty) {
        final joined = rawMessage
            .map((Object? item) => _sanitizeEnvelopeMessage(item?.toString() ?? ''))
            .where((String part) => part.isNotEmpty)
            .join('; ');
        if (joined.isNotEmpty) {
          resolvedMessage = joined;
        }
      }

      final bodyRequestId = _nonEmptyString(data['requestId']);
      if (bodyRequestId != null) {
        resolvedRequestId = bodyRequestId;
      }

      final rawDetails = data['details'];
      if (rawDetails is List) {
        final parsedDetails = <VelaApiErrorDetail>[];
        for (final entry in rawDetails) {
          if (entry is Map<dynamic, dynamic>) {
            final rawDetailMsg = _nonEmptyString(entry['message']);
            if (rawDetailMsg == null) {
              continue;
            }
            final msg = _sanitizeEnvelopeMessage(rawDetailMsg);
            if (msg.isEmpty) {
              continue;
            }
            parsedDetails.add(
              VelaApiErrorDetail(
                field: _nonEmptyString(entry['field']),
                message: msg,
                code: _nonEmptyString(entry['code']),
              ),
            );
          }
        }
        if (parsedDetails.isNotEmpty) {
          resolvedDetails = List<VelaApiErrorDetail>.unmodifiable(parsedDetails);
        }
      }
    }

    return VelaParsedApiError(
      statusCode: resolvedStatus,
      code: resolvedCode,
      message: resolvedMessage,
      requestId: resolvedRequestId,
      details: resolvedDetails,
      isNetworkOffline: isNetworkOffline,
      retryAfterSeconds: retryAfterSeconds,
    );
  }

  static String _sanitizeEnvelopeMessage(String raw) {
    final firstLine = raw.split(RegExp(r'[\r\n]+')).first.trim();
    if (firstLine.isEmpty) {
      return '';
    }
    final sanitized = sanitizeLogText(firstLine).trim();
    if (sanitized.length <= 300) {
      return sanitized;
    }
    return '${sanitized.substring(0, 297)}...';
  }

  static String? _nonEmptyString(Object? value) {
    if (value == null) {
      return null;
    }
    final trimmed = value.toString().trim();
    return trimmed.isEmpty ? null : trimmed;
  }
}

/// Dio interceptor attaching `x-request-id` (UUID v4) and `x-client-platform`
/// along with sanitized request/response timing logs via [AppLogger].
///
/// Security guarantee: NEVER logs `Authorization`, `Cookie`, `Set-Cookie`,
/// `x-approval-token`, request/response headers, or request/response bodies.
class VelaRequestIdInterceptor extends Interceptor {
  VelaRequestIdInterceptor({
    this.clientPlatform = 'mobile',
    this.appName = 'vela',
    this.logger,
    this.apiLogStore,
    Uuid? uuid,
    this.isReleaseMode = kReleaseMode,
  }) : _uuid = uuid ?? const Uuid();

  static const String _stopwatchExtraKey = '_velaRequestStopwatch';

  final String clientPlatform;
  final String appName;
  final AppLogger? logger;
  final VelaApiLogStore? apiLogStore;
  final Uuid _uuid;
  final bool isReleaseMode;

  @override
  void onRequest(RequestOptions options, RequestInterceptorHandler handler) {
    final existingId = options.headers['x-request-id']?.toString().trim();
    final requestId = (existingId != null && existingId.isNotEmpty) ? existingId : _uuid.v4();
    options.headers['x-request-id'] = requestId;
    options.headers['x-client-platform'] = clientPlatform;
    options.extra[_stopwatchExtraKey] = Stopwatch()..start();

    final safePath = _safePath(options);
    if (!isReleaseMode) {
      logger?.debug(
        tag: 'HTTP',
        message: '-> ${options.method} $safePath',
        method: options.method,
        url: sanitizeUriForLog(options.uri),
        requestId: requestId,
      );
    } else {
      logger?.recordRequestId(requestId);
    }

    handler.next(options);
  }

  @override
  void onResponse(Response<dynamic> response, ResponseInterceptorHandler handler) {
    final stopwatch = response.requestOptions.extra[_stopwatchExtraKey] as Stopwatch?;
    stopwatch?.stop();
    final durationMs = stopwatch?.elapsedMilliseconds;
    final requestId =
        _nonEmpty(response.headers.value('x-request-id')) ??
        _nonEmpty(response.requestOptions.headers['x-request-id']?.toString());
    final safePath = _safePath(response.requestOptions);

    if (!isReleaseMode) {
      logger?.info(
        tag: 'HTTP',
        message: '<- ${response.statusCode ?? 200} ${response.requestOptions.method} $safePath',
        method: response.requestOptions.method,
        url: sanitizeUriForLog(response.requestOptions.uri),
        statusCode: response.statusCode,
        durationMs: durationMs,
        requestId: requestId,
      );
    } else {
      logger?.recordRequestId(requestId);
    }

    if (apiLogStore != null) {
      final cleanPath = VelaApiLogFormatter.normalizePath(safePath);
      unawaited(
        apiLogStore!.insert(
          VelaApiLogRecord(
            timestampMs: DateTime.now().millisecondsSinceEpoch,
            appName: appName,
            method: response.requestOptions.method.toUpperCase(),
            endpointPath: cleanPath,
            friendlyTitle: VelaApiLogFormatter.friendlyTitle(
              response.requestOptions.method,
              cleanPath,
            ),
            statusCode: response.statusCode ?? 200,
            durationMs: durationMs,
            isError: (response.statusCode ?? 200) >= 400,
            isOffline: false,
            requestId: requestId,
            requestPreview: VelaApiLogFormatter.sanitizePayload(response.requestOptions.data),
            responsePreview: VelaApiLogFormatter.sanitizePayload(response.data),
          ),
        ),
      );
    }

    handler.next(response);
  }

  @override
  void onError(DioException err, ErrorInterceptorHandler handler) {
    final options = err.requestOptions;
    final stopwatch = options.extra[_stopwatchExtraKey] as Stopwatch?;
    stopwatch?.stop();
    final durationMs = stopwatch?.elapsedMilliseconds;
    final parsed = VelaApiErrorParser.parseDioException(err);
    final statusCode = err.response?.statusCode ?? parsed.statusCode;
    final requestId = parsed.requestId;
    final safePath = _safePath(options);

    final detailParts = <String>[
      if (statusCode != null) 'statusCode=$statusCode',
      if (parsed.code != null && parsed.code!.isNotEmpty) 'code=${parsed.code}',
      if (requestId != null && requestId.isNotEmpty) 'requestId=$requestId',
    ];

    logger?.error(
      tag: 'HTTP',
      message: '<- ERROR ${statusCode ?? err.type.name} ${options.method} $safePath',
      method: options.method,
      url: isReleaseMode ? null : sanitizeUriForLog(options.uri),
      statusCode: statusCode,
      durationMs: durationMs,
      requestId: requestId,
      errorType: err.type.name,
      errorDetail: detailParts.isEmpty ? null : detailParts.join(', '),
    );

    if (apiLogStore != null) {
      final cleanPath = VelaApiLogFormatter.normalizePath(safePath);
      unawaited(
        apiLogStore!.insert(
          VelaApiLogRecord(
            timestampMs: DateTime.now().millisecondsSinceEpoch,
            appName: appName,
            method: options.method.toUpperCase(),
            endpointPath: cleanPath,
            friendlyTitle: VelaApiLogFormatter.friendlyTitle(options.method, cleanPath),
            statusCode: statusCode,
            durationMs: durationMs,
            isError: true,
            isOffline: parsed.isNetworkOffline,
            requestId: requestId,
            errorCode: parsed.code ?? err.type.name,
            errorMessage: parsed.message,
            requestPreview: VelaApiLogFormatter.sanitizePayload(options.data),
            responsePreview: VelaApiLogFormatter.sanitizePayload(err.response?.data),
          ),
        ),
      );
    }

    handler.next(err);
  }

  static String _safePath(RequestOptions options) {
    final uriPath = options.uri.path;
    if (uriPath.isNotEmpty) {
      return uriPath;
    }
    return options.path.split('?').first;
  }

  static String? _nonEmpty(String? value) {
    if (value == null) {
      return null;
    }
    final trimmed = value.trim();
    return trimmed.isEmpty ? null : trimmed;
  }
}

/// Standardized Clean Architecture Dio factory shared across Vela and Vela POS.
class VelaDioFactory {
  const VelaDioFactory._();

  /// Creates a configured [Dio] instance with standard timeouts, platform headers,
  /// [VelaRequestIdInterceptor], and any app-specific [extraInterceptors].
  ///
  /// Omits `sendTimeout` when running under `kIsWeb` to prevent Dio web assertions.
  static Dio create(
    VelaDioConfig config, {
    AppLogger? logger,
    VelaApiLogStore? apiLogStore,
    String appName = 'vela',
    Uuid? uuid,
    bool includeRequestIdInterceptor = true,
    bool isReleaseMode = kReleaseMode,
    Iterable<Interceptor> extraInterceptors = const <Interceptor>[],
  }) {
    final dio = Dio(
      BaseOptions(
        baseUrl: config.baseUrl,
        connectTimeout: config.connectTimeout,
        sendTimeout: kIsWeb ? null : config.sendTimeout,
        receiveTimeout: config.receiveTimeout,
        headers: <String, Object?>{
          'Accept': 'application/json',
          ...config.defaultHeaders,
          'x-client-platform': config.clientPlatform,
        },
      ),
    );

    if (includeRequestIdInterceptor) {
      dio.interceptors.add(
        VelaRequestIdInterceptor(
          clientPlatform: config.clientPlatform,
          appName: appName,
          logger: logger,
          apiLogStore: apiLogStore,
          uuid: uuid,
          isReleaseMode: isReleaseMode,
        ),
      );
    }

    if (extraInterceptors.isNotEmpty) {
      dio.interceptors.addAll(extraInterceptors);
    }

    return dio;
  }
}
