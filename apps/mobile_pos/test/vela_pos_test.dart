import 'dart:convert';
import 'dart:typed_data';

import 'package:decimal/decimal.dart';
import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart';
import 'package:vela_pos/app.dart';
import 'package:vela_pos/core/config/pos_app_config.dart';
import 'package:vela_pos/core/config/pos_server_url_controller.dart';
import 'package:vela_pos/core/network/pos_api_client.dart';
import 'package:vela_pos/features/auth/domain/staff_auth_models.dart';
import 'package:vela_pos/features/auth/domain/staff_auth_repository.dart';
import 'package:vela_pos/features/auth/presentation/staff_auth_controller.dart';
import 'package:vela_pos/features/pin_switch/data/remote_pin_switch_repository.dart';
import 'package:vela_pos/features/pin_switch/data/secure_pin_terminal_storage.dart';
import 'package:vela_pos/features/pin_switch/domain/pin_switch_models.dart';
import 'package:vela_pos/features/pos/data/pos_local_store.dart';
import 'package:vela_pos/features/pos/data/remote_pos_repository.dart';
import 'package:vela_pos/features/pos/domain/pos_cart_calculator.dart';
import 'package:vela_pos/features/pos/domain/pos_models.dart';
import 'package:vela_pos/features/pos/presentation/pos_controller.dart';
import 'package:vela_pos/features/scanner/domain/scan_result_parser.dart';

const _sampleSession = StaffSession(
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
  branchId: 'branch-main',
  allowedBranchIds: <String>['branch-main', 'branch-north'],
  maxDiscountPercent: '10',
  permissions: <String>['sales.create', 'inventory.read'],
);

final _sampleBranches = <PosBranch>[
  const PosBranch(
    id: 'branch-main',
    code: 'MAIN',
    name: 'Main Electrical Shop',
    address: 'No. 42, Electrical Market Rd',
    isDefault: true,
  ),
  const PosBranch(id: 'branch-north', code: 'NORTH', name: 'North Dagon Counter'),
];

final _sampleCustomers = <PosCustomer>[
  const PosCustomer(id: 'cust-walkin-1', code: 'WALK-IN', name: 'Walk-In Customer', isWalkIn: true),
  const PosCustomer(
    id: 'cust-contractor-1',
    code: 'CUST-DW-001',
    name: 'U Aung Gyi Electrical',
    nameSecondary: 'ဦးအောင်ကြီး',
    phone: '092201935',
    creditLimit: '3000000',
    outstandingArBalance: '321500',
  ),
];

const _sampleShopProfile = PosShopProfile(
  name: 'Duwun Star',
  phone: '09250001000',
  address: 'No. 42, Yangon',
  kbzPayPhone: '09250001000',
  kbzPayName: 'Duwun Star Electrical',
  receiptFooterNote: 'Thank you for shopping!',
);

