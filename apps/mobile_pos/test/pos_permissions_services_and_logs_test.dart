import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart';
import 'package:vela_pos/app.dart';
import 'package:vela_pos/core/config/pos_app_config.dart';
import 'package:vela_pos/core/network/pos_api_client.dart';
import 'package:vela_pos/core/preferences/pos_preferences_controller.dart';
import 'package:vela_pos/features/auth/data/staff_session_cache.dart';
import 'package:vela_pos/features/auth/domain/staff_auth_models.dart';
import 'package:vela_pos/features/auth/domain/staff_auth_repository.dart';
import 'package:vela_pos/features/auth/presentation/staff_auth_controller.dart';
import 'package:vela_pos/features/held_carts/data/remote_held_cart_repository.dart';
import 'package:vela_pos/features/held_carts/domain/held_cart_models.dart';
import 'package:vela_pos/features/held_carts/domain/held_cart_repository.dart';
import 'package:vela_pos/features/owner_console/domain/owner_dashboard_models.dart';
import 'package:vela_pos/features/owner_console/domain/owner_dashboard_repository.dart';
import 'package:vela_pos/features/owner_console/presentation/owner_dashboard_controller.dart';
import 'package:vela_pos/features/pin_switch/data/remote_pin_switch_repository.dart';
import 'package:vela_pos/features/pin_switch/data/secure_pin_terminal_storage.dart';
import 'package:vela_pos/features/pin_switch/domain/pin_switch_models.dart';
import 'package:vela_pos/features/pos/data/pos_local_store.dart';
import 'package:vela_pos/features/pos/data/remote_pos_repository.dart';
import 'package:vela_pos/features/pos/domain/pos_models.dart';
import 'package:vela_pos/features/pos/domain/pos_permissions.dart';
import 'package:vela_pos/features/pos/presentation/pos_controller.dart';
import 'package:vela_pos/features/profile/data/remote_staff_profile_repository.dart';
import 'package:vela_pos/features/profile/domain/staff_profile_models.dart';
import 'package:vela_pos/features/profile/domain/staff_profile_repository.dart';
import 'package:vela_pos/features/sales_history/domain/sales_history_models.dart';
import 'package:vela_pos/features/sales_history/domain/sales_history_repository.dart';
import 'package:vela_pos/features/sales_history/presentation/sales_history_controller.dart';
import 'package:vela_pos/features/shifts/data/remote_shift_repository.dart';
import 'package:vela_pos/features/shifts/domain/shift_models.dart';
import 'package:vela_pos/features/shifts/domain/shift_repository.dart';

StaffSession _makeSession({
  String userId = 'user-1',
  String fullName = 'Test Staff',
  required List<String> permissions,
}) {
  return StaffSession(
    actorType: 'STAFF',
    audience: 'retail-erp:staff',
    userId: userId,
    fullName: fullName,
    email: 'staff@duwunstar.com',
    tenantId: 'tenant-duwunstar',
    domainCode: 'DUWUNSTAR',
    shopName: 'Duwun Star Main',
    defaultCurrency: 'MMK',
    currencyScale: 0,
    branchId: 'branch-main',
    allowedBranchIds: const <String>['branch-main'],
    maxDiscountPercent: '15',
    permissions: permissions,
  );
}

const _fullPermissions = <String>[
  'sales.create',
  'invoices.read',
  'sales_returns.read',
  'cash.session.operate',
  'inventory.read',
  'inventory.count',
  'inventory.count.manage',
  'reports.read',
];

class _StubAuthRepo implements StaffAuthRepository {
  _StubAuthRepo(this.session);
  StaffSession? session;

  @override
  Future<StaffSession?> restoreSession() async => session;

  @override
  Future<StaffSession> staffLogin({
    required String domainCode,
    required String email,
    required String password,
    String? mfaCode,
  }) async => session!;

  @override
  Future<void> logout() async {
    session = null;
  }
}

class _StubStaffProfileRepo implements StaffProfileRepository {
  @override
  Future<StaffProfile> getProfile() async => const StaffProfile(
    id: 'user-1',
    email: 'staff@duwunstar.com',
    fullName: 'Daw Thandar',
    phone: '09250001001',
    platformRole: 'NONE',
    isActive: true,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2027-01-01T10:00:00Z',
  );

  @override
  Future<StaffMfaStatus> getMfaStatus() async =>
      const StaffMfaStatus(enabled: false, required: false);

  @override
  Future<StaffProfile> updateProfile(UpdateStaffProfileRequest request) async => StaffProfile(
    id: 'user-1',
    email: 'staff@duwunstar.com',
    fullName: request.fullName ?? 'Daw Thandar',
    phone: request.clearPhone ? null : request.phone,
    platformRole: 'NONE',
    isActive: true,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2027-01-01T10:05:00Z',
  );

  @override
  Future<ChangePasswordResult> changePassword(ChangePasswordRequest request) async =>
      const ChangePasswordResult(success: true, revokedOtherSessionsCount: 0);

  @override
  Future<RevokeAllSessionsResult> revokeAllSessions() async =>
      const RevokeAllSessionsResult(success: true, revokedSessionsCount: 1);

  @override
  Future<PosPinStatusResult> setMyPosPin(SetPosPinRequest request) async =>
      const PosPinStatusResult(membershipId: 'm-1', pinSetAt: '2027-01-01T10:00:00Z');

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

class _CountingPosRemoteRepo implements PosRemoteRepository {
  int syncCalls = 0;
  int checkoutCalls = 0;

