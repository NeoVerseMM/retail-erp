import 'dart:async';
import 'dart:typed_data';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart';
import 'package:vela_pos/app.dart';
import 'package:vela_pos/core/router/pos_router.dart';
import 'package:vela_pos/features/auth/domain/staff_auth_models.dart';
import 'package:vela_pos/features/auth/domain/staff_auth_repository.dart';
import 'package:vela_pos/features/auth/presentation/staff_auth_controller.dart';
import 'package:vela_pos/features/held_carts/data/remote_held_cart_repository.dart';
import 'package:vela_pos/features/held_carts/domain/held_cart_models.dart';
import 'package:vela_pos/features/held_carts/domain/held_cart_repository.dart';
import 'package:vela_pos/features/owner_console/domain/owner_dashboard_models.dart';
import 'package:vela_pos/features/owner_console/domain/owner_dashboard_repository.dart';
import 'package:vela_pos/features/owner_console/presentation/owner_dashboard_controller.dart';
import 'package:vela_pos/features/owner_console/presentation/owner_dashboard_screen.dart';
import 'package:vela_pos/features/pin_switch/data/remote_pin_switch_repository.dart';
import 'package:vela_pos/features/pin_switch/data/secure_pin_terminal_storage.dart';
import 'package:vela_pos/features/pos/data/pos_local_store.dart';
import 'package:vela_pos/features/pos/data/remote_pos_repository.dart';
import 'package:vela_pos/features/pos/domain/pos_models.dart';
import 'package:vela_pos/features/profile/data/remote_staff_profile_repository.dart';
import 'package:vela_pos/features/profile/domain/staff_profile_models.dart';
import 'package:vela_pos/features/profile/domain/staff_profile_repository.dart';
import 'package:vela_pos/features/profile/presentation/staff_profile_settings_sheet.dart';
import 'package:vela_pos/features/sales_history/domain/sales_history_models.dart';
import 'package:vela_pos/features/sales_history/domain/sales_history_repository.dart';
import 'package:vela_pos/features/sales_history/presentation/sales_history_controller.dart';
import 'package:vela_pos/features/sales_history/presentation/sales_history_view.dart';
import 'package:vela_pos/features/scanner/domain/scan_result_parser.dart';
import 'package:vela_pos/features/scanner/presentation/barcode_scanner_screen.dart';
import 'package:vela_pos/features/shifts/data/remote_shift_repository.dart';
import 'package:vela_pos/features/shifts/domain/shift_models.dart';
import 'package:vela_pos/features/shifts/domain/shift_repository.dart';
import 'package:vela_pos/features/shifts/presentation/cash_shift_sheet.dart';
import 'package:vela_pos/features/stock_counts/domain/stock_count_models.dart';
import 'package:vela_pos/features/stock_counts/domain/stock_count_repository.dart';
import 'package:vela_pos/features/stock_counts/presentation/stock_counts_controller.dart';
import 'package:vela_pos/features/stock_counts/presentation/stock_counts_view.dart';

const _staffSession = StaffSession(
  actorType: 'STAFF',
  audience: 'retail-erp:staff',
  userId: 'user-staff-1',
  fullName: 'Su Su Cashier',
  email: 'cashier@duwunstar.com',
  tenantId: 'tenant-duwunstar',
  domainCode: 'DUWUNSTAR',
  shopName: 'Duwun Star Main',
  defaultCurrency: 'MMK',
  currencyScale: 0,
  branchId: 'branch-main',
  allowedBranchIds: <String>['branch-main', 'branch-north'],
  maxDiscountPercent: '15',
  permissions: <String>[
    'sales.create',
    'inventory.read',
    'inventory.count',
    'inventory.count.manage',
    'invoices.read',
    'reports.read',
    'cash.session.operate',
  ],
);

const _nonStaffSession = StaffSession(
  actorType: 'CUSTOMER',
  audience: 'retail-erp:portal',
  userId: 'cust-1',
  fullName: 'Portal Customer',
  email: 'cust@example.com',
  tenantId: 'tenant-duwunstar',
  domainCode: 'DUWUNSTAR',
  shopName: 'Duwun Star Main',
  defaultCurrency: 'MMK',
  currencyScale: 0,
  branchId: 'branch-main',
  maxDiscountPercent: '0',
  permissions: <String>[],
);

final _catalog = <PosCatalogItem>[
  const PosCatalogItem(
    productId: 'prod-1',
    sku: 'CBL-25',
    barcode: '8850001001',
    name: 'Copper Cable 2.5mm',
    nameSecondary: 'ကြေးဝါယာကြိုး ၂.၅မမ',
    categoryName: 'Cables',
    baseUnitId: 'unit-m',
    baseUnitCode: 'M',
    sellingPrice: '2500',
    taxRate: '0',
    availableStock: '120',
    units: <PosUnitOption>[
      PosUnitOption(
        unitId: 'unit-m',
        unitCode: 'M',
        unitName: 'Meter',
        factorToBase: '1',
        defaultUnitPrice: '2500',
        allowsDecimal: true,
      ),
    ],
  ),
  const PosCatalogItem(
    productId: 'prod-2',
    sku: 'LED-12W',
    barcode: '8850002002',
    name: 'LED Bulb 12W',
    nameSecondary: 'မီးသီး ၁၂ဝပ်',
    categoryName: 'Lighting',
    baseUnitId: 'unit-pcs',
    baseUnitCode: 'PCS',
    sellingPrice: '4500',
    taxRate: '0',
    availableStock: '45',
    units: <PosUnitOption>[
      PosUnitOption(
        unitId: 'unit-pcs',
        unitCode: 'PCS',
        unitName: 'Piece',
        factorToBase: '1',
        defaultUnitPrice: '4500',
        allowsDecimal: false,
      ),
    ],
  ),
  const PosCatalogItem(
    productId: 'prod-3',
    sku: 'BRK-20A',
    barcode: '8850003003',
    name: 'Circuit Breaker 20A',
    categoryName: 'Breakers',
    baseUnitId: 'unit-pcs',
    baseUnitCode: 'PCS',
    sellingPrice: '8500',
    taxRate: '0',
    availableStock: '18',
    units: <PosUnitOption>[
      PosUnitOption(
        unitId: 'unit-pcs',
        unitCode: 'PCS',
        unitName: 'Piece',
        factorToBase: '1',
        defaultUnitPrice: '8500',
        allowsDecimal: false,
      ),
    ],
  ),
];

class _StubAuthRepo implements StaffAuthRepository {
  _StubAuthRepo({this.session});

  StaffSession? session;

  @override
  Future<StaffSession?> restoreSession() async => session;

  @override
  Future<StaffSession> staffLogin({
    required String domainCode,
    required String email,
    required String password,
    String? mfaCode,
  }) async {
    session = _staffSession;
    return _staffSession;
  }

  @override
  Future<void> logout() async {
    session = null;
  }
}

class _StubPosRemoteRepo implements PosRemoteRepository {
  @override
  Future<PosSyncSnapshot> syncBranchData({
    required String branchId,
    List<String> allowedBranchIds = const <String>[],
    String? productsUpdatedSince,
    String? inventoryUpdatedSince,
    String? customersUpdatedSince,
  }) async {
    return PosSyncSnapshot(
      resolvedBranchId: branchId.isEmpty ? 'branch-main' : branchId,
      branches: const <PosBranch>[
        PosBranch(id: 'branch-main', code: 'MAIN', name: 'Main Electrical Shop', isDefault: true),
        PosBranch(id: 'branch-north', code: 'NORTH', name: 'North Counter'),
      ],
      catalog: _catalog,
      customers: const <PosCustomer>[
        PosCustomer(id: 'cust-walkin', code: 'WALK-IN', name: 'Walk-In Customer', isWalkIn: true),
      ],
      walkInCustomerId: 'cust-walkin',
    );
  }

  @override
  Future<PosCheckoutResponse> submitCheckout(OfflineQueuedSale sale) async =>
      const PosCheckoutResponse(invoiceNumber: 'INV-2026-0001', saleNumber: 'SAL-2026-0001');

