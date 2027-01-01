import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:path/path.dart' as p;
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sqflite_common_ffi/sqflite_ffi.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart';
import 'package:vela_pos/core/config/pos_app_config.dart';
import 'package:vela_pos/core/network/pos_api_client.dart';
import 'package:vela_pos/core/preferences/pos_preferences_controller.dart';
import 'package:vela_pos/features/auth/data/staff_session_cache.dart';
import 'package:vela_pos/features/auth/domain/staff_auth_models.dart';
import 'package:vela_pos/features/auth/domain/staff_auth_repository.dart';
import 'package:vela_pos/features/auth/presentation/staff_auth_controller.dart';
import 'package:vela_pos/features/pin_switch/data/remote_pin_switch_repository.dart';
import 'package:vela_pos/features/pin_switch/data/secure_pin_terminal_storage.dart';
import 'package:vela_pos/features/pos/data/pos_local_store.dart';
import 'package:vela_pos/features/pos/data/remote_pos_repository.dart';
import 'package:vela_pos/features/pos/data/sqlite_pos_local_store.dart';
import 'package:vela_pos/features/pos/domain/pos_models.dart';
import 'package:vela_pos/features/pos/presentation/pos_controller.dart';
import 'package:vela_pos/features/pos/presentation/pos_outbox_screen.dart';
import 'package:vela_pos/features/pos/presentation/pos_settings_screens.dart';
import 'package:vela_pos/features/pos/presentation/pos_shell_screen.dart';
import 'package:vela_pos/features/profile/data/remote_staff_profile_repository.dart';
import 'package:vela_pos/features/profile/domain/staff_profile_models.dart';
import 'package:vela_pos/features/profile/domain/staff_profile_repository.dart';
import 'package:vela_pos/features/profile/presentation/staff_profile_settings_screen.dart';

const StaffSession _stage2Session = StaffSession(
  actorType: 'STAFF',
  audience: 'retail-erp:staff',
  userId: 'user-stage2-1',
  fullName: 'Su Su Cashier',
  email: 'cashier@duwunstar.com',
  tenantId: 'tenant-duwunstar',
  domainCode: 'DUWUNSTAR',
  shopName: 'Duwun Star Main',
  branchId: 'branch-main',
  allowedBranchIds: <String>['branch-main'],
  defaultCurrency: 'MMK',
  currencyScale: 0,
  maxDiscountPercent: '10',
  permissions: <String>['sales.create', 'inventory.read', 'branches.read'],
);

const List<PosBranch> _stage2Branches = <PosBranch>[
  PosBranch(id: 'branch-main', code: 'MAIN', name: 'Main Electrical Shop', isDefault: true),
];

const List<PosCatalogItem> _stage2Catalog = <PosCatalogItem>[
  PosCatalogItem(
    productId: 'prod-bulb',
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
        isDefaultSaleUnit: true,
      ),
    ],
  ),
  PosCatalogItem(
    productId: 'prod-wire',
    sku: 'WIRE-2.5',
    barcode: '8850002002',
    name: 'THW Wire 2.5mm',
    nameSecondary: '၂.၅ ဝိုင်ယာကြိုး',
    categoryName: 'Cables',
    baseUnitId: 'unit-mtr',
    baseUnitCode: 'MTR',
    sellingPrice: '650',
    taxRate: '0',
    availableStock: '120.5',
    units: <PosUnitOption>[
      PosUnitOption(
        unitId: 'unit-mtr',
        unitCode: 'MTR',
        unitName: 'Meter',
        factorToBase: '1',
        defaultUnitPrice: '650',
        allowsDecimal: true,
        isDefaultSaleUnit: true,
      ),
    ],
  ),
];

const List<PosCustomer> _stage2Customers = <PosCustomer>[
  PosCustomer(id: 'cust-walkin', code: 'WALK-IN', name: 'Walk-In Customer', isWalkIn: true),
  PosCustomer(
    id: 'cust-aung',
    code: 'CUST-0001',
    name: 'U Aung Gyi',
    nameSecondary: 'ဦးအောင်ကြီး',
    phone: '09250001111',
  ),
];

OfflineQueuedSale _buildSale({
  required String idempotencyKey,
  required String offlineReceiptNumber,
  required String soldAtIso,
  String branchId = 'branch-main',
  String customerId = 'cust-walkin',
  String customerName = 'Walk-In Customer',
  String grandTotal = '9000',
  OfflineSaleStatus status = OfflineSaleStatus.pending,
  String? syncedInvoiceNumber,
  String? lastError,
  String? reconciliationStatus,
  bool isLateOfflineSync = false,
  List<OfflineOversoldItem> oversoldItems = const <OfflineOversoldItem>[],
}) {
  return OfflineQueuedSale(
    idempotencyKey: idempotencyKey,
    offlineReceiptNumber: offlineReceiptNumber,
    branchId: branchId,
    customerId: customerId,
    customerName: customerName,
    cashierName: 'Su Su Cashier',
    soldAtIso: soldAtIso,
    paymentMethod: PosPaymentMethod.cash,
    subtotal: grandTotal,
    discountAmount: '0',
    taxAmount: '0',
    grandTotal: grandTotal,
    amountTendered: grandTotal,
    changeDue: '0',
    lines: <OfflineQueuedSaleLine>[
      OfflineQueuedSaleLine(
        productId: 'prod-bulb',
        productName: 'LED Bulb 12W',
        unitId: 'unit-pcs',
        unitCode: 'PCS',
        quantity: '2',
        baseQuantity: '2',
        unitPrice: '4500',
        lineTotal: grandTotal,
      ),
    ],
    status: status,
    syncedInvoiceNumber: syncedInvoiceNumber,
    lastError: lastError,
    reconciliationStatus: reconciliationStatus,
    isLateOfflineSync: isLateOfflineSync,
    oversoldItems: oversoldItems,
  );
}

class _Stage2ProfileRepository implements StaffProfileRepository {
  int revokeAllCalls = 0;

