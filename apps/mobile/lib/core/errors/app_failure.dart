import 'package:dio/dio.dart';

import '../l10n/app_l10n.dart';
import '../preferences/preferences_models.dart';

enum NetworkErrorKind { timeout, offline, cleartextBlocked, badCertificate, cancelled, unknown }

/// Typed failure hierarchy mapped from NestJS `ApiErrorEnvelope` and transport errors.
sealed class AppFailure implements Exception {
  const AppFailure({
    required this.message,
    this.code = 'UNKNOWN_ERROR',
    this.errorCode,
    this.statusCode,
    this.requestId,
  });

  final String message;
  final String code;

  /// Canonical backend `ApiErrorEnvelope.code` when returned by `/api/v1`
  /// (e.g. `INVALID_CREDENTIALS`, `RATE_LIMIT_EXCEEDED`, `TENANT_SUSPENDED`).
  final String? errorCode;
  final int? statusCode;
  final String? requestId;

  /// Resolves a bilingual (`EN` / `MY`) user-safe message for UI banners,
  /// preserving developer hints in `EN` while ensuring `MY` users never see raw English.
  String localizedMessage(AppL10n l10n, {String? fallback}) {
    final normalizedCode = (errorCode ?? code).trim().toUpperCase();
    final isMyanmar = l10n.localeCode == AppLocaleCode.my;

    if (this case RateLimitFailure(:final retryAfterSeconds)) {
      if (retryAfterSeconds != null && retryAfterSeconds > 0) {
        return l10n.rateLimitedWithSeconds(retryAfterSeconds);
      }
      return l10n.errorRateLimited;
    }

    final mappedByCode = switch (normalizedCode) {
      'INVALID_CREDENTIALS' => l10n.errorInvalidCredentials,
      'ACCOUNT_LOCKED' => l10n.errorAccountLocked,
      'TENANT_SUSPENDED' || 'TENANT_ARCHIVED' || 'TENANT_INACTIVE' => l10n.errorTenantSuspended,
      'PORTAL_ACCOUNT_INACTIVE' => l10n.errorPortalAccountInactive,
      'CUSTOMER_ONLY_MOBILE_APP' => l10n.errorCustomerOnlyApp,
      'INVALID_SESSION' || 'SESSION_REVOKED' || 'TOKEN_EXPIRED' => l10n.errorUnauthorized,
      'BRANCH_ACCESS_DENIED' => l10n.errorForbidden,
      'RATE_LIMIT_EXCEEDED' => l10n.errorRateLimited,
      'DATABASE_OPERATION_TIMEOUT' ||
      'DATABASE_UNAVAILABLE' ||
      'SERVICE_UNAVAILABLE' ||
      'STORAGE_UNAVAILABLE' => l10n.errorServiceUnavailable,
      'RESOURCE_NOT_FOUND' || 'ATTACHMENT_OBJECT_NOT_FOUND' => l10n.errorNotFound,
      'CONCURRENT_MODIFICATION_CONFLICT' ||
      'RESOURCE_ALREADY_EXISTS' ||
      'RELATED_RESOURCE_CONFLICT' ||
      'IMMUTABLE_RECORD' => l10n.errorConflict,
      _ => null,
    };
    if (mappedByCode != null) {
      return mappedByCode;
    }

    final trimmedMessage = message.trim();
    final hasCustomSafeEnMessage =
        !isMyanmar && trimmedMessage.isNotEmpty && !trimmedMessage.startsWith('Unexpected error (');

    return switch (this) {
      NetworkFailure(:final kind) =>
        hasCustomSafeEnMessage
            ? trimmedMessage
            : switch (kind) {
                NetworkErrorKind.timeout => l10n.errorNetworkTimeout,
                NetworkErrorKind.cleartextBlocked => l10n.errorNetworkCleartext,
                NetworkErrorKind.badCertificate => l10n.errorNetworkCertificate,
                NetworkErrorKind.cancelled => l10n.errorRequestCancelled,
                NetworkErrorKind.offline || NetworkErrorKind.unknown => l10n.errorNetworkOffline,
              },
      ServiceUnavailableFailure() => l10n.errorServiceUnavailable,
      RateLimitFailure() => l10n.errorRateLimited,
      UnauthorizedFailure() => hasCustomSafeEnMessage ? trimmedMessage : l10n.errorUnauthorized,
      ForbiddenFailure() => hasCustomSafeEnMessage ? trimmedMessage : l10n.errorForbidden,
      ValidationFailure() => hasCustomSafeEnMessage ? trimmedMessage : l10n.errorValidation,
      ConflictFailure() => hasCustomSafeEnMessage ? trimmedMessage : l10n.errorConflict,
      NotFoundFailure() => hasCustomSafeEnMessage ? trimmedMessage : l10n.errorNotFound,
      ServerFailure() => fallback ?? l10n.errorServerUnexpected,
    };
  }

  @override
  String toString() => 'AppFailure($code, status=$statusCode): $message';
}

final class NetworkFailure extends AppFailure {
  const NetworkFailure({
    super.message = 'Unable to reach server. Check your connection and try again.',
    super.code = 'NETWORK_ERROR',
    super.errorCode,
    super.requestId,
    this.kind = NetworkErrorKind.offline,
  });

