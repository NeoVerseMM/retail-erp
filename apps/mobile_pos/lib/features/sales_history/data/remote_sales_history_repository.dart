import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:uuid/uuid.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart';

import '../../../core/config/pos_app_config.dart';
import '../../../core/network/pos_api_client.dart';
import '../domain/sales_history_models.dart';
import '../domain/sales_history_repository.dart';

/// Optional transport callback allowing Wave 2 `PosApiClient` upgrades (or tests)
/// to inject extra HTTP headers such as `x-approval-token` on authenticated POSTs.
typedef SalesHistoryPostWithHeaders = Future<Response<Map<String, dynamic>>> Function(
  String path, {
  Object? data,
  String? idempotencyKey,
  Map<String, String>? headers,
});

class RemoteSalesHistoryRepository implements SalesHistoryRepository {
  RemoteSalesHistoryRepository({
    required this._apiClient,
    this._postWithHeaders,
    this._appConfig,
    this._tokenStorage,
    this._approvalDio,
    Uuid? uuid,
  }) : _uuid = uuid ?? const Uuid();

  static const String approvalTokenHeader = 'x-approval-token';

  final PosApiClient _apiClient;
  final SalesHistoryPostWithHeaders? _postWithHeaders;
  final PosAppConfig? _appConfig;
  final TokenStorage? _tokenStorage;
  final Dio? _approvalDio;
  final Uuid _uuid;

  Future<Response<Map<String, dynamic>>> _postWithOptionalApproval(
    String path, {
    required Object data,
    String? idempotencyKey,
    String? approvalToken,
  }) async {
    final trimmedToken = approvalToken?.trim();
    if (trimmedToken == null || trimmedToken.isEmpty) {
      return _apiClient.post<Map<String, dynamic>>(
        path,
        data: data,
        idempotencyKey: idempotencyKey,
      );
    }

    final extraHeaders = <String, String>{approvalTokenHeader: trimmedToken};
    if (_postWithHeaders != null) {
      return _postWithHeaders(
        path,
        data: data,
        idempotencyKey: idempotencyKey,
        headers: extraHeaders,
      );
    }

    final dio = _approvalDio ?? _buildApprovalDio();
    final headers = <String, Object?>{
      'Accept': 'application/json',
      'x-client-platform': 'mobile',
      'x-request-id': _uuid.v4(),
      approvalTokenHeader: trimmedToken,
      if (idempotencyKey != null && idempotencyKey.isNotEmpty) 'Idempotency-Key': idempotencyKey,
    };

    if (_tokenStorage != null) {
      final tokens = await _tokenStorage.readTokens();
      if (tokens != null && tokens.accessToken.isNotEmpty) {
        headers['Authorization'] = 'Bearer ${tokens.accessToken}';
      }
    }

    try {
      return await dio.post<Map<String, dynamic>>(
        path,
        data: data,
        options: Options(headers: headers),
      );
    } on DioException catch (err) {
      throw _mapDioError(err);
    }
  }

  Dio _buildApprovalDio() {
    final cfg = _appConfig ?? PosAppConfig.fromEnvironment();
    return Dio(
      BaseOptions(
        baseUrl: cfg.apiBaseUrl,
        connectTimeout: cfg.connectTimeout,
        sendTimeout: kIsWeb ? null : cfg.sendTimeout,
        receiveTimeout: cfg.receiveTimeout,
        headers: const <String, Object?>{
          'Accept': 'application/json',
          'x-client-platform': 'mobile',
        },
      ),
    );
  }

