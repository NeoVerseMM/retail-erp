import 'stock_count_models.dart';

abstract interface class StockCountRepository {
  Future<PaginatedStockCounts> listStockCounts({
    String? branchId,
    StockCountStatus? status,
    StockCountType? countType,
    String? search,
    int page = 1,
    int limit = 50,
  });

  Future<List<CycleCountCandidate>> getSuggestions({required String branchId, int limit = 50});

  Future<StockCountSummary> createStockCount({
    required String idempotencyKey,
    required String branchId,
    required StockCountType countType,
    required bool isBlind,
    List<String>? productIds,
    int? cycleLimit,
    String? title,
    String? notes,
  });

  Future<StockCountSummary> getStockCountDetail(String stockCountId);

  Future<PaginatedStockCountLines> listStockCountLines({
    required String stockCountId,
    int page = 1,
    int limit = 100,
    String? search,
    StockCountLineStatus? status,
    bool onlyWithVariance = false,
  });

  Future<StockCountLine> recordLineCount({
    required String stockCountId,
    required String lineId,
    String? unitId,
    required String enteredQuantity,
    String? notes,
  });

  Future<StockCountSummary> submitStockCount({
    required String stockCountId,
    required bool skipUncounted,
  });

  Future<StockCountSummary> requestRecount({
    required String stockCountId,
    required List<String> lineIds,
    required String reason,
  });

  Future<StockCountSummary> approveStockCount({
    required String idempotencyKey,
    required String stockCountId,
    String? notes,
    List<String>? skipLineIds,
  });

  Future<StockCountSummary> cancelStockCount({
    required String stockCountId,
    required String reason,
  });
}
