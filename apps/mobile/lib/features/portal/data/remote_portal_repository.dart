import '../../../core/errors/app_failure.dart';
import '../../../core/network/api_client.dart';
import '../domain/portal_models.dart';
import '../domain/portal_repository.dart';

class RemotePortalRepository implements PortalRepository {
  RemotePortalRepository({required this._apiClient});

  final ApiClient _apiClient;

  @override
  Future<PortalProfile> getProfile() async {
    final response = await _apiClient.get<Map<String, dynamic>>('/api/v1/portal/me');
    return PortalProfile.fromJson(response.data ?? const <String, dynamic>{});
  }

  @override
  Future<PortalPaginatedList<PortalInvoiceSummary>> listInvoices({
    String? status,
    bool unpaidOnly = false,
    int page = 1,
    int limit = 25,
  }) async {
    final response = await _apiClient.get<Map<String, dynamic>>(
      '/api/v1/portal/invoices',
      queryParameters: <String, Object?>{
        'page': page,
        'limit': limit,
        'sortOrder': 'desc',
        if (status != null && status.isNotEmpty) 'status': status,
        if (unpaidOnly) 'unpaidOnly': true,
      },
    );
    final body = response.data ?? const <String, dynamic>{};
    final rawList = (body['data'] as List<dynamic>?) ?? const <dynamic>[];
    final items = rawList
        .whereType<Map<String, dynamic>>()
        .map(PortalInvoiceSummary.fromJson)
        .toList(growable: false);
    final meta = PortalPageMeta.fromJson(
      body['meta'] as Map<String, dynamic>?,
      fallbackPage: page,
      fallbackLimit: limit,
      fallbackItemCount: items.length,
    );
    return PortalPaginatedList<PortalInvoiceSummary>(items: items, meta: meta);
  }

  @override
  Future<PortalInvoiceDetail> getInvoiceDetail(String id) async {
    final trimmed = id.trim();
    if (trimmed.isEmpty) {
      throw const ValidationFailure(message: 'Invalid invoice identifier.');
    }
    final encoded = Uri.encodeComponent(trimmed);
    final response = await _apiClient.get<Map<String, dynamic>>('/api/v1/portal/invoices/$encoded');
    return PortalInvoiceDetail.fromJson(response.data ?? const <String, dynamic>{});
  }

  @override
  Future<PortalPaginatedList<PortalReceiptSummary>> listReceipts({
    int page = 1,
    int limit = 25,
  }) async {
    final response = await _apiClient.get<Map<String, dynamic>>(
      '/api/v1/portal/receipts',
      queryParameters: <String, Object?>{'page': page, 'limit': limit, 'sortOrder': 'desc'},
    );
    final body = response.data ?? const <String, dynamic>{};
    final rawList = (body['data'] as List<dynamic>?) ?? const <dynamic>[];
    final items = rawList
        .whereType<Map<String, dynamic>>()
        .map(PortalReceiptSummary.fromJson)
        .toList(growable: false);
    final meta = PortalPageMeta.fromJson(
      body['meta'] as Map<String, dynamic>?,
      fallbackPage: page,
      fallbackLimit: limit,
      fallbackItemCount: items.length,
    );
    return PortalPaginatedList<PortalReceiptSummary>(items: items, meta: meta);
  }

  @override
  Future<PortalReceiptDetail> getReceiptDetail(String id) async {
    final trimmed = id.trim();
    if (trimmed.isEmpty) {
      throw const ValidationFailure(message: 'Invalid receipt identifier.');
    }
    final encoded = Uri.encodeComponent(trimmed);
    final response = await _apiClient.get<Map<String, dynamic>>('/api/v1/portal/receipts/$encoded');
    return PortalReceiptDetail.fromJson(response.data ?? const <String, dynamic>{});
  }

  @override
  Future<PortalLoyaltySummary> getLoyalty({int page = 1, int limit = 25}) async {
    final response = await _apiClient.get<Map<String, dynamic>>(
      '/api/v1/portal/loyalty',
      queryParameters: <String, Object?>{'page': page, 'limit': limit},
    );
    return PortalLoyaltySummary.fromJson(response.data ?? const <String, dynamic>{});
  }

  @override
  Future<void> deactivateOwnAccess({required String passcode, String? reason}) async {
    await _apiClient.post<Map<String, dynamic>>(
      '/api/v1/portal/me/deactivate-access',
      data: <String, Object?>{
        'passcode': passcode.trim(),
        if (reason != null && reason.trim().isNotEmpty) 'reason': reason.trim(),
      },
    );
  }
}
