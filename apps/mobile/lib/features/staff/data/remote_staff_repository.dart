import '../../../core/network/api_client.dart';
import '../domain/staff_models.dart';
import '../domain/staff_repository.dart';

class RemoteStaffRepository implements StaffRepository {
  RemoteStaffRepository({required this._apiClient});

  final ApiClient _apiClient;

  @override
  Future<StaffShopProfile?> getShopProfile() async {
    final response = await _apiClient.get<Map<String, dynamic>>('/api/v1/settings/shop-profile');
    final data = response.data;
    if (data == null || data.isEmpty) {
      return null;
    }
    return StaffShopProfile.fromJson(data);
  }

  @override
  Future<List<StaffBranch>> listBranches() async {
    final response = await _apiClient.get<Map<String, dynamic>>(
      '/api/v1/branches',
      queryParameters: const <String, Object?>{'page': 1, 'limit': 100, 'sortOrder': 'asc'},
    );
    final raw = (response.data?['data'] as List<dynamic>?) ?? const <dynamic>[];
    return raw.whereType<Map<String, dynamic>>().map(StaffBranch.fromJson).toList(growable: false);
  }

  @override
  Future<List<StaffCategory>> listCategories() async {
    final response = await _apiClient.get<Map<String, dynamic>>(
      '/api/v1/categories',
      queryParameters: const <String, Object?>{'page': 1, 'limit': 100, 'sortOrder': 'asc'},
    );
    final raw = (response.data?['data'] as List<dynamic>?) ?? const <dynamic>[];
    return raw
        .whereType<Map<String, dynamic>>()
        .map(StaffCategory.fromJson)
        .toList(growable: false);
  }

  @override
  Future<List<StaffUnit>> listUnits() async {
    final response = await _apiClient.get<Map<String, dynamic>>(
      '/api/v1/units',
      queryParameters: const <String, Object?>{'page': 1, 'limit': 100, 'sortOrder': 'asc'},
    );
    final raw = (response.data?['data'] as List<dynamic>?) ?? const <dynamic>[];
    return raw.whereType<Map<String, dynamic>>().map(StaffUnit.fromJson).toList(growable: false);
  }

  @override
  Future<List<StaffProduct>> listProducts({String? search}) async {
    final response = await _apiClient.get<Map<String, dynamic>>(
      '/api/v1/products',
      queryParameters: <String, Object?>{
        'page': 1,
        'limit': 50,
        'sortOrder': 'asc',
        'includeArchived': false,
        if (search != null && search.trim().isNotEmpty) 'search': search.trim(),
      },
    );
    final raw = (response.data?['data'] as List<dynamic>?) ?? const <dynamic>[];
    return raw.whereType<Map<String, dynamic>>().map(StaffProduct.fromJson).toList(growable: false);
  }

  @override
  Future<List<StaffCustomer>> listCustomers({String? search}) async {
    final response = await _apiClient.get<Map<String, dynamic>>(
      '/api/v1/customers',
      queryParameters: <String, Object?>{
        'page': 1,
        'limit': 50,
        'sortOrder': 'asc',
        'includeArchived': false,
        if (search != null && search.trim().isNotEmpty) 'search': search.trim(),
      },
    );
    final raw = (response.data?['data'] as List<dynamic>?) ?? const <dynamic>[];
    return raw
        .whereType<Map<String, dynamic>>()
        .map(StaffCustomer.fromJson)
        .toList(growable: false);
  }

  @override
  Future<List<InventoryBalanceItem>> listInventory({
    String? branchId,
    String? search,
    bool lowStockOnly = false,
  }) async {
    final response = await _apiClient.get<Map<String, dynamic>>(
      '/api/v1/inventory',
      queryParameters: <String, Object?>{
        'page': 1,
        'limit': 50,
        'sortOrder': 'asc',
        if (branchId != null && branchId.isNotEmpty) 'branchId': branchId,
        if (search != null && search.trim().isNotEmpty) 'search': search.trim(),
        if (lowStockOnly) 'lowStockOnly': true,
      },
    );
    final raw = (response.data?['data'] as List<dynamic>?) ?? const <dynamic>[];
    return raw
        .whereType<Map<String, dynamic>>()
        .map(InventoryBalanceItem.fromJson)
        .toList(growable: false);
  }

  @override
  Future<void> adjustStock({
    required String idempotencyKey,
    required String branchId,
    required String productId,
    required String reasonCode,
    required String quantityDelta,
    String? unitCost,
    String? notes,
  }) async {
    await _apiClient.post<Map<String, dynamic>>(
      '/api/v1/stock-adjustments',
      idempotencyKey: idempotencyKey,
      data: <String, Object?>{
        'branchId': branchId,
        'productId': productId,
        'reasonCode': reasonCode,
        'quantityDelta': quantityDelta,
        if (unitCost != null && unitCost.trim().isNotEmpty) 'unitCost': unitCost.trim(),
        if (notes != null && notes.trim().isNotEmpty) 'notes': notes.trim(),
      },
    );
  }

  @override
  Future<CalculatedCartPreview> calculateCart({
    required String branchId,
    required String customerId,
    required List<Map<String, Object?>> items,
  }) async {
    final response = await _apiClient.post<Map<String, dynamic>>(
      '/api/v1/sales/calculate',
      data: <String, Object?>{'branchId': branchId, 'customerId': customerId, 'items': items},
    );
    return CalculatedCartPreview.fromJson(response.data ?? const <String, dynamic>{});
  }

  @override
  Future<StaffCheckoutResponse> checkout({
    required String idempotencyKey,
    required Map<String, Object?> payload,
  }) async {
    final response = await _apiClient.post<Map<String, dynamic>>(
      '/api/v1/sales/checkout',
      idempotencyKey: idempotencyKey,
      data: payload,
    );
    return StaffCheckoutResponse.fromJson(response.data ?? const <String, dynamic>{});
  }

  @override
  Future<List<StaffInvoiceSummary>> listInvoices({String? status}) async {
    final response = await _apiClient.get<Map<String, dynamic>>(
      '/api/v1/invoices',
      queryParameters: <String, Object?>{
        'page': 1,
        'limit': 30,
        'sortOrder': 'desc',
        if (status != null && status.isNotEmpty) 'status': status,
      },
    );
    final raw = (response.data?['data'] as List<dynamic>?) ?? const <dynamic>[];
    return raw
        .whereType<Map<String, dynamic>>()
        .map(StaffInvoiceSummary.fromJson)
        .toList(growable: false);
  }

  @override
  Future<StaffInvoiceDetail> getInvoiceDetail(String id) async {
    final response = await _apiClient.get<Map<String, dynamic>>('/api/v1/invoices/$id');
    return StaffInvoiceDetail.fromJson(response.data ?? const <String, dynamic>{});
  }

  @override
  Future<List<StaffReceiptSummary>> listReceipts() async {
    final response = await _apiClient.get<Map<String, dynamic>>(
      '/api/v1/receipts',
      queryParameters: const <String, Object?>{'page': 1, 'limit': 30, 'sortOrder': 'desc'},
    );
    final raw = (response.data?['data'] as List<dynamic>?) ?? const <dynamic>[];
    return raw
        .whereType<Map<String, dynamic>>()
        .map(StaffReceiptSummary.fromJson)
        .toList(growable: false);
  }

  @override
  Future<StaffReceiptDetail> getReceiptDetail(String id) async {
    final response = await _apiClient.get<Map<String, dynamic>>('/api/v1/receipts/$id');
    return StaffReceiptDetail.fromJson(response.data ?? const <String, dynamic>{});
  }
}
