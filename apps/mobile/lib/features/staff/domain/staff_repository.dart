import 'staff_models.dart';

abstract interface class StaffRepository {
  Future<StaffShopProfile?> getShopProfile();

  Future<List<StaffBranch>> listBranches();

  Future<List<StaffCategory>> listCategories();

  Future<List<StaffUnit>> listUnits();

  Future<List<StaffProduct>> listProducts({String? search});

  Future<List<StaffCustomer>> listCustomers({String? search});

  Future<List<InventoryBalanceItem>> listInventory({
    String? branchId,
    String? search,
    bool lowStockOnly = false,
  });

  Future<void> adjustStock({
    required String idempotencyKey,
    required String branchId,
    required String productId,
    required String reasonCode,
    required String quantityDelta,
    String? unitCost,
    String? notes,
  });

  Future<CalculatedCartPreview> calculateCart({
    required String branchId,
    required String customerId,
    required List<Map<String, Object?>> items,
  });

  Future<StaffCheckoutResponse> checkout({
    required String idempotencyKey,
    required Map<String, Object?> payload,
  });

  Future<List<StaffInvoiceSummary>> listInvoices({String? status});

  Future<StaffInvoiceDetail> getInvoiceDetail(String id);

  Future<List<StaffReceiptSummary>> listReceipts();

  Future<StaffReceiptDetail> getReceiptDetail(String id);
}
