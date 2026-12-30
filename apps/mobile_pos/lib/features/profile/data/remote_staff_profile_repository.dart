import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:uuid/uuid.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart';

import '../../../core/config/pos_app_config.dart';
import '../../../core/network/pos_api_client.dart';
import '../../auth/presentation/staff_auth_controller.dart';
import '../domain/staff_profile_models.dart';
import '../domain/staff_profile_repository.dart';

typedef PosPutInvoker = Future<Response<Map<String, dynamic>>> Function(
  String path, {
  Object? data,
});

/// Remote REST implementation of [StaffProfileRepository] backed by
/// `/api/v1/users/me/*` with strict NestJS DTO whitelisting and Myanmar-digit
/// normalization.
class RemoteStaffProfileRepository implements StaffProfileRepository {
  RemoteStaffProfileRepository({
    required this._apiClient,
    this._putInvoker,
    Dio? putDio,
    PosAppConfig? config,
    this._tokenStorage,
    Uuid? uuid,
  }) : _putDio =
           putDio ??
           (config != null
               ? Dio(
                   BaseOptions(
                     baseUrl: config.apiBaseUrl,
                     connectTimeout: config.connectTimeout,
                     sendTimeout: kIsWeb ? null : config.sendTimeout,
                     receiveTimeout: config.receiveTimeout,
                     headers: const <String, Object?>{
                       'Accept': 'application/json',
                       'x-client-platform': 'mobile',
                     },
                   ),
                 )
               : null),
       _uuid = uuid ?? const Uuid();

  final PosApiClient _apiClient;
  final PosPutInvoker? _putInvoker;
  final Dio? _putDio;
  final TokenStorage? _tokenStorage;
  final Uuid _uuid;

  @override
  Future<StaffProfile> getProfile() async {
    final response = await _apiClient.get<Map<String, dynamic>>('/api/v1/users/me/profile');
    return StaffProfile.fromJson(response.data ?? const <String, dynamic>{});
  }

  @override
  Future<StaffProfile> updateProfile(UpdateStaffProfileRequest request) async {
    final response = await _apiClient.patch<Map<String, dynamic>>(
      '/api/v1/users/me/profile',
      data: request.toJson(),
    );
    return StaffProfile.fromJson(response.data ?? const <String, dynamic>{});
  }

  @override
  Future<ChangePasswordResult> changePassword(ChangePasswordRequest request) async {
    final response = await _apiClient.post<Map<String, dynamic>>(
      '/api/v1/users/me/change-password',
      data: request.toJson(),
    );
    return ChangePasswordResult.fromJson(response.data ?? const <String, dynamic>{});
  }

  @override
  Future<RevokeAllSessionsResult> revokeAllSessions() async {
    final response = await _apiClient.post<Map<String, dynamic>>(
      '/api/v1/users/me/revoke-all-sessions',
      data: const <String, Object?>{},
    );
    return RevokeAllSessionsResult.fromJson(response.data ?? const <String, dynamic>{});
  }

  @override
  Future<PosPinStatusResult> setMyPosPin(SetPosPinRequest request) async {
    const path = '/api/v1/users/me/pos-pin';
    final normalizedPin = request.normalizedPin;
    if (!StaffProfileValidation.posPinPattern.hasMatch(normalizedPin)) {
      throw const PosApiException(
        message: 'PIN must be 6 to 8 digits.',
        statusCode: 400,
        code: 'INVALID_POS_PIN',
      );
    }

    final payload = request.toJson();
    if (_putInvoker != null) {
      final response = await _putInvoker(path, data: payload);
      return PosPinStatusResult.fromJson(response.data ?? const <String, dynamic>{});
    }

    final dio = _putDio;
    if (dio == null) {
      throw const PosApiException(
        message: 'PUT transport is not configured for POS PIN updates.',
        code: 'PUT_TRANSPORT_MISSING',
      );
    }

    try {
      final headers = <String, Object?>{'x-request-id': _uuid.v4(), 'x-client-platform': 'mobile'};
      if (_tokenStorage != null) {
        final tokens = await _tokenStorage.readTokens();
        if (tokens != null && tokens.accessToken.isNotEmpty) {
          headers['Authorization'] = 'Bearer ${tokens.accessToken}';
        }
      }
      final response = await dio.put<Map<String, dynamic>>(
        path,
        data: payload,
        options: Options(headers: headers),
      );
      return PosPinStatusResult.fromJson(response.data ?? const <String, dynamic>{});
    } on DioException catch (err) {
      throw _mapPutError(err);
    }
  }

