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
      return const NetworkFailure();
    case DioExceptionType.cancel:
      return const NetworkFailure(message: 'Request cancelled.', code: 'REQUEST_CANCELLED');
    case DioExceptionType.badCertificate:
      return const NetworkFailure(
        message: 'TLS certificate verification failed.',
        code: 'TLS_ERROR',
      );
    case DioExceptionType.unknown:
    case DioExceptionType.badResponse:
      final response = error.response;
      if (response == null) {
        return const NetworkFailure();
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

String describeFailure(Object error) {
  if (error is AppFailure) {
    return error.message;
  }
  if (error is DioException) {
    return mapDioException(error).message;
  }
  return error.toString();
}
