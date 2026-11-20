import 'portal_models.dart';

abstract interface class PortalRepository {
  Future<PortalProfile> getProfile();

  Future<List<PortalInvoiceSummary>> listInvoices({
    String? status,
    bool unpaidOnly = false,
    int page = 1,
    int limit = 25,
  });

  Future<PortalInvoiceDetail> getInvoiceDetail(String id);

  Future<List<PortalReceiptSummary>> listReceipts({int page = 1, int limit = 25});

  Future<PortalReceiptDetail> getReceiptDetail(String id);

  Future<PortalLoyaltySummary> getLoyalty({int page = 1, int limit = 25});
}
