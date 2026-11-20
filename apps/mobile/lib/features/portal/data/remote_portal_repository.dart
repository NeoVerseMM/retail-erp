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
  Future<List<PortalInvoiceSummary>> listInvoices({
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
    final rawList = (response.data?['data'] as List<dynamic>?) ?? const <dynamic>[];
    return rawList
        .whereType<Map<String, dynamic>>()
        .map(PortalInvoiceSummary.fromJson)
        .toList(growable: false);
  }

  @override
  Future<PortalInvoiceDetail> getInvoiceDetail(String id) async {
    final response = await _apiClient.get<Map<String, dynamic>>('/api/v1/portal/invoices/$id');
    return PortalInvoiceDetail.fromJson(response.data ?? const <String, dynamic>{});
  }

  @override
  Future<List<PortalReceiptSummary>> listReceipts({int page = 1, int limit = 25}) async {
    final response = await _apiClient.get<Map<String, dynamic>>(
      '/api/v1/portal/receipts',
      queryParameters: <String, Object?>{'page': page, 'limit': limit, 'sortOrder': 'desc'},
    );
    final rawList = (response.data?['data'] as List<dynamic>?) ?? const <dynamic>[];
    return rawList
        .whereType<Map<String, dynamic>>()
        .map(PortalReceiptSummary.fromJson)
        .toList(growable: false);
  }

  @override
  Future<PortalReceiptDetail> getReceiptDetail(String id) async {
    final response = await _apiClient.get<Map<String, dynamic>>('/api/v1/portal/receipts/$id');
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
}