final _sampleCatalog = <PosCatalogItem>[
  const PosCatalogItem(
    productId: 'prod-cable',
    sku: 'CBL-100',
    barcode: '8850001001',
    name: 'Copper Cable 2.5mm',
    nameSecondary: 'ကြေးဝါယာကြိုး ၂.၅မမ',
    categoryName: 'Cables',
    baseUnitId: 'unit-m',
    baseUnitCode: 'M',
    sellingPrice: '2500',
    taxRate: '5',
    availableStock: '100',
    units: <PosUnitOption>[
      PosUnitOption(
        unitId: 'unit-m',
        unitCode: 'M',
        unitName: 'Meter',
        factorToBase: '1',
        defaultUnitPrice: '2500',
        allowsDecimal: true,
      ),
      PosUnitOption(
        unitId: 'unit-roll',
        unitCode: 'ROLL',
        unitName: 'Roll (100m)',
        factorToBase: '100',
        defaultUnitPrice: '240000',
        allowsDecimal: false,
      ),
    ],
  ),
  const PosCatalogItem(
    productId: 'prod-bulb',
    sku: 'LED-12W',
    barcode: '8850002002',
    name: 'LED Bulb 12W',
    nameSecondary: 'မီးသီး ၁၂ဝပ်',
    categoryName: 'Lighting',
    baseUnitId: 'unit-pcs',
    baseUnitCode: 'PCS',
    sellingPrice: '4500',
    taxRate: '0',
    availableStock: '50',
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
];

class _FakeStaffAuthRepository implements StaffAuthRepository {
  _FakeStaffAuthRepository({this.initialSession});

  StaffSession? initialSession;
  String? lastDomainCode;
  String? lastEmail;
  String? lastMfaCode;

  @override
  Future<StaffSession?> restoreSession() async => initialSession;

  @override
  Future<StaffSession> staffLogin({
    required String domainCode,
    required String email,
    required String password,
    String? mfaCode,
  }) async {
    lastDomainCode = domainCode;
    lastEmail = email;
    lastMfaCode = mfaCode;
    initialSession = _sampleSession;
    return _sampleSession;
  }

  @override
  Future<void> logout() async {
    initialSession = null;
  }
}

class _FakePosRemoteRepository implements PosRemoteRepository {
  bool shouldFailCheckout = false;
  final List<String> submittedIdempotencyKeys = <String>[];
  final List<String> syncedBranches = <String>[];
  OfflineQueuedSale? lastSubmittedSale;

  @override
  Future<PosSyncSnapshot> syncBranchData({
    required String branchId,
    List<String> allowedBranchIds = const <String>[],
    String? productsUpdatedSince,
    String? inventoryUpdatedSince,
    String? customersUpdatedSince,
  }) async {
    final effectiveBranch = branchId.isNotEmpty ? branchId : 'branch-main';
    syncedBranches.add(effectiveBranch);
    return PosSyncSnapshot(
      resolvedBranchId: effectiveBranch,
      branches: _sampleBranches,
      catalog: _sampleCatalog,
      customers: _sampleCustomers,
      walkInCustomerId: 'cust-walkin-1',
      shopProfile: _sampleShopProfile,
      ownerSnapshot: const PosOwnerSnapshot(
        netSales: '425000',
        grossSales: '435000',
        cashSales: '250000',
        kpaySales: '125000',
        mmqrSales: '50000',
        creditSales: '0',
        invoiceCount: 14,
        lowStockCount: 3,
        outOfStockCount: 1,
        openSessionsCount: 1,
        totalOpenAr: '321500',
      ),
    );
  }

  @override
  Future<PosCheckoutResponse> submitCheckout(OfflineQueuedSale sale) async {
    submittedIdempotencyKeys.add(sale.idempotencyKey);
    lastSubmittedSale = sale;
    if (shouldFailCheckout) {
      throw Exception('Network unreachable');
    }
    return const PosCheckoutResponse(invoiceNumber: 'INV-2026-0001', saleNumber: 'SALE-2026-0001');
  }

  @override
  Future<OfflineSyncBatchResponse> submitOfflineSyncBatch(List<OfflineQueuedSale> sales) async {
    final results = <OfflineSyncSaleResult>[];
    var synced = 0;
    for (final sale in sales) {
      final res = await submitCheckout(sale);
      synced += 1;
      results.add(
        OfflineSyncSaleResult(
          idempotencyKey: sale.idempotencyKey,
          offlineReceiptNumber: sale.offlineReceiptNumber,
          status: OfflineSyncSaleOutcomeStatus.synced,
          invoiceNumber: res.invoiceNumber,
          saleNumber: res.saleNumber,
          reconciliationStatus: 'NONE',
        ),
      );
    }
    return OfflineSyncBatchResponse(
      syncedCount: synced,
      oversoldCount: 0,
      alreadySyncedCount: 0,
      rejectedCount: 0,
      results: results,
    );
  }
}

class _FakeThermalPrinterTransport implements ThermalPrinterTransport {
  final List<Uint8List> printedPayloads = <Uint8List>[];

  @override
  Future<ThermalPrintResult> sendBytes({
    required ThermalPrinterConfig config,
    required Uint8List bytes,
  }) async {
    printedPayloads.add(bytes);
    return ThermalPrintResult(ok: true, message: 'Mock printed ${bytes.length} bytes');
  }
}

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues(<String, Object>{});
  });

  group('PosCartCalculator (exact Decimal math)', () {
    test('calculates multi-UOM base quantities, discounts, tax, and change due accurately', () {
      final cable = _sampleCatalog.first;
      final rollUnit = cable.units[1];
      final totals = PosCartCalculator.calculate(
        lines: <PosCartLine>[
          PosCartLine(
            product: cable,
            unit: rollUnit,
            quantity: '2',
            unitPrice: rollUnit.defaultUnitPrice,
          ),
        ],
        discountType: PosDiscountType.percentage,
        discountValueRaw: '5',
        callerMaxDiscountPercentRaw: '10',
        currencyScale: 0,
      );

      expect(totals.subtotal, Decimal.fromInt(480000));
      expect(totals.discountAmount, Decimal.fromInt(24000));
      expect(totals.taxAmount, Decimal.fromInt(22800));
      expect(totals.grandTotal, Decimal.fromInt(478800));
      expect(totals.baseQuantities.first, Decimal.fromInt(200));
      expect(totals.exceedsRoleDiscountCap, isFalse);

      final change = PosCartCalculator.calculateChangeDue(
        grandTotal: totals.grandTotal,
        amountTenderedRaw: '500000',
      );
      expect(change, Decimal.fromInt(21200));
    });

    test('enforces allowsDecimal and role discount ceiling', () {
      expect(
        PosCartCalculator.isQuantityValidForUnit(quantityRaw: '1.5', allowsDecimal: false),
        isFalse,
      );
      expect(
        PosCartCalculator.isQuantityValidForUnit(quantityRaw: '2.5', allowsDecimal: true),
        isTrue,
      );

      final bulb = _sampleCatalog[1];
      final totals = PosCartCalculator.calculate(
        lines: <PosCartLine>[
          PosCartLine(product: bulb, unit: bulb.defaultUnit, quantity: '2', unitPrice: '4500'),
        ],
        discountType: PosDiscountType.percentage,
        discountValueRaw: '15',
        callerMaxDiscountPercentRaw: '10',
        currencyScale: 0,
      );
      expect(totals.exceedsRoleDiscountCap, isTrue);
    });

    test('computes FIXED and PERCENTAGE item-level discounts cascading into bill discount and caps role ceiling', () {
      final cable = _sampleCatalog.first; // taxRate 5%
      final bulb = _sampleCatalog[1]; // taxRate 0%
      // Line 1: 3 x 10,000 = 30,000; FIXED 2,000 -> net 28,000
      // Line 2: 2 x 10,000 = 20,000; PERCENTAGE 10% (2,000) -> net 18,000
      // Subtotal = 50,000; lineDiscountTotal = 4,000; netAfterLine = 46,000
      // Cascading 10% bill discount = 4,600 -> total discount = 8,600; postDiscount = 41,400
      // Line 1 taxable share = 28,000 * 41,400 / 46,000 = 25,200; 5% tax = 1,260; grandTotal = 42,660
      final totals = PosCartCalculator.calculate(
        lines: <PosCartLine>[
          PosCartLine(
            product: cable,
            unit: cable.units.first,
            quantity: '3',
            unitPrice: '10000',
            discountType: PosDiscountType.fixed,
            discountValue: '2000',
          ),
          PosCartLine(
            product: bulb,
            unit: bulb.defaultUnit,
            quantity: '2',
            unitPrice: '10000',
            discountType: PosDiscountType.percentage,
            discountValue: '10',
          ),
        ],
        discountType: PosDiscountType.percentage,
        discountValueRaw: '10',
        callerMaxDiscountPercentRaw: '15',
        currencyScale: 0,
      );

      expect(totals.subtotal, Decimal.fromInt(50000));
      expect(totals.lineDiscountTotal, Decimal.fromInt(4000));
      expect(totals.invoiceDiscountAmount, Decimal.fromInt(4600));
      expect(totals.discountAmount, Decimal.fromInt(8600));
      expect(totals.lineTotals[0], Decimal.fromInt(28000));
      expect(totals.lineTotals[1], Decimal.fromInt(18000));
      expect(totals.lineDiscountAmounts[0], Decimal.fromInt(2000));
      expect(totals.lineDiscountAmounts[1], Decimal.fromInt(2000));
      expect(totals.taxAmount, Decimal.fromInt(1260));
      expect(totals.grandTotal, Decimal.fromInt(42660));
      expect(totals.exceedsRoleDiscountCap, isTrue);

      // OfflineQueuedSaleLine JSON round-trip preserves item discount fields
      const queuedLine = OfflineQueuedSaleLine(
        productId: 'prod-1',
        productName: 'Cable',
        unitId: 'u-1',
        unitCode: 'PCS',
        quantity: '3',
        baseQuantity: '3',
        unitPrice: '10000',
        lineTotal: '28000',
        discountType: PosDiscountType.fixed,
        discountValue: '2000',
        itemDiscountAmount: '2000',
      );
      final parsed = OfflineQueuedSaleLine.fromJson(queuedLine.toJson());
      expect(parsed.discountType, PosDiscountType.fixed);
      expect(parsed.discountValue, '2000');
      expect(parsed.itemDiscountAmount, '2000');
    });
  });

  group('PosWorkspaceController (offline fallback + customer + shop branding + replay)', () {
    test('attaches selected member customer, prints branded shop receipt, deducts stock, and replays idempotently', () async {
      final authRepo = _FakeStaffAuthRepository(initialSession: _sampleSession);
      final remoteRepo = _FakePosRemoteRepository()..shouldFailCheckout = true;
      final localStore = InMemoryPosLocalStore();
      await localStore.writePrinterConfig(
        const ThermalPrinterConfig(host: '192.168.1.100', port: 9100),
      );
      final printer = _FakeThermalPrinterTransport();

      final container = ProviderContainer(
        overrides: [
          staffAuthRepositoryProvider.overrideWithValue(authRepo),
          posRemoteRepositoryProvider.overrideWithValue(remoteRepo),
          posLocalStoreProvider.overrideWithValue(localStore),
          posPrinterTransportProvider.overrideWithValue(printer),
        ],
      );
      addTearDown(container.dispose);

      await container.read(staffAuthControllerProvider.future);
      final notifier = container.read(posWorkspaceControllerProvider.notifier);
      await notifier.syncCatalog();
      await notifier.savePrinterConfig(
        const ThermalPrinterConfig(host: '192.168.1.100', port: 9100),
      );

      // Select contractor customer & add 2 bulbs
      notifier.selectCustomer(_sampleCustomers[1]);
      notifier.addItem(_sampleCatalog[1]);
      notifier.addItem(_sampleCatalog[1]);
      final queued = await notifier.completeSale(amountTenderedRaw: '10000');

      expect(queued, isNotNull);
      expect(queued!.status, OfflineSaleStatus.pending);
      expect(queued.customerId, 'cust-contractor-1');
      expect(queued.customerName, 'U Aung Gyi Electrical');
      expect(queued.offlineReceiptNumber, startsWith('OFF-POS-'));
      expect(queued.changeDue, '1000');
      expect(printer.printedPayloads.length, 1);

      // Verify printed ESC/POS bytes contain shop phone & KBZPay footer from shop-profile
      final receiptText = utf8.decode(printer.printedPayloads.first, allowMalformed: true);
      expect(receiptText, contains('U Aung Gyi Electrical'));
      expect(receiptText, contains('09250001000'));
      expect(receiptText, contains('KBZPay: 09250001000'));

      final stateAfterOffline = container.read(posWorkspaceControllerProvider);
      expect(stateAfterOffline.pendingOutboxCount, 1);
      final updatedBulb = stateAfterOffline.catalog.firstWhere((p) => p.productId == 'prod-bulb');
      expect(updatedBulb.availableStock, '48');

      // Recover network and replay outbox with identical Idempotency-Key
      remoteRepo.shouldFailCheckout = false;
      final syncedCount = await notifier.syncOutbox();
      expect(syncedCount, 1);

      final stateAfterSync = container.read(posWorkspaceControllerProvider);
      expect(stateAfterSync.pendingOutboxCount, 0);
      expect(stateAfterSync.outbox.first.status, OfflineSaleStatus.synced);
      expect(stateAfterSync.outbox.first.syncedInvoiceNumber, 'INV-2026-0001');
      expect(remoteRepo.submittedIdempotencyKeys.length, 2);
      expect(remoteRepo.submittedIdempotencyKeys[0], remoteRepo.submittedIdempotencyKeys[1]);
    });
  });

  group('Vela POS Widget Flows', () {
    testWidgets('Staff login normalizes Myanmar MFA digits and opens POS Register', (tester) async {
      final authRepo = _FakeStaffAuthRepository();
      final remoteRepo = _FakePosRemoteRepository();
      final localStore = InMemoryPosLocalStore();

      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            staffAuthRepositoryProvider.overrideWithValue(authRepo),
            posRemoteRepositoryProvider.overrideWithValue(remoteRepo),
            posLocalStoreProvider.overrideWithValue(localStore),
            pinTerminalStorageProvider.overrideWithValue(InMemoryPinTerminalStorage()),
          ],
          child: const VelaPosApp(),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('Vela POS'), findsOneWidget);

      await tester.enterText(find.byKey(const ValueKey<String>('pos-domain-field')), 'duwunstar');
      await tester.enterText(
        find.byKey(const ValueKey<String>('pos-email-field')),
        'cashier@duwunstar.com',
      );
      await tester.enterText(
        find.byKey(const ValueKey<String>('pos-password-field')),
        'Secret123!',
      );
      await tester.tap(find.text('Have a 6-digit MFA code?'));
      await tester.pumpAndSettle();
      await tester.enterText(find.byKey(const ValueKey<String>('pos-mfa-field')), '၁၂၃၄၅၆');

      await tester.ensureVisible(find.byKey(const ValueKey<String>('pos-login-button')));
      await tester.tap(find.byKey(const ValueKey<String>('pos-login-button')));
      await tester.pumpAndSettle();

      expect(authRepo.lastDomainCode, 'DUWUNSTAR');
      expect(authRepo.lastMfaCode, '123456');
      expect(find.text('Duwun Star Main'), findsOneWidget);
      expect(find.text('Copper Cable 2.5mm'), findsOneWidget);
    });

    testWidgets(
      'Branch picker, Customer picker, Category filter, Offline checkout, Stock Myanmar search & Owner Snapshot work end-to-end',
      (tester) async {
        tester.view.physicalSize = const Size(1280, 900);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.resetPhysicalSize);
        addTearDown(tester.view.resetDevicePixelRatio);

        final authRepo = _FakeStaffAuthRepository(initialSession: _sampleSession);
        final remoteRepo = _FakePosRemoteRepository();
        final localStore = InMemoryPosLocalStore();
        final printer = _FakeThermalPrinterTransport();

        await tester.pumpWidget(
          ProviderScope(
            overrides: [
              staffAuthRepositoryProvider.overrideWithValue(authRepo),
              posRemoteRepositoryProvider.overrideWithValue(remoteRepo),
              posLocalStoreProvider.overrideWithValue(localStore),
              posPrinterTransportProvider.overrideWithValue(printer),
            ],
            child: const VelaPosApp(),
          ),
        );
        await tester.pumpAndSettle();

        // Switch branch via AppBar branch picker
        await tester.tap(find.byKey(const ValueKey<String>('pos-branch-switcher')));
        await tester.pumpAndSettle();
        await tester.tap(find.byKey(const ValueKey<String>('pos-branch-branch-north')));
        await tester.pumpAndSettle();
        expect(remoteRepo.syncedBranches, contains('branch-north'));

        // Pick a member customer via Customer Picker
        await tester.tap(find.byKey(const ValueKey<String>('pos-customer-picker-pill')));
        await tester.pumpAndSettle();
        await tester.enterText(
          find.byKey(const ValueKey<String>('pos-customer-search')),
          'CUST-DW-001',
        );
        await tester.pumpAndSettle();
        await tester.tap(
          find.byKey(const ValueKey<String>('pos-customer-option-cust-contractor-1')),
        );
        await tester.pumpAndSettle();
        expect(find.text('U Aung Gyi Electrical'), findsWidgets);

        // Filter category to Lighting and add LED Bulb, then queue offline
        await tester.tap(find.widgetWithText(ChoiceChip, 'Lighting'));
        await tester.pumpAndSettle();
        expect(find.text('LED Bulb 12W'), findsOneWidget);
        expect(find.text('Copper Cable 2.5mm'), findsNothing);

        await tester.tap(find.byKey(const ValueKey<String>('pos-add-prod-bulb')));
        await tester.pumpAndSettle();
        await tester.scrollUntilVisible(
          find.byKey(const ValueKey<String>('pos-force-offline-switch')),
          120,
          scrollable: find
              .descendant(
                of: find.byKey(const ValueKey<String>('pos-cart-scroll-view')),
                matching: find.byType(Scrollable),
              )
              .first,
        );
        await tester.pumpAndSettle();
        await tester.tap(find.byKey(const ValueKey<String>('pos-force-offline-switch')));
        await tester.pumpAndSettle();
        await tester.tap(find.byKey(const ValueKey<String>('pos-complete-sale-button')));
        await tester.pumpAndSettle();

        // Confirm sale overview dialog & verify no permanent top status banner appears
        expect(find.byKey(const ValueKey<String>('pos-sale-confirm-dialog')), findsOneWidget);
        expect(find.byKey(const ValueKey<String>('sale-confirm-print-switch')), findsOneWidget);
        await tester.tap(find.byKey(const ValueKey<String>('sale-confirm-submit-button')));
        await tester.pumpAndSettle();
        expect(find.byKey(const ValueKey<String>('pos-shell-status-alert')), findsNothing);

        // Verify Services -> Offline Outbox screen shows queued receipt for selected customer
        await tester.tap(find.text('Services'));
        await tester.pumpAndSettle();
        await tester.tap(find.byKey(const ValueKey<String>('service-tile-outbox')));
        await tester.pumpAndSettle();
        expect(find.byKey(const ValueKey<String>('pos-outbox-screen')), findsOneWidget);
        expect(find.text('OFF-POS-20261228-0001'), findsOneWidget);
        await tester.tap(find.byType(BackButton));
        await tester.pumpAndSettle();

        // Verify Stock tab summary strip & Myanmar search
        await tester.tap(find.text('Stock'));
        await tester.pumpAndSettle();
        expect(find.byKey(const ValueKey<String>('pos-stock-summary-strip')), findsOneWidget);
        await tester.enterText(find.byKey(const ValueKey<String>('pos-stock-search')), 'မီးသီး');
        await tester.pumpAndSettle();
        expect(find.text('LED Bulb 12W'), findsOneWidget);
        expect(find.text('Copper Cable 2.5mm'), findsNothing);

        // Verify modular Settings hub -> dedicated Printer Settings screen + Test Print
        await tester.tap(find.text('Settings'));
        await tester.pumpAndSettle();
        await tester.tap(find.byKey(const ValueKey<String>('settings-tile-printer')));
        await tester.pumpAndSettle();
        expect(find.byKey(const ValueKey<String>('pos-printer-settings-screen')), findsOneWidget);
        await tester.enterText(
          find.byKey(const ValueKey<String>('pos-printer-host')),
          '192.168.1.55',
        );
        await tester.ensureVisible(find.byKey(const ValueKey<String>('pos-test-print-button')));
        await tester.tap(find.byKey(const ValueKey<String>('pos-test-print-button')));
        await tester.pumpAndSettle();
        expect(printer.printedPayloads.length, 1);
      },
    );

    testWidgets('Debug Dev Server URL sheet validates and updates active API base URL', (
      tester,
    ) async {
      final authRepo = _FakeStaffAuthRepository();

      await tester.pumpWidget(
        ProviderScope(
          overrides: [staffAuthRepositoryProvider.overrideWithValue(authRepo)],
          child: const VelaPosApp(),
        ),
      );
      await tester.pumpAndSettle();

      await tester.ensureVisible(find.byKey(const ValueKey<String>('pos-dev-server-chip')));
      await tester.tap(find.byKey(const ValueKey<String>('pos-dev-server-chip')));
      await tester.pumpAndSettle();

      await tester.enterText(
        find.byKey(const ValueKey<String>('pos-dev-server-url-input')),
        'http://192.168.206.191:4000/',
      );
      await tester.tap(find.byKey(const ValueKey<String>('pos-dev-server-save-button')));
      await tester.pumpAndSettle();

      expect(find.text('192.168.206.191:4000'), findsOneWidget);
      expect(normalizePosDevServerUrl('ftp://bad'), isNull);
    });
  });

  group('RemotePosRepository (NestJS API wire contract)', () {
    test(
      'syncBranchData paginates NestJS DTOs cleanly and submitCheckout formats money/qty strictly',
      () async {
        final recordedRequests = <RequestOptions>[];
        final dio = Dio(BaseOptions(baseUrl: 'http://127.0.0.1:4000'));
        dio.interceptors.add(
          InterceptorsWrapper(
            onRequest: (options, handler) {
              recordedRequests.add(options);
              if (options.path == '/api/v1/branches') {
                expect(options.queryParameters['isActive'], isTrue);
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
                        <String, dynamic>{
                          'id': 'branch-blocked',
                          'code': 'BLK',
                          'name': 'Other Branch',
                          'isDefault': false,
                        },
                      ],
                      'meta': <String, dynamic>{'hasNextPage': false},
                    },
                  ),
                );
                return;
              }
              if (options.path == '/api/v1/products') {
                expect(options.queryParameters['includeArchived'], isFalse);
                expect(options.queryParameters.containsKey('isActive'), isFalse);
                final page = options.queryParameters['page'] as int;
                handler.resolve(
                  Response<Map<String, dynamic>>(
                    requestOptions: options,
                    statusCode: 200,
                    data: page == 1
                        ? <String, dynamic>{
                            'data': <Map<String, dynamic>>[
                              <String, dynamic>{
                                'id': 'prod-wire',
                                'sku': 'WIRE-2.5',
                                'name': 'THW Wire 2.5mm',
                                'nameSecondary': '၂.၅ မီလီ ဝိုင်ယာကြိုး',
                                'categoryName': 'Cables',
                                'baseUnitId': 'unit-mtr',
                                'baseUnitCode': 'MTR',
                                'baseUnitName': 'Meter',
                                'baseUnitAllowsDecimal': true,
                                'defaultSellingPrice': '650.00',
                                'taxRate': '0.00',
                                'reorderLevel': '50.0000',
                                'unitConversions': <Map<String, dynamic>>[
                                  <String, dynamic>{
                                    'id': 'conv-roll',
                                    'unitId': 'unit-roll',
                                    'unitCode': 'ROLL',
                                    'unitName': 'Roll (90m)',
                                    'allowsDecimal': false,
                                    'factorToBase': '90.000000',
                                    'defaultUnitPrice': null,
                                    'isDefaultSaleUnit': true,
                                  },
                                ],
                              },
                            ],
                            'meta': <String, dynamic>{'hasNextPage': true},
                          }
                        : <String, dynamic>{
                            'data': <Map<String, dynamic>>[
                              <String, dynamic>{
                                'id': 'prod-bulb',
                                'sku': 'LED-12W',
                                'name': 'LED Bulb 12W',
                                'categoryName': 'Lighting',
                                'baseUnitId': 'unit-pcs',
                                'baseUnitCode': 'PCS',
                                'baseUnitName': 'Piece',
                                'baseUnitAllowsDecimal': false,
                                'defaultSellingPrice': '4500.00',
                                'taxRate': '5.00',
                                'reorderLevel': '10.0000',
                                'unitConversions': const <Map<String, dynamic>>[],
                              },
                            ],
                            'meta': <String, dynamic>{'hasNextPage': false},
                          },
                  ),
                );
                return;
              }
              if (options.path == '/api/v1/inventory') {
                expect(options.queryParameters['branchId'], 'branch-main');
                handler.resolve(
                  Response<Map<String, dynamic>>(
                    requestOptions: options,
                    statusCode: 200,
                    data: <String, dynamic>{
                      'data': <Map<String, dynamic>>[
                        <String, dynamic>{
                          'productId': 'prod-wire',
                          'quantityOnHand': '180.5000',
                          'reservedQuantity': '10.2500',
                        },
                        <String, dynamic>{
                          'productId': 'prod-bulb',
                          'quantityOnHand': '5.0000',
                          'reservedQuantity': '9.0000',
                        },
                      ],
                      'meta': <String, dynamic>{'hasNextPage': false},
                    },
                  ),
                );
                return;
              }
              if (options.path == '/api/v1/customers') {
                expect(options.queryParameters['includeArchived'], isFalse);
                handler.resolve(
                  Response<Map<String, dynamic>>(
                    requestOptions: options,
                    statusCode: 200,
                    data: <String, dynamic>{
                      'data': <Map<String, dynamic>>[
                        <String, dynamic>{
                          'id': 'cust-walkin',
                          'code': 'WALK-IN',
                          'name': 'Walk-In Customer',
                          'isWalkIn': true,
                          'outstandingArBalance': '0.00',
                          'availableCreditBalance': '0.00',
                        },
                        <String, dynamic>{
                          'id': 'cust-1',
                          'code': 'CUST-DW-001',
                          'name': 'U Aung Gyi',
                          'phone': '092201935',
                          'isWalkIn': false,
                          'creditLimit': '3000000.00',
                          'outstandingArBalance': '321500.00',
                          'availableCreditBalance': '0.00',
                        },
                      ],
                      'meta': <String, dynamic>{'hasNextPage': false},
                    },
                  ),
                );
                return;
              }
              if (options.path == '/api/v1/settings/shop-profile') {
                handler.resolve(
                  Response<Map<String, dynamic>>(
                    requestOptions: options,
                    statusCode: 200,
                    data: <String, dynamic>{
                      'name': 'Duwun Star Electrical',
                      'phone': '09-777-888-999',
                      'address': 'Yangon',
                      'kbzPayPhone': '09-111-222-333',
                      'receiptFooterNote': 'Thank you!',
                      'quantityScale': 2,
                    },
                  ),
                );
                return;
              }
              if (options.path == '/api/v1/reports/owner-dashboard') {
                handler.resolve(
                  Response<Map<String, dynamic>>(
                    requestOptions: options,
                    statusCode: 200,
                    data: <String, dynamic>{
                      'sales': <String, dynamic>{
                        'invoiceCount': 14,
                        'grossSales': '500000.00',
                        'netSales': '485000.00',
                        'cashSales': '250000.00',
                        'kpaySales': '150000.00',
                        'mmqrSales': '60000.00',
                        'creditSales': '25000.00',
                      },
                      'inventory': <String, dynamic>{'lowStockCount': 3, 'outOfStockCount': 1},
                      'cashControl': <String, dynamic>{'openSessionsCount': 2},
                      'credit': <String, dynamic>{'totalOpenAr': '321500.00'},
                    },
                  ),
                );
                return;
              }
              if (options.path == '/api/v1/sales/checkout') {
                expect(options.headers['Idempotency-Key'], 'idem-contract-1');
                final body = options.data as Map<String, Object?>;
                final items = body['items'] as List<dynamic>;
                final item0 = items.first as Map<String, Object?>;
                expect(item0['quantity'], '1.25');
                expect(item0['actualUnitPrice'], '650.00');
                final payments = body['payments'] as List<dynamic>;
                expect((payments.first as Map<String, Object?>)['amount'], '812.50');
                handler.resolve(
                  Response<Map<String, dynamic>>(
                    requestOptions: options,
                    statusCode: 201,
                    data: <String, dynamic>{
                      'sale': <String, dynamic>{'saleNumber': 'POS-2026-00099'},
                      'invoice': <String, dynamic>{'invoiceNumber': 'INV-2026-00099'},
                      'payments': const <dynamic>[],
                    },
                  ),
                );
                return;
              }
              handler.reject(
                DioException(requestOptions: options, message: 'Unexpected route: ${options.path}'),
              );
            },
          ),
        );

        final apiClient = PosApiClient(
          config: const PosAppConfig(apiBaseUrl: 'http://127.0.0.1:4000'),
          tokenStorage: InMemoryTokenStorage(),
          dio: dio,
        );
        final repo = RemotePosRepository(apiClient: apiClient);

        final snapshot = await repo.syncBranchData(
          branchId: 'branch-main',
          allowedBranchIds: const <String>['branch-main'],
        );

        expect(snapshot.branches.map((b) => b.id), const <String>['branch-main']);
        expect(snapshot.catalog.length, 2);
        final wire = snapshot.catalog.first;
        expect(wire.availableStock, '170.25');
        expect(wire.defaultUnit.unitCode, 'ROLL');
        expect(wire.defaultUnit.defaultUnitPrice, '58500');
        final bulb = snapshot.catalog.last;
        expect(bulb.availableStock, '0');
        expect(snapshot.walkInCustomerId, 'cust-walkin');
        expect(snapshot.customers.length, 2);
        expect(snapshot.shopProfile?.kbzPayPhone, '09-111-222-333');
        expect(snapshot.ownerSnapshot?.netSales, '485000.00');
        expect(snapshot.ownerSnapshot?.invoiceCount, 14);
        expect(snapshot.ownerSnapshot?.lowStockCount, 3);

        final checkoutRes = await repo.submitCheckout(
          const OfflineQueuedSale(
            idempotencyKey: 'idem-contract-1',
            offlineReceiptNumber: 'OFF-POS-20261229-0001',
            branchId: 'branch-main',
            customerId: 'cust-1',
            customerName: 'U Aung Gyi',
            cashierName: 'Daw Thandar',
            soldAtIso: '2026-12-29T10:00:00Z',
            lines: <OfflineQueuedSaleLine>[
              OfflineQueuedSaleLine(
                productId: 'prod-wire',
                productName: 'THW Wire 2.5mm',
                unitId: 'unit-mtr',
                unitCode: 'MTR',
                quantity: '1.25000',
                baseQuantity: '1.25000',
                unitPrice: '650',
                lineTotal: '812.50',
              ),
            ],
            subtotal: '812.50',
            discountType: PosDiscountType.none,
            discountValue: '',
            discountAmount: '0',
            taxAmount: '0',
            grandTotal: '812.5',
            amountTendered: '1000',
            changeDue: '187.50',
            paymentMethod: PosPaymentMethod.cash,
            status: OfflineSaleStatus.pending,
          ),
        );
        expect(checkoutRes.invoiceNumber, 'INV-2026-00099');
        expect(checkoutRes.saleNumber, 'POS-2026-00099');
        expect(recordedRequests.where((r) => r.path == '/api/v1/products').length, 2);
      },
    );

    test('Wave 2 integration: split tenders, Vela Member QR scan, product barcode scan & shift/credit exceptions', () async {
      final authRepo = _FakeStaffAuthRepository(initialSession: _sampleSession);
      final remoteRepo = _FakePosRemoteRepository();
      final localStore = InMemoryPosLocalStore();
      final printer = _FakeThermalPrinterTransport();

      final container = ProviderContainer(
        overrides: [
          staffAuthRepositoryProvider.overrideWithValue(authRepo),
          posRemoteRepositoryProvider.overrideWithValue(remoteRepo),
          posLocalStoreProvider.overrideWithValue(localStore),
          posPrinterTransportProvider.overrideWithValue(printer),
        ],
      );
      addTearDown(container.dispose);

      await container.read(staffAuthControllerProvider.future);
      final controller = container.read(posWorkspaceControllerProvider.notifier);
      await controller.syncCatalog();

      // 1. Vela Member Pass QR scan selects U Aung Gyi Electrical
      final memberScan = await controller.handleScannedIntent(
        ScanResultParser.parse('vela://member/CUST-DW-001')!,
      );
      expect(memberScan.ok, isTrue);
      expect(container.read(posWorkspaceControllerProvider).effectiveCustomer?.code, 'CUST-DW-001');

      // 2. Product barcode scan adds LED Bulb 12W to cart
      final productScan = await controller.handleScannedIntent(
        ScanResultParser.parse('8850002002')!,
      );
      expect(productScan.ok, isTrue);
      expect(container.read(posWorkspaceControllerProvider).cart.length, 1);

      // 3. Split tender payment (Cash 2000 + KBZPay 2500 = 4500 MMK)
      controller.addSplitTender(
        const PosPaymentTender(paymentMethod: PosPaymentMethod.cash, amount: '2000'),
      );
      controller.addSplitTender(
        const PosPaymentTender(paymentMethod: PosPaymentMethod.kpay, amount: '2500'),
      );

      final sale = await controller.completeSale(amountTenderedRaw: '4500');
      expect(sale, isNotNull);
      expect(sale!.status, OfflineSaleStatus.synced);
      expect(remoteRepo.lastSubmittedSale?.splitPayments.length, 2);
      expect(remoteRepo.lastSubmittedSale?.customerId, 'cust-contractor-1');

      // 4. Non-offline API business errors (CASHIER_SESSION_REQUIRED) surface instead of queuing offline
      final failingRepo = _ErrorPosRemoteRepository(
        const PosApiException(
          message: 'Open a cashier session first.',
          statusCode: 409,
          code: 'CASHIER_SESSION_REQUIRED',
        ),
      );
      final errContainer = ProviderContainer(
        overrides: [
          staffAuthRepositoryProvider.overrideWithValue(authRepo),
          posRemoteRepositoryProvider.overrideWithValue(failingRepo),
          posLocalStoreProvider.overrideWithValue(InMemoryPosLocalStore()),
          posPrinterTransportProvider.overrideWithValue(printer),
        ],
      );
      addTearDown(errContainer.dispose);
      await errContainer.read(staffAuthControllerProvider.future);
      final errCtrl = errContainer.read(posWorkspaceControllerProvider.notifier);
      await errCtrl.syncCatalog();
      errCtrl.addItem(_sampleCatalog[1]);
      await expectLater(
        () => errCtrl.completeSale(amountTenderedRaw: '4500'),
        throwsA(isA<CashierShiftRequiredException>()),
      );
      expect(errContainer.read(posWorkspaceControllerProvider).outbox, isEmpty);

      // 5. ADR-0026 §3.3 online-only guardrail: credit sales cannot be queued offline
      errCtrl.selectCustomer(_sampleCustomers[1]);
      errCtrl.setCreditSale(true);
      final blockedCredit = await errCtrl.completeSale(amountTenderedRaw: '0', forceOffline: true);
      expect(blockedCredit, isNull);
      expect(errContainer.read(posWorkspaceControllerProvider).outbox, isEmpty);

      // 6. Security F-01: adoptPinSession rejects cross-tenant sessions fail-closed
      const foreignSession = StaffSession(
        actorType: 'STAFF',
        audience: 'retail-erp:staff',
        userId: 'user-other',
        fullName: 'Other Shop Cashier',
        email: 'cashier@other.com',
        tenantId: 'tenant-other-shop',
        domainCode: 'OTHERSHOP',
        shopName: 'Other Shop',
        defaultCurrency: 'MMK',
        currencyScale: 0,
        branchId: 'branch-other',
        maxDiscountPercent: '5',
        permissions: <String>['sales.create'],
      );
      await expectLater(
        () => container
            .read(staffAuthControllerProvider.notifier)
            .adoptPinSession(
              const PinSwitchAuthResult(
                session: foreignSession,
                accessToken: 'foreign-access',
                refreshToken: 'foreign-refresh',
                sessionKind: 'POS_PIN',
                terminalId: 'term-1',
                cashDrawerId: 'drawer-1',
              ),
            ),
        throwsA(
          isA<PosApiException>().having((e) => e.code, 'code', 'CROSS_TENANT_PIN_SWITCH_FORBIDDEN'),
        ),
      );
    });
  });
}

class _ErrorPosRemoteRepository extends _FakePosRemoteRepository {
  _ErrorPosRemoteRepository(this.checkoutError);
  final Object checkoutError;

  @override
  Future<PosCheckoutResponse> submitCheckout(OfflineQueuedSale sale) async {
    throw checkoutError;
  }
}
