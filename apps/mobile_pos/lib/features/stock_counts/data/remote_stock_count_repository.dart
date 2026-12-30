import '../../../core/network/pos_api_client.dart';
import '../domain/stock_count_models.dart';
import '../domain/stock_count_repository.dart';

class RemoteStockCountRepository implements StockCountRepository {
  const RemoteStockCountRepository({required this._apiClient});

  final PosApiClient _apiClient;

  @override
  Future<PaginatedStockCounts> listStockCounts({
    String? branchId,
    StockCountStatus? status,
    StockCountType? countType,
    String? search,
    int page = 1,
    int limit = 50,
  }) async {
    final trimmedBranch = branchId?.trim();
    final trimmedSearch = search?.trim();
    final response = await _apiClient.get<Map<String, dynamic>>(
      '/api/v1/stock-counts',
      queryParameters: <String, Object?>{
        'page': page,
        'limit': limit,
        if (trimmedBranch != null && trimmedBranch.isNotEmpty) 'branchId': trimmedBranch,
        if (status != null) 'status': status.apiValue,
        if (countType != null) 'countType': countType.apiValue,
        if (trimmedSearch != null && trimmedSearch.isNotEmpty) 'search': trimmedSearch,
      },
    );
    final body = response.data ?? const <String, dynamic>{};
    final rows = ((body['data'] as List<dynamic>?) ?? const <dynamic>[])
        .whereType<Map<String, dynamic>>()
        .map(StockCountSummary.fromJson)
        .toList(growable: false);
    final meta = StockCountPaginationMeta.fromJson(body['meta'] as Map<String, dynamic>?);
    return PaginatedStockCounts(data: rows, meta: meta);
  }

  @override
  Future<List<CycleCountCandidate>> getSuggestions({
    required String branchId,
    int limit = 50,
  }) async {
    final response = await _apiClient.get<dynamic>(
      '/api/v1/stock-counts/suggestions',
      queryParameters: <String, Object?>{'branchId': branchId.trim(), 'limit': limit},
    );
    final raw = response.data;
    final list = switch (raw) {
      final List<dynamic> items => items,
      final Map<String, dynamic> map when map['data'] is List<dynamic> =>
        map['data'] as List<dynamic>,
      _ => const <dynamic>[],
    };
    return list
        .whereType<Map<String, dynamic>>()
        .map(CycleCountCandidate.fromJson)
        .toList(growable: false);
  }

  @override
  Future<StockCountSummary> createStockCount({
    required String idempotencyKey,
    required String branchId,
    required StockCountType countType,
    required bool isBlind,
    List<String>? productIds,
    int? cycleLimit,
    String? title,
    String? notes,
  }) async {
    final cleanTitle = title?.trim();
    final cleanNotes = notes?.trim();
    final cleanProductIds = productIds
        ?.map((id) => id.trim())
        .where((id) => id.isNotEmpty)
        .toList(growable: false);

    final payload = <String, Object?>{
      'branchId': branchId.trim(),
      'countType': countType.apiValue,
      'isBlind': isBlind,
      if (cleanProductIds != null && cleanProductIds.isNotEmpty) 'productIds': cleanProductIds,
      'cycleLimit': ?cycleLimit,
      if (cleanTitle != null && cleanTitle.isNotEmpty) 'title': cleanTitle,
      if (cleanNotes != null && cleanNotes.isNotEmpty) 'notes': cleanNotes,
    };

    final response = await _apiClient.post<Map<String, dynamic>>(
      '/api/v1/stock-counts',
      idempotencyKey: idempotencyKey,
      data: payload,
    );
    return StockCountSummary.fromJson(response.data ?? const <String, dynamic>{});
  }

  static String _requireEncodedSegment(String value, String label) {
    final trimmed = value.trim();
    if (trimmed.isEmpty) {
      throw PosApiException(message: 'Invalid $label identifier.', statusCode: 400);
    }
    return Uri.encodeComponent(trimmed);
  }

  @override
  Future<StockCountSummary> getStockCountDetail(String stockCountId) async {
    final encodedId = _requireEncodedSegment(stockCountId, 'stock count');
    final response = await _apiClient.get<Map<String, dynamic>>('/api/v1/stock-counts/$encodedId');
    return StockCountSummary.fromJson(response.data ?? const <String, dynamic>{});
  }