  @override
  Future<StaffMfaStatus> getMfaStatus() async {
    final response = await _apiClient.get<Map<String, dynamic>>('/api/v1/users/me/mfa');
    return StaffMfaStatus.fromJson(response.data ?? const <String, dynamic>{});
  }

  @override
  Future<MfaEnrollmentChallenge> enrollMfa({required String currentPassword}) async {
    final response = await _apiClient.post<Map<String, dynamic>>(
      '/api/v1/users/me/mfa/enroll',
      data: <String, Object?>{'currentPassword': currentPassword},
    );
    return MfaEnrollmentChallenge.fromJson(response.data ?? const <String, dynamic>{});
  }

  @override
  Future<MfaToggleResult> confirmMfa(ConfirmMfaRequest request) async {
    final normalizedCode = request.normalizedCode;
    if (!StaffProfileValidation.totpCodePattern.hasMatch(normalizedCode)) {
      throw const PosApiException(
        message: 'Verification code must be 6 digits.',
        statusCode: 400,
        code: 'INVALID_MFA_CODE_FORMAT',
      );
    }
    final response = await _apiClient.post<Map<String, dynamic>>(
      '/api/v1/users/me/mfa/confirm',
      data: request.toJson(),
    );
    return MfaToggleResult.fromJson(response.data ?? const <String, dynamic>{});
  }

  @override
  Future<MfaToggleResult> disableMfa(DisableMfaRequest request) async {
    final normalizedCode = request.normalizedCode;
    if (!StaffProfileValidation.totpCodePattern.hasMatch(normalizedCode)) {
      throw const PosApiException(
        message: 'Verification code must be 6 digits.',
        statusCode: 400,
        code: 'INVALID_MFA_CODE_FORMAT',
      );
    }
    final response = await _apiClient.post<Map<String, dynamic>>(
      '/api/v1/users/me/mfa/disable',
      data: request.toJson(),
    );
    return MfaToggleResult.fromJson(response.data ?? const <String, dynamic>{});
  }

  PosApiException _mapPutError(DioException err) {
    if (err.error is PosApiException) {
      return err.error! as PosApiException;
    }
    final isOffline =
        err.type == DioExceptionType.connectionError ||
        err.type == DioExceptionType.connectionTimeout ||
        err.type == DioExceptionType.receiveTimeout ||
        err.type == DioExceptionType.sendTimeout ||
        err.error is SocketException;

    final data = err.response?.data;
    String message = isOffline
        ? 'No internet connection. Unable to update POS PIN.'
        : 'Failed to update POS PIN. Please try again.';
    String? code;
    var details = const <Map<String, dynamic>>[];
    if (data is Map) {
      final rawMsg = data['message'];
      if (rawMsg is String && rawMsg.trim().isNotEmpty) {
        message = rawMsg.trim();
      } else if (rawMsg is List && rawMsg.isNotEmpty) {
        message = rawMsg.map((e) => e.toString()).join('; ');
      }
      if (data['code'] is String) {
        code = data['code'] as String;
      }
      final rawDetails = data['details'];
      if (rawDetails is List) {
        details = rawDetails
            .whereType<Map<dynamic, dynamic>>()
            .map((entry) => entry.map((k, v) => MapEntry(k.toString(), v)))
            .toList(growable: false);
      }
    }
    return PosApiException(
      message: message,
      statusCode: err.response?.statusCode,
      code: code,
      isNetworkOffline: isOffline,
      details: details,
    );
  }
}

final staffProfileRepositoryProvider = Provider<StaffProfileRepository>((ref) {
  final apiClient = ref.watch(posApiClientProvider);
  return RemoteStaffProfileRepository(
    apiClient: apiClient,
    putInvoker: (path, {data}) => apiClient.put<Map<String, dynamic>>(path, data: data),
    config: ref.watch(posAppConfigProvider),
    tokenStorage: ref.watch(posTokenStorageProvider),
  );
});
