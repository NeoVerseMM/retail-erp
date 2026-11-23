import 'package:dio/dio.dart';

/// Typed failure hierarchy mapped from NestJS `ApiErrorEnvelope` and transport errors.
sealed class AppFailure implements Exception {
  const AppFailure({
    required this.message,
    this.code = 'UNKNOWN_ERROR',
    this.statusCode,
    this.requestId,
  });

  final String message;
  final String code;
  final int? statusCode;
  final String? requestId;

  @override
  String toString() => 'AppFailure($code, status=$statusCode): $message';
}

final class NetworkFailure extends AppFailure {
  const NetworkFailure({
    super.message = 'Unable to reach server. Check your connection and try again.',
    super.code = 'NETWORK_ERROR',
    super.requestId,
  });
}

final class UnauthorizedFailure extends AppFailure {
  const UnauthorizedFailure({
    required super.message,
    super.code = 'UNAUTHORIZED',
    super.statusCode = 401,
    super.requestId,
  });
}

final class ForbiddenFailure extends AppFailure {
  const ForbiddenFailure({
    required super.message,
    super.code = 'FORBIDDEN',
    super.statusCode = 403,
    super.requestId,
  });
}

final class ValidationFailure extends AppFailure {
  const ValidationFailure({
    required super.message,
    super.code = 'VALIDATION_ERROR',
    super.statusCode = 422,
    super.requestId,
  });
}

final class ConflictFailure extends AppFailure {
  const ConflictFailure({
    required super.message,
    super.code = 'CONFLICT',
    super.statusCode = 409,
    super.requestId,
  });
}

final class NotFoundFailure extends AppFailure {
  const NotFoundFailure({
    required super.message,
    super.code = 'NOT_FOUND',
    super.statusCode = 404,
    super.requestId,
  });
}

final class ServerFailure extends AppFailure {
  const ServerFailure({
    required super.message,
    super.code = 'INTERNAL_SERVER_ERROR',
    super.statusCode,
    super.requestId,
  });
}

AppFailure mapDioException(DioException error) {
  if (error.error is AppFailure) {
    return error.error! as AppFailure;
  }

  switch (error.type) {
    case DioExceptionType.connectionTimeout:
    case DioExceptionType.sendTimeout:
    case DioExceptionType.receiveTimeout:
    case DioExceptionType.transformTimeout:
    case DioExceptionType.connectionError:
      return _mapConnectionFailure(error);
    case DioExceptionType.cancel:
      return NetworkFailure(
        message: 'Request cancelled.',
        code: 'REQUEST_CANCELLED',
        requestId: error.requestOptions.headers['x-request-id']?.toString(),
      );
    case DioExceptionType.badCertificate:
      return NetworkFailure(
        message: 'TLS certificate verification failed.',
        code: 'TLS_ERROR',
        requestId: error.requestOptions.headers['x-request-id']?.toString(),
      );
    case DioExceptionType.unknown:
    case DioExceptionType.badResponse:
      final response = error.response;
      if (response == null) {
        return _mapConnectionFailure(error);
      }
      final status = response.statusCode;
      final data = response.data;
      String message = 'Unexpected error (${status ?? "network"}).';
      String code = 'HTTP_ERROR';
      String? requestId;
      if (data is Map<String, dynamic>) {
        if (data['message'] is String && (data['message'] as String).isNotEmpty) {
          message = data['message'] as String;
        }
        if (data['code'] is String && (data['code'] as String).isNotEmpty) {
          code = data['code'] as String;
        }
        if (data['requestId'] is String) {
          requestId = data['requestId'] as String;
        }
      }
      return switch (status) {
        401 => UnauthorizedFailure(message: message, code: code, requestId: requestId),
        403 => ForbiddenFailure(message: message, code: code, requestId: requestId),
        404 => NotFoundFailure(message: message, code: code, requestId: requestId),
        409 => ConflictFailure(message: message, code: code, requestId: requestId),
        400 || 422 => ValidationFailure(
          message: message,
          code: code,
          statusCode: status,
          requestId: requestId,
        ),
        _ => ServerFailure(message: message, code: code, statusCode: status, requestId: requestId),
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

NetworkFailure _mapConnectionFailure(DioException error) {
  final uri = error.requestOptions.uri;
  final target = _formatFailureTarget(uri);
  final requestId = error.requestOptions.headers['x-request-id']?.toString();
  final rawDetail = '${error.error ?? ''} ${error.message ?? ''}'.toLowerCase();

  if (rawDetail.contains('cleartext')) {
    final targetLabel = target.isEmpty ? 'the server' : target;
    return NetworkFailure(
      message:
          'HTTP cleartext connection to $targetLabel was blocked. Use a debug build for LAN HTTP or switch to an https:// URL in Server & Error Logs.',
      requestId: requestId,
    );
  }

  if (uri.host == '10.0.2.2') {
    return NetworkFailure(
      message:
          'Emulator address $target is not reachable from a physical phone. Open Server & Error Logs to set your computer LAN IP (e.g. http://192.168.x.x:4000).',
      requestId: requestId,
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
      requestId: requestId,
    );
  }

  return NetworkFailure(
    message: target.isNotEmpty
        ? 'Unable to reach server at $target. Check Wi-Fi and open Server & Error Logs for details.'
        : 'Unable to reach server. Check your connection and try again.',
    requestId: requestId,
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