  @override
  Future<PosSyncSnapshot> syncBranchData({
    required String branchId,
    List<String> allowedBranchIds = const <String>[],
    String? productsUpdatedSince,
    String? inventoryUpdatedSince,
    String? customersUpdatedSince,
  }) async {
    syncCalls += 1;
    return const PosSyncSnapshot(
      resolvedBranchId: 'branch-main',
      branches: <PosBranch>[
        PosBranch(id: 'branch-main', code: 'MAIN', name: 'Main Electrical Shop', isDefault: true),
      ],
      catalog: <PosCatalogItem>[
        PosCatalogItem(
          productId: 'prod-1',
          sku: 'LED-12W',
          barcode: '8850001001',
          name: 'LED Bulb 12W',
          nameSecondary: 'မီးသီး ၁၂ဝပ်',
          categoryName: 'Lighting',
          baseUnitId: 'unit-pcs',
          baseUnitCode: 'PCS',
          sellingPrice: '4500',
          taxRate: '0',
          availableStock: '30',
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
      ],
      customers: <PosCustomer>[
        PosCustomer(id: 'cust-walkin', code: 'WALK-IN', name: 'Walk-In Customer', isWalkIn: true),
      ],
      walkInCustomerId: 'cust-walkin',
    );
  }

  @override
  Future<PosCheckoutResponse> submitCheckout(OfflineQueuedSale sale) async {
    checkoutCalls += 1;
    return PosCheckoutResponse(
      invoiceNumber: 'INV-2026-000$checkoutCalls',
      saleNumber: 'SAL-2026-000$checkoutCalls',
    );
  }

  @override
  Future<OfflineSyncBatchResponse> submitOfflineSyncBatch(List<OfflineQueuedSale> sales) async {
    final results = <OfflineSyncSaleResult>[];
    for (final sale in sales) {
      checkoutCalls += 1;
      results.add(
        OfflineSyncSaleResult(
          idempotencyKey: sale.idempotencyKey,
          offlineReceiptNumber: sale.offlineReceiptNumber,
          status: OfflineSyncSaleOutcomeStatus.synced,
          invoiceNumber: 'INV-2026-000$checkoutCalls',
          saleNumber: 'SAL-2026-000$checkoutCalls',
          reconciliationStatus: 'NONE',
        ),
      );
    }
    return OfflineSyncBatchResponse(
      syncedCount: results.length,
      oversoldCount: 0,
      alreadySyncedCount: 0,
      rejectedCount: 0,
      results: results,
    );
  }
}

class _CountingSalesHistoryRepo implements SalesHistoryRepository {
  int invoicesCalls = 0;
  int returnsCalls = 0;

  @override
  Future<PaginatedInvoices> listInvoices({
    String? branchId,
    InvoiceStatusValue? status,
    bool unpaidOnly = false,
    String? search,
    int page = 1,
    int limit = 30,
  }) async {
    invoicesCalls += 1;
    return const PaginatedInvoices(
      data: <InvoiceSummary>[
        InvoiceSummary(
          id: 'inv-501',
          tenantId: 'tenant-duwunstar',
          branchId: 'branch-main',
          branchCode: 'MAIN',
          branchName: 'Main Electrical Shop',
          customerId: 'cust-1',
          customerCode: 'CUST-0001',
          customerName: 'U Aung Contractor',
          invoiceNumber: 'INV-2026-00501',
          sourceType: 'LIVE_SALE',
          status: InvoiceStatusValue.finalized,
          issuedAt: '2026-12-30T04:00:00Z',
          subtotal: '12000',
          discountTotal: '0',
          taxTotal: '0',
          grandTotal: '12000',
          paidTotal: '12000',
          creditedTotal: '0',
          returnedTotal: '0',
          outstandingAmount: '0',
          createdById: 'user-1',
          createdAt: '2026-12-30T04:00:00Z',
          updatedAt: '2026-12-30T04:00:00Z',
        ),
      ],
      meta: SalesHistoryPaginationMeta(page: 1, limit: 30, totalItems: 1),
    );
  }

  @override
  Future<PaginatedSalesReturns> listSalesReturns({
    String? branchId,
    String? invoiceId,
    int page = 1,
    int limit = 30,
  }) async {
    returnsCalls += 1;
    return const PaginatedSalesReturns(
      data: <SalesReturnRecord>[
        SalesReturnRecord(
          id: 'ret-301',
          tenantId: 'tenant-duwunstar',
          branchId: 'branch-main',
          branchCode: 'MAIN',
          branchName: 'Main Electrical Shop',
          invoiceId: 'inv-501',
          invoiceNumber: 'INV-2026-00501',
          customerId: 'cust-1',
          customerCode: 'CUST-0001',
          customerName: 'U Aung Contractor',
          returnNumber: 'SR-2026-00301',
          reason: 'Defective bulb replaced',
          totalRefundAmount: '4500',
          arCreditApplied: '0',
          netSettlementAmount: '4500',
          loyaltyRefundDeduction: '0',
          settlementType: ReturnSettlementType.cashRefund,
          refundPaymentMethod: 'CASH',
          createdById: 'user-1',
          createdAt: '2026-12-30T05:00:00Z',
          items: <SalesReturnItem>[],
        ),
      ],
      meta: SalesHistoryPaginationMeta(page: 1, limit: 30, totalItems: 1),
    );
  }

  @override
  Future<InvoiceDetail> getInvoiceDetail(String invoiceId) => throw UnimplementedError();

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

class _CountingOwnerRepo implements OwnerDashboardRepository {
  int fetchCalls = 0;

  @override
  Future<OwnerDashboardReport> fetchOwnerDashboard({String? branchId, String? businessDate}) async {
    fetchCalls += 1;
    return OwnerDashboardReport.fromJson(const <String, dynamic>{
      'currency': 'MMK',
      'currencyScale': 0,
      'timezone': 'Asia/Yangon',
      'businessDate': '2026-12-30',
      'branchId': 'branch-main',
      'sales': <String, dynamic>{
        'invoiceCount': 8,
        'grossSales': '500000',
        'refundsTotal': '0',
        'netSales': '500000',
        'cashSales': '500000',
        'mmqrSales': '0',
        'kpaySales': '0',
        'digitalSales': '0',
        'otherSales': '0',
        'creditSales': '0',
        'customerCollections': '0',
        'expensesTotal': '0',
        'cashExpensesTotal': '0',
      },
      'cashControl': <String, dynamic>{
        'openSessionsCount': 1,
        'closedSessionsCount': 0,
        'unreviewedSessionCount': 0,
        'totalCashVariance': '0',
        'closingStatus': 'NOT_CLOSED',
        'closings': <Map<String, dynamic>>[],
      },
      'inventory': <String, dynamic>{
        'totalSkus': 50,
        'totalWacValue': '1000000',
        'lowStockCount': 0,
        'outOfStockCount': 0,
        'pendingAdjustmentCount': 0,
        'openStockCountCount': 0,
      },
      'credit': <String, dynamic>{
        'totalOpenAr': '0',
        'overdueArTotal': '0',
        'overdueInvoiceCount': 0,
        'totalOpenAp': '0',
        'overdueApTotal': '0',
        'dueIn7DaysApTotal': '0',
        'overdueSupplierCount': 0,
        'pendingPurchaseApprovalsCount': 0,
      },
      'sessions': <Map<String, dynamic>>[],
      'alerts': <Map<String, dynamic>>[],
    });
  }
}

class _StubShiftRepo implements ShiftRepository {
  @override
  Future<List<CashDrawer>> listDrawers({required String branchId}) async => const <CashDrawer>[];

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
  }) async => const <HeldSaleRecord>[];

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

class _FakeHttpAdapter implements HttpClientAdapter {
  _FakeHttpAdapter(this._handler);
  final Future<ResponseBody> Function(RequestOptions options) _handler;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) => _handler(options);