  @override
  Future<OfflineSyncBatchResponse> submitOfflineSyncBatch(List<OfflineQueuedSale> sales) async =>
      OfflineSyncBatchResponse(
        syncedCount: sales.length,
        oversoldCount: 0,
        alreadySyncedCount: 0,
        rejectedCount: 0,
        results: sales
            .map(
              (sale) => OfflineSyncSaleResult(
                idempotencyKey: sale.idempotencyKey,
                offlineReceiptNumber: sale.offlineReceiptNumber,
                status: OfflineSyncSaleOutcomeStatus.synced,
                invoiceNumber: 'INV-2026-0001',
                saleNumber: 'SAL-2026-0001',
                reconciliationStatus: 'NONE',
              ),
            )
            .toList(growable: false),
      );
}

class _StubProfileRepo implements StaffProfileRepository {
  @override
  Future<StaffProfile> getProfile() async => const StaffProfile(
    id: 'user-staff-1',
    email: 'cashier@duwunstar.com',
    fullName: 'Su Su Cashier',
    phone: '09250001001',
    platformRole: 'NONE',
    isActive: true,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-12-29T10:00:00Z',
  );

  @override
  Future<StaffMfaStatus> getMfaStatus() async =>
      const StaffMfaStatus(enabled: false, required: false);

  @override
  Future<StaffProfile> updateProfile(UpdateStaffProfileRequest request) async => getProfile();

  @override
  Future<ChangePasswordResult> changePassword(ChangePasswordRequest request) async =>
      const ChangePasswordResult(success: true, revokedOtherSessionsCount: 0);

  @override
  Future<RevokeAllSessionsResult> revokeAllSessions() async =>
      const RevokeAllSessionsResult(success: true, revokedSessionsCount: 1);

  @override
  Future<PosPinStatusResult> setMyPosPin(SetPosPinRequest request) async =>
      const PosPinStatusResult(membershipId: 'm-1', pinSetAt: '2026-12-29T10:00:00Z');

  @override
  Future<MfaEnrollmentChallenge> enrollMfa({required String currentPassword}) async =>
      const MfaEnrollmentChallenge(
        enrollmentToken: 'tok',
        secret: 'SECRET',
        otpauthUrl: 'otpauth://totp/test',
        expiresInSeconds: 600,
      );

  @override
  Future<MfaToggleResult> confirmMfa(ConfirmMfaRequest request) async =>
      const MfaToggleResult(enabled: true);

  @override
  Future<MfaToggleResult> disableMfa(DisableMfaRequest request) async =>
      const MfaToggleResult(enabled: false);
}

class _StubShiftRepo implements ShiftRepository {
  @override
  Future<List<CashDrawer>> listDrawers({required String branchId}) async => const <CashDrawer>[
    CashDrawer(
      id: 'drw-1',
      branchId: 'branch-main',
      branchCode: 'MAIN',
      branchName: 'Main Electrical Shop',
      code: 'DRW-1',
      name: 'Main Counter Drawer',
      defaultOpeningFloat: '50000',
    ),
  ];

  @override
  Future<CurrentCashierSessionStatus> getCurrentSession({
    required String branchId,
    String? cashDrawerId,
  }) async => const CurrentCashierSessionStatus(activeDrawerCount: 1);

  @override
  Future<CashierSession> openSession({
    required String branchId,
    String? cashDrawerId,
    required String openingFloatAmount,
    required int currencyScale,
    String? openingNote,
    String? floatOverrideReason,
    String? overrideApprovalToken,
    String? handoverFromSessionId,
    String? handoverNote,
    String? idempotencyKey,
  }) => throw UnimplementedError();

  @override
  Future<CashierSessionSummary> getSessionSummary(String sessionId) => throw UnimplementedError();

  @override
  Future<CashierSessionSummary> recordCashMovement({
    required String sessionId,
    required CashMovementKind type,
    required String amount,
    required int currencyScale,
    required String reason,
    String? approvalToken,
    String? idempotencyKey,
  }) => throw UnimplementedError();

  @override
  Future<CashierSession> closeSession({
    required String sessionId,
    required String actualClosingCash,
    required int currencyScale,
    required ShiftCloseReason closeReason,
    String? varianceReason,
    String? closingNote,
    String? designatedNextFloat,
    String? idempotencyKey,
  }) => throw UnimplementedError();
}

class _StubHeldCartRepo implements HeldCartRepository {
  @override
  Future<List<HeldSaleRecord>> listDrafts({
    required String branchId,
    int page = 1,
    int limit = 50,
  }) async => const <HeldSaleRecord>[
    HeldSaleRecord(
      id: 'draft-1',
      tenantId: 'tenant-duwunstar',
      branchId: 'branch-main',
      customerId: 'cust-walkin',
      customerName: 'Walk-In Customer',
      saleNumber: 'SAL-HOLD-001',
      channel: 'POS',
      status: 'DRAFT',
      soldAt: '2026-12-29T09:00:00Z',
      cashierId: 'user-staff-1',
      createdAt: '2026-12-29T09:00:00Z',
      updatedAt: '2026-12-29T09:05:00Z',
      items: <HeldSaleItem>[
        HeldSaleItem(
          id: 'item-1',
          productId: 'prod-2',
          sku: 'LED-12W',
          productName: 'LED Bulb 12W',
          unitId: 'unit-pcs',
          unitCode: 'PCS',
          quantity: '2',
          conversionFactor: '1',
          catalogUnitPrice: '4500',
          actualUnitPrice: '4500',
          lineTotal: '9000',
        ),
      ],
    ),
  ];

  @override
  Future<HeldSaleRecord> parkCart(ParkCartRequest request) => throw UnimplementedError();

  @override
  Future<HeldSaleRecord> updateDraft({
    required String saleId,
    required UpdateHeldCartRequest request,
  }) => throw UnimplementedError();

  @override
  Future<HeldSaleRecord> voidDraft(String saleId) => throw UnimplementedError();
}

class _SpyBluetoothPrinterTransport implements ThermalPrinterTransport, BluetoothPrinterDiscovery {
  int discoverCalls = 0;

  @override
  Future<List<BluetoothPrinterDevice>> listPairedDevices() async {
    discoverCalls += 1;
    return const <BluetoothPrinterDevice>[
      BluetoothPrinterDevice(name: 'XP-80 Thermal', address: 'AA:BB:CC:11:22:33'),
    ];
  }

  @override
  Future<ThermalPrintResult> sendBytes({
    required ThermalPrinterConfig config,
    required Uint8List bytes,
  }) async => const ThermalPrintResult(ok: true, message: 'Printed');
}

class _SpySalesHistoryRepo implements SalesHistoryRepository {
  _SpySalesHistoryRepo({this.pendingCompleter});

  final Completer<PaginatedInvoices>? pendingCompleter;
  InvoiceStatusValue? lastStatus;
  bool? lastUnpaidOnly;
  int listInvoicesCalls = 0;

  final InvoiceDetail _sampleInvoice = const InvoiceDetail(
    id: 'inv-101',
    tenantId: 'tenant-duwunstar',
    branchId: 'branch-main',
    branchCode: 'MAIN',
    branchName: 'Main Electrical Shop',
    customerId: 'cust-1',
    customerCode: 'CUST-0001',
    customerName: 'U Aung Contractor',
    invoiceNumber: 'INV-2026-00101',
    sourceType: 'LIVE_SALE',
    status: InvoiceStatusValue.finalized,
    issuedAt: '2026-12-29T04:00:00Z',
    subtotal: '9000',
    discountTotal: '0',
    taxTotal: '0',
    grandTotal: '9000',
    paidTotal: '0',
    creditedTotal: '0',
    returnedTotal: '0',
    outstandingAmount: '9000',
    createdById: 'user-staff-1',
    createdAt: '2026-12-29T04:00:00Z',
    updatedAt: '2026-12-29T04:00:00Z',
  );

  @override
  Future<PaginatedInvoices> listInvoices({
    String? branchId,
    InvoiceStatusValue? status,
    bool unpaidOnly = false,
    String? search,
    int page = 1,
    int limit = 30,
  }) async {
    listInvoicesCalls += 1;
    lastStatus = status;
    lastUnpaidOnly = unpaidOnly;
    if (pendingCompleter != null) {
      return pendingCompleter!.future;
    }
    return PaginatedInvoices(
      data: <InvoiceSummary>[_sampleInvoice],
      meta: const SalesHistoryPaginationMeta(page: 1, limit: 30, totalItems: 1),
    );
  }

