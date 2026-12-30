import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:uuid/uuid.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart';

import '../../../core/config/pos_app_config.dart';
import '../../../core/network/pos_api_client.dart';
import '../../auth/presentation/staff_auth_controller.dart';
import '../domain/held_cart_models.dart';
import '../domain/held_cart_repository.dart';

typedef PosPatchInvoker = Future<Response<Map<String, dynamic>>> Function(
  String path, {
  Object? data,
});

class RemoteHeldCartRepository implements HeldCartRepository {
  RemoteHeldCartRepository({
    required this._apiClient,
    this._patchInvoker,
    Dio? patchDio,
    PosAppConfig? config,
    this._tokenStorage,
    Uuid? uuid,
  }) : _patchDio =
           patchDio ??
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
  final PosPatchInvoker? _patchInvoker;
  final Dio? _patchDio;
  final TokenStorage? _tokenStorage;
  final Uuid _uuid;

  @override
  Future<List<HeldSaleRecord>> listDrafts({
    required String branchId,
    int page = 1,
    int limit = 50,
  }) async {
    final response = await _apiClient.get<Map<String, dynamic>>(
      '/api/v1/sales',
      queryParameters: <String, Object?>{
        'branchId': branchId.trim(),
        'status': 'DRAFT',
        'page': page,
        'limit': limit.clamp(1, 100),
      },
    );
    final rows = (response.data?['data'] as List<dynamic>?) ?? const <dynamic>[];
    return rows
        .whereType<Map<String, dynamic>>()
        .map(HeldSaleRecord.fromJson)
        .where((record) => record.id.isNotEmpty)
        .toList(growable: false);
  }

  @override
  Future<HeldSaleRecord> parkCart(ParkCartRequest request) async {
    final response = await _apiClient.post<Map<String, dynamic>>(
      '/api/v1/sales',
      data: request.toJson(),
    );
    return HeldSaleRecord.fromJson(response.data ?? const <String, dynamic>{});
  }

  @override
  Future<HeldSaleRecord> updateDraft({
    required String saleId,
    required UpdateHeldCartRequest request,
  }) async {
    final path = '/api/v1/sales/${saleId.trim()}';
    final payload = request.toJson();

    if (_patchInvoker != null) {
      final response = await _patchInvoker(path, data: payload);
      return HeldSaleRecord.fromJson(response.data ?? const <String, dynamic>{});
    }

    final dio = _patchDio;
    if (dio == null) {
      throw const PosApiException(
        message: 'PATCH transport is not configured for held cart updates.',
        code: 'PATCH_TRANSPORT_MISSING',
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
      final response = await dio.patch<Map<String, dynamic>>(
        path,
        data: payload,
        options: Options(headers: headers),
      );
      return HeldSaleRecord.fromJson(response.data ?? const <String, dynamic>{});
    } on DioException catch (err) {
      throw _mapPatchError(err);
    }
  }

  @override
  Future<HeldSaleRecord> voidDraft(String saleId) async {
    final response = await _apiClient.post<Map<String, dynamic>>(
      '/api/v1/sales/${saleId.trim()}/void',
    );
    return HeldSaleRecord.fromJson(response.data ?? const <String, dynamic>{});
  }

  PosApiException _mapPatchError(DioException err) {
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
        ? 'No internet connection. Unable to update held cart.'
        : 'Failed to update held cart. Please try again.';
    String? code;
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
    }
    return PosApiException(
      message: message,
      statusCode: err.response?.statusCode,
      code: code,
      isNetworkOffline: isOffline,
    );
  }
}

final heldCartRepositoryProvider = Provider<HeldCartRepository>((ref) {
  final apiClient = ref.watch(posApiClientProvider);
  return RemoteHeldCartRepository(
    apiClient: apiClient,
    patchInvoker: (path, {data}) => apiClient.patch<Map<String, dynamic>>(path, data: data),
    config: ref.watch(posAppConfigProvider),
    tokenStorage: ref.watch(posTokenStorageProvider),
  );
});