  @override
  Future<StaffProfile> getProfile() async => const StaffProfile(
    id: 'user-stage2-1',
    email: 'cashier@duwunstar.com',
    fullName: 'Su Su Cashier',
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
  Future<StaffProfile> updateProfile(UpdateStaffProfileRequest request) async => getProfile();

  @override
  Future<ChangePasswordResult> changePassword(ChangePasswordRequest request) async =>
      const ChangePasswordResult(success: true, revokedOtherSessionsCount: 0);

  @override
  Future<RevokeAllSessionsResult> revokeAllSessions() async {
    revokeAllCalls += 1;
    return const RevokeAllSessionsResult(success: true, revokedSessionsCount: 1);
  }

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

class _Stage2AuthRepository implements StaffAuthRepository {
  StaffSession? session = _stage2Session;
  int logoutCalls = 0;

  @override
  Future<StaffSession?> restoreSession() async => session;

  @override
  Future<StaffSession> staffLogin({
    required String domainCode,
    required String email,
    required String password,
    String? mfaCode,
  }) async {
    session = _stage2Session;
    return _stage2Session;
  }

  @override
  Future<void> logout() async {
    logoutCalls += 1;
    session = null;
  }
}

class _Stage2RemoteRepository implements PosRemoteRepository {
  _Stage2RemoteRepository({this.onSync, this.onBatchSync});

  Future<PosSyncSnapshot> Function({
    required String branchId,
    String? productsUpdatedSince,
    String? inventoryUpdatedSince,
    String? customersUpdatedSince,
  })?
  onSync;

  Future<OfflineSyncBatchResponse> Function(List<OfflineQueuedSale> sales)? onBatchSync;

  final List<Map<String, String?>> syncRequests = <Map<String, String?>>[];
  final List<List<OfflineQueuedSale>> submittedBatches = <List<OfflineQueuedSale>>[];

  @override
  Future<PosSyncSnapshot> syncBranchData({
    required String branchId,
    List<String> allowedBranchIds = const <String>[],
    String? productsUpdatedSince,
    String? inventoryUpdatedSince,
    String? customersUpdatedSince,
  }) async {
    syncRequests.add(<String, String?>{
      'branchId': branchId,
      'productsUpdatedSince': productsUpdatedSince,
      'inventoryUpdatedSince': inventoryUpdatedSince,
      'customersUpdatedSince': customersUpdatedSince,
    });
    if (onSync != null) {
      return onSync!(
        branchId: branchId,
        productsUpdatedSince: productsUpdatedSince,
        inventoryUpdatedSince: inventoryUpdatedSince,
        customersUpdatedSince: customersUpdatedSince,
      );
    }
    return const PosSyncSnapshot(
      resolvedBranchId: 'branch-main',
      branches: _stage2Branches,
      catalog: _stage2Catalog,
      customers: _stage2Customers,
      walkInCustomerId: 'cust-walkin',
      productsServerTime: '2027-01-01T10:00:00.000Z',
      inventoryServerTime: '2027-01-01T10:00:00.000Z',
      customersServerTime: '2027-01-01T10:00:00.000Z',
    );
  }

  @override
  Future<PosCheckoutResponse> submitCheckout(OfflineQueuedSale sale) async {
    return const PosCheckoutResponse(invoiceNumber: 'INV-2027-0001', saleNumber: 'SAL-2027-0001');
  }

  @override
  Future<OfflineSyncBatchResponse> submitOfflineSyncBatch(List<OfflineQueuedSale> sales) async {
    submittedBatches.add(List<OfflineQueuedSale>.of(sales));
    if (onBatchSync != null) {
      return onBatchSync!(sales);
    }
    return OfflineSyncBatchResponse(
      serverTime: '2027-01-01T10:05:00.000Z',
      syncedCount: sales.length,
      oversoldCount: 0,
      alreadySyncedCount: 0,
      rejectedCount: 0,
      results: sales
          .map(
            (s) => OfflineSyncSaleResult(
              idempotencyKey: s.idempotencyKey,
              offlineReceiptNumber: s.offlineReceiptNumber,
              status: OfflineSyncSaleOutcomeStatus.synced,
              invoiceNumber: 'INV-${s.offlineReceiptNumber}',
              saleNumber: 'SAL-${s.offlineReceiptNumber}',
              reconciliationStatus: 'NONE',
            ),
          )
          .toList(growable: false),
    );
  }
}

class _FakePrinterTransport implements ThermalPrinterTransport {
  final List<Uint8List> printedPayloads = <Uint8List>[];

  @override
  Future<ThermalPrintResult> sendBytes({
    required ThermalPrinterConfig config,
    required Uint8List bytes,
  }) async {
    printedPayloads.add(bytes);
    return ThermalPrintResult(ok: true, message: 'Printed ${bytes.length} bytes');
  }
}

class _MutableClock {
  _MutableClock(this.current);

  DateTime current;

  DateTime call() => current;

  void advance(Duration delta) {
    current = current.add(delta);
  }
}

/// FakeAsync-safe spy subclass of [SqlitePosLocalStore] backed by [InMemoryPosLocalStore]
/// so widget tests can verify `StaffAuthController.logout()` invokes
/// `clearAllCache(includeOutbox: true)` without real SQLite isolate I/O.
class _SpyLogoutSqliteStore extends SqlitePosLocalStore {
  _SpyLogoutSqliteStore() : super(dbFactory: databaseFactoryFfi, enableLegacyMigration: false);

  final InMemoryPosLocalStore _mem = InMemoryPosLocalStore();
  int clearAllCacheCalls = 0;
  bool? lastIncludeOutbox;

  @override
  Future<List<PosCatalogItem>> readCatalog({required String tenantId, required String branchId}) =>
      _mem.readCatalog(tenantId: tenantId, branchId: branchId);

  @override
  Future<void> writeCatalog({
    required String tenantId,
    required String branchId,
    required List<PosCatalogItem> items,
  }) => _mem.writeCatalog(tenantId: tenantId, branchId: branchId, items: items);

  @override
  Future<List<PosBranch>> readBranches({required String tenantId}) =>
      _mem.readBranches(tenantId: tenantId);

  @override
  Future<void> writeBranches({required String tenantId, required List<PosBranch> branches}) =>
      _mem.writeBranches(tenantId: tenantId, branches: branches);

  @override
  Future<String?> readSelectedBranchId({required String tenantId}) =>
      _mem.readSelectedBranchId(tenantId: tenantId);

  @override
  Future<void> writeSelectedBranchId({required String tenantId, required String branchId}) =>
      _mem.writeSelectedBranchId(tenantId: tenantId, branchId: branchId);

  @override
  Future<List<PosCustomer>> readCustomers({required String tenantId}) =>
      _mem.readCustomers(tenantId: tenantId);

  @override
  Future<void> writeCustomers({required String tenantId, required List<PosCustomer> customers}) =>
      _mem.writeCustomers(tenantId: tenantId, customers: customers);

  @override
  Future<PosShopProfile?> readShopProfile({required String tenantId}) =>
      _mem.readShopProfile(tenantId: tenantId);

  @override
  Future<void> writeShopProfile({required String tenantId, required PosShopProfile profile}) =>
      _mem.writeShopProfile(tenantId: tenantId, profile: profile);

  @override
  Future<String?> readWalkInCustomerId({required String tenantId}) =>
      _mem.readWalkInCustomerId(tenantId: tenantId);

  @override
  Future<void> writeWalkInCustomerId({required String tenantId, required String customerId}) =>
      _mem.writeWalkInCustomerId(tenantId: tenantId, customerId: customerId);

  @override
  Future<List<OfflineQueuedSale>> readOutbox({
    required String tenantId,
    required String branchId,
  }) => _mem.readOutbox(tenantId: tenantId, branchId: branchId);

  @override
  Future<void> writeOutbox({
    required String tenantId,
    required String branchId,
    required List<OfflineQueuedSale> sales,
  }) => _mem.writeOutbox(tenantId: tenantId, branchId: branchId, sales: sales);

  @override
  Future<int> countPendingOutboxForTenant({required String tenantId}) =>
      _mem.countPendingOutboxForTenant(tenantId: tenantId);

  @override
  Future<String?> readLastActiveTenantId() => _mem.readLastActiveTenantId();

  @override
  Future<void> writeLastActiveTenantId(String tenantId) => _mem.writeLastActiveTenantId(tenantId);

  @override
  Future<void> purgeOtherTenantsData({required String activeTenantId}) =>
      _mem.purgeOtherTenantsData(activeTenantId: activeTenantId);

  @override
  Future<PosSyncCursor?> readSyncCursor({
    required String tenantId,
    required String branchId,
    required String resource,
  }) => _mem.readSyncCursor(tenantId: tenantId, branchId: branchId, resource: resource);

  @override
  Future<void> writeSyncCursor({
    required String tenantId,
    required String branchId,
    required String resource,
    required String cursorIso,
  }) => _mem.writeSyncCursor(
    tenantId: tenantId,
    branchId: branchId,
    resource: resource,
    cursorIso: cursorIso,
  );

  @override
  Future<void> upsertReceiptArchive({
    required String tenantId,
    required String branchId,
    required OfflineQueuedSale sale,
  }) => _mem.upsertReceiptArchive(tenantId: tenantId, branchId: branchId, sale: sale);

  @override
  Future<List<OfflineQueuedSale>> searchReceiptArchive({
    required String tenantId,
    required String branchId,
    String query = '',
    int limit = 100,
  }) async {
    if (_archiveCleared) return const <OfflineQueuedSale>[];
    return _mem.searchReceiptArchive(
      tenantId: tenantId,
      branchId: branchId,
      query: query,
      limit: limit,
    );
  }

  @override
  Future<ThermalPrinterConfig> readPrinterConfig() => _mem.readPrinterConfig();

  @override
  Future<void> writePrinterConfig(ThermalPrinterConfig config) => _mem.writePrinterConfig(config);

  @override
  Future<void> clearAllCache({
    bool includeOutbox = false,
    bool includePrinterConfig = false,
  }) async {
    clearAllCacheCalls += 1;
    lastIncludeOutbox = includeOutbox;
    await _mem.clearTenantData(tenantId: 'tenant-duwunstar', branchId: 'branch-main');
    if (includeOutbox) {
      await _mem.writeOutbox(
        tenantId: 'tenant-duwunstar',
        branchId: 'branch-main',
        sales: const <OfflineQueuedSale>[],
      );
    }
    // Simulate receipt_archive wipe as well
    final fresh = InMemoryPosLocalStore();
    if (!includeOutbox) {
      final outbox = await _mem.readOutbox(tenantId: 'tenant-duwunstar', branchId: 'branch-main');
      await fresh.writeOutbox(tenantId: 'tenant-duwunstar', branchId: 'branch-main', sales: outbox);
    }
    _archiveCleared = true;
  }

  bool _archiveCleared = false;

  @override
  Future<void> close() async {}
}

LogicalKeyboardKey _keyForChar(String ch) {
  return switch (ch) {
    '0' => LogicalKeyboardKey.digit0,
    '1' => LogicalKeyboardKey.digit1,
    '2' => LogicalKeyboardKey.digit2,
    '3' => LogicalKeyboardKey.digit3,
    '4' => LogicalKeyboardKey.digit4,
    '5' => LogicalKeyboardKey.digit5,
    '6' => LogicalKeyboardKey.digit6,
    '7' => LogicalKeyboardKey.digit7,
    '8' => LogicalKeyboardKey.digit8,
    '9' => LogicalKeyboardKey.digit9,
    'L' || 'l' => LogicalKeyboardKey.keyL,
    'E' || 'e' => LogicalKeyboardKey.keyE,
    'D' || 'd' => LogicalKeyboardKey.keyD,
    'W' || 'w' => LogicalKeyboardKey.keyW,
    '-' => LogicalKeyboardKey.minus,
    _ => LogicalKeyboardKey.keyA,
  };
}

Future<void> _sendHidBarcodeBurst(
  WidgetTester tester,
  String code, {
  required _MutableClock clock,
  Duration interKeyGap = const Duration(milliseconds: 10),
}) async {
  for (var i = 0; i < code.length; i++) {
    final ch = code[i];
    final key = _keyForChar(ch);
    await tester.sendKeyDownEvent(key, character: ch);
    await tester.sendKeyUpEvent(key);
    clock.advance(interKeyGap);
  }
  await tester.sendKeyDownEvent(LogicalKeyboardKey.enter);
  await tester.sendKeyUpEvent(LogicalKeyboardKey.enter);
}

void main() {
  setUpAll(() {
    sqfliteFfiInit();
  });

  setUp(() {
    SharedPreferences.setMockInitialValues(<String, Object>{});
  });

  group('1. SQLite v1 -> v2 In-Place Non-Destructive Upgrade', () {
    test(
      'upgrades existing v1 database in-place without losing outbox_sales or catalog_items',
      () async {
        final tempDir = Directory.systemTemp.createTempSync('vela_pos_v1_upgrade_');
        addTearDown(() {
          if (tempDir.existsSync()) {
            tempDir.deleteSync(recursive: true);
          }
        });

        final dbPath = p.join(tempDir.path, SqlitePosLocalStore.defaultDatabaseName);
        final legacySaleJson = <String, Object?>{
          'idempotencyKey': 'idem-v1-legacy-1',
          'offlineReceiptNumber': 'OFF-POS-20261231-0001',
          'branchId': 'branch-main',
          'customerId': 'cust-walkin',
          'customerName': 'Walk-In Customer',
          'cashierName': 'Su Su Cashier',
          'soldAtIso': '2026-12-31T14:30:00.000Z',
          'paymentMethod': 'CASH',
          'subtotal': '9000',
          'discountAmount': '0',
          'taxAmount': '0',
          'grandTotal': '9000',
          'amountTendered': '10000',
          'changeDue': '1000',
          'lines': <Map<String, Object?>>[
            <String, Object?>{
              'productId': 'prod-bulb',
              'productName': 'LED Bulb 12W',
              'unitId': 'unit-pcs',
              'unitCode': 'PCS',
              'quantity': '2',
              'baseQuantity': '2',
              'unitPrice': '4500',
              'lineTotal': '9000',
            },
          ],
          'discountType': 'none',
          'discountValue': '',
          'isCreditSale': false,
          'status': 'pending',
          'syncedInvoiceNumber': null,
          'lastError': null,
        };

        // Create a genuine v1 SQLite database before opening SqlitePosLocalStore (v2).
        final v1Db = await databaseFactoryFfi.openDatabase(
          dbPath,
          options: OpenDatabaseOptions(
            version: 1,
            singleInstance: false,
            onCreate: (Database db, int version) async {
              await db.execute('CREATE TABLE kv_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
              await db.execute('''
              CREATE TABLE branches (
                tenant_id TEXT NOT NULL, id TEXT NOT NULL, code TEXT NOT NULL,
                name TEXT NOT NULL, is_default INTEGER NOT NULL, sort_order INTEGER NOT NULL DEFAULT 0,
                payload_json TEXT NOT NULL, PRIMARY KEY (tenant_id, id)
              )
            ''');
              await db.execute('''
              CREATE TABLE catalog_items (
                tenant_id TEXT NOT NULL, branch_id TEXT NOT NULL, product_id TEXT NOT NULL,
                sku TEXT NOT NULL, sku_norm TEXT NOT NULL, barcode TEXT, barcode_norm TEXT,
                name TEXT NOT NULL, name_secondary TEXT, category_name TEXT,
                search_text TEXT NOT NULL, available_stock TEXT NOT NULL,
                sort_order INTEGER NOT NULL DEFAULT 0, payload_json TEXT NOT NULL,
                PRIMARY KEY (tenant_id, branch_id, product_id)
              )
            ''');
              await db.execute('''
              CREATE TABLE customers (
                tenant_id TEXT NOT NULL, id TEXT NOT NULL, code TEXT NOT NULL,
                code_norm TEXT NOT NULL, name TEXT NOT NULL, phone TEXT, phone_norm TEXT,
                is_walk_in INTEGER NOT NULL, search_text TEXT NOT NULL,
                sort_order INTEGER NOT NULL DEFAULT 0, payload_json TEXT NOT NULL,
                PRIMARY KEY (tenant_id, id)
              )
            ''');
              await db.execute('''
              CREATE TABLE outbox_sales (
                tenant_id TEXT NOT NULL, branch_id TEXT NOT NULL, idempotency_key TEXT NOT NULL,
                status TEXT NOT NULL, sold_at_iso TEXT NOT NULL, payload_json TEXT NOT NULL,
                PRIMARY KEY (tenant_id, branch_id, idempotency_key)
              )
            ''');
            },
          ),
        );
        await v1Db.insert('kv_meta', <String, Object?>{
          'key': 'printer_config',
          'value': jsonEncode(<String, Object?>{
            'connectionType': 'lanTcp',
            'host': '192.168.1.99',
          }),
        });
        await v1Db.insert('catalog_items', <String, Object?>{
          'tenant_id': 'tenant-duwunstar',
          'branch_id': 'branch-main',
          'product_id': 'prod-bulb',
          'sku': 'LED-12W',
          'sku_norm': 'led-12w',
          'barcode': '8850001001',
          'barcode_norm': '8850001001',
          'name': 'LED Bulb 12W',
          'name_secondary': 'မီးသီး ၁၂ဝပ်',
          'category_name': 'Lighting',
          'search_text': 'led-12w 8850001001 led bulb 12w',
          'available_stock': '19.7500',
          'sort_order': 0,
          'payload_json': jsonEncode(
            _stage2Catalog.first.copyWith(availableStock: '19.7500').toJson(),
          ),
        });
        await v1Db.insert('outbox_sales', <String, Object?>{
          'tenant_id': 'tenant-duwunstar',
          'branch_id': 'branch-main',
          'idempotency_key': 'idem-v1-legacy-1',
          'status': 'pending',
          'sold_at_iso': '2026-12-31T14:30:00.000Z',
          'payload_json': jsonEncode(legacySaleJson),
        });
        await v1Db.close();

        // Reopen using SqlitePosLocalStore (schemaVersion == 2).
        final clock = _MutableClock(DateTime.utc(2027, 1, 1, 10, 0));
        final upgraded = SqlitePosLocalStore(
          dbFactory: databaseFactoryFfi,
          databasePath: dbPath,
          enableLegacyMigration: false,
          clock: clock.call,
        );
        addTearDown(upgraded.close);

        expect(SqlitePosLocalStore.schemaVersion, 2);

        // Existing v1 outbox, catalog, and printer_config are 100% preserved.
        final outbox = await upgraded.readOutbox(
          tenantId: 'tenant-duwunstar',
          branchId: 'branch-main',
        );
        expect(outbox.length, 1);
        expect(outbox.first.idempotencyKey, 'idem-v1-legacy-1');
        expect(outbox.first.status, OfflineSaleStatus.pending);
        expect(outbox.first.reconciliationStatus, isNull);
        expect(outbox.first.isLateOfflineSync, isFalse);
        expect(outbox.first.oversoldItems, isEmpty);

        final catalog = await upgraded.readCatalog(
          tenantId: 'tenant-duwunstar',
          branchId: 'branch-main',
        );
        expect(catalog.length, 1);
        expect(catalog.first.availableStock, '19.7500');
        expect((await upgraded.readPrinterConfig()).host, '192.168.1.99');

        // New v2 sync_cursors & receipt_archive tables operate cleanly.
        await upgraded.writeSyncCursor(
          tenantId: 'tenant-duwunstar',
          branchId: 'branch-main',
          resource: PosSyncCursor.resourceProducts,
          cursorIso: '2027-01-01T10:00:00.000Z',
        );
        final cursor = await upgraded.readSyncCursor(
          tenantId: 'tenant-duwunstar',
          branchId: 'branch-main',
          resource: PosSyncCursor.resourceProducts,
        );
        expect(cursor?.cursorIso, '2027-01-01T10:00:00.000Z');

        await upgraded.upsertReceiptArchive(
          tenantId: 'tenant-duwunstar',
          branchId: 'branch-main',
          sale: outbox.first,
        );
        final archived = await upgraded.searchReceiptArchive(
          tenantId: 'tenant-duwunstar',
          branchId: 'branch-main',
          query: 'OFF-POS-20261231-0001',
        );
        expect(archived.length, 1);
        expect(archived.first.idempotencyKey, 'idem-v1-legacy-1');
      },
    );
  });

  group('2. Incremental Delta Sync, Tombstones & 30-Day Cursor Expiration', () {
    test('RemotePosRepository captures page-1 serverTime, parses tombstones, and falls back when cursor > 30 days old', () async {
      final now = DateTime.utc(2027, 1, 20, 12, 0);
      final recordedQueries = <String, List<Map<String, dynamic>>>{};

      final dio = Dio(BaseOptions(baseUrl: 'http://127.0.0.1:4000'));
      dio.interceptors.add(
        InterceptorsWrapper(
          onRequest: (options, handler) {
            recordedQueries
                .putIfAbsent(options.path, () => <Map<String, dynamic>>[])
                .add(Map<String, dynamic>.from(options.queryParameters));

            if (options.path == '/api/v1/branches') {
              handler.resolve(
                Response<Map<String, dynamic>>(
                  requestOptions: options,
                  statusCode: 200,
                  data: <String, dynamic>{
                    'data': <Map<String, dynamic>>[
                      <String, dynamic>{
                        'id': 'branch-main',
                        'code': 'MAIN',
                        'name': 'Main Shop',
                        'isDefault': true,
                      },
                    ],
                    'meta': <String, dynamic>{'hasNextPage': false},
                  },
                ),
              );
              return;
            }
            if (options.path == '/api/v1/products') {
              final page = options.queryParameters['page'] as int;
              handler.resolve(
                Response<Map<String, dynamic>>(
                  requestOptions: options,
                  statusCode: 200,
                  data: page == 1
                      ? <String, dynamic>{
                          'data': <Map<String, dynamic>>[
                            <String, dynamic>{
                              'id': 'prod-updated',
                              'sku': 'UPD-1',
                              'name': 'Updated Switch',
                              'baseUnitId': 'u1',
                              'baseUnitCode': 'PCS',
                              'defaultSellingPrice': '3200.00',
                              'isActive': true,
                              'archivedAt': null,
                            },
                            <String, dynamic>{
                              'id': 'prod-archived',
                              'sku': 'OLD-1',
                              'name': 'Archived Fan',
                              'baseUnitId': 'u1',
                              'baseUnitCode': 'PCS',
                              'defaultSellingPrice': '15000.00',
                              'isActive': true,
                              'archivedAt': '2027-01-20T11:55:00.000Z',
                            },
                          ],
                          'meta': <String, dynamic>{
                            'hasNextPage': true,
                            'serverTime': '2027-01-20T12:00:00.000Z',
                          },
                        }
                      : <String, dynamic>{
                          'data': <Map<String, dynamic>>[
                            <String, dynamic>{
                              'id': 'prod-inactive',
                              'sku': 'OFF-1',
                              'name': 'Deactivated Breaker',
                              'baseUnitId': 'u1',
                              'baseUnitCode': 'PCS',
                              'defaultSellingPrice': '8000.00',
                              'isActive': false,
                              'archivedAt': null,
                            },
                          ],
                          'meta': <String, dynamic>{
                            'hasNextPage': false,
                            // Later timestamp on page 2 MUST NOT overwrite page-1 serverTime!
                            'serverTime': '2027-01-20T12:00:05.000Z',
                          },
                        },
                ),
              );
              return;
            }
            if (options.path == '/api/v1/inventory') {
              handler.resolve(
                Response<Map<String, dynamic>>(
                  requestOptions: options,
                  statusCode: 200,
                  data: <String, dynamic>{
                    'data': <Map<String, dynamic>>[
                      <String, dynamic>{
                        'productId': 'prod-updated',
                        'quantityOnHand': '42.5000',
                        'reservedQuantity': '2.2500',
                      },
                    ],
                    'meta': <String, dynamic>{
                      'hasNextPage': false,
                      'serverTime': '2027-01-20T12:00:01.000Z',
                    },
                  },
                ),
              );
              return;
            }
            if (options.path == '/api/v1/customers') {
              handler.resolve(
                Response<Map<String, dynamic>>(
                  requestOptions: options,
                  statusCode: 200,
                  data: <String, dynamic>{
                    'data': <Map<String, dynamic>>[
                      <String, dynamic>{
                        'id': 'cust-active',
                        'code': 'CUST-100',
                        'name': 'Daw Mya',
                        'isActive': true,
                      },
                      <String, dynamic>{
                        'id': 'cust-tombstone',
                        'code': 'CUST-OLD',
                        'name': 'Old Account',
                        'isActive': false,
                      },
                    ],
                    'meta': <String, dynamic>{
                      'hasNextPage': false,
                      'serverTime': '2027-01-20T12:00:02.000Z',
                    },
                  },
                ),
              );
              return;
            }
            handler.resolve(
              Response<Map<String, dynamic>>(
                requestOptions: options,
                statusCode: 200,
                data: const <String, dynamic>{},
              ),
            );
          },
        ),
      );

      final repo = RemotePosRepository(
        apiClient: PosApiClient(
          config: const PosAppConfig(apiBaseUrl: 'http://127.0.0.1:4000'),
          tokenStorage: InMemoryTokenStorage(),
          dio: dio,
        ),
        clock: () => now,
      );

      // Fresh cursors (5 days old) -> delta sync with updatedSince + tombstones + page-1 serverTime.
      final deltaSnapshot = await repo.syncBranchData(
        branchId: 'branch-main',
        productsUpdatedSince: '2027-01-15T12:00:00.000Z',
        inventoryUpdatedSince: '2027-01-15T12:00:00.000Z',
        customersUpdatedSince: '2027-01-15T12:00:00.000Z',
      );
      expect(deltaSnapshot.isDelta, isTrue);
      expect(deltaSnapshot.productsServerTime, '2027-01-20T12:00:00.000Z');
      expect(deltaSnapshot.inventoryServerTime, '2027-01-20T12:00:01.000Z');
      expect(deltaSnapshot.customersServerTime, '2027-01-20T12:00:02.000Z');
      expect(deltaSnapshot.catalog.map((c) => c.productId), const <String>['prod-updated']);
      expect(deltaSnapshot.tombstonedProductIds, const <String>{'prod-archived', 'prod-inactive'});
      expect(deltaSnapshot.inventoryStockDelta['prod-updated'], '40.25');
      expect(deltaSnapshot.customers.map((c) => c.id), const <String>['cust-active']);
      expect(deltaSnapshot.tombstonedCustomerIds, const <String>{'cust-tombstone'});
      expect(
        recordedQueries['/api/v1/products']!.first['updatedSince'],
        '2027-01-15T12:00:00.000Z',
      );

      // Stale cursors (35 days old) -> automatic fallback to full sync (omits updatedSince).
      recordedQueries.clear();
      final fullFallback = await repo.syncBranchData(
        branchId: 'branch-main',
        productsUpdatedSince: '2026-12-10T12:00:00.000Z',
        inventoryUpdatedSince: '2026-12-10T12:00:00.000Z',
        customersUpdatedSince: '2026-12-10T12:00:00.000Z',
      );
      expect(fullFallback.isDelta, isFalse);
      expect(recordedQueries['/api/v1/products']!.first.containsKey('updatedSince'), isFalse);
      expect(recordedQueries['/api/v1/products']!.first['includeArchived'], isFalse);
      expect(recordedQueries['/api/v1/inventory']!.first.containsKey('updatedSince'), isFalse);
      expect(recordedQueries['/api/v1/customers']!.first['includeArchived'], isFalse);
    });

    test('PosWorkspaceController applies SQLite catalog/inventory/customer deltas, removes tombstones, and advances sync_cursors', () async {
      final clock = _MutableClock(DateTime.utc(2027, 1, 1, 10, 0));
      final sqliteStore = SqlitePosLocalStore(
        dbFactory: databaseFactoryFfi,
        databasePath: inMemoryDatabasePath,
        enableLegacyMigration: false,
        clock: clock.call,
      );
      addTearDown(sqliteStore.close);

      var callCount = 0;
      final remoteRepo = _Stage2RemoteRepository(
        onSync:
            ({
              required String branchId,
              String? productsUpdatedSince,
              String? inventoryUpdatedSince,
              String? customersUpdatedSince,
            }) async {
              callCount += 1;
              if (callCount == 1) {
                expect(productsUpdatedSince, isNull);
                return const PosSyncSnapshot(
                  resolvedBranchId: 'branch-main',
                  branches: _stage2Branches,
                  catalog: _stage2Catalog,
                  customers: _stage2Customers,
                  walkInCustomerId: 'cust-walkin',
                  productsServerTime: '2027-01-01T10:00:00.000Z',
                  inventoryServerTime: '2027-01-01T10:00:00.000Z',
                  customersServerTime: '2027-01-01T10:00:00.000Z',
                );
              }

              // Second call MUST send saved serverTime cursors and apply delta cleanly.
              expect(productsUpdatedSince, '2027-01-01T10:00:00.000Z');
              expect(inventoryUpdatedSince, '2027-01-01T10:00:00.000Z');
              expect(customersUpdatedSince, '2027-01-01T10:00:00.000Z');
              return const PosSyncSnapshot(
                resolvedBranchId: 'branch-main',
                branches: _stage2Branches,
                catalog: <PosCatalogItem>[
                  // Price changed for prod-bulb, stock NOT returned in inventory delta -> must preserve '30'!
                  PosCatalogItem(
                    productId: 'prod-bulb',
                    sku: 'LED-12W',
                    barcode: '8850001001',
                    name: 'LED Bulb 12W Pro',
                    baseUnitId: 'unit-pcs',
                    baseUnitCode: 'PCS',
                    sellingPrice: '4800',
                    taxRate: '0',
                    availableStock: '0',
                    units: <PosUnitOption>[
                      PosUnitOption(
                        unitId: 'unit-pcs',
                        unitCode: 'PCS',
                        unitName: 'Piece',
                        factorToBase: '1',
                        defaultUnitPrice: '4800',
                        allowsDecimal: false,
                        isDefaultSaleUnit: true,
                      ),
                    ],
                  ),
                  PosCatalogItem(
                    productId: 'prod-new',
                    sku: 'SW-01',
                    barcode: '8850003003',
                    name: 'Smart Switch 1G',
                    baseUnitId: 'unit-pcs',
                    baseUnitCode: 'PCS',
                    sellingPrice: '9500',
                    taxRate: '0',
                    availableStock: '15',
                    units: <PosUnitOption>[],
                  ),
                ],
                customers: <PosCustomer>[
                  PosCustomer(id: 'cust-new', code: 'CUST-0002', name: 'Ko Kyaw Electrical'),
                ],
                walkInCustomerId: null,
                isDelta: true,
                tombstonedProductIds: <String>{'prod-wire'},
                tombstonedCustomerIds: <String>{'cust-aung'},
                inventoryStockDelta: <String, String>{'prod-new': '15.25'},
                productsServerTime: '2027-01-01T10:15:00.000Z',
                inventoryServerTime: '2027-01-01T10:15:00.000Z',
                customersServerTime: '2027-01-01T10:15:00.000Z',
              );
            },
      );

      final container = ProviderContainer(
        overrides: [
          staffAuthRepositoryProvider.overrideWithValue(_Stage2AuthRepository()),
          posRemoteRepositoryProvider.overrideWithValue(remoteRepo),
          posLocalStoreProvider.overrideWithValue(sqliteStore),
        ],
      );
      addTearDown(container.dispose);

      await container.read(staffAuthControllerProvider.future);
      final notifier = container.read(posWorkspaceControllerProvider.notifier);

      // 1) Initial full baseline sync
      await notifier.syncCatalog();
      expect(container.read(posWorkspaceControllerProvider).catalog.length, 2);
      expect(
        (await sqliteStore.readSyncCursor(
          tenantId: 'tenant-duwunstar',
          branchId: 'branch-main',
          resource: PosSyncCursor.resourceProducts,
        ))?.cursorIso,
        '2027-01-01T10:00:00.000Z',
      );

      // 2) Incremental delta sync
      await notifier.syncCatalog();
      final state = container.read(posWorkspaceControllerProvider);
      expect(state.catalog.map((p) => p.productId).toSet(), const <String>{
        'prod-bulb',
        'prod-new',
      });
      final bulb = state.catalog.firstWhere((p) => p.productId == 'prod-bulb');
      expect(bulb.name, 'LED Bulb 12W Pro');
      expect(bulb.sellingPrice, '4800');
      // Unchanged inventory preserved accurately!
      expect(bulb.availableStock, '30');
      final added = state.catalog.firstWhere((p) => p.productId == 'prod-new');
      expect(added.availableStock, '15.25');

      // Tombstoned customer removed, new customer upserted, walk-in preserved
      expect(state.customers.map((c) => c.id).toSet(), const <String>{'cust-walkin', 'cust-new'});
      expect(
        (await sqliteStore.readSyncCursor(
          tenantId: 'tenant-duwunstar',
          branchId: 'branch-main',
          resource: PosSyncCursor.resourceInventory,
        ))?.cursorIso,
        '2027-01-01T10:15:00.000Z',
      );
    });
  });

  group('3. Safe Catalog Cache Clear vs Confirmed Logout Full Wipe', () {
    test('clearLocalCatalogCache clears ONLY catalog/customers/cursors and preserves outbox_sales, receipt_archive & printer_config 100%', () async {
      final clock = _MutableClock(DateTime.utc(2027, 1, 1, 10, 0));
      final sqliteStore = SqlitePosLocalStore(
        dbFactory: databaseFactoryFfi,
        databasePath: inMemoryDatabasePath,
        enableLegacyMigration: false,
        clock: clock.call,
      );
      addTearDown(sqliteStore.close);

      await sqliteStore.writePrinterConfig(
        const ThermalPrinterConfig(host: '192.168.1.50', port: 9100),
      );
      final pendingSale = _buildSale(
        idempotencyKey: 'idem-preserve-1',
        offlineReceiptNumber: 'OFF-POS-20270101-0001',
        soldAtIso: '2027-01-01T09:30:00.000Z',
      );
      await sqliteStore.writeOutbox(
        tenantId: 'tenant-duwunstar',
        branchId: 'branch-main',
        sales: <OfflineQueuedSale>[pendingSale],
      );
      await sqliteStore.upsertReceiptArchive(
        tenantId: 'tenant-duwunstar',
        branchId: 'branch-main',
        sale: pendingSale,
      );
      await sqliteStore.writeSyncCursor(
        tenantId: 'tenant-duwunstar',
        branchId: 'branch-main',
        resource: PosSyncCursor.resourceProducts,
        cursorIso: '2027-01-01T09:00:00.000Z',
      );
      await sqliteStore.writeCatalog(
        tenantId: 'tenant-duwunstar',
        branchId: 'branch-main',
        items: _stage2Catalog,
      );
      await sqliteStore.writeCustomers(tenantId: 'tenant-duwunstar', customers: _stage2Customers);

      // Direct safe store clear check first
      await sqliteStore.clearCatalogAndCustomerCache(
        tenantId: 'tenant-duwunstar',
        branchId: 'branch-main',
      );
      expect(
        await sqliteStore.readCatalog(tenantId: 'tenant-duwunstar', branchId: 'branch-main'),
        isEmpty,
      );
      expect(await sqliteStore.readCustomers(tenantId: 'tenant-duwunstar'), isEmpty);
      expect(
        await sqliteStore.readSyncCursor(
          tenantId: 'tenant-duwunstar',
          branchId: 'branch-main',
          resource: PosSyncCursor.resourceProducts,
        ),
        isNull,
      );
      // Outbox, archive, and printer_config MUST remain untouched!
      expect(
        (await sqliteStore.readOutbox(
          tenantId: 'tenant-duwunstar',
          branchId: 'branch-main',
        )).length,
        1,
      );
      expect(
        (await sqliteStore.searchReceiptArchive(
          tenantId: 'tenant-duwunstar',
          branchId: 'branch-main',
        )).length,
        1,
      );
      expect((await sqliteStore.readPrinterConfig()).host, '192.168.1.50');

      // Controller clearLocalCatalogCache forces a fresh full sync (no updatedSince) while keeping outbox & archive!
      final remoteRepo = _Stage2RemoteRepository();
      final container = ProviderContainer(
        overrides: [
          staffAuthRepositoryProvider.overrideWithValue(_Stage2AuthRepository()),
          posRemoteRepositoryProvider.overrideWithValue(remoteRepo),
          posLocalStoreProvider.overrideWithValue(sqliteStore),
        ],
      );
      addTearDown(container.dispose);

      await container.read(staffAuthControllerProvider.future);
      final notifier = container.read(posWorkspaceControllerProvider.notifier);
      await notifier.syncCatalog();
      remoteRepo.syncRequests.clear();

      await notifier.clearLocalCatalogCache();
      expect(remoteRepo.syncRequests.length, 1);
      expect(remoteRepo.syncRequests.first['productsUpdatedSince'], isNull);
      expect(
        (await sqliteStore.readOutbox(
          tenantId: 'tenant-duwunstar',
          branchId: 'branch-main',
        )).length,
        1,
      );
      expect(
        (await sqliteStore.searchReceiptArchive(
          tenantId: 'tenant-duwunstar',
          branchId: 'branch-main',
        )).length,
        1,
      );

      // Confirmed logout clearAllCache(includeOutbox: true) wipes sync_cursors, receipt_archive & outbox cleanly.
      await sqliteStore.clearAllCache(includeOutbox: true);
      expect(
        await sqliteStore.readOutbox(tenantId: 'tenant-duwunstar', branchId: 'branch-main'),
        isEmpty,
      );
      expect(
        await sqliteStore.searchReceiptArchive(
          tenantId: 'tenant-duwunstar',
          branchId: 'branch-main',
        ),
        isEmpty,
      );
      expect(
        await sqliteStore.readSyncCursor(
          tenantId: 'tenant-duwunstar',
          branchId: 'branch-main',
          resource: PosSyncCursor.resourceProducts,
        ),
        isNull,
      );
    });
  });

  group('4. Receipt Archive Rolling Retention (30 Days + 500 Cap) & Offline Search', () {
    test('prunes receipts older than 30 days, enforces 500-entry cap, and searches Myanmar & ASCII offline', () async {
      final now = DateTime.utc(2027, 2, 1, 12, 0);
      final store = SqlitePosLocalStore(
        dbFactory: databaseFactoryFfi,
        databasePath: inMemoryDatabasePath,
        enableLegacyMigration: false,
        clock: () => now,
      );
      addTearDown(store.close);

      // 1) Insert an expired 35-day-old receipt -> must be pruned immediately.
      await store.upsertReceiptArchive(
        tenantId: 'tenant-duwunstar',
        branchId: 'branch-main',
        sale: _buildSale(
          idempotencyKey: 'idem-old-35d',
          offlineReceiptNumber: 'OFF-POS-OLD-35D',
          soldAtIso: now.subtract(const Duration(days: 35)).toIso8601String(),
          customerName: 'Expired Customer',
        ),
      );
      expect(
        await store.searchReceiptArchive(
          tenantId: 'tenant-duwunstar',
          branchId: 'branch-main',
          limit: 500,
        ),
        isEmpty,
      );

      // 2) Insert 505 valid receipts within the last 10 days -> newest 500 MUST remain!
      for (var i = 1; i <= 505; i++) {
        final soldAt = now.subtract(Duration(minutes: 506 - i)).toIso8601String();
        final isSpecial = i == 505;
        await store.upsertReceiptArchive(
          tenantId: 'tenant-duwunstar',
          branchId: 'branch-main',
          sale: _buildSale(
            idempotencyKey: 'idem-arc-$i',
            offlineReceiptNumber: 'OFF-POS-20270201-${i.toString().padLeft(4, '0')}',
            syncedInvoiceNumber: isSpecial ? 'INV-2027-0505' : null,
            soldAtIso: soldAt,
            customerName: isSpecial ? 'ဦးအောင်ကြီး (Contractor)' : 'Customer #$i',
            status: isSpecial ? OfflineSaleStatus.synced : OfflineSaleStatus.pending,
          ),
        );
      }

      final allArchived = await store.searchReceiptArchive(
        tenantId: 'tenant-duwunstar',
        branchId: 'branch-main',
        limit: 500,
      );
      expect(allArchived.length, 500);
      // Oldest 5 receipts (1..5) were pruned; receipt 505 is first, receipt 6 is last.
      expect(allArchived.first.idempotencyKey, 'idem-arc-505');
      expect(allArchived.last.idempotencyKey, 'idem-arc-6');

      // 3) Fast offline search by invoice number, Myanmar digits, and Myanmar Unicode name!
      final byInvoice = await store.searchReceiptArchive(
        tenantId: 'tenant-duwunstar',
        branchId: 'branch-main',
        query: 'INV-2027-0505',
      );
      expect(byInvoice.length, 1);
      expect(byInvoice.first.syncedInvoiceNumber, 'INV-2027-0505');

      final byMyanmarDigits = await store.searchReceiptArchive(
        tenantId: 'tenant-duwunstar',
        branchId: 'branch-main',
        query: '၀၅၀၅',
      );
      expect(byMyanmarDigits.length, 1);
      expect(byMyanmarDigits.first.idempotencyKey, 'idem-arc-505');

      final byMyanmarName = await store.searchReceiptArchive(
        tenantId: 'tenant-duwunstar',
        branchId: 'branch-main',
        query: 'ဦးအောင်',
      );
      expect(byMyanmarName.length, 1);
      expect(byMyanmarName.first.customerName, contains('ဦးအောင်ကြီး'));
    });
  });

  group(
    '5. Batch Offline Reconciliation (POST /api/v1/sales/offline-sync) & Outbox/Archive UI',
    () {
      test('RemotePosRepository.submitOfflineSyncBatch chunks 55 sales into 50 + 5 and parses all 4 outcomes', () async {
        final batchSizes = <int>[];
        final dio = Dio(BaseOptions(baseUrl: 'http://127.0.0.1:4000'));
        dio.interceptors.add(
          InterceptorsWrapper(
            onRequest: (options, handler) {
              expect(options.path, '/api/v1/sales/offline-sync');
              final sales = (options.data as Map<String, Object?>)['sales']! as List<dynamic>;
              batchSizes.add(sales.length);
              final results = sales.cast<Map<String, Object?>>().map((raw) {
                return <String, Object?>{
                  'idempotencyKey': raw['idempotencyKey'],
                  'offlineReceiptNumber': raw['offlineReceiptNumber'],
                  'status': 'SYNCED',
                  'invoiceNumber': 'INV-${raw['offlineReceiptNumber']}',
                  'saleNumber': 'SAL-${raw['offlineReceiptNumber']}',
                  'reconciliationStatus': 'NONE',
                  'isLateOfflineSync': false,
                };
              }).toList();
              handler.resolve(
                Response<Map<String, dynamic>>(
                  requestOptions: options,
                  statusCode: 200,
                  data: <String, dynamic>{
                    'serverTime': '2027-01-01T11:00:00.000Z',
                    'syncedCount': results.length,
                    'oversoldCount': 0,
                    'alreadySyncedCount': 0,
                    'rejectedCount': 0,
                    'results': results,
                  },
                ),
              );
            },
          ),
        );

        final repo = RemotePosRepository(
          apiClient: PosApiClient(
            config: const PosAppConfig(apiBaseUrl: 'http://127.0.0.1:4000'),
            tokenStorage: InMemoryTokenStorage(),
            dio: dio,
          ),
        );

        final manySales = <OfflineQueuedSale>[
          for (var i = 1; i <= 55; i++)
            _buildSale(
              idempotencyKey: 'idem-batch-$i',
              offlineReceiptNumber: 'OFF-POS-B-${i.toString().padLeft(4, '0')}',
              soldAtIso: DateTime.utc(2027, 1, 1, 8, 0).add(Duration(minutes: i)).toIso8601String(),
            ),
        ];

        final response = await repo.submitOfflineSyncBatch(manySales);
        expect(batchSizes, const <int>[50, 5]);
        expect(response.syncedCount, 55);
        expect(response.results.length, 55);
      });

      test('PosWorkspaceController.syncOutbox sends chronologically and reconciles SYNCED, SYNCED_OVERSOLD, ALREADY_SYNCED, and REJECTED into outbox & receipt_archive', () async {
        final sqliteStore = SqlitePosLocalStore(
          dbFactory: databaseFactoryFfi,
          databasePath: inMemoryDatabasePath,
          enableLegacyMigration: false,
        );
        addTearDown(sqliteStore.close);

        // Seed 4 outbox items in reverse chronological order to verify ASC sorting.
        final sale4 = _buildSale(
          idempotencyKey: 'idem-4-rejected',
          offlineReceiptNumber: 'OFF-0004',
          soldAtIso: '2027-01-01T09:40:00.000Z',
        );
        final sale3 = _buildSale(
          idempotencyKey: 'idem-3-already',
          offlineReceiptNumber: 'OFF-0003',
          soldAtIso: '2027-01-01T09:30:00.000Z',
        );
        final sale2 = _buildSale(
          idempotencyKey: 'idem-2-oversold',
          offlineReceiptNumber: 'OFF-0002',
          soldAtIso: '2027-01-01T09:20:00.000Z',
        );
        final sale1 = _buildSale(
          idempotencyKey: 'idem-1-synced',
          offlineReceiptNumber: 'OFF-0001',
          soldAtIso: '2027-01-01T09:10:00.000Z',
        );
        await sqliteStore.writeCatalog(
          tenantId: 'tenant-duwunstar',
          branchId: 'branch-main',
          items: _stage2Catalog,
        );
        await sqliteStore.writeOutbox(
          tenantId: 'tenant-duwunstar',
          branchId: 'branch-main',
          sales: <OfflineQueuedSale>[sale4, sale3, sale2, sale1],
        );

        final remoteRepo = _Stage2RemoteRepository(
          onBatchSync: (List<OfflineQueuedSale> sales) async {
            return const OfflineSyncBatchResponse(
              serverTime: '2027-01-01T10:00:00.000Z',
              syncedCount: 1,
              oversoldCount: 1,
              alreadySyncedCount: 1,
              rejectedCount: 1,
              results: <OfflineSyncSaleResult>[
                OfflineSyncSaleResult(
                  idempotencyKey: 'idem-1-synced',
                  offlineReceiptNumber: 'OFF-0001',
                  status: OfflineSyncSaleOutcomeStatus.synced,
                  invoiceNumber: 'INV-2027-1001',
                  reconciliationStatus: 'NONE',
                ),
                OfflineSyncSaleResult(
                  idempotencyKey: 'idem-2-oversold',
                  offlineReceiptNumber: 'OFF-0002',
                  status: OfflineSyncSaleOutcomeStatus.syncedOversold,
                  invoiceNumber: 'INV-2027-1002',
                  reconciliationStatus: 'OVERSOLD_OFFLINE',
                  isLateOfflineSync: true,
                  oversoldItems: <OfflineOversoldItem>[
                    OfflineOversoldItem(
                      productId: 'prod-bulb',
                      requestedBaseQty: '2',
                      availableBeforeBaseQty: '1',
                      balanceAfterBaseQty: '-1',
                      shortfallBaseQty: '1',
                    ),
                  ],
                ),
                OfflineSyncSaleResult(
                  idempotencyKey: 'idem-3-already',
                  offlineReceiptNumber: 'OFF-0003',
                  status: OfflineSyncSaleOutcomeStatus.alreadySynced,
                  invoiceNumber: 'INV-2027-1003',
                  reconciliationStatus: 'NONE',
                ),
                OfflineSyncSaleResult(
                  idempotencyKey: 'idem-4-rejected',
                  offlineReceiptNumber: 'OFF-0004',
                  status: OfflineSyncSaleOutcomeStatus.rejected,
                  errorCode: 'DISCOUNT_CAP_EXCEEDED',
                  errorMessage: 'Discount exceeds cashier limit.',
                ),
              ],
            );
          },
        );

        final container = ProviderContainer(
          overrides: [
            staffAuthRepositoryProvider.overrideWithValue(_Stage2AuthRepository()),
            posRemoteRepositoryProvider.overrideWithValue(remoteRepo),
            posLocalStoreProvider.overrideWithValue(sqliteStore),
          ],
        );
        addTearDown(container.dispose);

        await container.read(staffAuthControllerProvider.future);
        // Trigger provider initialization & allow microtask hydration to load seeded outbox.
        container.read(posWorkspaceControllerProvider);
        await Future<void>.delayed(const Duration(milliseconds: 50));

        final syncedCount = await container
            .read(posWorkspaceControllerProvider.notifier)
            .syncOutbox();
        expect(syncedCount, 3); // SYNCED + SYNCED_OVERSOLD + ALREADY_SYNCED

        // Verify chronological ASC ordering in submitted batch!
        expect(
          remoteRepo.submittedBatches.single.map((s) => s.offlineReceiptNumber).toList(),
          const <String>['OFF-0001', 'OFF-0002', 'OFF-0003', 'OFF-0004'],
        );

        final state = container.read(posWorkspaceControllerProvider);
        expect(state.pendingOutboxCount, 1); // Only rejected sale remains pending/failed
        expect(state.oversoldReviewCount, 1);

        final oversold = state.outbox.firstWhere((s) => s.idempotencyKey == 'idem-2-oversold');
        expect(oversold.status, OfflineSaleStatus.oversoldReview);
        expect(oversold.syncedInvoiceNumber, 'INV-2027-1002');
        expect(oversold.reconciliationStatus, 'OVERSOLD_OFFLINE');
        expect(oversold.isLateOfflineSync, isTrue);
        expect(oversold.oversoldItems.single.shortfallBaseQty, '1');

        final failed = state.outbox.firstWhere((s) => s.idempotencyKey == 'idem-4-rejected');
        expect(failed.status, OfflineSaleStatus.failed);
        expect(failed.lastError, contains('Discount exceeds cashier limit.'));

        // Receipt archive updated with server invoice numbers & statuses!
        final archivedOversold = await sqliteStore.searchReceiptArchive(
          tenantId: 'tenant-duwunstar',
          branchId: 'branch-main',
          query: 'INV-2027-1002',
        );
        expect(archivedOversold.length, 1);
        expect(archivedOversold.first.status, OfflineSaleStatus.oversoldReview);
      });

      testWidgets(
        'PosOfflineOutboxScreen renders filter chips, Oversold Review details, Receipt Archive offline search + Reprint, and zero BackdropFilter',
        (tester) async {
          final localStore = InMemoryPosLocalStore();
          await localStore.writeCatalog(
            tenantId: 'tenant-duwunstar',
            branchId: 'branch-main',
            items: _stage2Catalog,
          );
          await localStore.writePrinterConfig(
            const ThermalPrinterConfig(host: '192.168.1.100', port: 9100),
          );

          final oversoldSale = _buildSale(
            idempotencyKey: 'idem-ui-oversold',
            offlineReceiptNumber: 'OFF-POS-UI-0002',
            syncedInvoiceNumber: 'INV-2027-OVS2',
            soldAtIso: '2027-01-01T09:20:00.000Z',
            customerName: 'U Aung Gyi',
            status: OfflineSaleStatus.oversoldReview,
            reconciliationStatus: 'OVERSOLD_OFFLINE',
            isLateOfflineSync: true,
            oversoldItems: const <OfflineOversoldItem>[
              OfflineOversoldItem(
                productId: 'prod-bulb',
                requestedBaseQty: '5',
                availableBeforeBaseQty: '2',
                balanceAfterBaseQty: '-3',
                shortfallBaseQty: '3',
              ),
            ],
          );
          final syncedSale = _buildSale(
            idempotencyKey: 'idem-ui-synced',
            offlineReceiptNumber: 'OFF-POS-UI-0001',
            syncedInvoiceNumber: 'INV-2027-SYNC1',
            soldAtIso: '2027-01-01T09:10:00.000Z',
            customerName: 'Daw Mya',
            status: OfflineSaleStatus.synced,
          );
          await localStore.writeOutbox(
            tenantId: 'tenant-duwunstar',
            branchId: 'branch-main',
            sales: <OfflineQueuedSale>[oversoldSale, syncedSale],
          );
          await localStore.upsertReceiptArchive(
            tenantId: 'tenant-duwunstar',
            branchId: 'branch-main',
            sale: oversoldSale,
          );
          await localStore.upsertReceiptArchive(
            tenantId: 'tenant-duwunstar',
            branchId: 'branch-main',
            sale: syncedSale,
          );

          final printer = _FakePrinterTransport();

          await tester.pumpWidget(
            ProviderScope(
              overrides: [
                staffAuthRepositoryProvider.overrideWithValue(_Stage2AuthRepository()),
                posRemoteRepositoryProvider.overrideWithValue(_Stage2RemoteRepository()),
                posLocalStoreProvider.overrideWithValue(localStore),
                posPrinterTransportProvider.overrideWithValue(printer),
              ],
              child: MaterialApp(theme: AppTheme.light(), home: const PosOfflineOutboxScreen()),
            ),
          );
          await tester.pumpAndSettle();

          // Strictly opaque Material 3: ZERO BackdropFilter!
          expect(find.byType(BackdropFilter), findsNothing);

          // Filter to Oversold Review -> shows oversold alert with invoice + shortfall, hides synced-only sale
          await tester.tap(find.byKey(const ValueKey<String>('pos-outbox-filter-oversoldReview')));
          await tester.pumpAndSettle();

          expect(
            find.byKey(const ValueKey<String>('pos-outbox-oversold-alert-OFF-POS-UI-0002')),
            findsOneWidget,
          );
          expect(find.textContaining('INV-2027-OVS2'), findsWidgets);
          expect(find.textContaining('Shortfall 3'), findsOneWidget);
          expect(find.text('INV-2027-SYNC1'), findsNothing);

          // Switch to Receipt Archive (Offline), search for Daw Mya, and tap Reprint!
          await tester.tap(find.textContaining('Receipt Archive'));
          await tester.pumpAndSettle();

          expect(find.byKey(const ValueKey<String>('pos-archive-search-field')), findsOneWidget);
          await tester.enterText(
            find.byKey(const ValueKey<String>('pos-archive-search-field')),
            'Daw Mya',
          );
          await tester.pumpAndSettle();

          expect(
            find.byKey(const ValueKey<String>('pos-archive-card-OFF-POS-UI-0001')),
            findsOneWidget,
          );
          expect(
            find.byKey(const ValueKey<String>('pos-archive-card-OFF-POS-UI-0002')),
            findsNothing,
          );

          await tester.tap(
            find.byKey(const ValueKey<String>('pos-archive-reprint-OFF-POS-UI-0001')),
          );
          await tester.pumpAndSettle();
          expect(printer.printedPayloads.length, 1);
          expect(find.byType(BackdropFilter), findsNothing);
        },
      );
    },
  );

  group('6. Pending-Outbox Logout Safety Guard', () {
    testWidgets(
      'blocks sign out with warning dialog when pendingOutboxCount > 0 and wipes SQLite only upon confirmation',
      (tester) async {
        final authRepo = _Stage2AuthRepository();
        final spyStore = _SpyLogoutSqliteStore();

        final pendingSale = _buildSale(
          idempotencyKey: 'idem-logout-guard-1',
          offlineReceiptNumber: 'OFF-POS-LOGOUT-1',
          soldAtIso: '2027-01-01T09:50:00.000Z',
        );
        await spyStore.writeCatalog(
          tenantId: 'tenant-duwunstar',
          branchId: 'branch-main',
          items: _stage2Catalog,
        );
        await spyStore.writeOutbox(
          tenantId: 'tenant-duwunstar',
          branchId: 'branch-main',
          sales: <OfflineQueuedSale>[pendingSale],
        );
        await spyStore.upsertReceiptArchive(
          tenantId: 'tenant-duwunstar',
          branchId: 'branch-main',
          sale: pendingSale,
        );

        await tester.pumpWidget(
          ProviderScope(
            overrides: [
              staffAuthRepositoryProvider.overrideWithValue(authRepo),
              staffSessionCacheProvider.overrideWithValue(
                InMemoryStaffSessionCache(_stage2Session),
              ),
              posRemoteRepositoryProvider.overrideWithValue(_Stage2RemoteRepository()),
              posLocalStoreProvider.overrideWithValue(spyStore),
            ],
            child: MaterialApp(
              theme: AppTheme.light(),
              home: Scaffold(
                body: PosSettingsHubTab(
                  session: _stage2Session,
                  isMy: false,
                  onOpenProfileSettings: () async {},
                  onOpenPrinterSettings: () async {},
                  onOpenDisplayPreferences: () async {},
                  onOpenSyncData: () async {},
                  onOpenApiLogs: () async {},
                ),
              ),
            ),
          ),
        );
        await tester.pumpAndSettle();

        // Scroll to Sign Out button and tap it.
        final signOutBtn = find.byKey(const ValueKey<String>('pos-signout-button'));
        await tester.scrollUntilVisible(signOutBtn, 200);
        await tester.tap(signOutBtn);
        await tester.pumpAndSettle();

        // Blocking warning dialog appears mentioning unsynced offline sale(s).
        expect(find.text('Unsynced Offline Sales Warning'), findsOneWidget);
        expect(find.textContaining('1 unsynced offline sale(s)'), findsOneWidget);
        expect(find.text('Cancel (Go Sync First)'), findsOneWidget);
        expect(find.text('Sign Out & Discard'), findsOneWidget);

        // 1) Tapping Cancel aborts logout and preserves outbox & archive!
        await tester.tap(find.text('Cancel (Go Sync First)'));
        await tester.pumpAndSettle();
        expect(authRepo.logoutCalls, 0);
        expect(spyStore.clearAllCacheCalls, 0);
        expect(
          (await spyStore.readOutbox(tenantId: 'tenant-duwunstar', branchId: 'branch-main')).length,
          1,
        );

        // 2) Tapping Sign Out & Discard completes logout and triggers full SQLite wipe (includeOutbox: true)!
        await tester.tap(signOutBtn);
        await tester.pumpAndSettle();
        await tester.tap(find.text('Sign Out & Discard'));
        await tester.pumpAndSettle();

        expect(authRepo.logoutCalls, 1);
        expect(spyStore.clearAllCacheCalls, 1);
        expect(spyStore.lastIncludeOutbox, isTrue);
        expect(
          await spyStore.readOutbox(tenantId: 'tenant-duwunstar', branchId: 'branch-main'),
          isEmpty,
        );
        expect(
          await spyStore.searchReceiptArchive(
            tenantId: 'tenant-duwunstar',
            branchId: 'branch-main',
          ),
          isEmpty,
        );
      },
    );

    testWidgets(
      'StaffProfileSettingsScreen renders Manage Profile ONLY and PosSecuritySettingsScreen enforces pending-outbox warning guard on Sign Out All Devices',
      (tester) async {
        final authRepo = _Stage2AuthRepository();
        final profileRepo = _Stage2ProfileRepository();
        final localStore = InMemoryPosLocalStore();
        await localStore.writeCatalog(
          tenantId: 'tenant-duwunstar',
          branchId: 'branch-main',
          items: _stage2Catalog,
        );
        await localStore.writeOutbox(
          tenantId: 'tenant-duwunstar',
          branchId: 'branch-main',
          sales: <OfflineQueuedSale>[
            _buildSale(
              idempotencyKey: 'idem-prof-guard',
              offlineReceiptNumber: 'OFF-PROF-1',
              soldAtIso: '2027-01-01T09:50:00.000Z',
            ),
          ],
        );

        // 1) StaffProfileSettingsScreen is strictly profile-only (Manage Profile)
        await tester.pumpWidget(
          ProviderScope(
            overrides: [
              staffAuthRepositoryProvider.overrideWithValue(authRepo),
              staffProfileRepositoryProvider.overrideWithValue(profileRepo),
              posRemoteRepositoryProvider.overrideWithValue(_Stage2RemoteRepository()),
              posLocalStoreProvider.overrideWithValue(localStore),
            ],
            child: MaterialApp(theme: AppTheme.light(), home: const StaffProfileSettingsScreen()),
          ),
        );
        await tester.pumpAndSettle();

        expect(find.byKey(const ValueKey<String>('pos-profile-settings-screen')), findsOneWidget);
        expect(find.text('Manage Profile'), findsOneWidget);
        expect(find.byKey(const ValueKey<String>('profile-edit-toggle-button')), findsOneWidget);
        // Zero Counter Operations, Preferences, Security, Offline Storage, or duplicate Sign Out
        expect(find.byKey(const ValueKey<String>('profile-open-shift-tile')), findsNothing);
        expect(find.byKey(const ValueKey<String>('profile-open-pin-switch-tile')), findsNothing);
        expect(find.byKey(const ValueKey<String>('profile-pref-theme-segmented')), findsNothing);
        expect(
          find.byKey(const ValueKey<String>('profile-security-change-password-tile')),
          findsNothing,
        );
        expect(find.byKey(const ValueKey<String>('profile-diagnostics-tile')), findsNothing);
        expect(find.byKey(const ValueKey<String>('profile-sign-out-button')), findsNothing);
        expect(find.byType(BackdropFilter), findsNothing);

        // 2) PosSecuritySettingsScreen enforces pending-outbox guard on Sign Out All Devices
        await tester.pumpWidget(
          ProviderScope(
            key: UniqueKey(),
            overrides: [
              staffAuthRepositoryProvider.overrideWithValue(authRepo),
              staffProfileRepositoryProvider.overrideWithValue(profileRepo),
              posRemoteRepositoryProvider.overrideWithValue(_Stage2RemoteRepository()),
              posLocalStoreProvider.overrideWithValue(localStore),
            ],
            child: MaterialApp(theme: AppTheme.light(), home: const PosSecuritySettingsScreen()),
          ),
        );
        await tester.pumpAndSettle();

        expect(find.byKey(const ValueKey<String>('pos-security-settings-screen')), findsOneWidget);
        expect(find.text('Security & Counter Access'), findsOneWidget);
        expect(find.byKey(const ValueKey<String>('profile-edit-toggle-button')), findsNothing);
        expect(
          find.byKey(const ValueKey<String>('profile-security-change-password-tile')),
          findsOneWidget,
        );
        expect(find.byKey(const ValueKey<String>('profile-security-pos-pin-tile')), findsOneWidget);
        expect(find.byKey(const ValueKey<String>('profile-security-mfa-tile')), findsOneWidget);

        final revokeAllTile = find.byKey(
          const ValueKey<String>('profile-security-revoke-all-tile'),
        );
        expect(revokeAllTile, findsOneWidget);
        await tester.tap(revokeAllTile);
        await tester.pumpAndSettle();

        expect(find.text('Unsynced Offline Sales Warning'), findsOneWidget);
        expect(find.textContaining('1 unsynced offline sale(s)'), findsOneWidget);
        await tester.tap(find.text('Cancel (Go Sync First)'));
        await tester.pumpAndSettle();
        expect(profileRepo.revokeAllCalls, 0);
        expect(authRepo.logoutCalls, 0);
      },
    );
  });

  group('7. Hardware HID Barcode Scanner Integration (PosShellScreen & Display Preferences)', () {
    testWidgets(
      'rapid HID barcode burst adds item to cart on POS tab, respects focused search input, and looks up stock on Stock tab',
      (tester) async {
        tester.view.physicalSize = const Size(1280, 900);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.resetPhysicalSize);
        addTearDown(tester.view.resetDevicePixelRatio);

        final hidClock = _MutableClock(DateTime.utc(2027, 1, 1, 10, 0));
        final localStore = InMemoryPosLocalStore();
        await localStore.writeCatalog(
          tenantId: 'tenant-duwunstar',
          branchId: 'branch-main',
          items: _stage2Catalog,
        );
        await localStore.writeCustomers(tenantId: 'tenant-duwunstar', customers: _stage2Customers);

        late ProviderContainer container;
        await tester.pumpWidget(
          ProviderScope(
            overrides: [
              staffAuthRepositoryProvider.overrideWithValue(_Stage2AuthRepository()),
              posRemoteRepositoryProvider.overrideWithValue(_Stage2RemoteRepository()),
              posLocalStoreProvider.overrideWithValue(localStore),
              pinTerminalStorageProvider.overrideWithValue(InMemoryPinTerminalStorage()),
            ],
            child: Consumer(
              builder: (context, ref, _) {
                container = ProviderScope.containerOf(context, listen: false);
                return MaterialApp(
                  theme: AppTheme.light(),
                  home: PosShellScreen(session: _stage2Session, hidScannerClock: hidClock.call),
                );
              },
            ),
          ),
        );
        await tester.pumpAndSettle();

        // 1) Rapid HID burst on POS tab -> adds LED Bulb 12W (barcode 8850001001) to cart & shows toast!
        await _sendHidBarcodeBurst(tester, '8850001001', clock: hidClock);
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 100));

        expect(container.read(posWorkspaceControllerProvider).cart.length, 1);
        expect(
          container.read(posWorkspaceControllerProvider).cart.first.product.productId,
          'prod-bulb',
        );
        expect(container.read(posWorkspaceControllerProvider).cart.first.quantity, '1');
        expect(find.textContaining('Added LED Bulb 12W'), findsOneWidget);

        // 2) Focus the catalog search field -> rapid HID burst MUST NOT hijack input or add to cart!
        await tester.tap(find.byKey(const ValueKey<String>('pos-catalog-search')));
        await tester.pump();
        hidClock.advance(const Duration(milliseconds: 300));
        await _sendHidBarcodeBurst(tester, '8850001001', clock: hidClock);
        await tester.pump();

        expect(container.read(posWorkspaceControllerProvider).cart.first.quantity, '1');

        // 3) Unfocus and switch to Stock tab -> rapid HID burst populates stock search & displays stock toast!
        FocusManager.instance.primaryFocus?.unfocus();
        await tester.pumpAndSettle();

        await tester.tap(
          find.descendant(
            of: find.byType(NavigationRail),
            matching: find.byIcon(Icons.inventory_2_outlined),
          ),
        );
        await tester.pumpAndSettle();
        expect(find.byKey(const ValueKey<String>('pos-stock-search')), findsOneWidget);

        hidClock.advance(const Duration(milliseconds: 300));
        await _sendHidBarcodeBurst(tester, '8850002002', clock: hidClock);
        await tester.pumpAndSettle();

        final stockField = tester.widget<TextField>(
          find.byKey(const ValueKey<String>('pos-stock-search')),
        );
        expect(stockField.controller?.text, '8850002002');
        expect(find.textContaining('Stock: 120.5 MTR'), findsOneWidget);
        expect(find.text('THW Wire 2.5mm'), findsWidgets);
        expect(find.byType(BackdropFilter), findsNothing);
      },
    );

    testWidgets(
      'PosDisplayPreferencesScreen toggles hardwareScannerEnabled and mounts PosHardwareScannerTestCard without BackdropFilter',
      (tester) async {
        await tester.pumpWidget(
          ProviderScope(
            overrides: [staffAuthRepositoryProvider.overrideWithValue(_Stage2AuthRepository())],
            child: MaterialApp(theme: AppTheme.light(), home: const PosDisplayPreferencesScreen()),
          ),
        );
        await tester.pumpAndSettle();

        expect(find.byType(BackdropFilter), findsNothing);
        expect(find.byKey(const ValueKey<String>('pos-settings-density-toggle')), findsOneWidget);
        expect(find.byKey(const ValueKey<String>('pos-settings-scanbeep-switch')), findsOneWidget);
        expect(
          find.byKey(const ValueKey<String>('pos-settings-hid-scanner-switch')),
          findsOneWidget,
        );
        expect(find.byKey(const ValueKey<String>('pos-hid-scanner-test-card')), findsOneWidget);
        expect(find.text('Ready'), findsOneWidget);

        // Toggle Display Density to Compact & Barcode Scan Beep OFF -> persisted to SharedPreferences!
        await tester.tap(find.byKey(const ValueKey<String>('pos-settings-density-compact')));
        await tester.pumpAndSettle();
        await tester.tap(find.byKey(const ValueKey<String>('pos-settings-scanbeep-switch')));
        await tester.pumpAndSettle();

        // Toggle Hardware Barcode Gun OFF -> test card switches to Disabled state & persists pref!
        await tester.tap(find.byKey(const ValueKey<String>('pos-settings-hid-scanner-switch')));
        await tester.pumpAndSettle();

        expect(find.text('Disabled'), findsOneWidget);
        final prefs = await SharedPreferences.getInstance();
        expect(prefs.getBool(PosPreferencesController.compactDensityKey), isTrue);
        expect(prefs.getBool(PosPreferencesController.scanBeepEnabledKey), isFalse);
        expect(prefs.getBool(PosPreferencesController.hardwareScannerEnabledKey), isFalse);
      },
    );
  });

