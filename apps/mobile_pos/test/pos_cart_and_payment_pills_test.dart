import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart';
import 'package:vela_pos/app.dart';
import 'package:vela_pos/features/auth/domain/staff_auth_models.dart';
import 'package:vela_pos/features/auth/domain/staff_auth_repository.dart';
import 'package:vela_pos/features/auth/presentation/staff_auth_controller.dart';
import 'package:vela_pos/features/pin_switch/data/remote_pin_switch_repository.dart';
import 'package:vela_pos/features/pin_switch/data/secure_pin_terminal_storage.dart';
import 'package:vela_pos/features/pos/data/pos_local_store.dart';
import 'package:vela_pos/features/pos/data/remote_pos_repository.dart';
import 'package:vela_pos/features/pos/domain/pos_models.dart';
import 'package:vela_pos/features/pos/presentation/pos_controller.dart';

class _StubStaffAuthRepository implements StaffAuthRepository {
  _StubStaffAuthRepository(this.session);

  final StaffSession session;

  @override
  Future<StaffSession> staffLogin({
    required String domainCode,
    required String email,
    required String password,
    String? mfaCode,
  }) async => session;

  @override
  Future<StaffSession?> restoreSession() async => session;

  @override
  Future<void> logout() async {}
}

class _StubPosRemoteRepository implements PosRemoteRepository {
  _StubPosRemoteRepository({required this.snapshot});

  final PosSyncSnapshot snapshot;

  @override
  Future<PosSyncSnapshot> syncBranchData({
    required String branchId,
    List<String> allowedBranchIds = const <String>[],
    String? productsUpdatedSince,
    String? inventoryUpdatedSince,
    String? customersUpdatedSince,
  }) async => snapshot;

  @override
  Future<PosCheckoutResponse> submitCheckout(OfflineQueuedSale sale) async =>
      const PosCheckoutResponse(invoiceNumber: 'INV-2027-00101', saleNumber: 'SAL-2027-00101');

  @override
  Future<OfflineSyncBatchResponse> submitOfflineSyncBatch(List<OfflineQueuedSale> sales) async =>
      OfflineSyncBatchResponse(
        serverTime: DateTime.now().toUtc().toIso8601String(),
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
                invoiceNumber: 'INV-2027-00101',
              ),
            )
            .toList(growable: false),
      );
}

const StaffSession _staffSession = StaffSession(
  actorType: 'STAFF',
  audience: 'retail-erp:staff',
  userId: 'staff-1',
  fullName: 'Daw Thandar',
  email: 'manager@duwun-star.local',
  tenantId: 'tenant-1',
  domainCode: 'DUWUNSTAR',
  shopName: 'Duwun Star',
  branchId: 'branch-1',
  allowedBranchIds: <String>['branch-1'],
  defaultCurrency: 'MMK',
  currencyScale: 0,
  maxDiscountPercent: '25.00',
  permissions: <String>['sales.create', 'invoices.read', 'inventory.read'],
);

const PosCatalogItem _itemA = PosCatalogItem(
  productId: 'prod-1',
  sku: 'VNA-SW-1G',
  barcode: '8850001001',
  name: 'Vena 1g Switch',
  baseUnitId: 'unit-pcs',
  baseUnitCode: 'PCS',
  sellingPrice: '2500.00',
  taxRate: '0',
  availableStock: '40',
  units: <PosUnitOption>[
    PosUnitOption(
      unitId: 'unit-pcs',
      unitCode: 'PCS',
      unitName: 'Piece',
      factorToBase: '1',
      defaultUnitPrice: '2500.00',
      allowsDecimal: false,
      isDefaultSaleUnit: true,
    ),
  ],
);

const PosCatalogItem _itemB = PosCatalogItem(
  productId: 'prod-2',
  sku: 'BRK-BOX-WP',
  barcode: '8850002002',
  name: 'Water Proof Breaker Box',
  baseUnitId: 'unit-pcs',
  baseUnitCode: 'PCS',
  sellingPrice: '5000.00',
  taxRate: '0',
  availableStock: '18',
  units: <PosUnitOption>[
    PosUnitOption(
      unitId: 'unit-pcs',
      unitCode: 'PCS',
      unitName: 'Piece',
      factorToBase: '1',
      defaultUnitPrice: '5000.00',
      allowsDecimal: false,
      isDefaultSaleUnit: true,
    ),
  ],
);