  @override
  Future<InvoiceDetail> getInvoiceDetail(String invoiceId) async => _sampleInvoice;

  @override
  Future<InvoicePrintData> getInvoicePrintData(String invoiceId) => throw UnimplementedError();

  @override
  Future<PrintLogEntry> recordPrintLog({
    required String branchId,
    required String documentId,
    String documentType = 'INVOICE',
    int paperWidthMm = 80,
    String? reason,
    String? approvalToken,
  }) => throw UnimplementedError();

  @override
  Future<InvoiceDetail> voidInvoice({
    required String invoiceId,
    required String idempotencyKey,
    required String reason,
    String? approvalToken,
  }) => throw UnimplementedError();

  @override
  Future<PaginatedSalesReturns> listSalesReturns({
    String? branchId,
    String? invoiceId,
    int page = 1,
    int limit = 30,
  }) async =>
      const PaginatedSalesReturns(data: <SalesReturnRecord>[], meta: SalesHistoryPaginationMeta());

  @override
  Future<SalesReturnRecord> createSalesReturn({
    required String idempotencyKey,
    required String invoiceId,
    required String reason,
    required ReturnSettlementType settlementType,
    String? refundPaymentMethod,
    required List<SalesReturnLineInput> items,
    String? approvalToken,
  }) => throw UnimplementedError();
}

class _PendingOwnerRepo implements OwnerDashboardRepository {
  _PendingOwnerRepo(this.completer);
  final Completer<OwnerDashboardReport> completer;

  @override
  Future<OwnerDashboardReport> fetchOwnerDashboard({String? branchId, String? businessDate}) =>
      completer.future;
}

class _PendingStockCountRepo implements StockCountRepository {
  _PendingStockCountRepo(this.completer);
  final Completer<PaginatedStockCounts> completer;

  @override
  Future<PaginatedStockCounts> listStockCounts({
    String? branchId,
    StockCountStatus? status,
    StockCountType? countType,
    String? search,
    int page = 1,
    int limit = 50,
  }) => completer.future;

  @override
  Future<List<CycleCountCandidate>> getSuggestions({
    required String branchId,
    int limit = 50,
  }) async => const <CycleCountCandidate>[];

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
  }) => throw UnimplementedError();

  @override
  Future<StockCountSummary> getStockCountDetail(String stockCountId) => throw UnimplementedError();

  @override
  Future<PaginatedStockCountLines> listStockCountLines({
    required String stockCountId,
    int page = 1,
    int limit = 100,
    String? search,
    StockCountLineStatus? status,
    bool onlyWithVariance = false,
  }) => throw UnimplementedError();

  @override
  Future<StockCountLine> recordLineCount({
    required String stockCountId,
    required String lineId,
    String? unitId,
    required String enteredQuantity,
    String? notes,
  }) => throw UnimplementedError();

  @override
  Future<StockCountSummary> submitStockCount({
    required String stockCountId,
    required bool skipUncounted,
  }) => throw UnimplementedError();

  @override
  Future<StockCountSummary> requestRecount({
    required String stockCountId,
    required List<String> lineIds,
    required String reason,
  }) => throw UnimplementedError();

  @override
  Future<StockCountSummary> approveStockCount({
    required String idempotencyKey,
    required String stockCountId,
    String? notes,
    List<String>? skipLineIds,
  }) => throw UnimplementedError();

  @override
  Future<StockCountSummary> cancelStockCount({
    required String stockCountId,
    required String reason,
  }) => throw UnimplementedError();
}

class _StaticOwnerRepo implements OwnerDashboardRepository {
  _StaticOwnerRepo(this.report);
  final OwnerDashboardReport report;

  @override
  Future<OwnerDashboardReport> fetchOwnerDashboard({
    String? branchId,
    String? businessDate,
  }) async => report;
}

class _OpenStubShiftRepo extends _StubShiftRepo {
  static const CashierSession _openSession = CashierSession(
    id: 'shift-open-1',
    branchId: 'branch-main',
    branchCode: 'MAIN',
    branchName: 'Main Electrical Shop',
    cashDrawerId: 'drw-1',
    cashDrawerCode: 'DRW-1',
    cashDrawerName: 'Main Counter Drawer',
    sessionNumber: 'CSH-MAIN-20261230-0001',
    businessDate: '2026-12-30',
    status: 'OPEN',
    cashierUserId: 'user-staff-1',
    cashierMembershipId: 'mem-1',
    cashierName: 'Su Su Cashier',
    openedAt: '2026-12-30T08:00:00Z',
    openingFloat: '50000',
  );

  @override
  Future<CurrentCashierSessionStatus> getCurrentSession({
    required String branchId,
    String? cashDrawerId,
  }) async => const CurrentCashierSessionStatus(session: _openSession, activeDrawerCount: 1);

  @override
  Future<CashierSessionSummary> getSessionSummary(String sessionId) async =>
      const CashierSessionSummary(
        session: _openSession,
        expectedCash: '125000',
        cashBreakdown: SessionCashBreakdown(
          openingFloat: '50000',
          cashSales: '80000',
          cashDrops: '5000',
          totalCashIn: '80000',
          totalCashOut: '5000',
          expectedClosingCash: '125000',
        ),
        salesCount: 4,
        salesTotal: '140000',
      );
}