  final NetworkErrorKind kind;
}

final class UnauthorizedFailure extends AppFailure {
  const UnauthorizedFailure({
    required super.message,
    super.code = 'UNAUTHORIZED',
    super.errorCode,
    super.statusCode = 401,
    super.requestId,
  });
}

final class ForbiddenFailure extends AppFailure {
  const ForbiddenFailure({
    required super.message,
    super.code = 'FORBIDDEN',
    super.errorCode,
    super.statusCode = 403,
    super.requestId,
  });
}

final class ValidationFailure extends AppFailure {
  const ValidationFailure({
    required super.message,
    super.code = 'VALIDATION_ERROR',
    super.errorCode,
    super.statusCode = 422,
    super.requestId,
  });
}

final class ConflictFailure extends AppFailure {
  const ConflictFailure({
    required super.message,
    super.code = 'CONFLICT',
    super.errorCode,
    super.statusCode = 409,
    super.requestId,
  });
}

final class NotFoundFailure extends AppFailure {
  const NotFoundFailure({
    required super.message,
    super.code = 'NOT_FOUND',
    super.errorCode,
    super.statusCode = 404,
    super.requestId,
  });
}

final class RateLimitFailure extends AppFailure {
  const RateLimitFailure({
    super.message = 'Too many requests. Please wait a moment and try again.',
    super.code = 'RATE_LIMIT_EXCEEDED',
    super.errorCode = 'RATE_LIMIT_EXCEEDED',
    super.statusCode = 429,
    super.requestId,
    this.retryAfterSeconds,
  });

  final int? retryAfterSeconds;
}

final class ServiceUnavailableFailure extends AppFailure {
  const ServiceUnavailableFailure({
    super.message = 'Service is temporarily unavailable. Please try again shortly.',
    super.code = 'SERVICE_UNAVAILABLE',
    super.errorCode,
    super.statusCode = 503,
    super.requestId,
  });
}

final class ServerFailure extends AppFailure {
  const ServerFailure({
    required super.message,
    super.code = 'INTERNAL_SERVER_ERROR',
    super.errorCode,
    super.statusCode,
    super.requestId,
  });
}

/// Parses positive `Retry-After` header seconds safely.
int? parseRetryAfterSeconds(String? raw) {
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
  final asNum = double.tryParse(trimmed);
  if (asNum != null && asNum.isFinite && asNum > 0) {
    return asNum.ceil();
  }
  return null;
}

String? _nonEmptyString(Object? raw) {
  if (raw == null) {
    return null;
  }
  final trimmed = raw.toString().trim();
  return trimmed.isEmpty ? null : trimmed;
}

String? _extractRequestId(DioException error) {
  final data = error.response?.data;
  if (data is Map<String, dynamic>) {
    final bodyReqId = _nonEmptyString(data['requestId']);
    if (bodyReqId != null) {
      return bodyReqId;
    }
  }
  final respHeaderReqId = _nonEmptyString(error.response?.headers.value('x-request-id'));
  if (respHeaderReqId != null) {
    return respHeaderReqId;
  }
  return _nonEmptyString(error.requestOptions.headers['x-request-id']);
}

AppFailure mapDioException(DioException error) {
  if (error.error is AppFailure) {
    return error.error! as AppFailure;
  }

  final requestId = _extractRequestId(error);

  switch (error.type) {
    case DioExceptionType.connectionTimeout:
    case DioExceptionType.sendTimeout:
    case DioExceptionType.receiveTimeout:
    case DioExceptionType.transformTimeout:
    case DioExceptionType.connectionError:
      return _mapConnectionFailure(error, requestId: requestId);
    case DioExceptionType.cancel:
      return NetworkFailure(
        message: 'Request cancelled.',
        code: 'REQUEST_CANCELLED',
        requestId: requestId,
        kind: NetworkErrorKind.cancelled,
      );
    case DioExceptionType.badCertificate:
      return NetworkFailure(
        message: 'TLS certificate verification failed.',
        code: 'TLS_ERROR',
        requestId: requestId,
        kind: NetworkErrorKind.badCertificate,
      );
    case DioExceptionType.unknown:
    case DioExceptionType.badResponse:
      final response = error.response;
      if (response == null) {
        return _mapConnectionFailure(error, requestId: requestId);
      }
      final status = response.statusCode;
      final data = response.data;
      String message = 'Unexpected error (${status ?? "network"}).';
      bool hasBodyMessage = false;
      String? envelopeCode;
      if (data is Map<String, dynamic>) {
        final bodyMsg = _nonEmptyString(data['message']);
        if (bodyMsg != null) {
          message = bodyMsg;
          hasBodyMessage = true;
        }
        envelopeCode = _nonEmptyString(data['code']);
      }
      final retryAfterSeconds = parseRetryAfterSeconds(response.headers.value('retry-after'));
      return switch (status) {
        401 => UnauthorizedFailure(
          message: message,
          code: envelopeCode ?? 'UNAUTHORIZED',
          errorCode: envelopeCode,
          requestId: requestId,
        ),
        403 => ForbiddenFailure(
          message: message,
          code: envelopeCode ?? 'FORBIDDEN',
          errorCode: envelopeCode,
          requestId: requestId,
        ),
        404 => NotFoundFailure(
          message: message,
          code: envelopeCode ?? 'NOT_FOUND',
          errorCode: envelopeCode,
          requestId: requestId,
        ),
        409 => ConflictFailure(
          message: message,
          code: envelopeCode ?? 'CONFLICT',
          errorCode: envelopeCode,
          requestId: requestId,
        ),
        400 || 422 => ValidationFailure(
          message: message,
          code: envelopeCode ?? 'VALIDATION_ERROR',
          errorCode: envelopeCode,
          statusCode: status,
          requestId: requestId,
        ),
        429 => RateLimitFailure(
          message: hasBodyMessage
              ? message
              : 'Too many requests. Please wait a moment and try again.',
          code: envelopeCode ?? 'RATE_LIMIT_EXCEEDED',
          errorCode: envelopeCode ?? 'RATE_LIMIT_EXCEEDED',
          statusCode: 429,
          requestId: requestId,
          retryAfterSeconds: retryAfterSeconds,
        ),
        502 || 503 || 504 => ServiceUnavailableFailure(
          message: hasBodyMessage
              ? message
              : 'Service is temporarily unavailable. Please try again shortly.',
          code: envelopeCode ?? 'SERVICE_UNAVAILABLE',
          errorCode: envelopeCode,
          statusCode: status,
          requestId: requestId,
        ),
        _ => ServerFailure(
          message: message,
          code: envelopeCode ?? 'INTERNAL_SERVER_ERROR',
          errorCode: envelopeCode,
          statusCode: status,
          requestId: requestId,
        ),
      };
  }
}