  group(
    '8. Security Audit Regressions (Tenant Isolation, Multi-Branch Guard & In-Flight Write Guard)',
    () {
      const shopASession = _stage2Session;
      const shopBSession = StaffSession(
        actorType: 'STAFF',
        audience: 'retail-erp:staff',
        userId: 'user-shop-b-1',
        fullName: 'Kyaw Shop B',
        email: 'cashier@shopb.com',
        tenantId: 'tenant-shop-b',
        domainCode: 'SHOPB',
        shopName: 'Shop B Electrical',
        branchId: 'branch-b1',
        allowedBranchIds: <String>['branch-b1'],
        defaultCurrency: 'MMK',
        currencyScale: 0,
        maxDiscountPercent: '10',
        permissions: <String>['sales.create', 'inventory.read', 'branches.read'],
      );

      test(
        'Shop A logout wipes VelaApiLogStore immediately so Shop B login sees zero Shop A logs',
        () async {
          final apiLogStore = InMemoryVelaApiLogStore();
          final sqliteStore = SqlitePosLocalStore(
            dbFactory: databaseFactoryFfi,
            databasePath: inMemoryDatabasePath,
            enableLegacyMigration: false,
          );
          addTearDown(sqliteStore.close);

          final authRepo = _MultiTenantAuthRepository(
            initialSession: shopASession,
            sessionByDomain: const <String, StaffSession>{
              'DUWUNSTAR': shopASession,
              'SHOPB': shopBSession,
            },
          );

          final container = ProviderContainer(
            overrides: [
              staffAuthRepositoryProvider.overrideWithValue(authRepo),
              staffSessionCacheProvider.overrideWithValue(InMemoryStaffSessionCache(shopASession)),
              posLocalStoreProvider.overrideWithValue(sqliteStore),
              pinTerminalStorageProvider.overrideWithValue(InMemoryPinTerminalStorage()),
              velaApiLogStoreProvider.overrideWithValue(apiLogStore),
            ],
          );
          addTearDown(container.dispose);

          await container.read(staffAuthControllerProvider.future);
          await apiLogStore.insert(
            VelaApiLogRecord(
              timestampMs: DateTime.utc(2027, 1, 1, 10, 0).millisecondsSinceEpoch,
              appName: 'vela_pos',
              method: 'POST',
              endpointPath: '/api/v1/sales/checkout',
              friendlyTitle: 'Shop A Sensitive Sale',
              statusCode: 201,
              durationMs: 90,
              isError: false,
              requestId: 'req-shop-a-1',
            ),
          );
          expect(apiLogStore.snapshot.length, 1);

          // Logout MUST wipe VelaApiLogStore immediately!
          await container.read(staffAuthControllerProvider.notifier).logout();
          expect(apiLogStore.snapshot, isEmpty);

          // Shop B login starts with completely clean API logs.
          final loggedInB = await container
              .read(staffAuthControllerProvider.notifier)
              .login(domainCode: 'SHOPB', email: 'cashier@shopb.com', password: 'Password123!');
          expect(loggedInB, isTrue);
          expect(apiLogStore.snapshot, isEmpty);
          expect(await sqliteStore.readLastActiveTenantId(), 'tenant-shop-b');
        },
      );

      test('Shop A pending outbox -> session expiry -> Shop B login wipes Shop A outbox_sales, receipt_counter & API logs', () async {
        final fixedClock = _MutableClock(DateTime.utc(2027, 1, 1, 10, 0));
        final sqliteStore = SqlitePosLocalStore(
          dbFactory: databaseFactoryFfi,
          databasePath: inMemoryDatabasePath,
          enableLegacyMigration: false,
          clock: fixedClock.call,
        );
        addTearDown(sqliteStore.close);

        final apiLogStore = InMemoryVelaApiLogStore();
        final authRepo = _MultiTenantAuthRepository(
          initialSession: shopASession,
          sessionByDomain: const <String, StaffSession>{
            'DUWUNSTAR': shopASession,
            'SHOPB': shopBSession,
          },
        );

        final container = ProviderContainer(
          overrides: [
            staffAuthRepositoryProvider.overrideWithValue(authRepo),
            staffSessionCacheProvider.overrideWithValue(InMemoryStaffSessionCache(shopASession)),
            posLocalStoreProvider.overrideWithValue(sqliteStore),
            pinTerminalStorageProvider.overrideWithValue(InMemoryPinTerminalStorage()),
            velaApiLogStoreProvider.overrideWithValue(apiLogStore),
          ],
        );
        addTearDown(container.dispose);

        // 1) Shop A active session persists last_active_tenant_id, pending outbox, receipt counter & API log.
        await container.read(staffAuthControllerProvider.future);
        expect(await sqliteStore.readLastActiveTenantId(), 'tenant-duwunstar');

        final shopAReceipt1 = await sqliteStore.nextOfflineReceiptNumber(
          tenantId: 'tenant-duwunstar',
          branchId: 'branch-main',
        );
        expect(shopAReceipt1, 'OFF-POS-20270101-0001');
        await sqliteStore.writeOutbox(
          tenantId: 'tenant-duwunstar',
          branchId: 'branch-main',
          sales: <OfflineQueuedSale>[
            _buildSale(
              idempotencyKey: 'idem-shop-a-expiry',
              offlineReceiptNumber: shopAReceipt1,
              soldAtIso: '2027-01-01T10:00:00.000Z',
            ),
          ],
        );
        await apiLogStore.insert(
          VelaApiLogRecord(
            timestampMs: fixedClock().millisecondsSinceEpoch,
            appName: 'vela_pos',
            method: 'GET',
            endpointPath: '/api/v1/customers',
            friendlyTitle: 'Shop A Customers',
            statusCode: 200,
            durationMs: 45,
            isError: false,
          ),
        );

        // 2) Simulate involuntary JWT expiration (clears session cache & API logs, keeps pending outbox & last_active_tenant_id).
        container.read(posSessionExpiredBridgeProvider).notify();
        await Future<void>.delayed(const Duration(milliseconds: 50));

        expect(container.read(staffAuthControllerProvider).asData?.value, isNull);
        expect(apiLogStore.snapshot, isEmpty);
        expect(await sqliteStore.readLastActiveTenantId(), 'tenant-duwunstar');
        expect(
          (await sqliteStore.readOutbox(
            tenantId: 'tenant-duwunstar',
            branchId: 'branch-main',
          )).length,
          1,
        );

        // Seed another API log right before Shop B logs in to verify wipe on tenant switch.
        await apiLogStore.insert(
          VelaApiLogRecord(
            timestampMs: fixedClock().millisecondsSinceEpoch,
            appName: 'vela_pos',
            method: 'POST',
            endpointPath: '/api/v1/auth/refresh',
            friendlyTitle: 'Expired Shop A Refresh',
            statusCode: 401,
            durationMs: 30,
            isError: true,
          ),
        );

        // 3) Shop B logs in on the same device -> detects last_active_tenant_id (Shop A != Shop B) and wipes Shop A completely!
        final loggedInB = await container
            .read(staffAuthControllerProvider.notifier)
            .login(domainCode: 'SHOPB', email: 'cashier@shopb.com', password: 'Password123!');
        expect(loggedInB, isTrue);

        // Shop A outbox, receipt_counter, and API logs are 100% purged!
        expect(
          await sqliteStore.readOutbox(tenantId: 'tenant-duwunstar', branchId: 'branch-main'),
          isEmpty,
        );
        expect(apiLogStore.snapshot, isEmpty);
        expect(await sqliteStore.readLastActiveTenantId(), 'tenant-shop-b');
        // Verify Shop A receipt_counter was wiped (next counter restarts at 0001, not 0002).
        expect(
          await sqliteStore.nextOfflineReceiptNumber(
            tenantId: 'tenant-duwunstar',
            branchId: 'branch-main',
          ),
          'OFF-POS-20270101-0001',
        );
      });

      testWidgets(
        'Multi-branch user with pending outbox in Branch A switched to Branch B STILL triggers blocking Sign Out warning',
        (tester) async {
          const multiBranchSession = StaffSession(
            actorType: 'STAFF',
            audience: 'retail-erp:staff',
            userId: 'user-multi-1',
            fullName: 'Manager Multi Branch',
            email: 'manager@duwunstar.com',
            tenantId: 'tenant-duwunstar',
            domainCode: 'DUWUNSTAR',
            shopName: 'Duwun Star Main',
            branchId: 'branch-main',
            allowedBranchIds: <String>['branch-main', 'branch-north'],
            defaultCurrency: 'MMK',
            currencyScale: 0,
            maxDiscountPercent: '15',
            permissions: <String>['sales.create', 'inventory.read', 'branches.read'],
          );
          const multiBranches = <PosBranch>[
            PosBranch(id: 'branch-main', code: 'MAIN', name: 'Main Branch', isDefault: true),
            PosBranch(id: 'branch-north', code: 'NORTH', name: 'North Branch'),
          ];

          final authRepo = _MultiTenantAuthRepository(
            initialSession: multiBranchSession,
            sessionByDomain: const <String, StaffSession>{'DUWUNSTAR': multiBranchSession},
          );
          final localStore = InMemoryPosLocalStore();
          await localStore.writeBranches(tenantId: 'tenant-duwunstar', branches: multiBranches);
          await localStore.writeCatalog(
            tenantId: 'tenant-duwunstar',
            branchId: 'branch-main',
            items: _stage2Catalog,
          );
          await localStore.writeCatalog(
            tenantId: 'tenant-duwunstar',
            branchId: 'branch-north',
            items: _stage2Catalog,
          );
          // 2 pending offline sales live in Branch A (`branch-main`), while Branch B (`branch-north`) has 0!
          await localStore.writeOutbox(
            tenantId: 'tenant-duwunstar',
            branchId: 'branch-main',
            sales: <OfflineQueuedSale>[
              _buildSale(
                idempotencyKey: 'idem-branch-a-1',
                offlineReceiptNumber: 'OFF-A-0001',
                soldAtIso: '2027-01-01T09:00:00.000Z',
                branchId: 'branch-main',
              ),
              _buildSale(
                idempotencyKey: 'idem-branch-a-2',
                offlineReceiptNumber: 'OFF-A-0002',
                soldAtIso: '2027-01-01T09:05:00.000Z',
                branchId: 'branch-main',
              ),
            ],
          );
          await localStore.writeOutbox(
            tenantId: 'tenant-duwunstar',
            branchId: 'branch-north',
            sales: const <OfflineQueuedSale>[],
          );

          final multiBranchRemote = _Stage2RemoteRepository(
            onSync:
                ({
                  required String branchId,
                  String? productsUpdatedSince,
                  String? inventoryUpdatedSince,
                  String? customersUpdatedSince,
                }) async => PosSyncSnapshot(
                  resolvedBranchId: branchId,
                  branches: multiBranches,
                  catalog: _stage2Catalog,
                  customers: _stage2Customers,
                  walkInCustomerId: 'cust-walkin',
                ),
          );

          late ProviderContainer container;
          await tester.pumpWidget(
            ProviderScope(
              overrides: [
                staffAuthRepositoryProvider.overrideWithValue(authRepo),
                staffSessionCacheProvider.overrideWithValue(
                  InMemoryStaffSessionCache(multiBranchSession),
                ),
                posRemoteRepositoryProvider.overrideWithValue(multiBranchRemote),
                posLocalStoreProvider.overrideWithValue(localStore),
              ],
              child: Consumer(
                builder: (context, ref, _) {
                  container = ProviderScope.containerOf(context, listen: false);
                  return MaterialApp(
                    theme: AppTheme.light(),
                    home: Scaffold(
                      body: PosSettingsHubTab(
                        session: multiBranchSession,
                        isMy: false,
                        onOpenProfileSettings: () async {},
                        onOpenPrinterSettings: () async {},
                        onOpenDisplayPreferences: () async {},
                        onOpenSyncData: () async {},
                        onOpenApiLogs: () async {},
                      ),
                    ),
                  );
                },
              ),
            ),
          );
          await tester.pumpAndSettle();

          // Operator switches from Branch A (2 pending) to Branch B (0 pending)!
          await container
              .read(posWorkspaceControllerProvider.notifier)
              .selectBranch('branch-north');
          await tester.pumpAndSettle();

          // Confirm active branch is Branch B with 0 active-branch outbox items!
          final workspace = container.read(posWorkspaceControllerProvider);
          expect(workspace.activeBranchId, 'branch-north');
          expect(workspace.pendingOutboxCount, 0);

          // Tapping Sign Out MUST still detect the 2 pending sales in Branch A and block with warning!
          final signOutBtn = find.byKey(const ValueKey<String>('pos-signout-button'));
          await tester.scrollUntilVisible(signOutBtn, 200);
          await tester.tap(signOutBtn);
          await tester.pumpAndSettle();

          expect(find.text('Unsynced Offline Sales Warning'), findsOneWidget);
          expect(find.textContaining('2 unsynced offline sale(s)'), findsOneWidget);

          await tester.tap(find.text('Cancel (Go Sync First)'));
          await tester.pumpAndSettle();
          expect(authRepo.logoutCalls, 0);
        },
      );

      test('In-flight syncCatalog completing after logout does NOT write stale Shop A data back into SQLite', () async {
        final sqliteStore = SqlitePosLocalStore(
          dbFactory: databaseFactoryFfi,
          databasePath: inMemoryDatabasePath,
          enableLegacyMigration: false,
        );
        addTearDown(sqliteStore.close);

        final syncCompleter = Completer<PosSyncSnapshot>();
        final remoteRepo = _Stage2RemoteRepository(
          onSync: ({
            required String branchId,
            String? productsUpdatedSince,
            String? inventoryUpdatedSince,
            String? customersUpdatedSince,
          }) => syncCompleter.future,
        );
        final authRepo = _MultiTenantAuthRepository(
          initialSession: shopASession,
          sessionByDomain: const <String, StaffSession>{'DUWUNSTAR': shopASession},
        );

        final container = ProviderContainer(
          overrides: [
            staffAuthRepositoryProvider.overrideWithValue(authRepo),
            staffSessionCacheProvider.overrideWithValue(InMemoryStaffSessionCache(shopASession)),
            posRemoteRepositoryProvider.overrideWithValue(remoteRepo),
            posLocalStoreProvider.overrideWithValue(sqliteStore),
            velaApiLogStoreProvider.overrideWithValue(InMemoryVelaApiLogStore()),
          ],
        );
        addTearDown(container.dispose);

        await container.read(staffAuthControllerProvider.future);
        // Pre-seed catalog so _hydrateLocalAndSync does not start its own syncCatalog.
        await sqliteStore.writeCatalog(
          tenantId: 'tenant-duwunstar',
          branchId: 'branch-main',
          items: _stage2Catalog,
        );
        container.read(posWorkspaceControllerProvider);
        await Future<void>.delayed(const Duration(milliseconds: 30));

        // Launch syncCatalog() and leave it in flight.
        final inFlightSync = container.read(posWorkspaceControllerProvider.notifier).syncCatalog();
        await Future<void>.delayed(const Duration(milliseconds: 10));

        // Operator logs out while syncCatalog() HTTP call is still in flight!
        await container.read(staffAuthControllerProvider.notifier).logout();

        // Now the stale Shop A HTTP response arrives.
        syncCompleter.complete(
          const PosSyncSnapshot(
            resolvedBranchId: 'branch-main',
            branches: _stage2Branches,
            catalog: _stage2Catalog,
            customers: _stage2Customers,
            walkInCustomerId: 'cust-walkin',
            productsServerTime: '2027-01-01T10:30:00.000Z',
          ),
        );
        await inFlightSync;

        // SQLite MUST remain completely empty (no post-logout Shop A resurrection)!
        expect(
          await sqliteStore.readCatalog(tenantId: 'tenant-duwunstar', branchId: 'branch-main'),
          isEmpty,
        );
        expect(
          await sqliteStore.readSyncCursor(
            tenantId: 'tenant-duwunstar',
            branchId: 'branch-main',
            resource: PosSyncCursor.resourceProducts,
          ),
          isNull,
        );
      });
    },
  );
}

class _MultiTenantAuthRepository implements StaffAuthRepository {
  _MultiTenantAuthRepository({required this.initialSession, required this.sessionByDomain})
    : _active = initialSession;

  final StaffSession? initialSession;
  final Map<String, StaffSession> sessionByDomain;
  StaffSession? _active;
  int logoutCalls = 0;

  @override
  Future<StaffSession?> restoreSession() async => _active;

  @override
  Future<StaffSession> staffLogin({
    required String domainCode,
    required String email,
    required String password,
    String? mfaCode,
  }) async {
    final normalized = domainCode.trim().toUpperCase();
    final session = sessionByDomain[normalized]!;
    _active = session;
    return session;
  }

  @override
  Future<void> logout() async {
    logoutCalls += 1;
    _active = null;
  }
}