class _FailingAuthRepo extends _StubAuthRepo {
  @override
  Future<StaffSession> staffLogin({
    required String domainCode,
    required String email,
    required String password,
    String? mfaCode,
  }) async => throw Exception('Invalid staff credentials');
}

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues(<String, Object>{});
  });

  group('PosRouter — Declarative GoRouter Auth Redirects & Full-Page Workflows', () {
    test('redirectForPosAuthState enforces strict auth boundaries across all routes', () {
      const loading = AsyncValue<StaffSession?>.loading();
      expect(redirectForPosAuthState(loading, PosRoutes.pos), PosRoutes.boot);
      expect(redirectForPosAuthState(loading, PosRoutes.settings), PosRoutes.boot);
      expect(redirectForPosAuthState(loading, PosRoutes.boot), isNull);

      const signedOut = AsyncValue<StaffSession?>.data(null);
      expect(redirectForPosAuthState(signedOut, PosRoutes.pos), PosRoutes.login);
      expect(redirectForPosAuthState(signedOut, PosRoutes.apiLogs), PosRoutes.login);
      expect(redirectForPosAuthState(signedOut, PosRoutes.invoices), PosRoutes.login);
      expect(redirectForPosAuthState(signedOut, PosRoutes.returns), PosRoutes.login);
      expect(redirectForPosAuthState(signedOut, PosRoutes.outbox), PosRoutes.login);
      expect(redirectForPosAuthState(signedOut, PosRoutes.settings), PosRoutes.login);
      expect(redirectForPosAuthState(signedOut, PosRoutes.securitySettings), PosRoutes.login);
      expect(redirectForPosAuthState(signedOut, PosRoutes.shift), PosRoutes.login);
      expect(redirectForPosAuthState(signedOut, PosRoutes.heldCarts), PosRoutes.login);
      expect(redirectForPosAuthState(signedOut, PosRoutes.scanner), PosRoutes.login);
      expect(
        redirectForPosAuthState(signedOut, PosRoutes.stockCountWorkbench('sc-1')),
        PosRoutes.login,
      );
      expect(redirectForPosAuthState(signedOut, PosRoutes.invoiceDetail('inv-1')), PosRoutes.login);
      expect(redirectForPosAuthState(signedOut, PosRoutes.invoiceReturn('inv-1')), PosRoutes.login);
      expect(redirectForPosAuthState(signedOut, PosRoutes.login), isNull);

      final authError = AsyncValue<StaffSession?>.error(Exception('boom'), StackTrace.empty);
      expect(redirectForPosAuthState(authError, PosRoutes.settings), PosRoutes.login);
      expect(redirectForPosAuthState(authError, PosRoutes.login), isNull);

      const nonStaff = AsyncValue<StaffSession?>.data(_nonStaffSession);
      expect(redirectForPosAuthState(nonStaff, PosRoutes.pos), PosRoutes.login);
      expect(redirectForPosAuthState(nonStaff, PosRoutes.settings), PosRoutes.login);

      const authed = AsyncValue<StaffSession?>.data(_staffSession);
      expect(redirectForPosAuthState(authed, '/'), PosRoutes.pos);
      expect(redirectForPosAuthState(authed, PosRoutes.boot), PosRoutes.pos);
      expect(redirectForPosAuthState(authed, PosRoutes.login), PosRoutes.pos);
      expect(redirectForPosAuthState(authed, PosRoutes.pos), isNull);
      expect(redirectForPosAuthState(authed, PosRoutes.apiLogs), isNull);
      expect(redirectForPosAuthState(authed, PosRoutes.invoices), isNull);
      expect(redirectForPosAuthState(authed, PosRoutes.returns), isNull);
      expect(redirectForPosAuthState(authed, PosRoutes.outbox), isNull);
      expect(redirectForPosAuthState(authed, PosRoutes.settings), isNull);
      expect(redirectForPosAuthState(authed, PosRoutes.securitySettings), isNull);
      expect(redirectForPosAuthState(authed, PosRoutes.shift), isNull);
      expect(redirectForPosAuthState(authed, PosRoutes.heldCarts), isNull);
      expect(redirectForPosAuthState(authed, PosRoutes.scanner), isNull);
      expect(redirectForPosAuthState(authed, PosRoutes.stockCountWorkbench('sc-1')), isNull);
      expect(redirectForPosAuthState(authed, PosRoutes.invoiceDetail('inv-1')), isNull);
      expect(redirectForPosAuthState(authed, PosRoutes.invoiceReturn('inv-1')), isNull);
    });

    testWidgets(
      'PosShellScreen pushes full-page Settings, Shift, Held Carts (with Resume pop result), and Scanner routes via GoRouter',
      (tester) async {
        tester.view.physicalSize = const Size(430, 900);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.resetPhysicalSize);
        addTearDown(tester.view.resetDevicePixelRatio);

        final permissions = InMemoryVelaPermissionService(
          initialStatuses: <VelaAppPermission, VelaPermissionStatus>{
            VelaAppPermission.camera: VelaPermissionStatus.unsupported,
          },
        );

        await tester.pumpWidget(
          ProviderScope(
            overrides: [
              staffAuthRepositoryProvider.overrideWithValue(_StubAuthRepo(session: _staffSession)),
              posRemoteRepositoryProvider.overrideWithValue(_StubPosRemoteRepo()),
              posLocalStoreProvider.overrideWithValue(InMemoryPosLocalStore()),
              staffProfileRepositoryProvider.overrideWithValue(_StubProfileRepo()),
              shiftRepositoryProvider.overrideWithValue(_StubShiftRepo()),
              heldCartRepositoryProvider.overrideWithValue(_StubHeldCartRepo()),
              pinTerminalStorageProvider.overrideWithValue(InMemoryPinTerminalStorage()),
              velaPermissionServiceProvider.overrideWithValue(permissions),
            ],
            child: const VelaPosApp(),
          ),
        );
        await tester.pumpAndSettle();

        // 1. Push full-page Staff Profile & Account Settings (/pos/settings)
        await tester.tap(find.byKey(const ValueKey<String>('pos-profile-settings-button')));
        await tester.pumpAndSettle();
        expect(find.byKey(const ValueKey<String>('pos-profile-settings-screen')), findsOneWidget);
        expect(find.byType(BackdropFilter), findsNothing);
        await tester.tap(find.byType(BackButton));
        await tester.pumpAndSettle();

        // 2. Push full-page Cashier Shift (/pos/shift)
        await tester.tap(find.byKey(const ValueKey<String>('pos-shift-button')));
        await tester.pumpAndSettle();
        expect(find.byKey(const ValueKey<String>('pos-cash-shift-screen')), findsOneWidget);
        await tester.tap(find.byType(BackButton));
        await tester.pumpAndSettle();

        // 3. Push full-page Held Carts (/pos/held-carts) -> Resume Cart returns HeldSaleRecord
        await tester.tap(find.byKey(const ValueKey<String>('pos-held-carts-pill')));
        await tester.pumpAndSettle();
        expect(find.byKey(const ValueKey<String>('pos-held-carts-screen')), findsOneWidget);
        expect(find.textContaining('SAL-HOLD-001'), findsOneWidget);
        await tester.tap(find.byKey(const ValueKey<String>('held-cart-resume-draft-1')));
        await tester.pumpAndSettle();

        // Returned to Register with resumed cart item
        expect(find.byKey(const ValueKey<String>('pos-held-carts-screen')), findsNothing);
        expect(find.textContaining('Resumed held cart SAL-HOLD-001'), findsWidgets);

        // 4. Push full-page Barcode Scanner (/pos/scanner) & return manual barcode via context.pop
        await tester.tap(find.byKey(const ValueKey<String>('pos-scan-barcode-button')));
        await tester.pumpAndSettle();
        expect(find.byKey(const ValueKey<String>('pos-barcode-scanner-screen')), findsOneWidget);
        await tester.enterText(
          find.byKey(const ValueKey<String>('scanner-manual-input')),
          '8850001001',
        );
        await tester.tap(find.byKey(const ValueKey<String>('scanner-manual-submit-button')));
        await tester.pumpAndSettle();
        expect(find.byKey(const ValueKey<String>('pos-barcode-scanner-screen')), findsNothing);
      },
    );
  });

  group('SalesHistoryView — VelaDropdownFilter Integration', () {
    testWidgets(
      'selecting invoice status in VelaDropdownFilter updates controller & queries repo',
      (tester) async {
        final spyRepo = _SpySalesHistoryRepo();
        late ProviderContainer container;

        await tester.pumpWidget(
          ProviderScope(
            overrides: [salesHistoryRepositoryProvider.overrideWithValue(spyRepo)],
            child: Consumer(
              builder: (context, ref, _) {
                container = ProviderScope.containerOf(context);
                return MaterialApp(
                  theme: AppTheme.light(),
                  home: const Scaffold(
                    body: SalesHistoryView(session: _staffSession, activeBranchId: 'branch-main'),
                  ),
                );
              },
            ),
          ),
        );
        await tester.pumpAndSettle();

        // Horizontal FilterChips are gone; VelaDropdownFilter is present
        expect(find.byType(FilterChip), findsNothing);
        final dropdownFinder = find.byKey(const ValueKey<String>('sales-history-status-dropdown'));
        expect(dropdownFinder, findsOneWidget);
        expect(
          tester.getSize(dropdownFinder).height,
          greaterThanOrEqualTo(VelaConstants.minTouchTarget),
        );

        // Select Unpaid
        await tester.tap(dropdownFinder);
        await tester.pumpAndSettle();
        await tester.tap(find.text('Unpaid').last);
        await tester.pumpAndSettle();

        expect(container.read(salesHistoryControllerProvider).filter, SalesHistoryFilter.unpaid);
        expect(spyRepo.lastStatus, InvoiceStatusValue.finalized);
        expect(spyRepo.lastUnpaidOnly, isTrue);

        // Select Voided
        await tester.tap(dropdownFinder);
        await tester.pumpAndSettle();
        await tester.tap(find.text('Voided').last);
        await tester.pumpAndSettle();

        expect(container.read(salesHistoryControllerProvider).filter, SalesHistoryFilter.voided);
        expect(spyRepo.lastStatus, InvoiceStatusValue.voided);
        expect(spyRepo.lastUnpaidOnly, isFalse);
      },
    );

    testWidgets('renders bilingual Myanmar labels in VelaDropdownFilter', (tester) async {
      final spyRepo = _SpySalesHistoryRepo();
      await tester.pumpWidget(
        ProviderScope(
          overrides: [salesHistoryRepositoryProvider.overrideWithValue(spyRepo)],
          child: MaterialApp(
            theme: AppTheme.light(locale: AppLocaleCode.my),
            home: const Scaffold(
              body: SalesHistoryView(
                session: _staffSession,
                activeBranchId: 'branch-main',
                isMy: true,
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      await tester.tap(find.byKey(const ValueKey<String>('sales-history-status-dropdown')));
      await tester.pumpAndSettle();
      expect(find.text('ငွေကျန်ရှိ'), findsOneWidget);
      expect(find.text('ပယ်ဖျက်ပြီး'), findsOneWidget);
    });
  });

  group('VelaPermissionService — Camera & Bluetooth Hardware Access', () {
    testWidgets(
      'BarcodeScannerScreen shows camera rationale -> grants -> activates viewfinder cleanly',
      (tester) async {
        final permissions = InMemoryVelaPermissionService(
          initialStatuses: <VelaAppPermission, VelaPermissionStatus>{
            VelaAppPermission.camera: VelaPermissionStatus.denied,
          },
          grantOnRequest: true,
        );
        PosScanIntent? emitted;

        await tester.pumpWidget(
          ProviderScope(
            overrides: [velaPermissionServiceProvider.overrideWithValue(permissions)],
            child: MaterialApp(
              theme: AppTheme.light(),
              home: BarcodeScannerScreen(
                closeOnDetect: false,
                onScanIntent: (intent) => emitted = intent,
                scannerViewBuilder: (onDetect) => Center(
                  child: FilledButton(
                    key: const ValueKey<String>('active-camera-viewfinder'),
                    onPressed: () => onDetect('vela://member/CUST-DW-007'),
                    child: const Text('Camera Active'),
                  ),
                ),
              ),
            ),
          ),
        );
        await tester.pumpAndSettle();

        // Rationale dialog shown before OS prompt
        expect(find.text('Camera Access Required'), findsOneWidget);
        expect(permissions.osPromptedPermissions, isEmpty);

        // User confirms rationale -> OS permission granted -> camera viewfinder renders
        await tester.tap(find.text('Continue'));
        await tester.pumpAndSettle();

        expect(permissions.osPromptedPermissions, <VelaAppPermission>[VelaAppPermission.camera]);
        expect(find.byKey(const ValueKey<String>('active-camera-viewfinder')), findsOneWidget);

        await tester.tap(find.byKey(const ValueKey<String>('active-camera-viewfinder')));
        await tester.pumpAndSettle();
        expect(
          emitted,
          const PosScanIntent.customer(code: 'CUST-DW-007', rawValue: 'vela://member/CUST-DW-007'),
        );
      },
    );

    testWidgets(
      'BarcodeScannerScreen shows Open App Settings on permanent denial while keeping manual entry usable',
      (tester) async {
        final permissions = InMemoryVelaPermissionService(
          initialStatuses: <VelaAppPermission, VelaPermissionStatus>{
            VelaAppPermission.camera: VelaPermissionStatus.permanentlyDenied,
          },
        );
        PosScanIntent? emitted;

        await tester.pumpWidget(
          ProviderScope(
            overrides: [velaPermissionServiceProvider.overrideWithValue(permissions)],
            child: MaterialApp(
              theme: AppTheme.light(),
              home: BarcodeScannerScreen(
                closeOnDetect: false,
                onScanIntent: (intent) => emitted = intent,
              ),
            ),
          ),
        );
        await tester.pumpAndSettle();

        // Open App Settings dialog presented immediately on permanentlyDenied
        expect(find.text('Enable Camera in Settings'), findsOneWidget);
        await tester.tap(find.text('Open App Settings').last);
        await tester.pumpAndSettle();

        expect(permissions.openSettingsCallCount, 1);
        expect(find.byKey(const ValueKey<String>('scanner-open-settings-button')), findsOneWidget);

        // Manual barcode entry remains 100% functional
        await tester.enterText(
          find.byKey(const ValueKey<String>('scanner-manual-input')),
          '၈၈၅၀၀၀၂၀၀၂',
        );
        await tester.tap(find.byKey(const ValueKey<String>('scanner-manual-submit-button')));
        await tester.pumpAndSettle();

        expect(emitted, const PosScanIntent.product(code: '8850002002', rawValue: '၈၈၅၀၀၀၂၀၀၂'));
      },
    );

    testWidgets(
      'Bluetooth printer discovery requests bluetoothConnect rationale and handles Open App Settings',
      (tester) async {
        tester.view.physicalSize = const Size(430, 900);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.resetPhysicalSize);
        addTearDown(tester.view.resetDevicePixelRatio);

        final permissions = InMemoryVelaPermissionService(
          initialStatuses: <VelaAppPermission, VelaPermissionStatus>{
            VelaAppPermission.bluetoothConnect: VelaPermissionStatus.denied,
          },
          grantOnRequest: true,
        );
        final btTransport = _SpyBluetoothPrinterTransport();

        await tester.pumpWidget(
          ProviderScope(
            overrides: [
              staffAuthRepositoryProvider.overrideWithValue(_StubAuthRepo(session: _staffSession)),
              posRemoteRepositoryProvider.overrideWithValue(_StubPosRemoteRepo()),
              posLocalStoreProvider.overrideWithValue(InMemoryPosLocalStore()),
              posPrinterTransportProvider.overrideWithValue(btTransport),
              pinTerminalStorageProvider.overrideWithValue(InMemoryPinTerminalStorage()),
              velaPermissionServiceProvider.overrideWithValue(permissions),
            ],
            child: const VelaPosApp(),
          ),
        );
        await tester.pumpAndSettle();

        // Navigate to Settings tab -> Printer Settings and switch to Bluetooth mode
        await tester.tap(find.text('Settings'));
        await tester.pumpAndSettle();
        await tester.tap(find.byKey(const ValueKey<String>('settings-tile-printer')));
        await tester.pumpAndSettle();
        await tester.tap(find.text('Bluetooth'));
        await tester.pumpAndSettle();

        // 1. Denied -> Rationale dialog -> Allow Bluetooth -> discovers paired printer
        await tester.tap(find.byKey(const ValueKey<String>('pos-bt-discover-button')));
        await tester.pumpAndSettle();

        expect(find.text('Bluetooth Printer Access'), findsOneWidget);
        expect(btTransport.discoverCalls, 0);

        await tester.tap(find.text('Allow Bluetooth'));
        await tester.pumpAndSettle();

        expect(permissions.osPromptedPermissions, <VelaAppPermission>[
          VelaAppPermission.bluetoothConnect,
        ]);
        expect(btTransport.discoverCalls, 1);
        expect(find.text('XP-80 Thermal'), findsOneWidget);

        // 2. Permanently denied -> Open App Settings dialog & discovery skipped
        permissions.setStatus(
          VelaAppPermission.bluetoothConnect,
          VelaPermissionStatus.permanentlyDenied,
        );
        await tester.tap(find.byKey(const ValueKey<String>('pos-bt-discover-button')));
        await tester.pumpAndSettle();

        expect(find.text('Enable Bluetooth in Settings'), findsOneWidget);
        await tester.tap(find.text('Open App Settings'));
        await tester.pumpAndSettle();

        expect(permissions.openSettingsCallCount, 1);
        expect(btTransport.discoverCalls, 1);
      },
    );
  });

  group('Responsive Sizing (320dp, 390dp, 840dp) & Skeleton Loaders', () {
    for (final viewport in const <({String label, Size size, int expectedColumns})>[
      (label: '320dp compact phone', size: Size(320, 640), expectedColumns: 2),
      (label: '390dp standard phone', size: Size(390, 844), expectedColumns: 2),
      (label: '840dp tablet', size: Size(840, 1024), expectedColumns: 4),
    ]) {
      testWidgets('PosShellScreen renders cleanly without overflow on ${viewport.label}', (
        tester,
      ) async {
        tester.view.physicalSize = viewport.size;
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.resetPhysicalSize);
        addTearDown(tester.view.resetDevicePixelRatio);

        await tester.pumpWidget(
          ProviderScope(
            overrides: [
              staffAuthRepositoryProvider.overrideWithValue(_StubAuthRepo(session: _staffSession)),
              posRemoteRepositoryProvider.overrideWithValue(_StubPosRemoteRepo()),
              posLocalStoreProvider.overrideWithValue(InMemoryPosLocalStore()),
              pinTerminalStorageProvider.overrideWithValue(InMemoryPinTerminalStorage()),
            ],
            child: const VelaPosApp(),
          ),
        );
        await tester.pumpAndSettle();

        expect(tester.takeException(), isNull);
        expect(find.byType(BackdropFilter), findsNothing);

        final grid = tester.widget<GridView>(
          find.byKey(const ValueKey<String>('pos-catalog-grid')),
        );
        final delegate = grid.gridDelegate as SliverGridDelegateWithFixedCrossAxisCount;
        expect(delegate.crossAxisCount, viewport.expectedColumns);
      });
    }

    testWidgets(
      'OwnerDashboardScreen, SalesHistoryView & StockCountsView render Vela skeleton loaders while loading',
      (tester) async {
        final ownerCompleter = Completer<OwnerDashboardReport>();
        final salesCompleter = Completer<PaginatedInvoices>();
        final stockCompleter = Completer<PaginatedStockCounts>();

        await tester.pumpWidget(
          ProviderScope(
            key: UniqueKey(),
            overrides: [
              ownerDashboardRepositoryProvider.overrideWithValue(_PendingOwnerRepo(ownerCompleter)),
            ],
            child: MaterialApp(
              theme: AppTheme.light(),
              home: const Scaffold(
                body: OwnerDashboardScreen(session: _staffSession, activeBranchId: 'branch-main'),
              ),
            ),
          ),
        );
        await tester.pump();
        await tester.pump();
        expect(find.byType(VelaCardSkeleton), findsOneWidget);
        expect(find.byType(VelaListSkeleton), findsOneWidget);

        await tester.pumpWidget(
          ProviderScope(
            key: UniqueKey(),
            overrides: [
              salesHistoryRepositoryProvider.overrideWithValue(
                _SpySalesHistoryRepo(pendingCompleter: salesCompleter),
              ),
            ],
            child: MaterialApp(
              theme: AppTheme.light(),
              home: const Scaffold(
                body: SalesHistoryView(session: _staffSession, activeBranchId: 'branch-main'),
              ),
            ),
          ),
        );
        await tester.pump();
        await tester.pump();
        expect(find.byType(VelaListSkeleton), findsOneWidget);

        await tester.pumpWidget(
          ProviderScope(
            key: UniqueKey(),
            overrides: [
              stockCountRepositoryProvider.overrideWithValue(
                _PendingStockCountRepo(stockCompleter),
              ),
            ],
            child: MaterialApp(
              theme: AppTheme.light(),
              home: const Scaffold(
                body: StockCountsView(session: _staffSession, activeBranchId: 'branch-main'),
              ),
            ),
          ),
        );
        await tester.pump();
        await tester.pump();
        expect(find.byType(VelaListSkeleton), findsOneWidget);
      },
    );

    testWidgets(
      'GoRouter pushes full-page InvoiceDetailScreen -> CreateSalesReturnScreen and StockCountWorkbenchScreen',
      (tester) async {
        final spySalesRepo = _SpySalesHistoryRepo();
        final stubStockRepo = _PendingStockCountRepo(Completer<PaginatedStockCounts>());

        late GoRouter router;
        await tester.pumpWidget(
          ProviderScope(
            overrides: [
              staffAuthRepositoryProvider.overrideWithValue(_StubAuthRepo(session: _staffSession)),
              posRemoteRepositoryProvider.overrideWithValue(_StubPosRemoteRepo()),
              posLocalStoreProvider.overrideWithValue(InMemoryPosLocalStore()),
              salesHistoryRepositoryProvider.overrideWithValue(spySalesRepo),
              stockCountRepositoryProvider.overrideWithValue(stubStockRepo),
              pinTerminalStorageProvider.overrideWithValue(InMemoryPinTerminalStorage()),
            ],
            child: Consumer(
              builder: (context, ref, _) {
                router = ref.watch(posRouterProvider);
                return const VelaPosApp();
              },
            ),
          ),
        );
        await tester.pumpAndSettle();

        // Push Invoice Detail route
        unawaited(router.push(PosRoutes.invoiceDetail('inv-101')));
        await tester.pumpAndSettle();
        expect(find.byKey(const ValueKey<String>('pos-invoice-detail-screen')), findsOneWidget);
        expect(find.text('INV-2026-00101'), findsWidgets);

        // Push Sales Return child route
        await tester.tap(find.byKey(const ValueKey<String>('invoice-detail-return-button')));
        await tester.pumpAndSettle();
        expect(
          find.byKey(const ValueKey<String>('pos-create-sales-return-screen')),
          findsOneWidget,
        );

        // Pop back to /pos and push Stock Count Workbench route
        router.go(PosRoutes.pos);
        await tester.pumpAndSettle();
        unawaited(router.push(PosRoutes.stockCountWorkbench('sc-99')));
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 300));
        expect(
          find.byKey(const ValueKey<String>('pos-stock-count-workbench-screen')),
          findsOneWidget,
        );
      },
    );

    test('ScanResultParser handles encoded/malformed vela://member URIs safely', () {
      expect(ScanResultParser.parse('vela://member/'), isNull);
      expect(ScanResultParser.parse('vela://member/   '), isNull);
      final encoded = VelaQrCodeCard.buildMemberQrPayload('CUST-DW-001');
      final parsed = ScanResultParser.parse(encoded);
      expect(parsed, isA<CustomerScanIntent>());
      expect(parsed!.code, 'CUST-DW-001');

      // Double-decode guard: %251 decodes once in Uri.pathSegments to "%1" and must not throw.
      final tricky = ScanResultParser.parse('vela://member/CUST%251');
      expect(tricky, isA<CustomerScanIntent>());
      expect(tricky!.code, 'CUST%1');
    });

    testWidgets(
      'Register catalog and Stock lookup display only product name (never secondary name)',
      (tester) async {
        await tester.pumpWidget(
          ProviderScope(
            overrides: [
              staffAuthRepositoryProvider.overrideWithValue(_StubAuthRepo(session: _staffSession)),
              posRemoteRepositoryProvider.overrideWithValue(_StubPosRemoteRepo()),
              posLocalStoreProvider.overrideWithValue(InMemoryPosLocalStore()),
              pinTerminalStorageProvider.overrideWithValue(InMemoryPinTerminalStorage()),
            ],
            child: const VelaPosApp(),
          ),
        );
        await tester.pumpAndSettle();

        // Register tab displays product name, never nameSecondary.
        expect(find.text('Copper Cable 2.5mm'), findsOneWidget);
        expect(find.text('LED Bulb 12W'), findsOneWidget);
        expect(find.text('ကြေးဝါယာကြိုး ၂.၅မမ'), findsNothing);
        expect(find.text('မီးသီး ၁၂ဝပ်'), findsNothing);

        // Stock tab displays product name, never nameSecondary.
        await tester.tap(find.text('Stock'));
        await tester.pumpAndSettle();
        expect(find.text('Copper Cable 2.5mm'), findsOneWidget);
        expect(find.text('LED Bulb 12W'), findsOneWidget);
        expect(find.text('ကြေးဝါယာကြိုး ၂.၅မမ'), findsNothing);
        expect(find.text('မီးသီး ၁၂ဝပ်'), findsNothing);
      },
    );
  });

  group('Web-Inspired Material 3 Core Component Adoption (All 11 Vela Widgets)', () {
    testWidgets(
      'PosShellScreen adopts VelaSearchField, VelaQtyStepper (Trash morph + Undo toast), VelaSegmentedControl, VelaSwitch, VelaTextField, VelaAlert & VelaButton',
      (tester) async {
        tester.view.physicalSize = const Size(1280, 900);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.resetPhysicalSize);
        addTearDown(tester.view.resetDevicePixelRatio);

        await tester.pumpWidget(
          ProviderScope(
            overrides: [
              staffAuthRepositoryProvider.overrideWithValue(_StubAuthRepo(session: _staffSession)),
              posRemoteRepositoryProvider.overrideWithValue(_StubPosRemoteRepo()),
              posLocalStoreProvider.overrideWithValue(InMemoryPosLocalStore()),
              pinTerminalStorageProvider.overrideWithValue(InMemoryPinTerminalStorage()),
            ],
            child: const VelaPosApp(),
          ),
        );
        await tester.pumpAndSettle();

        // 1. Zero permanent top status banner when online + VelaSearchField with integrated Scan pill
        expect(find.byKey(const ValueKey<String>('pos-shell-status-alert')), findsNothing);
        expect(find.byType(VelaSearchField), findsOneWidget);
        expect(find.byKey(const ValueKey<String>('vela_search_scan_button')), findsOneWidget);
        expect(find.byType(BackdropFilter), findsNothing);
        expect(find.byType(SegmentedButton), findsNothing);

        // Search filters catalog cleanly and clear resets
        await tester.enterText(find.byKey(const ValueKey<String>('pos-catalog-search')), 'LED');
        await tester.pumpAndSettle();
        expect(find.text('LED Bulb 12W'), findsOneWidget);
        expect(find.text('Copper Cable 2.5mm'), findsNothing);

        await tester.tap(find.byKey(const ValueKey<String>('vela_search_clear_button')));
        await tester.pumpAndSettle();
        expect(find.text('Copper Cable 2.5mm'), findsOneWidget);

        // 2. Add item -> VelaQtyStepper renders at qty 1 with Trash morph
        await tester.tap(find.byKey(const ValueKey<String>('pos-add-prod-2')));
        await tester.pumpAndSettle();

        final stepperFinder = find.byKey(const ValueKey<String>('pos-cart-qty-stepper-prod-2'));
        expect(stepperFinder, findsOneWidget);
        expect(
          find.descendant(
            of: stepperFinder,
            matching: find.byKey(const ValueKey<String>('vela_qty_stepper_trash')),
          ),
          findsOneWidget,
        );

        // Increment qty 1 -> 2 morphs Trash into Minus
        await tester.tap(
          find.descendant(
            of: stepperFinder,
            matching: find.byKey(const ValueKey<String>('vela_qty_stepper_increment')),
          ),
        );
        await tester.pumpAndSettle();
        expect(
          find.descendant(
            of: stepperFinder,
            matching: find.byKey(const ValueKey<String>('vela_qty_stepper_decrement')),
          ),
          findsOneWidget,
        );
        expect(
          find.descendant(
            of: stepperFinder,
            matching: find.byKey(const ValueKey<String>('vela_qty_stepper_trash')),
          ),
          findsNothing,
        );

        // Decrement 2 -> 1 morphs back to Trash; tapping Trash removes line & shows Undo VelaToast
        await tester.tap(
          find.descendant(
            of: stepperFinder,
            matching: find.byKey(const ValueKey<String>('vela_qty_stepper_decrement')),
          ),
        );
        await tester.pumpAndSettle();
        await tester.tap(
          find.descendant(
            of: stepperFinder,
            matching: find.byKey(const ValueKey<String>('vela_qty_stepper_trash')),
          ),
        );
        await tester.pumpAndSettle();

        expect(stepperFinder, findsNothing);
        expect(find.byKey(const ValueKey<String>('vela_toast_card')), findsOneWidget);
        expect(find.text('Undo'), findsOneWidget);

        // Tap Undo restores the cart line cleanly
        await tester.tap(find.text('Undo'));
        await tester.pumpAndSettle();
        expect(stepperFinder, findsOneWidget);

        // 3. Checkout panel uses VelaSegmentedControl, VelaTextField, VelaSwitch & VelaButton
        expect(find.byKey(const ValueKey<String>('pos-discount-type-toggle')), findsOneWidget);
        expect(find.byType(VelaTextField), findsAtLeastNWidgets(1));
        expect(find.byType(VelaButton), findsAtLeastNWidgets(2));

        // 4. Settings hub -> Printer Settings uses VelaSegmentedControl, VelaTextField (Myanmar digits), VelaSwitch & VelaButton
        await tester.tap(find.text('Settings'));
        await tester.pumpAndSettle();
        expect(find.byKey(const ValueKey<String>('pos-settings-section-list')), findsOneWidget);
        await tester.tap(find.byKey(const ValueKey<String>('settings-tile-printer')));
        await tester.pumpAndSettle();

        expect(find.byKey(const ValueKey<String>('pos-printer-conn-toggle')), findsOneWidget);
        expect(find.byKey(const ValueKey<String>('pos-printer-width-toggle')), findsOneWidget);
        expect(find.byType(VelaSwitch), findsNWidgets(3));
        expect(find.byType(SwitchListTile), findsNothing);

        // Myanmar digits normalize live in TCP Port VelaTextField
        await tester.enterText(find.byKey(const ValueKey<String>('pos-printer-port')), '၉၁၀၀');
        await tester.pumpAndSettle();
        final portField = tester.widget<TextField>(
          find.byKey(const ValueKey<String>('pos-printer-port')),
        );
        expect(portField.controller?.text, '9100');

        // Toggle Auto-open Cash Drawer VelaSwitch cleanly
        final autoDrawerSwitch = find.descendant(
          of: find.byKey(const ValueKey<String>('pos-auto-drawer-switch')),
          matching: find.byType(VelaSwitch),
        );
        final beforeDrawer = tester.widget<VelaSwitch>(autoDrawerSwitch).value;
        await tester.ensureVisible(autoDrawerSwitch);
        await tester.pumpAndSettle();
        await tester.tap(autoDrawerSwitch);
        await tester.pumpAndSettle();
        expect(tester.widget<VelaSwitch>(autoDrawerSwitch).value, !beforeDrawer);
      },
    );

    testWidgets(
      'OwnerDashboardScreen & CashShiftSheet adopt VelaMetricStrip, VelaSegmentedControl & VelaAlert',
      (tester) async {
        final ownerReport = OwnerDashboardReport.fromJson(<String, dynamic>{
          'currency': 'MMK',
          'currencyScale': 0,
          'timezone': 'Asia/Yangon',
          'businessDate': '2026-12-30',
          'branchId': 'branch-main',
          'sales': <String, dynamic>{
            'invoiceCount': 12,
            'grossSales': '850000',
            'refundsTotal': '50000',
            'netSales': '800000',
            'cashSales': '500000',
            'mmqrSales': '100000',
            'kpaySales': '150000',
            'digitalSales': '250000',
            'otherSales': '0',
            'creditSales': '50000',
            'customerCollections': '100000',
            'expensesTotal': '20000',
            'cashExpensesTotal': '20000',
          },
          'cashControl': <String, dynamic>{
            'openSessionsCount': 1,
            'closedSessionsCount': 0,
            'unreviewedSessionCount': 0,
            'totalCashVariance': '0',
            'closingStatus': 'NOT_CLOSED',
            'closings': const <Map<String, dynamic>>[],
          },
          'inventory': <String, dynamic>{
            'totalSkus': 120,
            'totalWacValue': '5000000',
            'lowStockCount': 5,
            'outOfStockCount': 1,
            'pendingAdjustmentCount': 0,
            'openStockCountCount': 0,
          },
          'credit': <String, dynamic>{
            'totalOpenAr': '450000',
            'overdueArTotal': '120000',
            'overdueInvoiceCount': 2,
            'totalOpenAp': '300000',
            'overdueApTotal': '0',
            'dueIn7DaysApTotal': '0',
            'overdueSupplierCount': 0,
            'pendingPurchaseApprovalsCount': 0,
          },
          'sessions': const <Map<String, dynamic>>[],
          'alerts': const <Map<String, dynamic>>[],
        });

        await tester.pumpWidget(
          ProviderScope(
            key: UniqueKey(),
            overrides: [
              ownerDashboardRepositoryProvider.overrideWithValue(_StaticOwnerRepo(ownerReport)),
            ],
            child: MaterialApp(
              theme: AppTheme.light(),
              home: const Scaffold(
                body: OwnerDashboardScreen(
                  session: _staffSession,
                  activeBranchId: 'branch-main',
                  activeBranchName: 'Main Electrical Shop',
                ),
              ),
            ),
          ),
        );
        await tester.pumpAndSettle();

        expect(find.byType(VelaMetricStrip), findsOneWidget);
        expect(find.byType(LinearProgressIndicator), findsOneWidget);
        expect(find.byKey(const ValueKey<String>('vela_metric_exception_dot')), findsOneWidget);
        expect(find.byKey(const ValueKey<String>('owner-date-range-toggle')), findsOneWidget);
        expect(find.byKey(const ValueKey<String>('owner-branch-scope-toggle')), findsOneWidget);
        expect(find.byType(BackdropFilter), findsNothing);

        // CashShiftSheet Z-Summary adopts VelaMetricStrip & VelaSegmentedControl
        await tester.pumpWidget(
          ProviderScope(
            key: UniqueKey(),
            overrides: [shiftRepositoryProvider.overrideWithValue(_OpenStubShiftRepo())],
            child: MaterialApp(
              theme: AppTheme.light(),
              home: const Scaffold(
                body: CashShiftSheet(
                  session: _staffSession,
                  branchId: 'branch-main',
                  fullPage: true,
                ),
              ),
            ),
          ),
        );
        await tester.pumpAndSettle();

        expect(find.byKey(const ValueKey<String>('shift-z-summary-metric-strip')), findsOneWidget);
        expect(find.byType(VelaMetricStrip), findsOneWidget);
        expect(find.text('Opening Float'), findsWidgets);
        expect(find.text('Cash Sales'), findsWidgets);
        expect(find.text('Cash In / Out'), findsOneWidget);
        expect(find.text('Expected Cash'), findsOneWidget);
        expect(find.text('Variance'), findsOneWidget);
        expect(find.byType(VelaSegmentedControl<dynamic>), findsNothing);
        expect(find.byKey(const ValueKey<String>('shift-panel-selector')), findsOneWidget);
      },
    );

    testWidgets(
      'StaffLoginScreen & StaffProfileSettingsSheet adopt VelaAlert, VelaTextField, VelaSegmentedControl, VelaSwitch & VelaButton',
      (tester) async {
        // 1. StaffLoginScreen auth error -> VelaAlert + password toggle + VelaButton
        await tester.pumpWidget(
          ProviderScope(
            key: UniqueKey(),
            overrides: [staffAuthRepositoryProvider.overrideWithValue(_FailingAuthRepo())],
            child: const VelaPosApp(),
          ),
        );
        await tester.pumpAndSettle();

        expect(find.byType(VelaTextField), findsNWidgets(3));
        expect(
          find.byKey(const ValueKey<String>('vela_text_field_password_toggle')),
          findsOneWidget,
        );
        expect(find.byKey(const ValueKey<String>('pos-login-locale-toggle')), findsOneWidget);

        await tester.enterText(find.byKey(const ValueKey<String>('pos-domain-field')), 'DUWUNSTAR');
        await tester.enterText(
          find.byKey(const ValueKey<String>('pos-email-field')),
          'cashier@duwunstar.com',
        );
        await tester.enterText(
          find.byKey(const ValueKey<String>('pos-password-field')),
          'WrongPass123!',
        );
        await tester.ensureVisible(find.byKey(const ValueKey<String>('pos-login-button')));
        await tester.tap(find.byKey(const ValueKey<String>('pos-login-button')));
        await tester.pumpAndSettle();

        expect(find.byKey(const ValueKey<String>('pos-login-error-alert')), findsOneWidget);
        expect(find.byType(VelaAlert), findsOneWidget);

        // 2. StaffProfileSettingsSheet -> VelaSegmentedControl + VelaSwitch toggles
        await tester.pumpWidget(
          ProviderScope(
            key: UniqueKey(),
            overrides: [staffProfileRepositoryProvider.overrideWithValue(_StubProfileRepo())],
            child: MaterialApp(
              theme: AppTheme.light(),
              home: const Scaffold(
                body: StaffProfileSettingsSheet(session: _staffSession, fullPage: true),
              ),
            ),
          ),
        );
        await tester.pumpAndSettle();

        final autoPrintTile = find.byKey(const ValueKey<String>('profile-pref-autoprint-switch'));
        await tester.scrollUntilVisible(
          autoPrintTile,
          220,
          scrollable: find.byType(Scrollable).first,
        );
        await tester.pumpAndSettle();

        expect(find.byKey(const ValueKey<String>('profile-pref-theme-segmented')), findsOneWidget);
        expect(find.byKey(const ValueKey<String>('profile-pref-locale-segmented')), findsOneWidget);
        expect(find.byType(VelaSwitch), findsNWidgets(3));
        expect(find.byType(SwitchListTile), findsNothing);
        expect(find.byType(BackdropFilter), findsNothing);

        final switchFinder = find.descendant(of: autoPrintTile, matching: find.byType(VelaSwitch));
        final beforeAutoPrint = tester.widget<VelaSwitch>(switchFinder).value;
        await tester.tap(switchFinder);
        await tester.pumpAndSettle();
        expect(tester.widget<VelaSwitch>(switchFinder).value, !beforeAutoPrint);
      },
    );

    testWidgets(
      'PosShellScreen renders concentric VelaBottomNavBar with filled active icons on phones and NavigationRail on tablets',
      (tester) async {
        tester.view.physicalSize = const Size(390, 844);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.resetPhysicalSize);
        addTearDown(tester.view.resetDevicePixelRatio);

        await tester.pumpWidget(
          ProviderScope(
            key: UniqueKey(),
            overrides: [
              staffAuthRepositoryProvider.overrideWithValue(_StubAuthRepo(session: _staffSession)),
              posRemoteRepositoryProvider.overrideWithValue(_StubPosRemoteRepo()),
              posLocalStoreProvider.overrideWithValue(InMemoryPosLocalStore()),
              staffProfileRepositoryProvider.overrideWithValue(_StubProfileRepo()),
              shiftRepositoryProvider.overrideWithValue(_StubShiftRepo()),
              heldCartRepositoryProvider.overrideWithValue(_StubHeldCartRepo()),
              pinTerminalStorageProvider.overrideWithValue(InMemoryPinTerminalStorage()),
            ],
            child: const VelaPosApp(),
          ),
        );
        await tester.pumpAndSettle();

        // Phone shell (< 768 dp): floating concentric VelaBottomNavBar, zero BackdropFilters.
        expect(find.byType(VelaBottomNavBar), findsOneWidget);
        expect(find.byType(NavigationRail), findsNothing);
        expect(find.byType(BackdropFilter), findsNothing);

        final Rect dockRect = tester.getRect(find.byKey(VelaBottomNavBar.dockKey));
        final Rect gliderRect = tester.getRect(find.byKey(VelaBottomNavBar.gliderKey));
        expect(gliderRect.top - dockRect.top, closeTo(4, 0.01));
        expect(dockRect.bottom - gliderRect.bottom, closeTo(4, 0.01));
        expect(gliderRect.left - dockRect.left, closeTo(4, 0.01));

        // Tab 0 (POS) active -> filled icon; Tab 4 (Settings) inactive -> outlined icon.
        expect(
          find.descendant(
            of: find.byType(VelaBottomNavBar),
            matching: find.byIcon(Icons.point_of_sale_rounded),
          ),
          findsOneWidget,
        );
        expect(
          find.descendant(
            of: find.byType(VelaBottomNavBar),
            matching: find.byIcon(Icons.grid_view_outlined),
          ),
          findsOneWidget,
        );
        expect(
          find.descendant(
            of: find.byType(VelaBottomNavBar),
            matching: find.byIcon(Icons.analytics_outlined),
          ),
          findsOneWidget,
        );
        expect(
          find.descendant(
            of: find.byType(VelaBottomNavBar),
            matching: find.byIcon(Icons.settings_outlined),
          ),
          findsOneWidget,
        );

        // Tap Settings tab -> swaps to solid filled icon and POS swaps back to outlined.
        await tester.tap(find.byKey(VelaBottomNavBar.itemKey(4)));
        await tester.pumpAndSettle();
        expect(
          find.descendant(
            of: find.byType(VelaBottomNavBar),
            matching: find.byIcon(Icons.settings_rounded),
          ),
          findsOneWidget,
        );
        expect(
          find.descendant(
            of: find.byType(VelaBottomNavBar),
            matching: find.byIcon(Icons.point_of_sale_outlined),
          ),
          findsOneWidget,
        );

        // Tablet viewport (>= 768 dp): swaps to NavigationRail and removes VelaBottomNavBar.
        tester.view.physicalSize = const Size(1024, 768);
        await tester.pumpAndSettle();
        expect(find.byType(NavigationRail), findsOneWidget);
        expect(find.byType(VelaBottomNavBar), findsNothing);
        expect(find.byType(BackdropFilter), findsNothing);
      },
    );
  });
}
