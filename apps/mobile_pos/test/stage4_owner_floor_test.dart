import 'package:decimal/decimal.dart';
import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart';
import 'package:vela_pos/core/config/pos_app_config.dart';
import 'package:vela_pos/core/network/pos_api_client.dart';
import 'package:vela_pos/features/auth/domain/staff_auth_models.dart';
import 'package:vela_pos/features/owner_console/data/remote_owner_dashboard_repository.dart';
import 'package:vela_pos/features/owner_console/domain/owner_dashboard_models.dart';
import 'package:vela_pos/features/owner_console/domain/owner_dashboard_repository.dart';
import 'package:vela_pos/features/owner_console/presentation/owner_dashboard_controller.dart';
import 'package:vela_pos/features/owner_console/presentation/owner_dashboard_screen.dart';
import 'package:vela_pos/features/sales_history/data/remote_sales_history_repository.dart';
import 'package:vela_pos/features/sales_history/domain/sales_history_models.dart';
import 'package:vela_pos/features/sales_history/domain/sales_history_repository.dart';
import 'package:vela_pos/features/sales_history/presentation/sales_history_controller.dart';
import 'package:vela_pos/features/sales_history/presentation/sales_history_view.dart';
import 'package:vela_pos/features/stock_counts/data/remote_stock_count_repository.dart';
import 'package:vela_pos/features/stock_counts/domain/stock_count_models.dart';
import 'package:vela_pos/features/stock_counts/domain/stock_count_repository.dart';
import 'package:vela_pos/features/stock_counts/presentation/stock_counts_controller.dart';
import 'package:vela_pos/features/stock_counts/presentation/stock_counts_view.dart';

Future<InMemoryTokenStorage> _seededTokenStorage() async {
  final storage = InMemoryTokenStorage();
  await storage.writeTokens(accessToken: 'test-access-token', refreshToken: 'test-refresh-token');
  return storage;
}

const _ownerSession = StaffSession(
  actorType: 'STAFF',
  audience: 'retail-erp:staff',
  userId: 'user-owner-1',
  fullName: 'U Kyaw Owner',
  email: 'owner@duwunstar.com',
  tenantId: 'tenant-duwunstar',
  domainCode: 'DUWUNSTAR',
  shopName: 'Duwun Star Main',
  defaultCurrency: 'MMK',
  currencyScale: 0,
  branchId: '01930000-0000-7000-8000-000000000001',
  allowedBranchIds: <String>[
    '01930000-0000-7000-8000-000000000001',
    '01930000-0000-7000-8000-000000000002',
  ],
  maxDiscountPercent: '25',
  permissions: <String>[
    'reports.read',
    'inventory.read',
    'inventory.count',
    'inventory.count.manage',
    'inventory.adjust.approve',
    'invoices.read',
    'invoices.void',
    'receipts.read',
    'receipts.reprint',
  ],
);

const _cashierSession = StaffSession(
  actorType: 'STAFF',
  audience: 'retail-erp:staff',
  userId: 'user-cashier-1',
  fullName: 'Su Su Cashier',
  email: 'cashier@duwunstar.com',
  tenantId: 'tenant-duwunstar',
  domainCode: 'DUWUNSTAR',
  shopName: 'Duwun Star Main',
  defaultCurrency: 'MMK',
  currencyScale: 0,
  branchId: '01930000-0000-7000-8000-000000000001',
  allowedBranchIds: <String>['01930000-0000-7000-8000-000000000001'],
  maxDiscountPercent: '5',
  permissions: <String>['sales.create', 'inventory.read', 'invoices.read', 'receipts.read'],
);

Map<String, dynamic> _sampleOwnerDashboardJson() => <String, dynamic>{
  'currency': 'MMK',
  'currencyScale': 0,
  'timezone': 'Asia/Yangon',
  'businessDate': '2026-12-29',
  'branchId': '01930000-0000-7000-8000-000000000001',
  'sales': <String, dynamic>{
    'invoiceCount': 18,
    'grossSales': '1250000',
    'refundsTotal': '50000',
    'netSales': '1200000',
    'cashSales': '700000',
    'mmqrSales': '150000',
    'kpaySales': '250000',
    'digitalSales': '400000',
    'otherSales': '0',
    'creditSales': '100000',
    'customerCollections': '85000',
    'expensesTotal': '45000',
    'cashExpensesTotal': '30000',
  },
  'cashControl': <String, dynamic>{
    'openSessionsCount': 1,
    'closedSessionsCount': 1,
    'unreviewedSessionCount': 1,
    'totalCashVariance': '-2500',
    'closingStatus': 'PARTIAL',
    'closings': <Map<String, dynamic>>[
      <String, dynamic>{
        'id': 'closing-1',
        'branchId': '01930000-0000-7000-8000-000000000001',
        'branchName': 'Main Electrical Shop',
        'closingNumber': 'DC-2026-0042',
        'status': 'CONFIRMED',
        'cashVariance': '-2500',
      },
    ],
  },
  'inventory': <String, dynamic>{
    'totalSkus': 412,
    'totalWacValue': '18450000',
    'lowStockCount': 9,
    'outOfStockCount': 3,
    'pendingAdjustmentCount': 2,
    'openStockCountCount': 1,
  },
  'credit': <String, dynamic>{
    'totalOpenAr': '3200000',
    'overdueArTotal': '640000',
    'overdueInvoiceCount': 4,
    'totalOpenAp': '4800000',
    'overdueApTotal': '920000',
    'dueIn7DaysApTotal': '1150000',
    'overdueSupplierCount': 2,
    'pendingPurchaseApprovalsCount': 1,
  },
  'sessions': <Map<String, dynamic>>[
    <String, dynamic>{
      'sessionId': 'sess-1',
      'sessionNumber': 'CS-2026-0101',
      'branchName': 'Main Electrical Shop',
      'drawerCode': 'DRW-01',
      'drawerName': 'Front Counter 1',
      'cashierName': 'Su Su Cashier',
      'status': 'CLOSED',
      'openingFloat': '100000',
      'expectedClosingCash': '770000',
      'actualClosingCash': '767500',
      'cashVariance': '-2500',
      'varianceReason': 'Short change on wire order',
      'openedAt': '2026-12-29T02:30:00Z',
      'closedAt': '2026-12-29T10:30:00Z',
    },
  ],
  'alerts': <Map<String, dynamic>>[
    <String, dynamic>{
      'id': 'alert-1',
      'severity': 'CRITICAL',
      'category': 'CASH_VARIANCE',
      'title': 'Cash Drawer Shortage',
      'detail': 'Front Counter 1 is short by -2,500 MMK.',
      'route': '/admin/cash-sessions',
    },
    <String, dynamic>{
      'id': 'alert-2',
      'severity': 'WARNING',
      'category': 'OVERDUE_AP',
      'title': 'Supplier Invoices Overdue',
      'detail': '2 suppliers have overdue payables totalling 920,000 MMK.',
      'route': '/admin/suppliers',
    },
    <String, dynamic>{
      'id': 'alert-3',
      'severity': 'INFO',
      'category': 'LOW_STOCK',
      'title': 'Cycle Count Scheduled',
      'detail': '1 open stock count waiting for completion.',
      'route': '/admin/stock-counts',
    },
  ],
};

