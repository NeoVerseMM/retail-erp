import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:path/path.dart' as p;
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sqflite_common_ffi/sqflite_ffi.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart';
import 'package:vela_pos/features/pos/data/pos_auto_sync_service.dart';
import 'package:vela_pos/features/pos/data/sqlite_pos_local_store.dart';
import 'package:vela_pos/features/pos/domain/pos_models.dart';

class _FakeConnectivityAdapter implements ConnectivityStreamAdapter {
  _FakeConnectivityAdapter({required this.initialOnline});

  bool initialOnline;
  final StreamController<bool> controller = StreamController<bool>.broadcast();

  void emitOnline(bool value) {
    initialOnline = value;
    controller.add(value);
  }

  @override
  Future<bool> checkOnline() async => initialOnline;

  @override
  Stream<bool> get onOnlineChanged => controller.stream;

  Future<void> close() => controller.close();
}

OfflineQueuedSale _sampleSale({
  required String idempotencyKey,
  required String receiptNo,
  required String soldAtIso,
  String branchId = 'branch-main',
  OfflineSaleStatus status = OfflineSaleStatus.pending,
  String grandTotal = '12500.50',
}) {
  return OfflineQueuedSale(
    idempotencyKey: idempotencyKey,
    offlineReceiptNumber: receiptNo,
    branchId: branchId,
    customerId: 'cust-contractor-1',
    customerName: 'U Aung Gyi Electrical',
    cashierName: 'Su Su Cashier',
    soldAtIso: soldAtIso,
    paymentMethod: PosPaymentMethod.cash,
    subtotal: grandTotal,
    discountAmount: '0.00',
    taxAmount: '0.00',
    grandTotal: grandTotal,
    amountTendered: '15000.00',
    changeDue: '2499.50',
    status: status,
    lines: const <OfflineQueuedSaleLine>[
      OfflineQueuedSaleLine(
        productId: 'prod-0001',
        productName: 'Copper Cable 2.5mm',
        unitId: 'unit-m',
        unitCode: 'M',
        quantity: '5.2500',
        baseQuantity: '5.2500',
        unitPrice: '2381.0476',
        lineTotal: '12500.50',
      ),
    ],
  );
}

