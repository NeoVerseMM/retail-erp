import 'portal_models.dart';

abstract interface class PortalRepository {
  Future<PortalProfile> getProfile();

  Future<PortalPaginatedList<PortalInvoiceSummary>> listInvoices({
    String? status,
    bool unpaidOnly = false,
    int page = 1,
    int limit = 25,
  });

  Future<PortalInvoiceDetail> getInvoiceDetail(String id);

  Future<PortalPaginatedList<PortalReceiptSummary>> listReceipts({int page = 1, int limit = 25});

  Future<PortalReceiptDetail> getReceiptDetail(String id);

  Future<PortalLoyaltySummary> getLoyalty({int page = 1, int limit = 25});

  Future<void> deactivateOwnAccess({required String passcode, String? reason});
}