  @override
  Future<PaginatedStockCountLines> listStockCountLines({
    required String stockCountId,
    int page = 1,
    int limit = 100,
    String? search,
    StockCountLineStatus? status,
    bool onlyWithVariance = false,
  }) async {
    final encodedId = _requireEncodedSegment(stockCountId, 'stock count');
    final trimmedSearch = search?.trim();
    final response = await _apiClient.get<Map<String, dynamic>>(
      '/api/v1/stock-counts/$encodedId/lines',
      queryParameters: <String, Object?>{
        'page': page,
        'limit': limit,
        if (trimmedSearch != null && trimmedSearch.isNotEmpty) 'search': trimmedSearch,
        if (status != null) 'status': status.apiValue,
        if (onlyWithVariance) 'onlyWithVariance': true,
      },
    );
    final body = response.data ?? const <String, dynamic>{};
    final rows = ((body['data'] as List<dynamic>?) ?? const <dynamic>[])
        .whereType<Map<String, dynamic>>()
        .map(StockCountLine.fromJson)
        .toList(growable: false);
    final meta = StockCountPaginationMeta.fromJson(body['meta'] as Map<String, dynamic>?);
    return PaginatedStockCountLines(data: rows, meta: meta);
  }

  @override
  Future<StockCountLine> recordLineCount({
    required String stockCountId,
    required String lineId,
    String? unitId,
    required String enteredQuantity,
    String? notes,
  }) async {
    final encodedCountId = _requireEncodedSegment(stockCountId, 'stock count');
    final encodedLineId = _requireEncodedSegment(lineId, 'stock count line');
    final trimmedUnitId = unitId?.trim();
    final trimmedNotes = notes?.trim();
    final payload = <String, Object?>{
      if (trimmedUnitId != null && trimmedUnitId.isNotEmpty) 'unitId': trimmedUnitId,
      'enteredQuantity': enteredQuantity.trim(),
      if (trimmedNotes != null && trimmedNotes.isNotEmpty) 'notes': trimmedNotes,
    };

    final response = await _apiClient.post<Map<String, dynamic>>(
      '/api/v1/stock-counts/$encodedCountId/lines/$encodedLineId/count',
      data: payload,
    );
    return StockCountLine.fromJson(response.data ?? const <String, dynamic>{});
  }

  @override
  Future<StockCountSummary> submitStockCount({
    required String stockCountId,
    required bool skipUncounted,
  }) async {
    final encodedId = _requireEncodedSegment(stockCountId, 'stock count');
    final response = await _apiClient.post<Map<String, dynamic>>(
      '/api/v1/stock-counts/$encodedId/submit',
      data: <String, Object?>{'skipUncounted': skipUncounted},
    );
    return StockCountSummary.fromJson(response.data ?? const <String, dynamic>{});
  }

  @override
  Future<StockCountSummary> requestRecount({
    required String stockCountId,
    required List<String> lineIds,
    required String reason,
  }) async {
    final encodedId = _requireEncodedSegment(stockCountId, 'stock count');
    final response = await _apiClient.post<Map<String, dynamic>>(
      '/api/v1/stock-counts/$encodedId/recount',
      data: <String, Object?>{'lineIds': lineIds, 'reason': reason.trim()},
    );
    return StockCountSummary.fromJson(response.data ?? const <String, dynamic>{});
  }

  @override
  Future<StockCountSummary> approveStockCount({
    required String idempotencyKey,
    required String stockCountId,
    String? notes,
    List<String>? skipLineIds,
  }) async {
    final encodedId = _requireEncodedSegment(stockCountId, 'stock count');
    final trimmedNotes = notes?.trim();
    final payload = <String, Object?>{
      if (trimmedNotes != null && trimmedNotes.isNotEmpty) 'notes': trimmedNotes,
      if (skipLineIds != null && skipLineIds.isNotEmpty) 'skipLineIds': skipLineIds,
    };
    final response = await _apiClient.post<Map<String, dynamic>>(
      '/api/v1/stock-counts/$encodedId/approve',
      idempotencyKey: idempotencyKey,
      data: payload,
    );
    return StockCountSummary.fromJson(response.data ?? const <String, dynamic>{});
  }

  @override
  Future<StockCountSummary> cancelStockCount({
    required String stockCountId,
    required String reason,
  }) async {
    final encodedId = _requireEncodedSegment(stockCountId, 'stock count');
    final response = await _apiClient.post<Map<String, dynamic>>(
      '/api/v1/stock-counts/$encodedId/cancel',
      data: <String, Object?>{'reason': reason.trim()},
    );
    return StockCountSummary.fromJson(response.data ?? const <String, dynamic>{});
  }
}