  @override
  void close({bool force = false}) {}
}

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues(<String, Object>{});
  });

  group('PosPermissions — Unit Tests', () {
    test('empty permissions list grants full backward-compatible access', () {
      final perms = PosPermissions(const <String>[]);
      expect(perms.canAccessPos, isTrue);
      expect(perms.canAccessInvoices, isTrue);
      expect(perms.canAccessReturns, isTrue);
      expect(perms.canAccessOutbox, isTrue);
      expect(perms.canAccessShifts, isTrue);
      expect(perms.canAccessHeldCarts, isTrue);
      expect(perms.canAccessServices, isTrue);
      expect(perms.canAccessStock, isTrue);
      expect(perms.canAccessOwner, isTrue);
      expect(perms.canAccessSettings, isTrue);
      expect(perms.visibleTabs, const <PosNavTab>[
        PosNavTab.pos,
        PosNavTab.services,
        PosNavTab.stock,
        PosNavTab.owner,
        PosNavTab.settings,
      ]);
    });

    test(
      'cashier permissions expose POS, Services (Outbox/Shift/HeldCarts), and Settings only',
      () {
        final perms = PosPermissions(const <String>['sales.create', 'cash.session.operate']);
        expect(perms.canAccessPos, isTrue);
        expect(perms.canAccessOutbox, isTrue);
        expect(perms.canAccessShifts, isTrue);
        expect(perms.canAccessHeldCarts, isTrue);
        expect(perms.canAccessInvoices, isFalse);
        expect(perms.canAccessReturns, isFalse);
        expect(perms.canAccessServices, isTrue);
        expect(perms.canAccessStock, isFalse);
        expect(perms.canAccessOwner, isFalse);
        expect(perms.canAccessSettings, isTrue);
        expect(perms.visibleTabs, const <PosNavTab>[
          PosNavTab.pos,
          PosNavTab.services,
          PosNavTab.settings,
        ]);
      },
    );

    test('stock clerk permissions expose Stock and Settings only', () {
      final perms = PosPermissions(const <String>['inventory.read', 'inventory.count']);
      expect(perms.canAccessPos, isFalse);
      expect(perms.canAccessServices, isFalse);
      expect(perms.canAccessStock, isTrue);
      expect(perms.canAccessOwner, isFalse);
      expect(perms.canAccessSettings, isTrue);
      expect(perms.visibleTabs, const <PosNavTab>[PosNavTab.stock, PosNavTab.settings]);
    });

    test('sales_returns.read alone enables Services with Returns tile only', () {
      final perms = PosPermissions(const <String>['sales_returns.read']);
      expect(perms.canAccessInvoices, isFalse);
      expect(perms.canAccessReturns, isTrue);
      expect(perms.canAccessServices, isTrue);
      expect(perms.visibleTabs, const <PosNavTab>[PosNavTab.services, PosNavTab.settings]);
    });

    test('unrecognized permissions still keep Settings tab accessible', () {
      final perms = PosPermissions(const <String>['audit.only']);
      expect(perms.canAccessPos, isFalse);
      expect(perms.canAccessServices, isFalse);
      expect(perms.canAccessStock, isFalse);
      expect(perms.canAccessOwner, isFalse);
      expect(perms.canAccessSettings, isTrue);
      expect(perms.visibleTabs, const <PosNavTab>[PosNavTab.settings]);
    });
  });

  group('Permission-Driven Navigation Bar & Safe Fallback', () {
    testWidgets('hides unauthorized nav tabs for limited stock clerk while keeping Settings', (
      tester,
    ) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);

      final stockClerk = _makeSession(
        fullName: 'Ko Min Stock',
        permissions: const <String>['inventory.read', 'inventory.count'],
      );

      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            staffAuthRepositoryProvider.overrideWithValue(_StubAuthRepo(stockClerk)),
            posRemoteRepositoryProvider.overrideWithValue(_CountingPosRemoteRepo()),
            posLocalStoreProvider.overrideWithValue(InMemoryPosLocalStore()),
            pinTerminalStorageProvider.overrideWithValue(InMemoryPinTerminalStorage()),
          ],
          child: const VelaPosApp(),
        ),
      );
      await tester.pumpAndSettle();

      final navBar = find.byType(VelaBottomNavBar);
      expect(navBar, findsOneWidget);
      expect(find.descendant(of: navBar, matching: find.text('Stock')), findsOneWidget);
      expect(find.descendant(of: navBar, matching: find.text('Settings')), findsOneWidget);
      expect(find.descendant(of: navBar, matching: find.text('POS')), findsNothing);
      expect(find.descendant(of: navBar, matching: find.text('Services')), findsNothing);
      expect(find.descendant(of: navBar, matching: find.text('Owner')), findsNothing);
      expect(find.byType(BackdropFilter), findsNothing);
    });

    testWidgets('Settings-only user on tablet renders cleanly without NavigationRail assertion', (
      tester,
    ) async {
      tester.view.physicalSize = const Size(1024, 768);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);

      final minimalUser = _makeSession(
        fullName: 'Minimal Staff',
        permissions: const <String>['audit.only'],
      );

      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            staffAuthRepositoryProvider.overrideWithValue(_StubAuthRepo(minimalUser)),
            posRemoteRepositoryProvider.overrideWithValue(_CountingPosRemoteRepo()),
            posLocalStoreProvider.overrideWithValue(InMemoryPosLocalStore()),
            pinTerminalStorageProvider.overrideWithValue(InMemoryPinTerminalStorage()),
          ],
          child: const VelaPosApp(),
        ),
      );
      await tester.pumpAndSettle();

      expect(tester.takeException(), isNull);
      expect(find.byType(NavigationRail), findsNothing);
      expect(find.byKey(const ValueKey<String>('pos-open-api-logs-tile')), findsOneWidget);
      expect(find.byType(BackdropFilter), findsNothing);
    });

    testWidgets('falls back safely when permissions shrink after Staff PIN Switch', (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);

      final ownerSession = _makeSession(
        userId: 'user-owner',
        fullName: 'U Kyaw Owner',
        permissions: _fullPermissions,
      );
      final cashierSession = _makeSession(
        userId: 'user-cashier',
        fullName: 'Su Su Cashier',
        permissions: const <String>['sales.create'],
      );
      final ownerRepo = _CountingOwnerRepo();
      late ProviderContainer container;

      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            staffAuthRepositoryProvider.overrideWithValue(_StubAuthRepo(ownerSession)),
            posTokenStorageProvider.overrideWithValue(InMemoryTokenStorage()),
            staffSessionCacheProvider.overrideWithValue(InMemoryStaffSessionCache()),
            posRemoteRepositoryProvider.overrideWithValue(_CountingPosRemoteRepo()),
            posLocalStoreProvider.overrideWithValue(InMemoryPosLocalStore()),
            ownerDashboardRepositoryProvider.overrideWithValue(ownerRepo),
            pinTerminalStorageProvider.overrideWithValue(InMemoryPinTerminalStorage()),
          ],
          child: Consumer(
            builder: (context, ref, _) {
              container = ProviderScope.containerOf(context);
              return const VelaPosApp();
            },
          ),
        ),
      );
      await tester.pumpAndSettle();

      // Switch to Owner tab -> lazy-mounts OwnerDashboardScreen once
      await tester.tap(find.text('Owner'));
      await tester.pumpAndSettle();
      expect(ownerRepo.fetchCalls, 1);

      // Switch to POS and back to Owner -> IndexedStack preserves state (NO auto-reload!)
      await tester.tap(find.text('POS'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Owner'));
      await tester.pumpAndSettle();
      expect(ownerRepo.fetchCalls, 1);

      // Manual refresh button on OwnerDashboardScreen explicitly reloads once
      await tester.tap(find.byKey(const ValueKey<String>('owner-dashboard-refresh-button')));
      await tester.pumpAndSettle();
      expect(ownerRepo.fetchCalls, 2);

      // Simulate Staff PIN Switch from Owner to limited Cashier without reports.read
      await container
          .read(staffAuthControllerProvider.notifier)
          .adoptPinSession(
            PinSwitchAuthResult(
              session: cashierSession,
              accessToken: 'cashier-access',
              refreshToken: 'cashier-refresh',
              sessionKind: 'POS_PIN',
            ),
          );
      await tester.pumpAndSettle();

      expect(tester.takeException(), isNull);
      final navBar = find.byType(VelaBottomNavBar);
      expect(find.descendant(of: navBar, matching: find.text('Owner')), findsNothing);
      expect(find.descendant(of: navBar, matching: find.text('Stock')), findsNothing);
      expect(find.descendant(of: navBar, matching: find.text('POS')), findsOneWidget);
      expect(find.descendant(of: navBar, matching: find.text('Services')), findsOneWidget);
      expect(find.descendant(of: navBar, matching: find.text('Settings')), findsOneWidget);

      // Verify limited cashier in Services sees only permitted tiles (Outbox, Held Carts, PIN Switch)
      await tester.tap(find.text('Services'));
      await tester.pumpAndSettle();
      expect(find.byKey(const ValueKey<String>('service-tile-outbox')), findsOneWidget);
      expect(find.byKey(const ValueKey<String>('service-tile-held-carts')), findsOneWidget);
      expect(find.byKey(const ValueKey<String>('service-tile-pin-switch')), findsOneWidget);
      expect(find.byKey(const ValueKey<String>('service-tile-invoices')), findsNothing);
      expect(find.byKey(const ValueKey<String>('service-tile-returns')), findsNothing);
      expect(find.byKey(const ValueKey<String>('service-tile-shift')), findsNothing);
    });
  });

  group('Services Grid View, Full-Page Routes & Settings API Logs', () {
    testWidgets(
      'Services Grid View renders permission-filtered tiles with Outbox badge and navigates to Invoices, Returns, and Outbox screens',
      (tester) async {
        tester.view.physicalSize = const Size(430, 900);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.resetPhysicalSize);
        addTearDown(tester.view.resetDevicePixelRatio);

        final localStore = InMemoryPosLocalStore();
        await localStore.writeOutbox(
          tenantId: 'tenant-duwunstar',
          branchId: 'branch-main',
          sales: const <OfflineQueuedSale>[
            OfflineQueuedSale(
              idempotencyKey: 'idem-pending-1',
              offlineReceiptNumber: 'OFF-POS-20261230-0001',
              branchId: 'branch-main',
              customerId: 'cust-walkin',
              customerName: 'Walk-In Customer',
              cashierName: 'Test Staff',
              soldAtIso: '2026-12-30T08:00:00Z',
              paymentMethod: PosPaymentMethod.cash,
              grandTotal: '9000',
              subtotal: '9000',
              discountAmount: '0',
              taxAmount: '0',
              amountTendered: '10000',
              changeDue: '1000',
              status: OfflineSaleStatus.pending,
              lines: <OfflineQueuedSaleLine>[],
            ),
          ],
        );

        final salesHistoryRepo = _CountingSalesHistoryRepo();
        final remotePosRepo = _CountingPosRemoteRepo();
        final fullSession = _makeSession(permissions: _fullPermissions);

        await tester.pumpWidget(
          ProviderScope(
            overrides: [
              staffAuthRepositoryProvider.overrideWithValue(_StubAuthRepo(fullSession)),
              posRemoteRepositoryProvider.overrideWithValue(remotePosRepo),
              posLocalStoreProvider.overrideWithValue(localStore),
              salesHistoryRepositoryProvider.overrideWithValue(salesHistoryRepo),
              shiftRepositoryProvider.overrideWithValue(_StubShiftRepo()),
              heldCartRepositoryProvider.overrideWithValue(_StubHeldCartRepo()),
              pinTerminalStorageProvider.overrideWithValue(InMemoryPinTerminalStorage()),
            ],
            child: const VelaPosApp(),
          ),
        );
        await tester.pumpAndSettle();

        // Tap Services tab -> all 6 tiles visible + live badge on Outbox tile
        await tester.tap(find.text('Services'));
        await tester.pumpAndSettle();

        expect(find.byKey(const ValueKey<String>('service-tile-invoices')), findsOneWidget);
        expect(find.byKey(const ValueKey<String>('service-tile-returns')), findsOneWidget);
        expect(find.byKey(const ValueKey<String>('service-tile-outbox')), findsOneWidget);
        expect(find.byKey(const ValueKey<String>('service-tile-outbox-badge')), findsOneWidget);
        expect(find.byKey(const ValueKey<String>('service-tile-shift')), findsOneWidget);
        expect(find.byKey(const ValueKey<String>('service-tile-held-carts')), findsOneWidget);
        expect(find.byKey(const ValueKey<String>('service-tile-pin-switch')), findsOneWidget);
        expect(find.byType(BackdropFilter), findsNothing);

        // 1. Navigate to Sales Invoices (/pos/invoices) -> locked Invoices mode + manual Refresh
        await tester.tap(find.byKey(const ValueKey<String>('service-tile-invoices')));
        await tester.pumpAndSettle();
        expect(find.byKey(const ValueKey<String>('pos-invoices-screen')), findsOneWidget);
        expect(find.byKey(const ValueKey<String>('sales-history-mode-toggle')), findsNothing);
        expect(find.text('INV-2026-00501'), findsOneWidget);
        expect(salesHistoryRepo.invoicesCalls, 1);

        await tester.tap(find.byKey(const ValueKey<String>('pos-invoices-refresh-button')));
        await tester.pumpAndSettle();
        expect(salesHistoryRepo.invoicesCalls, 2);

        await tester.tap(find.byType(BackButton));
        await tester.pumpAndSettle();

        // 2. Navigate to Sales Returns (/pos/returns) -> locked Returns mode + manual Refresh
        await tester.tap(find.byKey(const ValueKey<String>('service-tile-returns')));
        await tester.pumpAndSettle();
        expect(find.byKey(const ValueKey<String>('pos-returns-screen')), findsOneWidget);
        expect(find.byKey(const ValueKey<String>('sales-history-mode-toggle')), findsNothing);
        expect(find.text('SR-2026-00301'), findsOneWidget);
        expect(salesHistoryRepo.returnsCalls, 1);

        await tester.tap(find.byKey(const ValueKey<String>('pos-returns-refresh-button')));
        await tester.pumpAndSettle();
        expect(salesHistoryRepo.returnsCalls, 2);

        await tester.tap(find.byType(BackButton));
        await tester.pumpAndSettle();

        // 3. Navigate to Offline Outbox (/pos/outbox) -> shows pending receipt & manual Sync Now
        await tester.tap(find.byKey(const ValueKey<String>('service-tile-outbox')));
        await tester.pumpAndSettle();
        expect(find.byKey(const ValueKey<String>('pos-outbox-screen')), findsOneWidget);
        expect(find.text('OFF-POS-20261230-0001'), findsOneWidget);

        await tester.tap(find.byKey(const ValueKey<String>('pos-sync-outbox-button')));
        await tester.pumpAndSettle();
        expect(remotePosRepo.checkoutCalls, 1);
        expect(find.text('INV-2026-0001'), findsOneWidget);
        expect(find.byType(BackdropFilter), findsNothing);
      },
    );

    testWidgets(
      'Settings tab displays Staff Profile, Printer setup, Preferences, and opens VelaApiLogsScreen via pos-open-api-logs-tile',
      (tester) async {
        tester.view.physicalSize = const Size(430, 900);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.resetPhysicalSize);
        addTearDown(tester.view.resetDevicePixelRatio);

        final apiLogStore = InMemoryVelaApiLogStore();
        await apiLogStore.insert(
          VelaApiLogRecord(
            timestampMs: DateTime.now().millisecondsSinceEpoch,
            appName: 'vela_pos',
            method: 'POST',
            endpointPath: '/api/v1/sales/checkout',
            friendlyTitle: 'Checkout Sale',
            statusCode: 201,
            durationMs: 145,
            isError: false,
            requestId: 'req-pos-demo-1',
          ),
        );

        final fullSession = _makeSession(fullName: 'Daw Thandar', permissions: _fullPermissions);

        await tester.pumpWidget(
          ProviderScope(
            overrides: [
              staffAuthRepositoryProvider.overrideWithValue(_StubAuthRepo(fullSession)),
              staffProfileRepositoryProvider.overrideWithValue(_StubStaffProfileRepo()),
              posRemoteRepositoryProvider.overrideWithValue(_CountingPosRemoteRepo()),
              posLocalStoreProvider.overrideWithValue(InMemoryPosLocalStore()),
              velaApiLogStoreProvider.overrideWithValue(apiLogStore),
              pinTerminalStorageProvider.overrideWithValue(InMemoryPinTerminalStorage()),
            ],
            child: const VelaPosApp(),
          ),
        );
        await tester.pumpAndSettle();

        await tester.tap(find.text('Settings'));
        await tester.pumpAndSettle();

        // Clean Settings Hub Grid (Profile card + 4 organized sections + Sign Out)
        expect(find.text('Daw Thandar'), findsOneWidget);
        expect(find.text('Tap to manage profile'), findsOneWidget);
        expect(
          find.byKey(const ValueKey<String>('pos-open-profile-settings-card')),
          findsOneWidget,
        );
        expect(find.byKey(const ValueKey<String>('pos-settings-section-list')), findsOneWidget);
        // Section 1: Counter & Hardware
        expect(find.byKey(const ValueKey<String>('settings-tile-printer')), findsOneWidget);
        // Profile is consolidated into the top User Profile Summary card (no duplicate Profile & Account row).
        expect(find.byKey(const ValueKey<String>('settings-tile-profile')), findsNothing);
        expect(find.byKey(const ValueKey<String>('settings-tile-preferences')), findsOneWidget);
        // Section 2: Counter Operations
        expect(find.text('Counter Operations'), findsOneWidget);
        expect(find.byKey(const ValueKey<String>('settings-tile-shift')), findsOneWidget);
        expect(find.byKey(const ValueKey<String>('settings-tile-pin-switch')), findsOneWidget);
        // Section 3: Security & Counter Access
        expect(find.byKey(const ValueKey<String>('settings-tile-security')), findsOneWidget);
        // Section 4: Offline Storage & Diagnostics
        expect(find.byKey(const ValueKey<String>('settings-tile-sync')), findsOneWidget);
        expect(find.byKey(const ValueKey<String>('pos-open-api-logs-tile')), findsOneWidget);
        expect(find.byType(BackdropFilter), findsNothing);

        // Tap Manage Profile card -> ONLY profile & edit profile, zero Security/Ops/Offline sections
        await tester.tap(find.byKey(const ValueKey<String>('pos-open-profile-settings-card')));
        await tester.pumpAndSettle();
        expect(find.byKey(const ValueKey<String>('pos-profile-settings-screen')), findsOneWidget);
        expect(find.text('Manage Profile'), findsOneWidget);
        expect(find.byKey(const ValueKey<String>('profile-edit-toggle-button')), findsOneWidget);
        expect(find.byKey(const ValueKey<String>('profile-open-shift-tile')), findsNothing);
        expect(find.byKey(const ValueKey<String>('profile-pref-theme-segmented')), findsNothing);
        expect(
          find.byKey(const ValueKey<String>('profile-security-change-password-tile')),
          findsNothing,
        );
        expect(find.byKey(const ValueKey<String>('profile-diagnostics-tile')), findsNothing);
        expect(find.byKey(const ValueKey<String>('profile-sign-out-button')), findsNothing);
        await tester.tap(find.byType(BackButton));
        await tester.pumpAndSettle();

        // Open dedicated Printer Settings -> ONLY printer controls, no theme/locale clutter
        await tester.tap(find.byKey(const ValueKey<String>('settings-tile-printer')));
        await tester.pumpAndSettle();
        expect(find.byKey(const ValueKey<String>('pos-printer-settings-screen')), findsOneWidget);
        expect(find.byKey(const ValueKey<String>('pos-printer-conn-toggle')), findsOneWidget);
        expect(find.byKey(const ValueKey<String>('pos-settings-autoprint-switch')), findsOneWidget);
        expect(find.byKey(const ValueKey<String>('pos-printer-theme-toggle')), findsNothing);
        await tester.tap(find.byType(BackButton));
        await tester.pumpAndSettle();

        // Open dedicated Display & Preferences -> theme, language, density, haptics & scan beep
        await tester.tap(find.byKey(const ValueKey<String>('settings-tile-preferences')));
        await tester.pumpAndSettle();
        expect(find.byKey(const ValueKey<String>('pos-display-prefs-screen')), findsOneWidget);
        expect(find.byKey(const ValueKey<String>('pos-printer-theme-toggle')), findsOneWidget);
        expect(find.byKey(const ValueKey<String>('pos-printer-locale-toggle')), findsOneWidget);
        expect(find.byKey(const ValueKey<String>('pos-settings-density-toggle')), findsOneWidget);
        expect(find.byKey(const ValueKey<String>('pos-settings-haptics-switch')), findsOneWidget);
        expect(find.byKey(const ValueKey<String>('pos-settings-scanbeep-switch')), findsOneWidget);
        expect(find.byKey(const ValueKey<String>('pos-printer-conn-toggle')), findsNothing);
        await tester.tap(find.byType(BackButton));
        await tester.pumpAndSettle();

        // Open dedicated Security & Counter Access -> Password, POS PIN, 2FA & Sign Out All Devices
        final securityTile = find.byKey(const ValueKey<String>('settings-tile-security'));
        await tester.ensureVisible(securityTile);
        await tester.pumpAndSettle();
        await tester.tap(securityTile);
        await tester.pumpAndSettle();
        expect(find.byKey(const ValueKey<String>('pos-security-settings-screen')), findsOneWidget);
        expect(find.text('Security & Counter Access'), findsOneWidget);
        expect(
          find.byKey(const ValueKey<String>('profile-security-change-password-tile')),
          findsOneWidget,
        );
        expect(find.byKey(const ValueKey<String>('profile-security-pos-pin-tile')), findsOneWidget);
        expect(find.byKey(const ValueKey<String>('profile-security-mfa-tile')), findsOneWidget);
        expect(
          find.byKey(const ValueKey<String>('profile-security-revoke-all-tile')),
          findsOneWidget,
        );
        expect(find.byKey(const ValueKey<String>('profile-edit-toggle-button')), findsNothing);
        expect(find.byType(BackdropFilter), findsNothing);
        await tester.tap(find.byType(BackButton));
        await tester.pumpAndSettle();

        // Open dedicated Offline Storage & Diagnostics -> Metrics, Sync, Clear Cache, Diagnostics & App Version
        final syncTile = find.byKey(const ValueKey<String>('settings-tile-sync'));
        await tester.ensureVisible(syncTile);
        await tester.pumpAndSettle();
        await tester.tap(syncTile);
        await tester.pumpAndSettle();
        expect(find.byKey(const ValueKey<String>('pos-sync-data-screen')), findsOneWidget);
        expect(find.text('Offline Storage & Diagnostics'), findsOneWidget);
        expect(
          find.byKey(const ValueKey<String>('pos-settings-diagnostics-button')),
          findsOneWidget,
        );
        expect(find.byKey(const ValueKey<String>('pos-settings-app-version-row')), findsOneWidget);
        // Tap Diagnostics & Error Logs -> opens Diagnostics sheet cleanly
        await tester.tap(find.byKey(const ValueKey<String>('pos-settings-diagnostics-button')));
        await tester.pumpAndSettle();
        expect(find.byKey(const ValueKey<String>('diagnostics-copy-button')), findsOneWidget);
        await tester.tap(find.byKey(const ValueKey<String>('diagnostics-close-button')));
        await tester.pumpAndSettle();
        await tester.tap(find.byType(BackButton));
        await tester.pumpAndSettle();

        // Open API Activity Logs from Settings Hub
        final apiLogsTile = find.byKey(const ValueKey<String>('pos-open-api-logs-tile'));
        await tester.ensureVisible(apiLogsTile);
        await tester.pumpAndSettle();
        await tester.tap(apiLogsTile);
        await tester.pumpAndSettle();

        expect(find.byType(VelaApiLogsScreen), findsOneWidget);
        expect(find.text('API Activity Logs'), findsOneWidget);
        expect(find.text('Checkout Sale'), findsOneWidget);
        expect(find.byType(BackdropFilter), findsNothing);
      },
    );

    testWidgets(
      'Sale Confirmation Dialog previews order totals, asks to print, cancels cleanly, and shows no permanent top status banner',
      (tester) async {
        tester.view.physicalSize = const Size(1100, 800);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.resetPhysicalSize);
        addTearDown(tester.view.resetDevicePixelRatio);

        final localStore = InMemoryPosLocalStore();
        await localStore.writePrinterConfig(
          const ThermalPrinterConfig(
            connectionType: ThermalPrinterConnectionType.lanTcp,
            host: '192.168.1.100',
            port: 9100,
          ),
        );
        final fullSession = _makeSession(fullName: 'Daw Thandar', permissions: _fullPermissions);

        await tester.pumpWidget(
          ProviderScope(
            overrides: [
              staffAuthRepositoryProvider.overrideWithValue(_StubAuthRepo(fullSession)),
              posRemoteRepositoryProvider.overrideWithValue(_CountingPosRemoteRepo()),
              posLocalStoreProvider.overrideWithValue(localStore),
              pinTerminalStorageProvider.overrideWithValue(InMemoryPinTerminalStorage()),
            ],
            child: const VelaPosApp(),
          ),
        );
        await tester.pumpAndSettle();

        // Add item to cart and tap Complete Sale -> Confirmation Dialog opens
        await tester.tap(find.byKey(const ValueKey<String>('pos-add-prod-1')));
        await tester.pumpAndSettle();
        await tester.tap(find.byKey(const ValueKey<String>('pos-complete-sale-button')));
        await tester.pumpAndSettle();

        expect(find.byKey(const ValueKey<String>('pos-sale-confirm-dialog')), findsOneWidget);
        expect(find.text('Confirm Sale'), findsOneWidget);
        expect(find.text('Print receipt after sale?'), findsOneWidget);

        // Printer is configured & auto-print defaults ON -> starts as Confirm & Print
        expect(find.text('Confirm & Print'), findsOneWidget);

        // Toggle Print OFF -> CTA updates to Confirm Sale (second match alongside dialog header)
        await tester.tap(find.byKey(const ValueKey<String>('sale-confirm-print-switch')));
        await tester.pumpAndSettle();
        expect(find.text('Confirm & Print'), findsNothing);
        expect(find.text('Confirm Sale'), findsNWidgets(2));

        // Cancel leaves cart intact
        await tester.tap(find.byKey(const ValueKey<String>('sale-confirm-cancel-button')));
        await tester.pumpAndSettle();
        expect(find.byKey(const ValueKey<String>('pos-sale-confirm-dialog')), findsNothing);
        expect(find.byKey(const ValueKey<String>('pos-complete-sale-button')), findsOneWidget);

        // Re-open, toggle print OFF so no real TCP print fires, and confirm -> zero permanent top alert
        await tester.tap(find.byKey(const ValueKey<String>('pos-complete-sale-button')));
        await tester.pumpAndSettle();
        await tester.tap(find.byKey(const ValueKey<String>('sale-confirm-print-switch')));
        await tester.pumpAndSettle();
        await tester.tap(find.byKey(const ValueKey<String>('sale-confirm-submit-button')));
        await tester.pumpAndSettle();

        expect(find.byKey(const ValueKey<String>('pos-shell-status-alert')), findsNothing);
        expect(find.byType(BackdropFilter), findsNothing);
      },
    );

    testWidgets(
      'Stock tab displays live exact-Decimal totals strip and filters by status & category',
      (tester) async {
        tester.view.physicalSize = const Size(1100, 800);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.resetPhysicalSize);
        addTearDown(tester.view.resetDevicePixelRatio);

        final localStore = InMemoryPosLocalStore();
        await localStore.writeCatalog(
          tenantId: 'tenant-duwunstar',
          branchId: 'branch-main',
          items: const <PosCatalogItem>[
            PosCatalogItem(
              productId: 'p-in',
              sku: 'SKU-IN',
              name: 'Copper Cable 2.5mm',
              categoryName: 'Cables',
              baseUnitId: 'u1',
              baseUnitCode: 'M',
              sellingPrice: '2500',
              taxRate: '0',
              availableStock: '120',
              units: <PosUnitOption>[
                PosUnitOption(
                  unitId: 'u1',
                  unitCode: 'M',
                  unitName: 'Meter',
                  factorToBase: '1',
                  defaultUnitPrice: '2500',
                  allowsDecimal: false,
                ),
              ],
            ),
            PosCatalogItem(
              productId: 'p-low',
              sku: 'SKU-LOW',
              name: 'LED Bulb 12W',
              categoryName: 'Lighting',
              baseUnitId: 'u2',
              baseUnitCode: 'PCS',
              sellingPrice: '4500',
              taxRate: '0',
              availableStock: '5',
              units: <PosUnitOption>[
                PosUnitOption(
                  unitId: 'u2',
                  unitCode: 'PCS',
                  unitName: 'Piece',
                  factorToBase: '1',
                  defaultUnitPrice: '4500',
                  allowsDecimal: false,
                ),
              ],
            ),
            PosCatalogItem(
              productId: 'p-out',
              sku: 'SKU-OUT',
              name: 'Breaker Box 16A',
              categoryName: 'Breakers',
              baseUnitId: 'u3',
              baseUnitCode: 'UNIT',
              sellingPrice: '9000',
              taxRate: '0',
              availableStock: '0',
              units: <PosUnitOption>[
                PosUnitOption(
                  unitId: 'u3',
                  unitCode: 'UNIT',
                  unitName: 'Unit',
                  factorToBase: '1',
                  defaultUnitPrice: '9000',
                  allowsDecimal: false,
                ),
              ],
            ),
          ],
        );
        final fullSession = _makeSession(fullName: 'Daw Thandar', permissions: _fullPermissions);

        await tester.pumpWidget(
          ProviderScope(
            overrides: [
              staffAuthRepositoryProvider.overrideWithValue(_StubAuthRepo(fullSession)),
              posRemoteRepositoryProvider.overrideWithValue(_CountingPosRemoteRepo()),
              posLocalStoreProvider.overrideWithValue(localStore),
              pinTerminalStorageProvider.overrideWithValue(InMemoryPinTerminalStorage()),
            ],
            child: const VelaPosApp(),
          ),
        );
        await tester.pumpAndSettle();

        await tester.tap(find.text('Stock'));
        await tester.pumpAndSettle();

        // Live exact-Decimal totals strip: 3 SKUs, 125 Total Stock, 1 Low Stock, 1 Out of Stock
        expect(find.byKey(const ValueKey<String>('pos-stock-summary-strip')), findsOneWidget);
        expect(find.text('125'), findsOneWidget);
        expect(find.byKey(const ValueKey<String>('pos-stock-status-filter')), findsOneWidget);
        expect(find.byKey(const ValueKey<String>('pos-stock-category-filter')), findsOneWidget);

        // Tap Out of Stock metric -> filters strictly to Breaker Box 16A
        await tester.tap(find.text('Out of Stock'));
        await tester.pumpAndSettle();
        expect(find.text('Breaker Box 16A'), findsOneWidget);
        expect(find.text('Copper Cable 2.5mm'), findsNothing);
        expect(find.text('LED Bulb 12W'), findsNothing);

        // Reset filter -> filter by Category dropdown (Lighting)
        await tester.tap(find.byKey(const ValueKey<String>('pos-stock-clear-filters-button')));
        await tester.pumpAndSettle();
        await tester.tap(find.byKey(const ValueKey<String>('pos-stock-category-filter')));
        await tester.pumpAndSettle();
        await tester.tap(find.text('Lighting').last);
        await tester.pumpAndSettle();
        expect(find.text('LED Bulb 12W'), findsOneWidget);
        expect(find.text('Copper Cable 2.5mm'), findsNothing);
      },
    );
  });

  group('Manual Refresh Only & Local SQLite API Log Capture', () {
    test('PosWorkspaceController does NOT auto-sync periodically on startup or connectivity change; manual sync works cleanly', () async {
      final remoteRepo = _CountingPosRemoteRepo();
      final localStore = InMemoryPosLocalStore();
      final session = _makeSession(permissions: _fullPermissions);

      // Pre-seed catalog so initial hydrate does not need a network sync
      await localStore.writeCatalog(
        tenantId: session.tenantId,
        branchId: session.branchId,
        items: const <PosCatalogItem>[
          PosCatalogItem(
            productId: 'prod-cached',
            sku: 'CACHED-1',
            name: 'Cached Cable',
            baseUnitId: 'u1',
            baseUnitCode: 'M',
            sellingPrice: '1000',
            taxRate: '0',
            availableStock: '10',
            units: <PosUnitOption>[],
          ),
        ],
      );

      final container = ProviderContainer(
        overrides: [
          posAutoSyncEnabledProvider.overrideWithValue(true),
          staffAuthRepositoryProvider.overrideWithValue(_StubAuthRepo(session)),
          posRemoteRepositoryProvider.overrideWithValue(remoteRepo),
          posLocalStoreProvider.overrideWithValue(localStore),
        ],
      );
      addTearDown(container.dispose);

      await container.read(staffAuthControllerProvider.future);
      container.read(posWorkspaceControllerProvider);
      await Future<void>.delayed(const Duration(milliseconds: 50));

      // Catalog was hydrated from cache; zero automatic background syncs fired
      expect(remoteRepo.syncCalls, 0);

      // Connectivity offline -> online transition does NOT auto-trigger background sync
      final tracker = container.read(networkConnectivityTrackerProvider);
      tracker.reportOffline();
      await Future<void>.delayed(const Duration(milliseconds: 20));
      tracker.reportOnline();
      await Future<void>.delayed(const Duration(milliseconds: 50));
      expect(remoteRepo.syncCalls, 0);

      // Explicit manual syncCatalog() refreshes cleanly
      await container.read(posWorkspaceControllerProvider.notifier).syncCatalog();
      expect(remoteRepo.syncCalls, 1);
    });

    test(
      'PosPreferencesController does NOT auto-sync pending edits on connectivity reconnect',
      () async {
        final tokenStorage = InMemoryTokenStorage();
        await tokenStorage.writeTokens(accessToken: 'jwt', refreshToken: 'ref');
        var patchCalls = 0;

        final dio = Dio(BaseOptions(baseUrl: 'http://127.0.0.1:4000'))
          ..httpClientAdapter = _FakeHttpAdapter((RequestOptions options) async {
            if (options.path == '/api/v1/users/me/preferences') {
              patchCalls += 1;
              return ResponseBody.fromString(
                jsonEncode(const <String, Object?>{
                  'themeMode': 'DARK',
                  'locale': 'EN',
                  'tableDensity': 'COMFORTABLE',
                }),
                200,
                headers: const <String, List<String>>{
                  Headers.contentTypeHeader: <String>[Headers.jsonContentType],
                },
              );
            }
            return ResponseBody.fromString('{}', 404);
          });

        final container = ProviderContainer(
          overrides: [
            preloadedPosPreferencesProvider.overrideWithValue(
              const PosPreferencesState(
                themeMode: AppThemePreference.dark,
                hasPendingServerSync: true,
              ),
            ),
            staffAuthRepositoryProvider.overrideWithValue(
              _StubAuthRepo(_makeSession(permissions: _fullPermissions)),
            ),
            posTokenStorageProvider.overrideWithValue(tokenStorage),
            posApiClientProvider.overrideWith(
              (Ref ref) => PosApiClient(
                config: const PosAppConfig(apiBaseUrl: 'http://127.0.0.1:4000'),
                tokenStorage: tokenStorage,
                connectivityTracker: ref.watch(networkConnectivityTrackerProvider),
                dio: dio,
              ),
            ),
          ],
        );
        addTearDown(container.dispose);

        await container.read(staffAuthControllerProvider.future);
        // Wait for any initial session-hydrate microtask, then reset counter
        container.read(posPreferencesProvider);
        await Future<void>.delayed(const Duration(milliseconds: 30));
        final baselinePatches = patchCalls;

        // Flip connectivity offline -> online: must NOT auto-sync
        final tracker = container.read(networkConnectivityTrackerProvider);
        tracker.reportOffline();
        await Future<void>.delayed(const Duration(milliseconds: 10));
        tracker.reportOnline();
        await Future<void>.delayed(const Duration(milliseconds: 30));
        expect(patchCalls, baselinePatches);
      },
    );

    test('PosApiClient captures sanitized API activity logs into VelaApiLogStore with appName vela_pos', () async {
      final logStore = InMemoryVelaApiLogStore();
      final tokenStorage = InMemoryTokenStorage();
      await tokenStorage.writeTokens(accessToken: 'secret-jwt-token');

      final dio =
          VelaDioFactory.create(
              const VelaDioConfig(baseUrl: 'http://127.0.0.1:4000', clientPlatform: 'mobile'),
              apiLogStore: logStore,
              appName: 'vela_pos',
            )
            ..httpClientAdapter = _FakeHttpAdapter((RequestOptions options) async {
              return ResponseBody.fromString(
                jsonEncode(const <String, Object?>{
                  'ok': true,
                  'accessToken': 'super-secret-should-redact',
                }),
                200,
                headers: const <String, List<String>>{
                  Headers.contentTypeHeader: <String>[Headers.jsonContentType],
                },
              );
            });

      final client = PosApiClient(
        config: const PosAppConfig(apiBaseUrl: 'http://127.0.0.1:4000'),
        tokenStorage: tokenStorage,
        apiLogStore: logStore,
        appName: 'vela_pos',
        dio: dio,
      );

      await client.post<Map<String, dynamic>>(
        '/api/v1/sales/checkout',
        data: const <String, Object?>{'password': 'MyPassword123!', 'branchId': 'branch-main'},
      );
      await Future<void>.delayed(const Duration(milliseconds: 20));

      final entries = await logStore.query();
      expect(entries.length, 1);
      expect(entries.first.appName, 'vela_pos');
      expect(entries.first.friendlyTitle, 'Checkout Sale');
      expect(entries.first.statusCode, 200);
      expect(entries.first.requestPreview, isNot(contains('MyPassword123!')));
      expect(entries.first.responsePreview, isNot(contains('super-secret-should-redact')));
    });
  });
}