void main() {
  setUpAll(() {
    sqfliteFfiInit();
  });

  setUp(() {
    SharedPreferences.setMockInitialValues(<String, Object>{});
  });

  group('SqlitePosLocalStore', () {
    test(
      'bulk writes and searches 1,200 SKUs with Myanmar Unicode & verbatim Decimal stock',
      () async {
        final store = SqlitePosLocalStore(
          dbFactory: databaseFactoryFfi,
          databasePath: inMemoryDatabasePath,
          enableLegacyMigration: false,
        );
        addTearDown(store.close);

        const tenantId = 'tenant-duwunstar';
        const branchId = 'branch-main';
        const categories = <String>[
          'Cables',
          'Lighting',
          'Switches',
          'Breakers',
          'Meters',
          'Tools',
        ];

        final items = List<PosCatalogItem>.generate(1200, (int index) {
          final category = categories[index % categories.length];
          final isSpecialCable = index == 42;
          final isSpecialBulb = index == 777;
          final isDiacriticItem = index == 900;
          final padded = index.toString().padLeft(4, '0');
          return PosCatalogItem(
            productId: 'prod-$padded',
            sku: isSpecialCable ? 'CBL-25MM' : 'SKU-$padded',
            barcode: isSpecialCable ? '8850000042001' : '8851000$padded',
            name: isSpecialCable
                ? 'Copper Cable 2.5mm Roll'
                : (isSpecialBulb ? 'LED Bulb 12W Daylight' : '$category Item $padded'),
            nameSecondary: isSpecialCable
                ? 'ကြေး၀ိုင်ယာကြိုး ၂.၅မမ' // Myanmar digit zero ၀ used for ဝ
                : (isSpecialBulb
                      ? 'မီးသီး ၁၂ဝပ်'
                      : (isDiacriticItem ? 'အဆင့်မြင့် မီးခလုတ်' : 'ပစ္စည်း $padded')),
            categoryName: category,
            baseUnitId: 'unit-pcs',
            baseUnitCode: isSpecialCable ? 'M' : 'PCS',
            sellingPrice: isSpecialCable ? '2450.50' : '${1000 + index}.25',
            taxRate: '5.00',
            reorderLevel: '10.5000',
            // Exact high-precision Decimal strings must survive verbatim.
            availableStock: isSpecialCable
                ? '12345678901234.5678'
                : (isSpecialBulb ? '0.0001' : '${index + 1}.1250'),
            units: <PosUnitOption>[
              PosUnitOption(
                unitId: 'unit-pcs',
                unitCode: isSpecialCable ? 'M' : 'PCS',
                unitName: isSpecialCable ? 'Meter' : 'Piece',
                factorToBase: '1.000000',
                defaultUnitPrice: isSpecialCable ? '2450.50' : '${1000 + index}.25',
                allowsDecimal: isSpecialCable,
                isDefaultSaleUnit: true,
              ),
            ],
          );
        });

        final sw = Stopwatch()..start();
        await store.writeCatalog(tenantId: tenantId, branchId: branchId, items: items);
        sw.stop();

        // Verify full catalog round-trip and exact Decimal string fidelity.
        final all = await store.readCatalog(tenantId: tenantId, branchId: branchId);
        expect(all.length, 1200);
        expect(sw.elapsedMilliseconds, lessThan(2000));

        final cable = await store.findCatalogByExactCode(
          tenantId: tenantId,
          branchId: branchId,
          code: '8850000042001',
        );
        expect(cable, isNotNull);
        expect(cable!.productId, 'prod-0042');
        expect(cable.availableStock, '12345678901234.5678');
        expect(cable.sellingPrice, '2450.50');
        expect(cable.reorderLevel, '10.5000');
        expect(cable.units.first.factorToBase, '1.000000');

        // Case-insensitive SKU exact lookup & Myanmar digit barcode lookup.
        final cableBySku = await store.findCatalogByExactCode(
          tenantId: tenantId,
          branchId: branchId,
          code: '  cbl-25mm ',
        );
        expect(cableBySku?.productId, 'prod-0042');

        final cableByMyanmarDigits = await store.findCatalogByExactCode(
          tenantId: tenantId,
          branchId: branchId,
          code: '၈၈၅၀၀၀၀၀၄၂၀၀၁',
        );
        expect(cableByMyanmarDigits?.productId, 'prod-0042');

        final missing = await store.findCatalogByExactCode(
          tenantId: tenantId,
          branchId: branchId,
          code: 'DOES-NOT-EXIST',
        );
        expect(missing, isNull);

        // Myanmar search: ဝ matches stored ၀, and င့် (U+103A U+1037) matches stored င့် (U+1037 U+103A).
        final myanmarWaMatches = await store.searchCatalog(
          tenantId: tenantId,
          branchId: branchId,
          query: 'ဝိုင်ယာကြိုး',
        );
        expect(myanmarWaMatches.map((PosCatalogItem e) => e.productId), contains('prod-0042'));

        final myanmarBulbByAsciiDigit = await store.searchCatalog(
          tenantId: tenantId,
          branchId: branchId,
          query: 'မီးသီး 12',
        );
        expect(myanmarBulbByAsciiDigit.length, 1);
        expect(myanmarBulbByAsciiDigit.first.productId, 'prod-0777');
        expect(myanmarBulbByAsciiDigit.first.availableStock, '0.0001');

        final diacriticMatches = await store.searchCatalog(
          tenantId: tenantId,
          branchId: branchId,
          query: 'အဆင့်မြင့်',
        );
        expect(diacriticMatches.map((PosCatalogItem e) => e.productId), contains('prod-0900'));

        // Category filtering + limit enforcement.
        final lightingOnly = await store.searchCatalog(
          tenantId: tenantId,
          branchId: branchId,
          categoryName: 'Lighting',
          limit: 50,
        );
        expect(lightingOnly.length, 50);
        expect(lightingOnly.every((PosCatalogItem e) => e.categoryName == 'Lighting'), isTrue);

        // Exact SKU match ranks first ahead of prefix/substring matches.
        final prioritized = await store.searchCatalog(
          tenantId: tenantId,
          branchId: branchId,
          query: 'SKU-0010',
        );
        expect(prioritized, isNotEmpty);
        expect(prioritized.first.sku, 'SKU-0010');

        // LIKE metacharacters must be escaped safely (no wildcard match-all).
        final percentQuery = await store.searchCatalog(
          tenantId: tenantId,
          branchId: branchId,
          query: '%',
        );
        expect(percentQuery, isEmpty);

        final distinctCategories = await store.readCatalogCategories(
          tenantId: tenantId,
          branchId: branchId,
        );
        expect(distinctCategories, <String>[
          'Breakers',
          'Cables',
          'Lighting',
          'Meters',
          'Switches',
          'Tools',
        ]);
      },
    );

    test('persists branches, selectedBranchId, customers, shopProfile, printerConfig, and monotonic sequences', () async {
      var now = DateTime.utc(2026, 12, 29, 9, 30);
      final store = SqlitePosLocalStore(
        dbFactory: databaseFactoryFfi,
        databasePath: inMemoryDatabasePath,
        enableLegacyMigration: false,
        clock: () => now,
      );
      addTearDown(store.close);

      const tenantId = 'tenant-duwunstar';
      const branchMain = 'branch-main';

      // Branches & selectedBranchId
      await store.writeBranches(
        tenantId: tenantId,
        branches: const <PosBranch>[
          PosBranch(id: branchMain, code: 'MAIN', name: 'Main Counter', isDefault: true),
          PosBranch(id: 'branch-north', code: 'NORTH', name: 'North Dagon'),
        ],
      );
      await store.writeSelectedBranchId(tenantId: tenantId, branchId: 'branch-north');

      final branches = await store.readBranches(tenantId: tenantId);
      expect(branches.map((PosBranch b) => b.id), <String>[branchMain, 'branch-north']);
      expect(await store.readSelectedBranchId(tenantId: tenantId), 'branch-north');

      // Customers (Walk-In + member lookup by CUST-... code, phone, and Myanmar name)
      await store.writeCustomers(
        tenantId: tenantId,
        customers: const <PosCustomer>[
          PosCustomer(
            id: 'cust-contractor-1',
            code: 'CUST-DW-001',
            name: 'U Aung Gyi Electrical',
            nameSecondary: 'ဦးအောင်ကြီး',
            phone: '09-220-1935',
            creditLimit: '3000000.00',
            outstandingArBalance: '321500.50',
            availableCreditBalance: '2678499.50',
          ),
          PosCustomer(
            id: 'cust-walkin-1',
            code: 'WALK-IN',
            name: 'Walk-In Customer',
            isWalkIn: true,
          ),
        ],
      );
      await store.writeWalkInCustomerId(tenantId: tenantId, customerId: 'cust-walkin-1');
      expect(await store.readWalkInCustomerId(tenantId: tenantId), 'cust-walkin-1');

      final defaultCustomers = await store.searchCustomers(tenantId: tenantId);
      expect(defaultCustomers.first.isWalkIn, isTrue);

      final byCode = await store.searchCustomers(tenantId: tenantId, query: 'cust-dw-001');
      expect(byCode.length, 1);
      expect(byCode.first.id, 'cust-contractor-1');
      expect(byCode.first.creditLimit, '3000000.00');
      expect(byCode.first.outstandingArBalance, '321500.50');

      final byPhoneAscii = await store.searchCustomers(tenantId: tenantId, query: '092201935');
      expect(byPhoneAscii.first.id, 'cust-contractor-1');

      final byPhoneMyanmar = await store.searchCustomers(tenantId: tenantId, query: '၀၉၂၂၀၁၉၃၅');
      expect(byPhoneMyanmar.first.id, 'cust-contractor-1');

      final byMyanmarName = await store.searchCustomers(tenantId: tenantId, query: 'ဦးအောင်ကြီး');
      expect(byMyanmarName.first.id, 'cust-contractor-1');

      // ShopProfile & lastSyncedAt
      const profile = PosShopProfile(
        name: 'Duwun Star Electrical',
        nameSecondary: 'ဒူဝံကြယ် လျှပ်စစ်ပစ္စည်းဆိုင်',
        phone: '09250001000',
        address: 'No. 42, Electrical Market Rd',
        kbzPayPhone: '09250001000',
        kbzPayName: 'Duwun Star',
        receiptFooterNote: 'Thank you!',
        quantityScale: 3,
      );
      await store.writeShopProfile(tenantId: tenantId, profile: profile);
      final readProfile = await store.readShopProfile(tenantId: tenantId);
      expect(readProfile?.name, profile.name);
      expect(readProfile?.nameSecondary, profile.nameSecondary);
      expect(readProfile?.quantityScale, 3);
      expect(readProfile?.formattedReceiptFooter, contains('KBZPay: 09250001000'));

      final syncedAt = DateTime.utc(2026, 12, 29, 10, 15, 30);
      await store.writeLastSyncedAt(tenantId: tenantId, branchId: branchMain, timestamp: syncedAt);
      expect(await store.readLastSyncedAt(tenantId: tenantId, branchId: branchMain), syncedAt);

      // PrinterConfig including preferBitmapForMyanmar round-trip (false & true)
      await store.writePrinterConfig(
        const ThermalPrinterConfig(
          connectionType: ThermalPrinterConnectionType.bluetooth,
          host: '192.168.1.99',
          port: 9100,
          bluetoothAddress: 'AA:BB:CC:DD:EE:FF',
          bluetoothName: 'Sunmi InnerPrinter',
          paperWidthMm: 58,
          autoOpenCashDrawer: true,
          preferBitmapForMyanmar: false,
        ),
      );
      final readPrinter = await store.readPrinterConfig();
      expect(readPrinter.connectionType, ThermalPrinterConnectionType.bluetooth);
      expect(readPrinter.bluetoothAddress, 'AA:BB:CC:DD:EE:FF');
      expect(readPrinter.bluetoothName, 'Sunmi InnerPrinter');
      expect(readPrinter.paperWidthMm, 58);
      expect(readPrinter.autoOpenCashDrawer, isTrue);
      expect(readPrinter.preferBitmapForMyanmar, isFalse);

      await store.writePrinterConfig(readPrinter.copyWith(preferBitmapForMyanmar: true));
      expect((await store.readPrinterConfig()).preferBitmapForMyanmar, isTrue);

      // Monotonic offline receipt sequence & date rollover
      expect(await store.nextOfflineReceiptSequence(tenantId: tenantId, branchId: branchMain), 1);
      expect(await store.nextOfflineReceiptSequence(tenantId: tenantId, branchId: branchMain), 2);
      expect(
        await store.nextOfflineReceiptNumber(tenantId: tenantId, branchId: branchMain),
        'OFF-POS-20261229-0003',
      );
      // Branch B maintains an independent counter.
      expect(
        await store.nextOfflineReceiptNumber(tenantId: tenantId, branchId: 'branch-north'),
        'OFF-POS-20261229-0001',
      );
      // Next calendar day starts fresh at 0001.
      now = DateTime.utc(2026, 12, 30, 8, 0);
      expect(
        await store.nextOfflineReceiptNumber(tenantId: tenantId, branchId: branchMain),
        'OFF-POS-20261230-0001',
      );
    });

    test('orders outbox deterministically and updates sync statuses atomically', () async {
      final store = SqlitePosLocalStore(
        dbFactory: databaseFactoryFfi,
        databasePath: inMemoryDatabasePath,
        enableLegacyMigration: false,
      );
      addTearDown(store.close);

      const tenantId = 'tenant-duwunstar';
      const branchId = 'branch-main';

      final older = _sampleSale(
        idempotencyKey: 'idem-1',
        receiptNo: 'OFF-POS-20261229-0001',
        soldAtIso: '2026-12-29T08:00:00Z',
        grandTotal: '10000.00',
      );
      final middle = _sampleSale(
        idempotencyKey: 'idem-2',
        receiptNo: 'OFF-POS-20261229-0002',
        soldAtIso: '2026-12-29T09:00:00Z',
        grandTotal: '20000.25',
      );
      final newest = _sampleSale(
        idempotencyKey: 'idem-3',
        receiptNo: 'OFF-POS-20261229-0003',
        soldAtIso: '2026-12-29T10:00:00Z',
        status: OfflineSaleStatus.synced,
        grandTotal: '30000.75',
      );

      await store.writeOutbox(
        tenantId: tenantId,
        branchId: branchId,
        sales: <OfflineQueuedSale>[middle, older, newest],
      );

      // readOutbox returns newest-first for UI display.
      final allOutbox = await store.readOutbox(tenantId: tenantId, branchId: branchId);
      expect(allOutbox.map((OfflineQueuedSale s) => s.idempotencyKey), <String>[
        'idem-3',
        'idem-2',
        'idem-1',
      ]);

      // readPendingOutbox returns oldest-first (FIFO replay) excluding synced rows.
      final pendingFifo = await store.readPendingOutbox(tenantId: tenantId, branchId: branchId);
      expect(pendingFifo.map((OfflineQueuedSale s) => s.idempotencyKey), <String>[
        'idem-1',
        'idem-2',
      ]);
      expect(await store.countPendingOutbox(tenantId: tenantId, branchId: branchId), 2);

      // Mark idem-1 failed, then synced.
      final failed = await store.updateOutboxSaleStatus(
        tenantId: tenantId,
        branchId: branchId,
        idempotencyKey: 'idem-1',
        status: OfflineSaleStatus.failed,
        lastError: 'HTTP 503 Service Unavailable',
      );
      expect(failed?.status, OfflineSaleStatus.failed);
      expect(failed?.lastError, 'HTTP 503 Service Unavailable');
      expect(await store.countPendingOutbox(tenantId: tenantId, branchId: branchId), 2);

      final synced = await store.updateOutboxSaleStatus(
        tenantId: tenantId,
        branchId: branchId,
        idempotencyKey: 'idem-1',
        status: OfflineSaleStatus.synced,
        syncedInvoiceNumber: 'INV-2026-00412',
        clearError: true,
      );
      expect(synced?.status, OfflineSaleStatus.synced);
      expect(synced?.syncedInvoiceNumber, 'INV-2026-00412');
      expect(synced?.lastError, isNull);
      expect(await store.countPendingOutbox(tenantId: tenantId, branchId: branchId), 1);

      // Upsert a brand-new sale atomically.
      final extra = _sampleSale(
        idempotencyKey: 'idem-4',
        receiptNo: 'OFF-POS-20261229-0004',
        soldAtIso: '2026-12-29T11:00:00Z',
        grandTotal: '5500.00',
      );
      await store.upsertOutboxSale(tenantId: tenantId, branchId: branchId, sale: extra);
      expect(await store.countPendingOutbox(tenantId: tenantId, branchId: branchId), 2);
      final refreshed = await store.readOutbox(tenantId: tenantId, branchId: branchId);
      expect(refreshed.first.idempotencyKey, 'idem-4');
      expect(refreshed.first.grandTotal, '5500.00');
    });

    test(
      'migrates legacy SharedPreferences atomically once and never persists secret/token keys',
      () async {
        const tenantId = 'tenant-duwunstar';
        const branchId = 'branch-main';
        final legacyCatalogItem = const PosCatalogItem(
          productId: 'prod-legacy-1',
          sku: 'LEG-01',
          barcode: '8859990001',
          name: 'Legacy Wire',
          nameSecondary: 'ဝါယာကြိုးဟောင်း',
          categoryName: 'Cables',
          baseUnitId: 'unit-m',
          baseUnitCode: 'M',
          sellingPrice: '1500.00',
          taxRate: '0.00',
          availableStock: '42.7500',
          units: <PosUnitOption>[],
        );
        final legacySale = _sampleSale(
          idempotencyKey: 'idem-legacy-1',
          receiptNo: 'OFF-POS-20261229-0007',
          soldAtIso: '2026-12-29T07:30:00Z',
        );

        SharedPreferences.setMockInitialValues(<String, Object>{
          'velapos_branches_$tenantId': jsonEncode(<Map<String, Object?>>[
            const PosBranch(
              id: branchId,
              code: 'MAIN',
              name: 'Main Shop',
              isDefault: true,
            ).toJson(),
          ]),
          'velapos_selected_branch_$tenantId': branchId,
          'velapos_customers_$tenantId': jsonEncode(<Map<String, Object?>>[
            const PosCustomer(
              id: 'cust-1',
              code: 'WALK-IN',
              name: 'Walk-In',
              isWalkIn: true,
            ).toJson(),
          ]),
          'velapos_shop_profile_$tenantId': jsonEncode(
            const PosShopProfile(name: 'Duwun Star Legacy', phone: '09111222333').toJson(),
          ),
          'velapos_walkin_$tenantId': 'cust-1',
          'velapos_catalog_${tenantId}_$branchId': jsonEncode(<Map<String, Object?>>[
            legacyCatalogItem.toJson(),
          ]),
          'velapos_outbox_${tenantId}_$branchId': jsonEncode(<Map<String, Object?>>[
            legacySale.toJson(),
          ]),
          'velapos_seq_${tenantId}_${branchId}_20261229': 7,
          'velapos_printer_config_v1': jsonEncode(<String, Object?>{
            'connectionType': 'lanTcp',
            'host': '192.168.1.50',
            'port': 9100,
            'paperWidthMm': 80,
            'autoOpenCashDrawer': true,
            'preferBitmapForMyanmar': false,
          }),
          // Forbidden secret keys that must NEVER be copied into SQLite.
          'access_token': 'eyJhbGciOiJIUzI1NiJ9.secret',
          'refresh_token': 'rt_super_secret',
          'deviceToken': 'dev_secret_token',
          'staff_pin': '123456',
          'user_password': 'Password123!',
        });
        final legacyPrefs = await SharedPreferences.getInstance();

        final tempDir = Directory.systemTemp.createTempSync('vela_pos_sqlite_migration_');
        final dbPath = p.join(tempDir.path, SqlitePosLocalStore.defaultDatabaseName);
        addTearDown(() {
          if (tempDir.existsSync()) {
            tempDir.deleteSync(recursive: true);
          }
        });

        final store = SqlitePosLocalStore(
          dbFactory: databaseFactoryFfi,
          databasePath: dbPath,
          legacyPrefs: legacyPrefs,
          enableLegacyMigration: true,
          clock: () => DateTime.utc(2026, 12, 29, 12, 0),
        );
        addTearDown(store.close);

        final catalog = await store.readCatalog(tenantId: tenantId, branchId: branchId);
        expect(catalog.length, 1);
        expect(catalog.first.productId, 'prod-legacy-1');
        expect(catalog.first.availableStock, '42.7500');

        final outbox = await store.readOutbox(tenantId: tenantId, branchId: branchId);
        expect(outbox.length, 1);
        expect(outbox.first.idempotencyKey, 'idem-legacy-1');

        final branches = await store.readBranches(tenantId: tenantId);
        expect(branches.length, 1);
        expect(await store.readSelectedBranchId(tenantId: tenantId), branchId);
        expect(await store.readWalkInCustomerId(tenantId: tenantId), 'cust-1');
        expect((await store.readShopProfile(tenantId: tenantId))?.name, 'Duwun Star Legacy');

        final printer = await store.readPrinterConfig();
        expect(printer.host, '192.168.1.50');
        expect(printer.autoOpenCashDrawer, isTrue);
        expect(printer.preferBitmapForMyanmar, isFalse);

        // Monotonic counter resumes at 8 after migrating 7.
        expect(
          await store.nextOfflineReceiptNumber(tenantId: tenantId, branchId: branchId),
          'OFF-POS-20261229-0008',
        );

        // Close and audit raw SQLite kv_meta directly: zero secret/token keys persisted.
        await store.close();
        final rawDb = await databaseFactoryFfi.openDatabase(dbPath);
        try {
          final metaRows = await rawDb.query('kv_meta');
          final serializedMeta = jsonEncode(metaRows);
          expect(serializedMeta, isNot(contains('access_token')));
          expect(serializedMeta, isNot(contains('refresh_token')));
          expect(serializedMeta, isNot(contains('deviceToken')));
          expect(serializedMeta, isNot(contains('staff_pin')));
          expect(serializedMeta, isNot(contains('Password123!')));
          expect(serializedMeta, isNot(contains('eyJhbGci')));
        } finally {
          await rawDb.close();
        }

        // Re-opening against the same file is idempotent and preserves SQLite state.
        await legacyPrefs.setString('velapos_selected_branch_$tenantId', 'stale-branch-overwrite');
        final reopened = SqlitePosLocalStore(
          dbFactory: databaseFactoryFfi,
          databasePath: dbPath,
          legacyPrefs: legacyPrefs,
          enableLegacyMigration: true,
        );
        addTearDown(reopened.close);
        expect(await reopened.readSelectedBranchId(tenantId: tenantId), branchId);

        // Also test unscoped legacy `vela_pos_*_v1` fallback keys on a fresh DB.
        SharedPreferences.setMockInitialValues(<String, Object>{
          'vela_pos_catalog_v1': jsonEncode(<Map<String, Object?>>[legacyCatalogItem.toJson()]),
          'vela_pos_outbox_v1': jsonEncode(<Map<String, Object?>>[legacySale.toJson()]),
          'vela_pos_printer_v1': jsonEncode(<String, Object?>{
            'connectionType': 'lanTcp',
            'host': '10.0.0.25',
            'port': 9100,
            'paperWidthMm': 58,
            'preferBitmapForMyanmar': true,
          }),
        });
        final unscopedPrefs = await SharedPreferences.getInstance();
        final unscopedStore = SqlitePosLocalStore(
          dbFactory: databaseFactoryFfi,
          databasePath: inMemoryDatabasePath,
          legacyPrefs: unscopedPrefs,
          legacyDefaultTenantId: tenantId,
          legacyDefaultBranchId: branchId,
        );
        addTearDown(unscopedStore.close);

        expect((await unscopedStore.readCatalog(tenantId: tenantId, branchId: branchId)).length, 1);
        expect((await unscopedStore.readOutbox(tenantId: tenantId, branchId: branchId)).length, 1);
        final unscopedPrinter = await unscopedStore.readPrinterConfig();
        expect(unscopedPrinter.host, '10.0.0.25');
        expect(unscopedPrinter.preferBitmapForMyanmar, isTrue);
      },
    );

    test('enforces tenant isolation and clearAllCache() tenant-switch hygiene', () async {
      final store = SqlitePosLocalStore(
        dbFactory: databaseFactoryFfi,
        databasePath: inMemoryDatabasePath,
        enableLegacyMigration: false,
      );
      addTearDown(store.close);

      const shopA = 'tenant-shop-a';
      const shopB = 'tenant-shop-b';
      const branchA = 'branch-a1';
      const branchB = 'branch-b1';

      await store.writeBranches(
        tenantId: shopA,
        branches: const <PosBranch>[PosBranch(id: branchA, code: 'A1', name: 'Shop A Main')],
      );
      await store.writeCatalog(
        tenantId: shopA,
        branchId: branchA,
        items: const <PosCatalogItem>[
          PosCatalogItem(
            productId: 'prod-a1',
            sku: 'A-SKU',
            name: 'Shop A Secret Item',
            baseUnitId: 'u1',
            baseUnitCode: 'PCS',
            sellingPrice: '5000',
            taxRate: '0',
            availableStock: '10',
            units: <PosUnitOption>[],
          ),
        ],
      );
      await store.writeCustomers(
        tenantId: shopA,
        customers: const <PosCustomer>[
          PosCustomer(id: 'cust-a1', code: 'CUST-A-1', name: 'Shop A Customer'),
        ],
      );
      await store.writeShopProfile(
        tenantId: shopA,
        profile: const PosShopProfile(name: 'Shop A'),
      );
      await store.writeSelectedBranchId(tenantId: shopA, branchId: branchA);
      await store.writeOutbox(
        tenantId: shopA,
        branchId: branchA,
        sales: <OfflineQueuedSale>[
          _sampleSale(
            idempotencyKey: 'idem-shop-a-1',
            receiptNo: 'OFF-POS-20261229-0001',
            soldAtIso: '2026-12-29T09:00:00Z',
            branchId: branchA,
          ),
        ],
      );
      await store.writePrinterConfig(const ThermalPrinterConfig(host: '192.168.1.77', port: 9100));

      // Shop B cannot read Shop A's catalog, customers, branches, or outbox.
      expect(await store.readCatalog(tenantId: shopB, branchId: branchA), isEmpty);
      expect(await store.readCustomers(tenantId: shopB), isEmpty);
      expect(await store.readBranches(tenantId: shopB), isEmpty);
      expect(await store.readOutbox(tenantId: shopB, branchId: branchA), isEmpty);

      // Default clearAllCache wipes all operational caches across tenants while
      // retaining device printer setup and tenant-scoped outbox records.
      await store.clearAllCache();
      expect(await store.readCatalog(tenantId: shopA, branchId: branchA), isEmpty);
      expect(await store.readBranches(tenantId: shopA), isEmpty);
      expect(await store.readCustomers(tenantId: shopA), isEmpty);
      expect(await store.readShopProfile(tenantId: shopA), isNull);
      expect(await store.readSelectedBranchId(tenantId: shopA), isNull);
      expect((await store.readPrinterConfig()).host, '192.168.1.77');
      expect((await store.readOutbox(tenantId: shopA, branchId: branchA)).length, 1);
      expect(await store.readOutbox(tenantId: shopB, branchId: branchB), isEmpty);

      // Full wipe clears outbox and printer config as well.
      await store.clearAllCache(includeOutbox: true, includePrinterConfig: true);
      expect(await store.readOutbox(tenantId: shopA, branchId: branchA), isEmpty);
      expect((await store.readPrinterConfig()).isConfigured, isFalse);
    });
  });

  group('PosAutoSyncService', () {
    test('ConnectivityPlusAdapter maps ConnectivityResult lists accurately', () {
      expect(ConnectivityPlusAdapter.isOnlineFromResults(const <ConnectivityResult>[]), isFalse);
      expect(
        ConnectivityPlusAdapter.isOnlineFromResults(const <ConnectivityResult>[
          ConnectivityResult.none,
        ]),
        isFalse,
      );
      expect(
        ConnectivityPlusAdapter.isOnlineFromResults(const <ConnectivityResult>[
          ConnectivityResult.wifi,
        ]),
        isTrue,
      );
      expect(
        ConnectivityPlusAdapter.isOnlineFromResults(const <ConnectivityResult>[
          ConnectivityResult.none,
          ConnectivityResult.mobile,
        ]),
        isTrue,
      );
    });

    test('triggers debounced single-flight sync on offline -> online and updates NetworkConnectivityTracker', () async {
      final adapter = _FakeConnectivityAdapter(initialOnline: false);
      addTearDown(adapter.close);
      final tracker = NetworkConnectivityTracker();

      final observedPendingFlags = <bool>[];
      var syncCalls = 0;

      final service = PosAutoSyncService(
        connectivityAdapter: adapter,
        connectivityTracker: tracker,
        hasPendingOutbox: () async => true,
        debounceDuration: const Duration(milliseconds: 30),
        periodicInterval: Duration.zero,
        onTriggerSync: ({required bool hasPendingOutbox}) async {
          syncCalls += 1;
          observedPendingFlags.add(hasPendingOutbox);
        },
      );
      addTearDown(service.dispose);

      service.start();
      expect(service.isRunning, isTrue);
      await Future<void>.delayed(const Duration(milliseconds: 10));
      expect(tracker.isOffline, isTrue);
      expect(syncCalls, 0);

      // Rapid connectivity flap inside the debounce window coalesces into 1 sync.
      adapter.emitOnline(true);
      await Future<void>.delayed(Duration.zero);
      expect(tracker.isOffline, isFalse);
      await Future<void>.delayed(const Duration(milliseconds: 10));
      adapter.emitOnline(false);
      await Future<void>.delayed(Duration.zero);
      expect(tracker.isOffline, isTrue);
      await Future<void>.delayed(const Duration(milliseconds: 10));
      adapter.emitOnline(true);
      await Future<void>.delayed(Duration.zero);
      expect(tracker.isOffline, isFalse);

      await Future<void>.delayed(const Duration(milliseconds: 60));
      expect(syncCalls, 1);
      expect(observedPendingFlags, <bool>[true]);
      expect(service.lastAutoSyncAt, isNotNull);
      expect(service.consecutiveFailures, 0);
    });

    test('coalesces overlapping triggers via single-flight guard and supports follow-up', () async {
      final adapter = _FakeConnectivityAdapter(initialOnline: true);
      addTearDown(adapter.close);

      var syncCalls = 0;
      var activeFlights = 0;
      var maxConcurrentFlights = 0;
      Completer<void>? gate = Completer<void>();

      final service = PosAutoSyncService(
        connectivityAdapter: adapter,
        hasPendingOutbox: () => true,
        syncOnStartIfPending: false,
        debounceDuration: const Duration(milliseconds: 10),
        periodicInterval: Duration.zero,
        onTriggerSync: ({required bool hasPendingOutbox}) async {
          syncCalls += 1;
          activeFlights += 1;
          if (activeFlights > maxConcurrentFlights) {
            maxConcurrentFlights = activeFlights;
          }
          final currentGate = gate;
          if (currentGate != null && !currentGate.isCompleted) {
            await currentGate.future;
          }
          activeFlights -= 1;
        },
      );
      addTearDown(service.dispose);

      service.start();

      // Fire 3 overlapping triggers while flight #1 is blocked on gate.
      final f1 = service.triggerNow();
      final f2 = service.triggerNow();
      final f3 = service.triggerNow();
      expect(service.isSyncing, isTrue);
      await Future<void>.delayed(Duration.zero);
      expect(syncCalls, 1);

      gate.complete();
      await Future.wait<void>(<Future<void>>[f1, f2, f3]);

      expect(syncCalls, 1);
      expect(maxConcurrentFlights, 1);
      expect(service.isSyncing, isFalse);

      // Now verify forceFollowUp queues at most 1 trailing pass when a new sale
      // is persisted mid-flight.
      gate = Completer<void>();
      final first = service.triggerNow();
      final trailing1 = service.triggerNow(forceFollowUp: true);
      final trailing2 = service.triggerNow(forceFollowUp: true);
      await Future<void>.delayed(Duration.zero);
      expect(syncCalls, 2);

      final pendingGate = gate;
      gate = null;
      pendingGate.complete();
      await Future.wait<void>(<Future<void>>[first, trailing1, trailing2]);
      await Future<void>.delayed(const Duration(milliseconds: 20));

      expect(syncCalls, 3);
      expect(maxConcurrentFlights, 1);
    });

    test(
      'applies exponential backoff on failure (15s -> 30s -> 60s max 5m) and resets on recovery',
      () async {
        final adapter = _FakeConnectivityAdapter(initialOnline: true);
        addTearDown(adapter.close);

        var shouldFail = true;
        var syncCalls = 0;

        final defaultScheduleProbe = PosAutoSyncService(
          connectivityAdapter: adapter,
          onTriggerSync: ({required bool hasPendingOutbox}) async {},
        );
        addTearDown(defaultScheduleProbe.dispose);
        expect(defaultScheduleProbe.computeBackoffDelay(1), const Duration(seconds: 15));
        expect(defaultScheduleProbe.computeBackoffDelay(2), const Duration(seconds: 30));
        expect(defaultScheduleProbe.computeBackoffDelay(3), const Duration(seconds: 60));
        expect(defaultScheduleProbe.computeBackoffDelay(4), const Duration(seconds: 120));
        expect(defaultScheduleProbe.computeBackoffDelay(5), const Duration(seconds: 240));
        expect(defaultScheduleProbe.computeBackoffDelay(6), const Duration(minutes: 5));
        expect(defaultScheduleProbe.computeBackoffDelay(12), const Duration(minutes: 5));

        final service = PosAutoSyncService(
          connectivityAdapter: adapter,
          syncOnStartIfPending: false,
          initialBackoff: const Duration(milliseconds: 30),
          maxBackoff: const Duration(milliseconds: 120),
          periodicInterval: const Duration(milliseconds: 15),
          onTriggerSync: ({required bool hasPendingOutbox}) async {
            syncCalls += 1;
            if (shouldFail) {
              throw StateError('Transient 503');
            }
          },
        );
        addTearDown(service.dispose);

        service.start();
        await Future<void>.delayed(const Duration(milliseconds: 5));

        await service.triggerNow();
        expect(syncCalls, 1);
        expect(service.consecutiveFailures, 1);
        expect(service.lastError, isA<StateError>());
        expect(service.nextRetryAt, isNotNull);

        // Periodic tick at 15ms must respect backoff cooldown (30ms).
        await Future<void>.delayed(const Duration(milliseconds: 18));
        expect(syncCalls, 1);

        // Flip backend healthy; scheduled backoff timer retries and resets failures to 0.
        shouldFail = false;
        await Future<void>.delayed(const Duration(milliseconds: 45));
        expect(syncCalls, greaterThanOrEqualTo(2));
        expect(service.consecutiveFailures, 0);
        expect(service.lastError, isNull);
        expect(service.nextRetryAt, isNull);
        expect(service.lastAutoSyncAt, isNotNull);
      },
    );

    test('dispose() cancels stream subscriptions and timers cleanly', () async {
      final adapter = _FakeConnectivityAdapter(initialOnline: false);
      addTearDown(adapter.close);

      var syncCalls = 0;
      final service = PosAutoSyncService(
        connectivityAdapter: adapter,
        debounceDuration: const Duration(milliseconds: 25),
        periodicInterval: const Duration(milliseconds: 25),
        initialBackoff: const Duration(milliseconds: 25),
        onTriggerSync: ({required bool hasPendingOutbox}) async {
          syncCalls += 1;
        },
      );

      service.start();
      expect(service.isRunning, isTrue);
      expect(adapter.controller.hasListener, isTrue);

      // Emit online to arm debounce timer, then immediately dispose before it fires.
      adapter.emitOnline(true);
      service.dispose();

      expect(service.isRunning, isFalse);
      expect(service.isDisposed, isTrue);
      expect(adapter.controller.hasListener, isFalse);

      // Subsequent events and manual triggers after dispose must be no-ops.
      adapter.emitOnline(false);
      adapter.emitOnline(true);
      await service.triggerNow();
      await Future<void>.delayed(const Duration(milliseconds: 60));

      expect(syncCalls, 0);
    });
  });
}