StockCountSummary _makeStockCountSummary({
  String id = 'sc-1',
  StockCountStatus status = StockCountStatus.inProgress,
  bool isBlind = true,
  bool blindMasked = true,
  bool makerCheckerBlocked = false,
  int totalLines = 4,
  int countedLines = 2,
  int pendingLines = 2,
}) => StockCountSummary(
  id: id,
  tenantId: 'tenant-duwunstar',
  branchId: '01930000-0000-7000-8000-000000000001',
  branchCode: 'MAIN',
  branchName: 'Main Electrical Shop',
  countNumber: 'SC-2026-00012',
  countType: StockCountType.cycle,
  status: status,
  isBlind: isBlind,
  blindMasked: blindMasked,
  title: 'Morning Copper & LED Count',
  createdById: 'user-owner-1',
  createdByName: 'U Kyaw Owner',
  totalLines: totalLines,
  pendingLines: pendingLines,
  countedLines: countedLines,
  recountLines: 0,
  skippedLines: 0,
  adjustedLines: 0,
  varianceLines: blindMasked ? null : 1,
  makerCheckerBlocked: makerCheckerBlocked,
  createdAt: '2026-12-29T03:00:00Z',
  updatedAt: '2026-12-29T03:15:00Z',
);

StockCountLine _makeStockCountLine({
  String id = 'line-1',
  bool blindMasked = true,
  StockCountLineStatus status = StockCountLineStatus.pending,
  String? enteredQuantity,
  String? countedBaseQuantity,
  String? varianceBaseQuantity,
}) => StockCountLine(
  id: id,
  stockCountId: 'sc-1',
  productId: 'prod-cable',
  sku: 'CBL-25',
  productName: 'Copper Wire 2.5mm',
  productNameSecondary: 'ကြေးဝါယာကြိုး ၂.၅မမ',
  baseUnitId: 'unit-m',
  baseUnitCode: 'MTR',
  baseUnitAllowsDecimal: true,
  status: status,
  systemQuantitySnapshot: blindMasked ? null : '50.0000',
  liveQuantityOnHand: blindMasked ? null : '50.0000',
  unitCostSnapshot: blindMasked ? null : '2000.0000',
  countedUnitId: enteredQuantity != null ? 'unit-m' : null,
  countedUnitCode: enteredQuantity != null ? 'MTR' : null,
  enteredQuantity: enteredQuantity,
  countedBaseQuantity: countedBaseQuantity,
  varianceBaseQuantity: blindMasked ? null : varianceBaseQuantity,
  varianceValue: blindMasked ? null : (varianceBaseQuantity != null ? '-4000.00' : null),
  availableUnits: const <StockCountUnitOption>[
    StockCountUnitOption(
      unitId: 'unit-m',
      unitCode: 'MTR',
      unitName: 'Meter',
      allowsDecimal: true,
      factorToBase: '1',
      isBaseUnit: true,
    ),
    StockCountUnitOption(
      unitId: 'unit-roll',
      unitCode: 'ROLL',
      unitName: 'Roll (100m)',
      allowsDecimal: false,
      factorToBase: '100',
      isBaseUnit: false,
    ),
  ],
);

InvoiceDetail _makeInvoiceDetail({
  String id = '01930000-0000-7000-8000-000000000101',
  InvoiceStatusValue status = InvoiceStatusValue.finalized,
  String paidTotal = '0.00',
  String outstandingAmount = '14000.00',
}) => InvoiceDetail(
  id: id,
  tenantId: 'tenant-duwunstar',
  branchId: '01930000-0000-7000-8000-000000000001',
  branchCode: 'MAIN',
  branchName: 'Main Electrical Shop',
  customerId: 'cust-1',
  customerCode: 'CUST-0001',
  customerName: 'U Aung Contractor',
  invoiceNumber: 'INV-2026-00088',
  sourceType: 'LIVE_SALE',
  status: status,
  issuedAt: '2026-12-29T04:00:00Z',
  finalizedAt: '2026-12-29T04:00:00Z',
  subtotal: '14000.00',
  discountTotal: '0.00',
  taxTotal: '0.00',
  grandTotal: '14000.00',
  paidTotal: paidTotal,
  creditedTotal: '0.00',
  returnedTotal: '0.00',
  outstandingAmount: outstandingAmount,
  createdById: 'user-cashier-1',
  cashierName: 'Su Su Cashier',
  createdAt: '2026-12-29T04:00:00Z',
  updatedAt: '2026-12-29T04:00:00Z',
  items: const <InvoiceItem>[
    InvoiceItem(
      id: 'item-a',
      productId: 'prod-1',
      descriptionSnapshot: '12W LED Bulb',
      unitId: 'unit-pcs',
      unitCode: 'PCS',
      unitAllowsDecimal: false,
      quantity: '2.0000',
      conversionFactor: '1.000000',
      baseQuantity: '2.0000000000',
      catalogUnitPrice: '4500.00',
      actualUnitPrice: '4500.00',
      discountAmount: '0.00',
      taxRate: '0.00',
      taxAmount: '0.00',
      lineTotal: '9000.00',
    ),
    InvoiceItem(
      id: 'item-b',
      productId: 'prod-2',
      descriptionSnapshot: 'Copper Wire 2.5mm',
      unitId: 'unit-m',
      unitCode: 'MTR',
      unitAllowsDecimal: true,
      quantity: '2.0000',
      conversionFactor: '1.000000',
      baseQuantity: '2.0000000000',
      catalogUnitPrice: '2500.00',
      actualUnitPrice: '2500.00',
      discountAmount: '0.00',
      taxRate: '0.00',
      taxAmount: '0.00',
      lineTotal: '5000.00',
    ),
  ],
  paymentAllocations: paidTotal == '0.00'
      ? const <InvoiceAllocationSummary>[]
      : const <InvoiceAllocationSummary>[
          InvoiceAllocationSummary(
            id: 'alloc-1',
            paymentId: 'pay-1',
            paymentNumber: 'PAY-2026-00051',
            paymentMethod: 'KPAY',
            allocatedAmount: '14000.00',
            createdAt: '2026-12-29T04:01:00Z',
          ),
        ],
);

class _FakeOwnerDashboardRepository implements OwnerDashboardRepository {
  _FakeOwnerDashboardRepository({this.report, this.error});

  OwnerDashboardReport? report;
  Object? error;
  String? lastBranchId;
  String? lastBusinessDate;
  int callCount = 0;

  @override
  Future<OwnerDashboardReport> fetchOwnerDashboard({String? branchId, String? businessDate}) async {
    callCount += 1;
    lastBranchId = branchId;
    lastBusinessDate = businessDate;
    if (error != null) throw error!;
    return report!;
  }
}

class _FakeStockCountRepository implements StockCountRepository {
  _FakeStockCountRepository({
    required this.sessions,
    required this.detailById,
    required this.linesById,
    this.suggestions = const <CycleCountCandidate>[],
  });