String _formatFailureTarget(Uri uri) {
  if (uri.scheme.isEmpty || uri.host.isEmpty) {
    return '';
  }
  final isDefaultPort =
      !uri.hasPort ||
      (uri.scheme == 'http' && uri.port == 80) ||
      (uri.scheme == 'https' && uri.port == 443);
  return isDefaultPort ? '${uri.scheme}://${uri.host}' : '${uri.scheme}://${uri.host}:${uri.port}';
}

NetworkFailure _mapConnectionFailure(DioException error, {required String? requestId}) {
  final uri = error.requestOptions.uri;
  final target = _formatFailureTarget(uri);
  final rawDetail = '${error.error ?? ''} ${error.message ?? ''}'.toLowerCase();

  if (rawDetail.contains('cleartext')) {
    final targetLabel = target.isEmpty ? 'the server' : target;
    return NetworkFailure(
      message:
          'HTTP cleartext connection to $targetLabel was blocked. Use a debug build for LAN HTTP or switch to an https:// URL in Server & Error Logs.',
      code: 'CLEARTEXT_BLOCKED',
      requestId: requestId,
      kind: NetworkErrorKind.cleartextBlocked,
    );
  }

  if (uri.host == '10.0.2.2') {
    return NetworkFailure(
      message:
          'Emulator address $target is not reachable from a physical phone. Open Server & Error Logs to set your computer LAN IP (e.g. http://192.168.x.x:4000).',
      requestId: requestId,
      kind: NetworkErrorKind.offline,
    );
  }

  final isTimeout =
      error.type == DioExceptionType.connectionTimeout ||
      error.type == DioExceptionType.sendTimeout ||
      error.type == DioExceptionType.receiveTimeout ||
      error.type == DioExceptionType.transformTimeout;
  if (isTimeout) {
    return NetworkFailure(
      message: target.isNotEmpty
          ? 'Connection timed out reaching $target. Check Wi-Fi and open Server & Error Logs for details.'
          : 'Connection timed out reaching server. Check Wi-Fi and open Server & Error Logs for details.',
      code: 'NETWORK_TIMEOUT',
      requestId: requestId,
      kind: NetworkErrorKind.timeout,
    );
  }

  return NetworkFailure(
    message: target.isNotEmpty
        ? 'Unable to reach server at $target. Check Wi-Fi and open Server & Error Logs for details.'
        : 'Unable to reach server. Check your connection and try again.',
    requestId: requestId,
    kind: NetworkErrorKind.offline,
  );
}

String describeFailure(Object error) {
  if (error is AppFailure) {
    return error.message;
  }
  if (error is DioException) {
    return mapDioException(error).message;
  }
  return error.toString();
}

String localizeError(Object error, AppL10n l10n, {String? fallback}) {
  if (error is AppFailure) {
    return error.localizedMessage(l10n, fallback: fallback);
  }
  if (error is DioException) {
    return mapDioException(error).localizedMessage(l10n, fallback: fallback);
  }
  return fallback ?? l10n.errorServerUnexpected;
}

String? extractErrorRequestId(Object? error) {
  if (error is AppFailure) {
    return _nonEmptyString(error.requestId);
  }
  if (error is DioException) {
    return _nonEmptyString(mapDioException(error).requestId);
  }
  return null;
}
