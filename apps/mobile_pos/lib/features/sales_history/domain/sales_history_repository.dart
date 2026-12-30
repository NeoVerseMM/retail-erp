import 'sales_history_models.dart';

abstract interface class SalesHistoryRepository {
  Future<PaginatedInvoices> listInvoices({
    String? branchId,
    InvoiceStatusValue? status,
    bool unpaidOnly = false,
    String? search,
    int page = 1,
    int limit = 30,
  });

  Future<InvoiceDetail> getInvoiceDetail(String invoiceId);

  Future<InvoicePrintData> getInvoicePrintData(String invoiceId);

  Future<PrintLogEntry> recordPrintLog({
    required String branchId,
    required String documentId,
    String documentType = 'INVOICE',
    int paperWidthMm = 80,
    String? reason,
    String? approvalToken,
  });

  Future<InvoiceDetail> voidInvoice({
    required String invoiceId,
    required String idempotencyKey,
    required String reason,
    String? approvalToken,
  });

  Future<PaginatedSalesReturns> listSalesReturns({
    String? branchId,
    String? invoiceId,
    int page = 1,
    int limit = 30,
  });

  Future<SalesReturnRecord> createSalesReturn({
    required String idempotencyKey,
    required String invoiceId,
    required String reason,
    required ReturnSettlementType settlementType,
    String? refundPaymentMethod,
    required List<SalesReturnLineInput> items,
    String? approvalToken,
  });
}