  List<StockCountSummary> sessions;
  Map<String, StockCountSummary> detailById;
  Map<String, List<StockCountLine>> linesById;
  List<CycleCountCandidate> suggestions;

  String? lastRecordedQty;
  String? lastRecordedUnitId;
  bool approveCalled = false;

  @override
  Future<PaginatedStockCounts> listStockCounts({
    String? branchId,
    StockCountStatus? status,
    StockCountType? countType,
    String? search,
    int page = 1,
    int limit = 50,
  }) async {
    final filtered = status == null
        ? sessions
        : sessions.where((s) => s.status == status).toList(growable: false);
    return PaginatedStockCounts(
      data: filtered,
      meta: StockCountPaginationMeta(page: page, limit: limit, totalItems: filtered.length),
    );
  }

  @override
  Future<List<CycleCountCandidate>> getSuggestions({
    required String branchId,
    int limit = 50,
  }) async => suggestions;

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
    final created = _makeStockCountSummary(
      id: 'sc-created',
      isBlind: isBlind,
      blindMasked: isBlind,
    );
    sessions = <StockCountSummary>[created, ...sessions];
    detailById[created.id] = created;
    linesById[created.id] = <StockCountLine>[_makeStockCountLine(blindMasked: isBlind)];
    return created;
  }

  @override
  Future<StockCountSummary> getStockCountDetail(String stockCountId) async =>
      detailById[stockCountId]!;

  @override
  Future<PaginatedStockCountLines> listStockCountLines({
    required String stockCountId,
    int page = 1,
    int limit = 100,
    String? search,
    StockCountLineStatus? status,
    bool onlyWithVariance = false,
  }) async {
    final rows = linesById[stockCountId] ?? const <StockCountLine>[];
    return PaginatedStockCountLines(
      data: rows,
      meta: StockCountPaginationMeta(page: page, limit: limit, totalItems: rows.length),
    );
  }

  @override
  Future<StockCountLine> recordLineCount({
    required String stockCountId,
    required String lineId,
    String? unitId,
    required String enteredQuantity,
    String? notes,
  }) async {
    lastRecordedUnitId = unitId;
    lastRecordedQty = enteredQuantity;
    final current = linesById[stockCountId]!;
    final updatedLine = _makeStockCountLine(
      id: lineId,
      blindMasked: detailById[stockCountId]!.blindMasked,
      status: StockCountLineStatus.counted,
      enteredQuantity: enteredQuantity,
      countedBaseQuantity: enteredQuantity,
    );
    linesById[stockCountId] = current
        .map((l) => l.id == lineId ? updatedLine : l)
        .toList(growable: false);
    return updatedLine;
  }

  @override
  Future<StockCountSummary> submitStockCount({
    required String stockCountId,
    required bool skipUncounted,
  }) async {
    final next = _makeStockCountSummary(
      id: stockCountId,
      status: StockCountStatus.submitted,
      blindMasked: false,
      makerCheckerBlocked: true,
    );
    detailById[stockCountId] = next;
    return next;
  }

  @override
  Future<StockCountSummary> requestRecount({
    required String stockCountId,
    required List<String> lineIds,
    required String reason,
  }) async => detailById[stockCountId]!;

  @override
  Future<StockCountSummary> approveStockCount({
    required String idempotencyKey,
    required String stockCountId,
    String? notes,
    List<String>? skipLineIds,
  }) async {
    approveCalled = true;
    final next = _makeStockCountSummary(
      id: stockCountId,
      status: StockCountStatus.approved,
      blindMasked: false,
      makerCheckerBlocked: false,
    );
    detailById[stockCountId] = next;
    return next;
  }

  @override
  Future<StockCountSummary> cancelStockCount({
    required String stockCountId,
    required String reason,
  }) async {
    final next = _makeStockCountSummary(
      id: stockCountId,
      status: StockCountStatus.cancelled,
      blindMasked: false,
    );
    detailById[stockCountId] = next;
    return next;
  }
}

class _FakeSalesHistoryRepository implements SalesHistoryRepository {
  _FakeSalesHistoryRepository({
    required this.invoices,
    required this.detailById,
    this.returns = const <SalesReturnRecord>[],
    this.requireVoidApproval = false,
    this.requireReturnApproval = false,
  });

  final List<InvoiceSummary> invoices;
  final Map<String, InvoiceDetail> detailById;
  List<SalesReturnRecord> returns;
  final bool requireVoidApproval;
  final bool requireReturnApproval;

  final List<String> voidIdempotencyKeys = <String>[];
  String? lastVoidApprovalToken;
  final List<String> returnIdempotencyKeys = <String>[];
  String? lastReturnApprovalToken;
  int printLogCallCount = 0;

  @override
  Future<PaginatedInvoices> listInvoices({
    String? branchId,
    InvoiceStatusValue? status,
    bool unpaidOnly = false,
    String? search,
    int page = 1,
    int limit = 30,
  }) async {
    return PaginatedInvoices(
      data: invoices,
      meta: SalesHistoryPaginationMeta(page: page, limit: limit, totalItems: invoices.length),
    );
  }

  @override
  Future<InvoiceDetail> getInvoiceDetail(String invoiceId) async => detailById[invoiceId]!;

  @override
  Future<InvoicePrintData> getInvoicePrintData(String invoiceId) async {
    final detail = detailById[invoiceId]!;
    return InvoicePrintData.fromJson(<String, dynamic>{
      'tenantId': detail.tenantId,
      'tenantName': 'Duwun Star Main',
      'defaultCurrency': 'MMK',
      'currencyScale': 0,
      'quantityScale': 2,
      'invoiceId': detail.id,
      'invoiceNumber': detail.invoiceNumber,
      'sourceType': detail.sourceType,
      'status': detail.status.apiValue,
      'branchId': detail.branchId,
      'branchCode': detail.branchCode,
      'branchName': detail.branchName,
      'customerId': detail.customerId,
      'customerCode': detail.customerCode,
      'customerName': detail.customerName,
      'customerIsWalkIn': false,
      'customerCreditDays': 14,
      'customerOpenArBalance': detail.outstandingAmount,
      'issuedAt': detail.issuedAt,
      'cashierId': detail.createdById,
      'cashierName': detail.cashierName,
      'subtotal': detail.subtotal,
      'discountTotal': detail.discountTotal,
      'taxTotal': detail.taxTotal,
      'grandTotal': detail.grandTotal,
      'paidTotal': detail.paidTotal,
      'creditedTotal': detail.creditedTotal,
      'returnedTotal': detail.returnedTotal,
      'outstandingAmount': detail.outstandingAmount,
      'printCount': 1,
      'items': const <Map<String, dynamic>>[],
      'payments': const <Map<String, dynamic>>[],
    });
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
    printLogCallCount += 1;
    return PrintLogEntry(
      id: 'pl-1',
      branchId: branchId,
      documentType: documentType,
      documentId: documentId,
      printNumber: 2,
      isReprint: true,
      printedById: 'user-owner-1',
      paperWidthMm: paperWidthMm,
      reason: reason,
      printedAt: '2026-12-29T05:00:00Z',
    );
  }