  PosApiException _mapDioError(DioException err) {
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
        ? 'No internet connection. Please try again when online.'
        : 'Request failed. Please try again.';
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

  @override
  Future<PaginatedInvoices> listInvoices({
    String? branchId,
    InvoiceStatusValue? status,
    bool unpaidOnly = false,
    String? search,
    int page = 1,
    int limit = 30,
  }) async {
    final trimmedBranch = branchId?.trim();
    final trimmedSearch = search?.trim();
    final response = await _apiClient.get<Map<String, dynamic>>(
      '/api/v1/invoices',
      queryParameters: <String, Object?>{
        'page': page,
        'limit': limit,
        if (trimmedBranch != null && trimmedBranch.isNotEmpty) 'branchId': trimmedBranch,
        if (status != null) 'status': status.apiValue,
        if (unpaidOnly) 'unpaidOnly': true,
        if (trimmedSearch != null && trimmedSearch.isNotEmpty) 'search': trimmedSearch,
      },
    );
    final body = response.data ?? const <String, dynamic>{};
    final rows = ((body['data'] as List<dynamic>?) ?? const <dynamic>[])
        .whereType<Map<String, dynamic>>()
        .map(InvoiceSummary.fromJson)
        .toList(growable: false);
    final meta = SalesHistoryPaginationMeta.fromJson(body['meta'] as Map<String, dynamic>?);
    return PaginatedInvoices(data: rows, meta: meta);
  }

  @override
  Future<InvoiceDetail> getInvoiceDetail(String invoiceId) async {
    final trimmed = invoiceId.trim();
    if (trimmed.isEmpty) {
      throw const PosApiException(message: 'Invalid invoice identifier.', statusCode: 400);
    }
    final response = await _apiClient.get<Map<String, dynamic>>(
      '/api/v1/invoices/${Uri.encodeComponent(trimmed)}',
    );
    return InvoiceDetail.fromJson(response.data ?? const <String, dynamic>{});
  }

  @override
  Future<InvoicePrintData> getInvoicePrintData(String invoiceId) async {
    final trimmed = invoiceId.trim();
    if (trimmed.isEmpty) {
      throw const PosApiException(message: 'Invalid invoice identifier.', statusCode: 400);
    }
    final response = await _apiClient.get<Map<String, dynamic>>(
      '/api/v1/invoices/${Uri.encodeComponent(trimmed)}/print-data',
    );
    return InvoicePrintData.fromJson(response.data ?? const <String, dynamic>{});
  }

  @override
  Future<PrintLogEntry> recordPrintLog({
    required String branchId,
    required String documentId,
    String documentType = 'INVOICE',
    int paperWidthMm = 80,
    String? reason,
    String? approvalToken,
  }) async {
    final cleanReason = reason?.trim();
    final cleanToken = approvalToken?.trim();
    final payload = <String, Object?>{
      'branchId': branchId.trim(),
      'documentType': documentType.trim().toUpperCase(),
      'documentId': documentId.trim(),
      'paperWidthMm': paperWidthMm,
      if (cleanReason != null && cleanReason.isNotEmpty) 'reason': cleanReason,
    };

    final response = await _postWithOptionalApproval(
      '/api/v1/print-logs',
      data: payload,
      approvalToken: cleanToken,
    );
    return PrintLogEntry.fromJson(response.data ?? const <String, dynamic>{});
  }

  @override
  Future<InvoiceDetail> voidInvoice({
    required String invoiceId,
    required String idempotencyKey,
    required String reason,
    String? approvalToken,
  }) async {
    final trimmed = invoiceId.trim();
    if (trimmed.isEmpty) {
      throw const PosApiException(message: 'Invalid invoice identifier.', statusCode: 400);
    }
    final response = await _postWithOptionalApproval(
      '/api/v1/invoices/${Uri.encodeComponent(trimmed)}/void',
      idempotencyKey: idempotencyKey,
      approvalToken: approvalToken,
      data: <String, Object?>{'reason': reason.trim()},
    );
    return InvoiceDetail.fromJson(response.data ?? const <String, dynamic>{});
  }

  @override
  Future<PaginatedSalesReturns> listSalesReturns({
    String? branchId,
    String? invoiceId,
    int page = 1,
    int limit = 30,
  }) async {
    final trimmedBranch = branchId?.trim();
    final trimmedInvoice = invoiceId?.trim();
    final response = await _apiClient.get<Map<String, dynamic>>(
      '/api/v1/sales-returns',
      queryParameters: <String, Object?>{
        'page': page,
        'limit': limit,
        if (trimmedBranch != null && trimmedBranch.isNotEmpty) 'branchId': trimmedBranch,
        if (trimmedInvoice != null && trimmedInvoice.isNotEmpty) 'invoiceId': trimmedInvoice,
      },
    );
    final body = response.data ?? const <String, dynamic>{};
    final rows = ((body['data'] as List<dynamic>?) ?? const <dynamic>[])
        .whereType<Map<String, dynamic>>()
        .map(SalesReturnRecord.fromJson)
        .toList(growable: false);
    final meta = SalesHistoryPaginationMeta.fromJson(body['meta'] as Map<String, dynamic>?);
    return PaginatedSalesReturns(data: rows, meta: meta);
  }

  @override
  Future<SalesReturnRecord> createSalesReturn({
    required String idempotencyKey,
    required String invoiceId,
    required String reason,
    required ReturnSettlementType settlementType,
    String? refundPaymentMethod,
    required List<SalesReturnLineInput> items,
    String? approvalToken,
  }) async {
    final cleanRefundMethod = refundPaymentMethod?.trim().toUpperCase();
    final payload = <String, Object?>{
      'invoiceId': invoiceId.trim(),
      'reason': reason.trim(),
      'settlementType': settlementType.apiValue,
      if (settlementType == ReturnSettlementType.cashRefund &&
          cleanRefundMethod != null &&
          cleanRefundMethod.isNotEmpty)
        'refundPaymentMethod': cleanRefundMethod,
      'items': items.map((line) => line.toApiJson()).toList(growable: false),
    };

    final response = await _postWithOptionalApproval(
      '/api/v1/sales-returns',
      idempotencyKey: idempotencyKey,
      approvalToken: approvalToken,
      data: payload,
    );
    return SalesReturnRecord.fromJson(response.data ?? const <String, dynamic>{});
  }
}