const PosCustomer _walkIn = PosCustomer(
  id: 'cust-walkin',
  code: 'WALK-IN',
  name: 'Walk-In Customer',
  isWalkIn: true,
);

const PosCustomer _contractor = PosCustomer(
  id: 'cust-contractor',
  code: 'CUST-DW-001',
  name: 'U Aung Gyi',
  phone: '092201935',
  isWalkIn: false,
  creditLimit: '3000000.00',
);

const PosShopProfile _shopProfileWithCustomMethods = PosShopProfile(
  name: 'Duwun Star',
  paymentMethods: <PosPaymentMethodConfig>[
    PosPaymentMethodConfig(method: 'CASH', enabled: true, label: ''),
    PosPaymentMethodConfig(method: 'MMQR', enabled: true, label: 'MMQR'),
    PosPaymentMethodConfig(method: 'KPAY', enabled: true, label: 'KPay'),
    PosPaymentMethodConfig(method: 'BANK_TRANSFER', enabled: true, label: 'KBZPay/WavePay'),
    PosPaymentMethodConfig(method: 'CARD', enabled: true, label: 'Card'),
    PosPaymentMethodConfig(method: 'CREDIT_NOTE', enabled: true, label: 'Shop Credit'),
  ],
);

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() {
    SharedPreferences.setMockInitialValues(<String, Object>{});
  });

  group('PosShopProfile Payment Methods Configuration', () {
    test(
      'parses paymentMethods JSON, enforces CASH always enabled, and resolves custom labels',
      () {
        final parsed = PosShopProfile.fromJson(<String, dynamic>{
          'name': 'Duwun Star',
          'paymentMethods': <Map<String, Object?>>[
            <String, Object?>{'method': 'CASH', 'enabled': false, 'label': ''},
            <String, Object?>{'method': 'MMQR', 'enabled': true, 'label': 'MMQR'},
            <String, Object?>{'method': 'KPAY', 'enabled': true, 'label': 'KPay'},
            <String, Object?>{
              'method': 'BANK_TRANSFER',
              'enabled': true,
              'label': 'KBZPay/WavePay',
            },
            <String, Object?>{'method': 'CARD', 'enabled': false, 'label': 'Card'},
            <String, Object?>{'method': 'CREDIT_NOTE', 'enabled': true, 'label': 'Shop Credit'},
          ],
        });

        expect(parsed.enabledPaymentMethods, const <PosPaymentMethod>[
          PosPaymentMethod.cash,
          PosPaymentMethod.mmqr,
          PosPaymentMethod.kpay,
          PosPaymentMethod.bankTransfer,
        ]);
        expect(parsed.pillLabelFor(PosPaymentMethod.cash), 'Cash');
        expect(parsed.pillLabelFor(PosPaymentMethod.bankTransfer), 'KBZPay/WavePay');
        expect(parsed.shopCreditLabel(isMy: false), 'Shop Credit');

        // Round-trip serialization preserves paymentMethods cleanly.
        final roundTrip = PosShopProfile.fromJson(Map<String, dynamic>.from(parsed.toJson()));
        expect(roundTrip.pillLabelFor(PosPaymentMethod.bankTransfer), 'KBZPay/WavePay');
        expect(roundTrip.isPaymentMethodEnabled(PosPaymentMethod.card), isFalse);
      },
    );
  });

  group('Vela POS Cart Slide-to-Delete & Sculpted Payment Method Pills', () {
    testWidgets(
      'swipe left on cart item deletes it with Undo restoration, and payment pills render tenant labels + Shop Credit with zero BackdropFilter',
      (WidgetTester tester) async {
        tester.view.physicalSize = const Size(1280, 900);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.reset);

        const snapshot = PosSyncSnapshot(
          resolvedBranchId: 'branch-1',
          branches: <PosBranch>[
            PosBranch(id: 'branch-1', code: 'MAIN', name: 'Main Showroom', isDefault: true),
          ],
          catalog: <PosCatalogItem>[_itemA, _itemB],
          customers: <PosCustomer>[_walkIn, _contractor],
          walkInCustomerId: 'cust-walkin',
          shopProfile: _shopProfileWithCustomMethods,
        );

        final container = ProviderContainer(
          overrides: [
            staffAuthRepositoryProvider.overrideWithValue(_StubStaffAuthRepository(_staffSession)),
            posRemoteRepositoryProvider.overrideWithValue(
              _StubPosRemoteRepository(snapshot: snapshot),
            ),
            posLocalStoreProvider.overrideWithValue(InMemoryPosLocalStore()),
            velaApiLogStoreProvider.overrideWithValue(InMemoryVelaApiLogStore()),
            pinTerminalStorageProvider.overrideWithValue(InMemoryPinTerminalStorage()),
          ],
        );
        addTearDown(container.dispose);

        await tester.pumpWidget(
          UncontrolledProviderScope(container: container, child: const VelaPosApp()),
        );
        await tester.pumpAndSettle();

        // Product card shows "+ Add" when not in cart, and hides the "+" icon once added (clean "×1").
        final addProd1Btn = find.byKey(const ValueKey<String>('pos-add-prod-1'));
        expect(
          find.descendant(of: addProd1Btn, matching: find.byIcon(Icons.add_rounded)),
          findsOneWidget,
        );

        // Add two products to cart via controller so cart pane is populated.
        final posCtrl = container.read(posWorkspaceControllerProvider.notifier);
        posCtrl.addItem(_itemA);
        posCtrl.addItem(_itemB);
        await tester.pumpAndSettle();

        expect(container.read(posWorkspaceControllerProvider).cart.length, 2);
        expect(
          find.descendant(of: addProd1Btn, matching: find.byIcon(Icons.add_rounded)),
          findsNothing,
        );
        expect(find.descendant(of: addProd1Btn, matching: find.text('×1')), findsOneWidget);

        // 1. Slide-to-delete first cart item (swipe right-to-left).
        final dismissibleFinder = find.byKey(
          const ValueKey<String>('pos-cart-dismissible-prod-1-unit-pcs'),
        );
        expect(dismissibleFinder, findsOneWidget);

        await tester.drag(dismissibleFinder, const Offset(-450, 0));
        await tester.pumpAndSettle();

        expect(container.read(posWorkspaceControllerProvider).cart.length, 1);
        expect(
          container.read(posWorkspaceControllerProvider).cart.single.product.productId,
          'prod-2',
        );
        expect(find.text('Undo'), findsOneWidget);

        // Tap Undo -> restores deleted item cleanly.
        await tester.tap(find.text('Undo'));
        await tester.pumpAndSettle();
        expect(container.read(posWorkspaceControllerProvider).cart.length, 2);

        // 2. Sculpted Payment Method pills (matches Web POS pill design + tenant custom labels).
        expect(find.byKey(const ValueKey<String>('pos-payment-method-pills')), findsOneWidget);
        expect(find.byType(BackdropFilter), findsNothing);
        expect(find.text('Cash'), findsOneWidget);
        expect(find.text('MMQR'), findsOneWidget);
        expect(find.text('KPay'), findsOneWidget);
        expect(find.text('KBZPay/WavePay'), findsOneWidget);
        expect(find.text('Card'), findsOneWidget);
        expect(find.text('Shop Credit'), findsOneWidget);

        // Tap KBZPay/WavePay pill -> selects BANK_TRANSFER cleanly.
        final bankPill = find.byKey(const ValueKey<String>('pos-pay-pill-BANK_TRANSFER'));
        await tester.ensureVisible(bankPill);
        await tester.tap(bankPill);
        await tester.pumpAndSettle();
        expect(
          container.read(posWorkspaceControllerProvider).paymentMethod,
          PosPaymentMethod.bankTransfer,
        );
        expect(container.read(posWorkspaceControllerProvider).isCreditSale, isFalse);

        // Tapping Shop Credit while Walk-In is active shows helpful toast and does not enable credit.
        final creditPill = find.byKey(const ValueKey<String>('pos-pay-pill-SHOP_CREDIT'));
        await tester.ensureVisible(creditPill);
        await tester.tap(creditPill);
        await tester.pumpAndSettle();
        expect(container.read(posWorkspaceControllerProvider).isCreditSale, isFalse);
        expect(find.text('Select a customer first'), findsOneWidget);

        // Select registered customer -> tapping Shop Credit enables credit sale; tapping Cash resets it.
        posCtrl.selectCustomer(_contractor);
        await tester.pumpAndSettle();

        await tester.ensureVisible(creditPill);
        await tester.tap(creditPill);
        await tester.pumpAndSettle();
        expect(container.read(posWorkspaceControllerProvider).isCreditSale, isTrue);

        final cashPill = find.byKey(const ValueKey<String>('pos-pay-pill-CASH'));
        await tester.ensureVisible(cashPill);
        await tester.tap(cashPill);
        await tester.pumpAndSettle();
        expect(container.read(posWorkspaceControllerProvider).isCreditSale, isFalse);
        expect(container.read(posWorkspaceControllerProvider).paymentMethod, PosPaymentMethod.cash);

        // Verify >= 48dp accessible hit targets AND compact side-by-side layout
        // (pills must shrink-wrap to content width rather than stretching full width).
        final mmqrPill = find.byKey(const ValueKey<String>('pos-pay-pill-MMQR'));
        final kpayPill = find.byKey(const ValueKey<String>('pos-pay-pill-KPAY'));
        final Rect cashRect = tester.getRect(cashPill);
        final Rect mmqrRect = tester.getRect(mmqrPill);
        final Rect kpayRect = tester.getRect(kpayPill);
        expect(cashRect.height, greaterThanOrEqualTo(48));
        expect(cashRect.width, lessThan(110));
        expect(mmqrRect.top, closeTo(cashRect.top, 0.5));
        expect(kpayRect.top, closeTo(cashRect.top, 0.5));
        expect(mmqrRect.left, greaterThan(cashRect.right));
        expect(kpayRect.left, greaterThan(mmqrRect.right));
        expect(tester.getSize(bankPill).height, greaterThanOrEqualTo(48));
        expect(tester.getSize(creditPill).height, greaterThanOrEqualTo(48));

        // 3. Item-level discount bottom sheet opens, applies, clears, and disposes its
        // TextEditingController cleanly after exit animation without exceptions or overflow.
        final lineDiscBtn = find.byKey(const ValueKey<String>('pos-cart-line-discount-prod-1'));
        await tester.ensureVisible(lineDiscBtn);
        await tester.tap(lineDiscBtn);
        await tester.pumpAndSettle();

        final discInput = find.byKey(const ValueKey<String>('pos-line-discount-value-input'));
        expect(discInput, findsOneWidget);
        await tester.enterText(discInput, '500');
        await tester.pump();

        await tester.tap(find.byKey(const ValueKey<String>('pos-line-discount-apply-button')));
        await tester.pumpAndSettle();
        expect(tester.takeException(), isNull);
        expect(
          container.read(posWorkspaceControllerProvider).cart.first.discountType,
          PosDiscountType.fixed,
        );
        expect(container.read(posWorkspaceControllerProvider).cart.first.discountValue, '500');

        // Re-open and clear -> exit animation must also complete cleanly with zero errors.
        await tester.ensureVisible(lineDiscBtn);
        await tester.tap(lineDiscBtn);
        await tester.pumpAndSettle();
        await tester.tap(find.byKey(const ValueKey<String>('pos-line-discount-clear-button')));
        await tester.pumpAndSettle();
        expect(tester.takeException(), isNull);
        expect(
          container.read(posWorkspaceControllerProvider).cart.first.discountType,
          PosDiscountType.none,
        );
      },
    );
  });
}