  @override
  Future<InvoiceDetail> voidInvoice({
    required String invoiceId,
    required String idempotencyKey,
    required String reason,
    String? approvalToken,
  }) async {
    voidIdempotencyKeys.add(idempotencyKey);
    lastVoidApprovalToken = approvalToken;
    if (requireVoidApproval && (approvalToken == null || approvalToken.isEmpty)) {
      throw const PosApiException(
        message: 'Manager approval required for SALE_VOID.',
        statusCode: 403,
        code: 'MANAGER_APPROVAL_REQUIRED',
      );
    }
    final voided = _makeInvoiceDetail(
      id: invoiceId,
      status: InvoiceStatusValue.voided,
      outstandingAmount: '0.00',
    );
    detailById[invoiceId] = voided;
    return voided;
  }

  @override
  Future<PaginatedSalesReturns> listSalesReturns({
    String? branchId,
    String? invoiceId,
    int page = 1,
    int limit = 30,
  }) async {
    return PaginatedSalesReturns(
      data: returns,
      meta: SalesHistoryPaginationMeta(page: page, limit: limit, totalItems: returns.length),
    );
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
    returnIdempotencyKeys.add(idempotencyKey);
    lastReturnApprovalToken = approvalToken;
    if (requireReturnApproval && (approvalToken == null || approvalToken.isEmpty)) {
      throw const PosApiException(
        message: 'Manager approval required for SALES_RETURN.',
        statusCode: 403,
        code: 'MANAGER_APPROVAL_REQUIRED',
      );
    }
    final created = SalesReturnRecord(
      id: 'sr-1',
      tenantId: 'tenant-duwunstar',
      branchId: '01930000-0000-7000-8000-000000000001',
      branchCode: 'MAIN',
      branchName: 'Main Electrical Shop',
      invoiceId: invoiceId,
      invoiceNumber: 'INV-2026-00088',
      customerId: 'cust-1',
      customerCode: 'CUST-0001',
      customerName: 'U Aung Contractor',
      returnNumber: 'SR-2026-00019',
      reason: reason,
      totalRefundAmount: '4500.00',
      arCreditApplied: '4500.00',
      netSettlementAmount: '0.00',
      loyaltyRefundDeduction: '0.00',
      settlementType: settlementType,
      refundPaymentMethod: refundPaymentMethod,
      createdById: 'user-cashier-1',
      createdAt: '2026-12-29T06:00:00Z',
      items: const <SalesReturnItem>[],
    );
    returns = <SalesReturnRecord>[created, ...returns];
    return created;
  }
}

Widget _wrapWithApp(Widget child, {List<dynamic> overrides = const <dynamic>[]}) {
  return ProviderScope(
    key: UniqueKey(),
    overrides: overrides.cast(),
    child: MaterialApp(
      theme: AppTheme.light(),
      home: Scaffold(body: child),
    ),
  );
}

void main() {
  group('Stage 4 — Wire Contracts (Dio Interceptors)', () {
    test('RemoteOwnerDashboardRepository parses full OwnerDashboardResponseDto contract', () async {
      RequestOptions? captured;
      final dio = Dio(BaseOptions(baseUrl: 'https://pos.example.com'));
      dio.interceptors.add(
        InterceptorsWrapper(
          onRequest: (options, handler) {
            captured = options;
            handler.resolve(
              Response<Map<String, dynamic>>(
                requestOptions: options,
                statusCode: 200,
                data: _sampleOwnerDashboardJson(),
              ),
            );
          },
        ),
      );
      final api = PosApiClient(
        config: const PosAppConfig(
          apiBaseUrl: 'https://pos.example.com',
          defaultDomainCode: 'DUWUNSTAR',
          appVersion: '1.0.0',
        ),
        tokenStorage: await _seededTokenStorage(),
        dio: dio,
      );
      final repo = RemoteOwnerDashboardRepository(apiClient: api);

      final report = await repo.fetchOwnerDashboard(
        branchId: '01930000-0000-7000-8000-000000000001',
        businessDate: '2026-12-29',
      );

      expect(captured?.path, '/api/v1/reports/owner-dashboard');
      expect(captured?.queryParameters['branchId'], '01930000-0000-7000-8000-000000000001');
      expect(captured?.queryParameters['businessDate'], '2026-12-29');
      expect(report.sales.netSales, '1200000');
      expect(report.sales.kpaySales, '250000');
      expect(report.sales.mmqrSales, '150000');
      expect(report.cashControl.closingStatus, OwnerClosingStatus.partial);
      expect(report.cashControl.totalCashVariance, '-2500');
      expect(report.cashControl.closings.single.closingNumber, 'DC-2026-0042');
      expect(report.inventory.totalWacValue, '18450000');
      expect(report.credit.overdueApTotal, '920000');
      expect(report.credit.dueIn7DaysApTotal, '1150000');
      expect(report.sessions.single.drawerCode, 'DRW-01');
      expect(report.alerts.length, 3);
      expect(report.alerts.first.severity, OwnerAlertSeverity.critical);
    });

    test(
      'RemoteStockCountRepository satisfies strict NestJS stock-counts wire contracts',
      () async {
        final captured = <RequestOptions>[];
        final dio = Dio(BaseOptions(baseUrl: 'https://pos.example.com'));
        dio.interceptors.add(
          InterceptorsWrapper(
            onRequest: (options, handler) {
              captured.add(options);
              if (options.path == '/api/v1/stock-counts/suggestions') {
                handler.resolve(
                  Response<List<dynamic>>(
                    requestOptions: options,
                    statusCode: 200,
                    data: <Map<String, dynamic>>[
                      <String, dynamic>{
                        'productId': 'prod-1',
                        'sku': 'CBL-25',
                        'name': 'Copper Wire 2.5mm',
                        'baseUnitCode': 'MTR',
                        'quantityOnHand': '50',
                        'averageCost': '2000',
                        'stockValue': '100000',
                        'movementCount30d': 22,
                        'mismatchCount90d': 2,
                        'priorityScore': 88,
                        'priorityReasons': <String>['HIGH_VALUE', 'FREQUENT_MISMATCH'],
                      },
                    ],
                  ),
                );
                return;
              }
              if (options.path.endsWith('/lines/line-1/count')) {
                handler.resolve(
                  Response<Map<String, dynamic>>(
                    requestOptions: options,
                    statusCode: 200,
                    data: <String, dynamic>{
                      'id': 'line-1',
                      'stockCountId': 'sc-1',
                      'productId': 'prod-1',
                      'sku': 'CBL-25',
                      'productName': 'Copper Wire 2.5mm',
                      'baseUnitId': 'unit-m',
                      'baseUnitCode': 'MTR',
                      'baseUnitAllowsDecimal': true,
                      'status': 'COUNTED',
                      'enteredQuantity': '12.5000',
                      'countedBaseQuantity': '12.5000000000',
                      'availableUnits': const <Map<String, dynamic>>[],
                      'entries': const <Map<String, dynamic>>[],
                    },
                  ),
                );
                return;
              }
              handler.resolve(
                Response<Map<String, dynamic>>(
                  requestOptions: options,
                  statusCode: 200,
                  data: <String, dynamic>{
                    'id': 'sc-1',
                    'tenantId': 't1',
                    'branchId': 'b1',
                    'branchCode': 'MAIN',
                    'branchName': 'Main',
                    'countNumber': 'SC-2026-00001',
                    'countType': 'CYCLE',
                    'status': 'IN_PROGRESS',
                    'isBlind': true,
                    'blindMasked': true,
                    'createdById': 'u1',
                    'totalLines': 1,
                    'pendingLines': 0,
                    'countedLines': 1,
                    'recountLines': 0,
                    'skippedLines': 0,
                    'adjustedLines': 0,
                    'makerCheckerBlocked': false,
                    'createdAt': '2026-12-29T03:00:00Z',
                    'updatedAt': '2026-12-29T03:05:00Z',
                  },
                ),
              );
            },
          ),
        );
        final api = PosApiClient(
          config: const PosAppConfig(
            apiBaseUrl: 'https://pos.example.com',
            defaultDomainCode: 'DUWUNSTAR',
            appVersion: '1.0.0',
          ),
          tokenStorage: await _seededTokenStorage(),
          dio: dio,
        );
        final repo = RemoteStockCountRepository(apiClient: api);

        final suggestions = await repo.getSuggestions(branchId: 'b1', limit: 25);
        expect(suggestions.single.priorityScore, 88);
        expect(suggestions.single.priorityReasons, <String>['HIGH_VALUE', 'FREQUENT_MISMATCH']);

        await repo.createStockCount(
          idempotencyKey: 'idem-create-1',
          branchId: 'b1',
          countType: StockCountType.cycle,
          isBlind: true,
          cycleLimit: 25,
          title: 'Morning Cycle',
        );
        expect(captured.last.headers['Idempotency-Key'], 'idem-create-1');
        final createBody = captured.last.data as Map<String, Object?>;
        expect(createBody.keys.toSet(), <String>{
          'branchId',
          'countType',
          'isBlind',
          'cycleLimit',
          'title',
        });

        await repo.recordLineCount(
          stockCountId: 'sc-1',
          lineId: 'line-1',
          unitId: 'unit-m',
          enteredQuantity: '12.5',
        );
        expect(captured.last.path, '/api/v1/stock-counts/sc-1/lines/line-1/count');
        expect(captured.last.data, <String, Object?>{
          'unitId': 'unit-m',
          'enteredQuantity': '12.5',
        });

        await repo.submitStockCount(stockCountId: 'sc-1', skipUncounted: true);
        expect(captured.last.data, <String, Object?>{'skipUncounted': true});

        await repo.requestRecount(
          stockCountId: 'sc-1',
          lineIds: const <String>['line-1'],
          reason: 'Recount shelf A1',
        );
        expect(captured.last.data, <String, Object?>{
          'lineIds': <String>['line-1'],
          'reason': 'Recount shelf A1',
        });

        await repo.approveStockCount(
          idempotencyKey: 'idem-approve-1',
          stockCountId: 'sc-1',
          notes: 'Verified',
        );
        expect(captured.last.headers['Idempotency-Key'], 'idem-approve-1');
        expect(captured.last.data, <String, Object?>{'notes': 'Verified'});

        await repo.cancelStockCount(stockCountId: 'sc-1', reason: 'Shift cancelled');
        expect(captured.last.data, <String, Object?>{'reason': 'Shift cancelled'});
      },
    );

    test('computeSalesReturnItemsHash matches NestJS SHA-256 digest byte-for-byte', () {
      const expectedHex = '5174845e7e9650f839a8957fdf689c43ebf8d4e83ac63c045a1138563efa1594';
      final h1 = computeSalesReturnItemsHash(const <SalesReturnLineInput>[
        SalesReturnLineInput(invoiceItemId: 'item-b', quantity: '3.25'),
        SalesReturnLineInput(invoiceItemId: 'item-a', quantity: '2'),
      ]);
      final h2 = computeSalesReturnItemsHash(const <SalesReturnLineInput>[
        SalesReturnLineInput(invoiceItemId: 'item-a', quantity: '2.0000'),
        SalesReturnLineInput(invoiceItemId: 'item-b', quantity: '၃.၂၅'),
      ]);

      expect(h1, expectedHex);
      expect(h2, expectedHex);
    });

    test('validateAndFormatStockCountQuantity enforces integer & Myanmar digit normalization', () {
      final validDecimal = validateAndFormatStockCountQuantity(
        '၂.၅၀၀',
        allowsDecimal: true,
        unitCode: 'MTR',
      );
      expect(validDecimal.isValid, isTrue);
      expect(validDecimal.formattedQuantity, '2.5');

      final invalidFraction = validateAndFormatStockCountQuantity(
        '2.5',
        allowsDecimal: false,
        unitCode: 'ROLL',
      );
      expect(invalidFraction.isValid, isFalse);
      expect(invalidFraction.errorMessage, contains('ROLL'));

      final invalidPrecision = validateAndFormatStockCountQuantity(
        '1.12345',
        allowsDecimal: true,
        unitCode: 'MTR',
      );
      expect(invalidPrecision.isValid, isFalse);
    });

    test('RemoteSalesHistoryRepository sends exact headers & strict whitelisted bodies for void, returns & print logs', () async {
      final captured = <RequestOptions>[];
      final dio = Dio(BaseOptions(baseUrl: 'https://pos.example.com'));
      dio.interceptors.add(
        InterceptorsWrapper(
          onRequest: (options, handler) {
            captured.add(options);
            if (options.path == '/api/v1/print-logs') {
              handler.resolve(
                Response<Map<String, dynamic>>(
                  requestOptions: options,
                  statusCode: 201,
                  data: <String, dynamic>{
                    'id': 'pl-1',
                    'branchId': 'b1',
                    'documentType': 'INVOICE',
                    'documentId': 'inv-1',
                    'printNumber': 2,
                    'isReprint': true,
                    'printedById': 'u1',
                    'paperWidthMm': 80,
                    'printedAt': '2026-12-29T05:00:00Z',
                  },
                ),
              );
              return;
            }
            if (options.path == '/api/v1/sales-returns') {
              handler.resolve(
                Response<Map<String, dynamic>>(
                  requestOptions: options,
                  statusCode: 201,
                  data: <String, dynamic>{
                    'id': 'sr-1',
                    'tenantId': 't1',
                    'branchId': 'b1',
                    'branchCode': 'MAIN',
                    'branchName': 'Main',
                    'invoiceId': 'inv-1',
                    'customerId': 'c1',
                    'customerCode': 'C1',
                    'customerName': 'Walk-In',
                    'returnNumber': 'SR-2026-00001',
                    'reason': 'Damaged bulb',
                    'totalRefundAmount': '4500.00',
                    'arCreditApplied': '0.00',
                    'netSettlementAmount': '4500.00',
                    'loyaltyRefundDeduction': '0.00',
                    'settlementType': 'CREDIT_NOTE',
                    'createdById': 'u1',
                    'createdAt': '2026-12-29T06:00:00Z',
                    'items': const <Map<String, dynamic>>[],
                  },
                ),
              );
              return;
            }
            handler.resolve(
              Response<Map<String, dynamic>>(
                requestOptions: options,
                statusCode: 200,
                data: <String, dynamic>{
                  'id': 'inv-1',
                  'tenantId': 't1',
                  'branchId': 'b1',
                  'branchCode': 'MAIN',
                  'branchName': 'Main',
                  'customerId': 'c1',
                  'customerCode': 'C1',
                  'customerName': 'Contractor',
                  'sourceType': 'LIVE_SALE',
                  'status': 'VOIDED',
                  'issuedAt': '2026-12-29T04:00:00Z',
                  'subtotal': '4500.00',
                  'discountTotal': '0.00',
                  'taxTotal': '0.00',
                  'grandTotal': '4500.00',
                  'paidTotal': '0.00',
                  'creditedTotal': '0.00',
                  'returnedTotal': '0.00',
                  'outstandingAmount': '0.00',
                  'createdById': 'u1',
                  'createdAt': '2026-12-29T04:00:00Z',
                  'updatedAt': '2026-12-29T04:05:00Z',
                  'items': const <Map<String, dynamic>>[],
                  'discounts': const <Map<String, dynamic>>[],
                  'paymentAllocations': const <Map<String, dynamic>>[],
                  'returns': const <Map<String, dynamic>>[],
                },
              ),
            );
          },
        ),
      );
      final tokenStorage = await _seededTokenStorage();
      final api = PosApiClient(
        config: const PosAppConfig(
          apiBaseUrl: 'https://pos.example.com',
          defaultDomainCode: 'DUWUNSTAR',
          appVersion: '1.0.0',
        ),
        tokenStorage: tokenStorage,
        dio: dio,
      );
      final repo = RemoteSalesHistoryRepository(
        apiClient: api,
        tokenStorage: tokenStorage,
        approvalDio: dio,
      );

      await repo.recordPrintLog(
        branchId: 'b1',
        documentId: 'inv-1',
        paperWidthMm: 80,
        reason: 'Customer copy',
        approvalToken: 'pin-tok-reprint',
      );
      expect(captured.last.headers['x-approval-token'], 'pin-tok-reprint');
      expect((captured.last.data as Map<String, Object?>).containsKey('approvalToken'), isFalse);

      await repo.voidInvoice(
        invoiceId: 'inv-1',
        idempotencyKey: 'idem-void-1',
        reason: 'Customer cancelled before pickup',
        approvalToken: 'pin-tok-void',
      );
      expect(captured.last.headers['Idempotency-Key'], 'idem-void-1');
      expect(captured.last.headers['x-approval-token'], 'pin-tok-void');
      expect(captured.last.data, <String, Object?>{'reason': 'Customer cancelled before pickup'});

      await repo.createSalesReturn(
        idempotencyKey: 'idem-ret-1',
        invoiceId: 'inv-1',
        reason: 'Damaged bulb',
        settlementType: ReturnSettlementType.creditNote,
        refundPaymentMethod: 'CASH', // Must be omitted for CREDIT_NOTE!
        items: const <SalesReturnLineInput>[
          SalesReturnLineInput(invoiceItemId: 'item-a', quantity: '1'),
        ],
        approvalToken: 'pin-tok-return',
      );
      expect(captured.last.headers['Idempotency-Key'], 'idem-ret-1');
      expect(captured.last.headers['x-approval-token'], 'pin-tok-return');
      final returnBody = captured.last.data as Map<String, Object?>;
      expect(returnBody.containsKey('refundPaymentMethod'), isFalse);
      expect(returnBody.containsKey('approvalToken'), isFalse);
      expect(returnBody['settlementType'], 'CREDIT_NOTE');
    });
  });

  group('Stage 4 — Widget & UI Guard Flows', () {
    testWidgets(
      'OwnerDashboardScreen renders full KPIs, AR/AP, sessions, alerts & 403 empty state',
      (tester) async {
        final fakeRepo = _FakeOwnerDashboardRepository(
          report: OwnerDashboardReport.fromJson(_sampleOwnerDashboardJson()),
        );

        await tester.pumpWidget(
          _wrapWithApp(
            const OwnerDashboardScreen(
              session: _ownerSession,
              activeBranchId: '01930000-0000-7000-8000-000000000001',
              activeBranchName: 'Main Electrical Shop',
            ),
            overrides: <dynamic>[ownerDashboardRepositoryProvider.overrideWithValue(fakeRepo)],
          ),
        );
        await tester.pumpAndSettle();

        expect(find.byKey(const ValueKey<String>('owner-hero-kpi-card')), findsOneWidget);
        expect(find.text('1,200,000 MMK'), findsOneWidget);
        expect(find.text('Payment Mix & Cash Flow'), findsOneWidget);
        expect(find.text('Front Counter 1 (DRW-01)'), findsOneWidget);
        expect(find.text('920,000 MMK'), findsOneWidget);
        expect(find.text('Cash Drawer Shortage'), findsOneWidget);
        expect(find.text('Supplier Invoices Overdue'), findsOneWidget);
        expect(find.text('Cycle Count Scheduled'), findsOneWidget);

        await tester.tap(find.text('All Branches'));
        await tester.pumpAndSettle();
        expect(fakeRepo.lastBranchId, isNull);

        // Verify 403 permission empty state for cashier lacking reports.read
        final forbiddenRepo = _FakeOwnerDashboardRepository(
          error: const PosApiException(
            message: 'Missing required permission: reports.read',
            statusCode: 403,
          ),
        );
        await tester.pumpWidget(
          _wrapWithApp(
            const OwnerDashboardScreen(
              session: _cashierSession,
              activeBranchId: '01930000-0000-7000-8000-000000000001',
            ),
            overrides: <dynamic>[ownerDashboardRepositoryProvider.overrideWithValue(forbiddenRepo)],
          ),
        );
        await tester.pumpAndSettle();

        expect(find.byKey(const ValueKey<String>('owner-forbidden-empty-state')), findsOneWidget);
        expect(find.text('Owner Console Restricted'), findsOneWidget);
      },
    );

    testWidgets(
      'StockCountWorkbenchSheet hides system quantities when blindMasked and disables Approve when makerCheckerBlocked',
      (tester) async {
        final blindSummary = _makeStockCountSummary(
          id: 'sc-blind',
          status: StockCountStatus.inProgress,
          isBlind: true,
          blindMasked: true,
        );
        final blockedSummary = _makeStockCountSummary(
          id: 'sc-blocked',
          status: StockCountStatus.submitted,
          isBlind: true,
          blindMasked: false,
          makerCheckerBlocked: true,
        );
        final fakeRepo = _FakeStockCountRepository(
          sessions: <StockCountSummary>[blindSummary, blockedSummary],
          detailById: <String, StockCountSummary>{
            'sc-blind': blindSummary,
            'sc-blocked': blockedSummary,
          },
          linesById: <String, List<StockCountLine>>{
            'sc-blind': <StockCountLine>[_makeStockCountLine(blindMasked: true)],
            'sc-blocked': <StockCountLine>[
              _makeStockCountLine(
                blindMasked: false,
                status: StockCountLineStatus.counted,
                enteredQuantity: '48.0000',
                countedBaseQuantity: '48.0000',
                varianceBaseQuantity: '-2.0000',
              ),
            ],
          },
        );

        // 1) Blind-masked workbench hides system qty & allows Myanmar-digit line entry
        await tester.pumpWidget(
          _wrapWithApp(
            StockCountWorkbenchSheet(
              session: _ownerSession,
              stockCountId: 'sc-blind',
              initialSummary: blindSummary,
            ),
            overrides: <dynamic>[stockCountRepositoryProvider.overrideWithValue(fakeRepo)],
          ),
        );
        await tester.pumpAndSettle();

        expect(find.byKey(const ValueKey<String>('workbench-blind-banner')), findsOneWidget);
        expect(find.text('Blind count — system quantity hidden until review'), findsOneWidget);
        expect(find.textContaining('50 MTR'), findsNothing);
        expect(find.byKey(const ValueKey<String>('workbench-progress-bar')), findsOneWidget);

        await tester.tap(find.byKey(const ValueKey<String>('stock-count-line-line-1')));
        await tester.pumpAndSettle();
        await tester.enterText(find.byKey(const ValueKey<String>('record-line-qty-field')), '၁၂.၅');
        await tester.tap(find.byKey(const ValueKey<String>('record-line-save-button')));
        await tester.pumpAndSettle();
        expect(fakeRepo.lastRecordedQty, '12.5');
        expect(fakeRepo.lastRecordedUnitId, 'unit-m');

        // 2) Submitted workbench with makerCheckerBlocked == true disables Approve with clear banner
        await tester.pumpWidget(
          _wrapWithApp(
            StockCountWorkbenchSheet(
              session: _ownerSession,
              stockCountId: 'sc-blocked',
              initialSummary: blockedSummary,
            ),
            overrides: <dynamic>[stockCountRepositoryProvider.overrideWithValue(fakeRepo)],
          ),
        );
        await tester.pumpAndSettle();

        expect(
          find.byKey(const ValueKey<String>('workbench-maker-checker-banner')),
          findsOneWidget,
        );
        expect(find.textContaining('Maker-checker blocked'), findsOneWidget);
        final approveBtn = tester.widget<FilledButton>(
          find.byKey(const ValueKey<String>('workbench-approve-count-button')),
        );
        expect(approveBtn.onPressed, isNull);
        expect(fakeRepo.approveCalled, isFalse);
      },
    );

    testWidgets(
      'InvoiceDetailSheet Reprint & Void + CreateSalesReturnSheet PIN approval fallback on 403',
      (tester) async {
        final detail = _makeInvoiceDetail();
        final fakeRepo = _FakeSalesHistoryRepository(
          invoices: <InvoiceSummary>[detail],
          detailById: <String, InvoiceDetail>{detail.id: detail},
          requireVoidApproval: true,
          requireReturnApproval: true,
        );

        Map<String, dynamic>? printedPayload;
        String? requestedAction;
        Map<String, String>? requestedBinding;

        // 1) InvoiceDetailSheet Reprint + Void with 403 Manager PIN callback
        await tester.pumpWidget(
          _wrapWithApp(
            InvoiceDetailSheet(
              session: _cashierSession,
              invoiceId: detail.id,
              initialDetail: detail,
              onPrintInvoice: (data) async => printedPayload = data,
              onRequestApprovalToken: ({required action, required binding, required reason}) async {
                requestedAction = action;
                requestedBinding = binding;
                return 'mgr-pin-token-001';
              },
            ),
            overrides: <dynamic>[salesHistoryRepositoryProvider.overrideWithValue(fakeRepo)],
          ),
        );
        await tester.pumpAndSettle();

        expect(find.text('INV-2026-00088'), findsOneWidget);
        expect(find.text('12W LED Bulb'), findsOneWidget);

        await tester.tap(find.byKey(const ValueKey<String>('invoice-detail-reprint-button')));
        await tester.pumpAndSettle();
        expect(fakeRepo.printLogCallCount, 1);
        expect(printedPayload?['invoiceNumber'], 'INV-2026-00088');

        await tester.tap(find.byKey(const ValueKey<String>('invoice-detail-void-button')));
        await tester.pumpAndSettle();
        await tester.enterText(
          find.byKey(const ValueKey<String>('void-invoice-reason-field')),
          'Customer changed mind',
        );
        await tester.tap(find.byKey(const ValueKey<String>('confirm-void-invoice-button')));
        await tester.pumpAndSettle();

        expect(requestedAction, 'SALE_VOID');
        expect(requestedBinding, <String, String>{'invoiceId': detail.id});
        expect(fakeRepo.lastVoidApprovalToken, 'mgr-pin-token-001');
        expect(fakeRepo.voidIdempotencyKeys.length, 2);
        expect(fakeRepo.voidIdempotencyKeys.first, fakeRepo.voidIdempotencyKeys.last);

        // 2) CreateSalesReturnSheet Decimal preview + 403 SALES_RETURN binding hash & retry
        requestedAction = null;
        requestedBinding = null;

        await tester.pumpWidget(
          _wrapWithApp(
            CreateSalesReturnSheet(
              session: _cashierSession,
              invoice: detail,
              onRequestApprovalToken: ({required action, required binding, required reason}) async {
                requestedAction = action;
                requestedBinding = binding;
                return 'mgr-pin-return-002';
              },
            ),
            overrides: <dynamic>[salesHistoryRepositoryProvider.overrideWithValue(fakeRepo)],
          ),
        );
        await tester.pumpAndSettle();

        await tester.tap(find.byKey(const ValueKey<String>('return-qty-inc-item-a')));
        await tester.pumpAndSettle();

        final reasonField = find.byKey(const ValueKey<String>('return-reason-field'));
        await tester.scrollUntilVisible(
          reasonField,
          200,
          scrollable: find.byType(Scrollable).first,
        );
        await tester.pumpAndSettle();

        await tester.enterText(reasonField, 'Defective bulb returned');
        await tester.pumpAndSettle();

        final previewCard = find.byKey(const ValueKey<String>('return-preview-card'));
        await tester.scrollUntilVisible(
          previewCard,
          200,
          scrollable: find.byType(Scrollable).first,
        );
        await tester.pumpAndSettle();

        // 1 PCS of 12W LED Bulb @ 4,500 MMK
        expect(find.descendant(of: previewCard, matching: find.text('4,500 MMK')), findsWidgets);

        await tester.tap(find.byKey(const ValueKey<String>('return-submit-button')));
        await tester.pumpAndSettle();

        final expectedItemsHash = computeSalesReturnItemsHash(const <SalesReturnLineInput>[
          SalesReturnLineInput(invoiceItemId: 'item-a', quantity: '1'),
        ]);
        expect(requestedAction, 'SALES_RETURN');
        expect(requestedBinding, <String, String>{
          'invoiceId': detail.id,
          'itemsHash': expectedItemsHash,
        });
        expect(fakeRepo.lastReturnApprovalToken, 'mgr-pin-return-002');
        expect(fakeRepo.returnIdempotencyKeys.length, 2);
        expect(fakeRepo.returnIdempotencyKeys.first, fakeRepo.returnIdempotencyKeys.last);
        expect(
          SalesReturnPreviewCalculator.estimate(
            invoice: detail,
            quantitiesByItemId: const <String, String>{'item-a': '1', 'item-b': '1'},
            currencyScale: 0,
          ).totalRefundAmount,
          Decimal.fromInt(7000),
        );
      },
    );

    testWidgets(
      'StockCountsView lists sessions and CreateStockCountSheet shows priority suggestions & Blind toggle',
      (tester) async {
        final session = _makeStockCountSummary(id: 'sc-list-1');
        final fakeRepo = _FakeStockCountRepository(
          sessions: <StockCountSummary>[session],
          detailById: <String, StockCountSummary>{session.id: session},
          linesById: <String, List<StockCountLine>>{
            session.id: <StockCountLine>[_makeStockCountLine(blindMasked: true)],
          },
          suggestions: const <CycleCountCandidate>[
            CycleCountCandidate(
              productId: 'prod-1',
              sku: 'CBL-25',
              name: 'Copper Wire 2.5mm',
              baseUnitCode: 'MTR',
              quantityOnHand: '50',
              averageCost: '2000',
              stockValue: '100000',
              movementCount30d: 30,
              mismatchCount90d: 3,
              priorityScore: 94,
              priorityReasons: <String>['HIGH_VALUE', 'FREQUENT_MISMATCH'],
            ),
          ],
        );

        await tester.pumpWidget(
          _wrapWithApp(
            const StockCountsView(
              session: _ownerSession,
              activeBranchId: '01930000-0000-7000-8000-000000000001',
              activeBranchName: 'Main Electrical Shop',
            ),
            overrides: <dynamic>[stockCountRepositoryProvider.overrideWithValue(fakeRepo)],
          ),
        );
        await tester.pumpAndSettle();

        expect(find.text('SC-2026-00012'), findsOneWidget);
        expect(find.byKey(const ValueKey<String>('stock-counts-new-button')), findsOneWidget);

        await tester.tap(find.byKey(const ValueKey<String>('stock-counts-new-button')));
        await tester.pumpAndSettle();

        expect(find.byKey(const ValueKey<String>('create-count-blind-switch')), findsOneWidget);
        expect(find.text('Copper Wire 2.5mm (CBL-25)'), findsOneWidget);
        expect(find.text('HIGH VALUE'), findsOneWidget);
        expect(find.text('FREQUENT MISMATCH'), findsOneWidget);
      },
    );

    testWidgets('SalesHistoryView renders invoices & switches to Sales Returns tab', (
      tester,
    ) async {
      final detail = _makeInvoiceDetail();
      final fakeRepo = _FakeSalesHistoryRepository(
        invoices: <InvoiceSummary>[detail],
        detailById: <String, InvoiceDetail>{detail.id: detail},
        returns: const <SalesReturnRecord>[
          SalesReturnRecord(
            id: 'sr-existing',
            tenantId: 'tenant-duwunstar',
            branchId: '01930000-0000-7000-8000-000000000001',
            branchCode: 'MAIN',
            branchName: 'Main Electrical Shop',
            invoiceId: '01930000-0000-7000-8000-000000000101',
            invoiceNumber: 'INV-2026-00088',
            customerId: 'cust-1',
            customerCode: 'CUST-0001',
            customerName: 'U Aung Contractor',
            returnNumber: 'SR-2026-00010',
            reason: 'Wrong wattage',
            totalRefundAmount: '4500',
            arCreditApplied: '0',
            netSettlementAmount: '4500',
            loyaltyRefundDeduction: '0',
            settlementType: ReturnSettlementType.cashRefund,
            refundPaymentMethod: 'CASH',
            createdById: 'user-owner-1',
            createdAt: '2026-12-29T05:00:00Z',
            items: <SalesReturnItem>[],
          ),
        ],
      );

      await tester.pumpWidget(
        _wrapWithApp(
          const SalesHistoryView(
            session: _ownerSession,
            activeBranchId: '01930000-0000-7000-8000-000000000001',
          ),
          overrides: <dynamic>[salesHistoryRepositoryProvider.overrideWithValue(fakeRepo)],
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('INV-2026-00088'), findsOneWidget);

      await tester.tap(find.text('Sales Returns'));
      await tester.pumpAndSettle();
      expect(find.text('SR-2026-00010'), findsOneWidget);
      expect(find.text('Wrong wattage'), findsOneWidget);
    });

    testWidgets('Stage 4 views satisfy Android & iOS >= 48dp tap target guidelines', (
      tester,
    ) async {
      final ownerRepo = _FakeOwnerDashboardRepository(
        report: OwnerDashboardReport.fromJson(_sampleOwnerDashboardJson()),
      );
      final handle = tester.ensureSemantics();
      try {
        await tester.pumpWidget(
          _wrapWithApp(
            const OwnerDashboardScreen(
              session: _ownerSession,
              activeBranchId: '01930000-0000-7000-8000-000000000001',
              activeBranchName: 'Main Electrical Shop',
            ),
            overrides: <dynamic>[ownerDashboardRepositoryProvider.overrideWithValue(ownerRepo)],
          ),
        );
        await tester.pumpAndSettle();
        await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
        await expectLater(tester, meetsGuideline(iOSTapTargetGuideline));

        final scSession = _makeStockCountSummary(id: 'sc-a11y');
        final scRepo = _FakeStockCountRepository(
          sessions: <StockCountSummary>[scSession],
          detailById: <String, StockCountSummary>{scSession.id: scSession},
          linesById: <String, List<StockCountLine>>{
            scSession.id: <StockCountLine>[_makeStockCountLine(blindMasked: true)],
          },
        );
        await tester.pumpWidget(
          _wrapWithApp(
            const StockCountsView(
              session: _ownerSession,
              activeBranchId: '01930000-0000-7000-8000-000000000001',
              activeBranchName: 'Main Electrical Shop',
            ),
            overrides: <dynamic>[stockCountRepositoryProvider.overrideWithValue(scRepo)],
          ),
        );
        await tester.pumpAndSettle();
        await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
        await expectLater(tester, meetsGuideline(iOSTapTargetGuideline));

        final invDetail = _makeInvoiceDetail();
        final salesRepo = _FakeSalesHistoryRepository(
          invoices: <InvoiceSummary>[invDetail],
          detailById: <String, InvoiceDetail>{invDetail.id: invDetail},
        );
        await tester.pumpWidget(
          _wrapWithApp(
            const SalesHistoryView(
              session: _ownerSession,
              activeBranchId: '01930000-0000-7000-8000-000000000001',
            ),
            overrides: <dynamic>[salesHistoryRepositoryProvider.overrideWithValue(salesRepo)],
          ),
        );
        await tester.pumpAndSettle();
        await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
        await expectLater(tester, meetsGuideline(iOSTapTargetGuideline));
      } finally {
        handle.dispose();
      }
    });
  });
}
