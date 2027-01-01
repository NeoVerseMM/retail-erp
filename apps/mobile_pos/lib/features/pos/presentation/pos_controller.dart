import 'dart:async';

import 'package:decimal/decimal.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:uuid/uuid.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart';

import '../../../core/network/pos_api_client.dart';
import '../../../core/preferences/pos_preferences_controller.dart';
import '../../auth/presentation/staff_auth_controller.dart';
import '../../held_carts/data/remote_held_cart_repository.dart';
import '../../held_carts/domain/held_cart_models.dart';
import '../../scanner/data/remote_product_lookup_repository.dart';
import '../../scanner/domain/scan_result_parser.dart';
import '../data/remote_pos_repository.dart';
import '../data/sqlite_pos_local_store.dart';
import '../domain/pos_cart_calculator.dart';
import '../domain/pos_models.dart';

/// Structured error thrown when live checkout requires an interactive
/// Manager PIN `CREDIT_LIMIT_OVERRIDE` approval before retrying.
class CreditLimitOverrideRequiredException implements Exception {
  const CreditLimitOverrideRequiredException({
    required this.customerId,
    required this.customerName,
    required this.projectedTotalAr,
    required this.creditLimit,
    required this.message,
  });

  final String customerId;
  final String customerName;
  final String projectedTotalAr;
  final String creditLimit;
  final String message;

  @override
  String toString() => message;
}

/// Structured error thrown when live POS checkout requires opening a cashier
/// shift for today's business date before proceeding.
class CashierShiftRequiredException implements Exception {
  const CashierShiftRequiredException({required this.message, this.code});

  final String message;
  final String? code;

  @override
  String toString() => message;
}

@immutable
class PosScanFeedback {
  const PosScanFeedback({required this.ok, required this.message, this.matchedCustomer});

  final bool ok;
  final String message;
  final PosCustomer? matchedCustomer;
}

@immutable
class PosWorkspaceState {
  const PosWorkspaceState({
    this.branches = const <PosBranch>[],
    this.activeBranchId = '',
    this.catalog = const <PosCatalogItem>[],
    this.customers = const <PosCustomer>[],
    this.selectedCustomer,
    this.shopProfile,
    this.cart = const <PosCartLine>[],
    this.outbox = const <OfflineQueuedSale>[],
    this.receiptArchive = const <OfflineQueuedSale>[],
    this.walkInCustomerId,
    this.discountType = PosDiscountType.none,
    this.discountValue = '',
    this.activeDiscountOverrideToken,
    this.activeDiscountApprovedBy,
    this.paymentMethod = PosPaymentMethod.cash,
    this.splitTenders = const <PosPaymentTender>[],
    this.isCreditSale = false,
    this.activeParkedSaleId,
    this.printerConfig = const ThermalPrinterConfig(),
    this.isSyncingCatalog = false,
    this.isCheckingOut = false,
    this.isSyncingOutbox = false,
    this.syncOutboxProgressCurrent = 0,
    this.syncOutboxProgressTotal = 0,
    this.lastDeltaSyncedAtIso,
    this.isParkingCart = false,
    this.ownerSnapshot,
    this.lastStatusMessage,
  });

  final List<PosBranch> branches;
  final String activeBranchId;
  final List<PosCatalogItem> catalog;
  final List<PosCustomer> customers;
  final PosCustomer? selectedCustomer;
  final PosShopProfile? shopProfile;
  final List<PosCartLine> cart;
  final List<OfflineQueuedSale> outbox;
  final List<OfflineQueuedSale> receiptArchive;
  final String? walkInCustomerId;
  final PosDiscountType discountType;
  final String discountValue;
  final String? activeDiscountOverrideToken;
  final String? activeDiscountApprovedBy;
  final PosPaymentMethod paymentMethod;
  final List<PosPaymentTender> splitTenders;
  final bool isCreditSale;
  final String? activeParkedSaleId;
  final ThermalPrinterConfig printerConfig;
  final bool isSyncingCatalog;
  final bool isCheckingOut;
  final bool isSyncingOutbox;
  final int syncOutboxProgressCurrent;
  final int syncOutboxProgressTotal;
  final String? lastDeltaSyncedAtIso;
  final bool isParkingCart;
  final PosOwnerSnapshot? ownerSnapshot;
  final String? lastStatusMessage;

  PosBranch? get activeBranch {
    for (final b in branches) {
      if (b.id == activeBranchId) return b;
    }
    return branches.isNotEmpty ? branches.first : null;
  }

  PosCustomer? get effectiveCustomer {
    if (selectedCustomer != null) return selectedCustomer;
    if (walkInCustomerId != null) {
      for (final c in customers) {
        if (c.id == walkInCustomerId) return c;
      }
    }
    for (final c in customers) {
      if (c.isWalkIn) return c;
    }
    return customers.isNotEmpty ? customers.first : null;
  }

  bool get canUseCreditSale {
    final customer = effectiveCustomer;
    return customer != null && !customer.isWalkIn;
  }

  bool get hasDiscountOverride =>
      activeDiscountOverrideToken != null && activeDiscountOverrideToken!.trim().isNotEmpty;

  Decimal get splitTendersTotal {
    var sum = Decimal.zero;
    for (final tender in splitTenders) {
      sum += MoneyFormatter.parseOrZero(tender.amount);
    }
    return sum;
  }

  String? get todaySalesTotal => ownerSnapshot?.netSales;
  int? get todayInvoiceCount => ownerSnapshot?.invoiceCount;

  int get pendingOutboxCount => outbox.where((s) => s.isPendingOrFailed).length;

  int get oversoldReviewCount =>
      outbox.where((s) => s.status == OfflineSaleStatus.oversoldReview).length;

  int get syncedOutboxCount => outbox.where((s) => s.isSyncedOrOversold).length;

  PosWorkspaceState copyWith({
    List<PosBranch>? branches,
    String? activeBranchId,
    List<PosCatalogItem>? catalog,
    List<PosCustomer>? customers,
    PosCustomer? selectedCustomer,
    bool clearSelectedCustomer = false,
    PosShopProfile? shopProfile,
    List<PosCartLine>? cart,
    List<OfflineQueuedSale>? outbox,
    List<OfflineQueuedSale>? receiptArchive,
    String? walkInCustomerId,
    PosDiscountType? discountType,
    String? discountValue,
    String? activeDiscountOverrideToken,
    String? activeDiscountApprovedBy,
    bool clearDiscountOverride = false,
    PosPaymentMethod? paymentMethod,
    List<PosPaymentTender>? splitTenders,
    bool? isCreditSale,
    String? activeParkedSaleId,
    bool clearParkedSaleId = false,
    ThermalPrinterConfig? printerConfig,
    bool? isSyncingCatalog,
    bool? isCheckingOut,
    bool? isSyncingOutbox,
    int? syncOutboxProgressCurrent,
    int? syncOutboxProgressTotal,
    String? lastDeltaSyncedAtIso,
    bool clearLastDeltaSyncedAt = false,
    bool? isParkingCart,
    PosOwnerSnapshot? ownerSnapshot,
    String? lastStatusMessage,
    bool clearStatus = false,
  }) => PosWorkspaceState(
    branches: branches ?? this.branches,
    activeBranchId: activeBranchId ?? this.activeBranchId,
    catalog: catalog ?? this.catalog,
    customers: customers ?? this.customers,
    selectedCustomer: clearSelectedCustomer ? null : (selectedCustomer ?? this.selectedCustomer),
    shopProfile: shopProfile ?? this.shopProfile,
    cart: cart ?? this.cart,
    outbox: outbox ?? this.outbox,
    receiptArchive: receiptArchive ?? this.receiptArchive,
    walkInCustomerId: walkInCustomerId ?? this.walkInCustomerId,
    discountType: discountType ?? this.discountType,
    discountValue: discountValue ?? this.discountValue,
    activeDiscountOverrideToken: clearDiscountOverride
        ? null
        : (activeDiscountOverrideToken ?? this.activeDiscountOverrideToken),
    activeDiscountApprovedBy: clearDiscountOverride
        ? null
        : (activeDiscountApprovedBy ?? this.activeDiscountApprovedBy),
    paymentMethod: paymentMethod ?? this.paymentMethod,
    splitTenders: splitTenders ?? this.splitTenders,
    isCreditSale: isCreditSale ?? this.isCreditSale,
    activeParkedSaleId: clearParkedSaleId ? null : (activeParkedSaleId ?? this.activeParkedSaleId),
    printerConfig: printerConfig ?? this.printerConfig,
    isSyncingCatalog: isSyncingCatalog ?? this.isSyncingCatalog,
    isCheckingOut: isCheckingOut ?? this.isCheckingOut,
    isSyncingOutbox: isSyncingOutbox ?? this.isSyncingOutbox,
    syncOutboxProgressCurrent: syncOutboxProgressCurrent ?? this.syncOutboxProgressCurrent,
    syncOutboxProgressTotal: syncOutboxProgressTotal ?? this.syncOutboxProgressTotal,
    lastDeltaSyncedAtIso: clearLastDeltaSyncedAt
        ? null
        : (lastDeltaSyncedAtIso ?? this.lastDeltaSyncedAtIso),
    isParkingCart: isParkingCart ?? this.isParkingCart,
    ownerSnapshot: ownerSnapshot ?? this.ownerSnapshot,
    lastStatusMessage: clearStatus ? null : (lastStatusMessage ?? this.lastStatusMessage),
  );
}

class PosWorkspaceController extends Notifier<PosWorkspaceState> {
  static const Uuid _uuid = Uuid();

  @override
  PosWorkspaceState build() {
    final session = ref.watch(staffAuthControllerProvider).asData?.value;

    if (session != null && session.isStaff) {
      // Load local cache and run initial catalog sync once when catalog is empty;
      // subsequent refreshes & outbox syncs are strictly user-initiated.
      Future<void>.microtask(_hydrateLocalAndSync);
    }
    return PosWorkspaceState(activeBranchId: session?.branchId ?? '');
  }

  String _currentBranchId(String sessionBranchId) {
    final active = state.activeBranchId.trim();
    if (active.isNotEmpty) return active;
    return sessionBranchId.trim();
  }

  /// Ensures an in-flight async operation never commits stale SQLite writes or
  /// state mutations after the operator has signed out or switched tenants.
  bool _isStillActiveTenant(String expectedTenantId) {
    if (!ref.mounted) return false;
    final current = ref.read(staffAuthControllerProvider).asData?.value;
    return current != null && current.isStaff && current.tenantId == expectedTenantId;
  }

  /// Counts pending/failed offline sales across ALL branches for the active
  /// tenant so multi-branch staff cannot bypass the logout warning by switching
  /// to a branch with 0 pending sales.
  Future<int> countPendingOutboxAcrossAllBranches() async {
    final session = ref.read(staffAuthControllerProvider).asData?.value;
    if (session == null || !session.isStaff) return state.pendingOutboxCount;
    try {
      final tenantWide = await ref
          .read(posLocalStoreProvider)
          .countPendingOutboxForTenant(tenantId: session.tenantId);
      return tenantWide > state.pendingOutboxCount ? tenantWide : state.pendingOutboxCount;
    } catch (_) {
      return state.pendingOutboxCount;
    }
  }

  Future<void> _hydrateLocalAndSync() async {
    final session = ref.read(staffAuthControllerProvider).asData?.value;
    if (session == null || !session.isStaff) return;

    final local = ref.read(posLocalStoreProvider);
    final savedBranchId = await local.readSelectedBranchId(tenantId: session.tenantId);
    if (!ref.mounted) return;
    final effectiveBranch = (savedBranchId != null && savedBranchId.isNotEmpty)
        ? savedBranchId
        : _currentBranchId(session.branchId);

    final cachedBranches = await local.readBranches(tenantId: session.tenantId);
    final cachedCustomers = await local.readCustomers(tenantId: session.tenantId);
    final cachedProfile = await local.readShopProfile(tenantId: session.tenantId);
    final cachedCatalog = effectiveBranch.isNotEmpty
        ? await local.readCatalog(tenantId: session.tenantId, branchId: effectiveBranch)
        : const <PosCatalogItem>[];
    final walkIn = await local.readWalkInCustomerId(tenantId: session.tenantId);
    final outbox = effectiveBranch.isNotEmpty
        ? await local.readOutbox(tenantId: session.tenantId, branchId: effectiveBranch)
        : const <OfflineQueuedSale>[];
    final archive = effectiveBranch.isNotEmpty
        ? await local.searchReceiptArchive(tenantId: session.tenantId, branchId: effectiveBranch)
        : const <OfflineQueuedSale>[];
    final productsCursor = effectiveBranch.isNotEmpty
        ? await local.readSyncCursor(
            tenantId: session.tenantId,
            branchId: effectiveBranch,
            resource: PosSyncCursor.resourceProducts,
          )
        : null;
    final inventoryCursor = effectiveBranch.isNotEmpty
        ? await local.readSyncCursor(
            tenantId: session.tenantId,
            branchId: effectiveBranch,
            resource: PosSyncCursor.resourceInventory,
          )
        : null;
    final latestCursorIso = inventoryCursor?.cursorIso ?? productsCursor?.cursorIso;
    final printer = await local.readPrinterConfig();

    if (!ref.mounted) return;
    state = state.copyWith(
      branches: state.branches.isEmpty ? cachedBranches : state.branches,
      activeBranchId: state.activeBranchId.isEmpty ? effectiveBranch : state.activeBranchId,
      customers: state.customers.isEmpty ? cachedCustomers : state.customers,
      shopProfile: state.shopProfile ?? cachedProfile,
      catalog: state.catalog.isEmpty ? cachedCatalog : state.catalog,
      walkInCustomerId: state.walkInCustomerId ?? walkIn,
      outbox: state.outbox.isEmpty ? outbox : state.outbox,
      receiptArchive: state.receiptArchive.isEmpty ? archive : state.receiptArchive,
      lastDeltaSyncedAtIso: state.lastDeltaSyncedAtIso ?? latestCursorIso,
      printerConfig: state.printerConfig.isConfigured ? state.printerConfig : printer,
    );

    if (state.catalog.isEmpty && !state.isSyncingCatalog) {
      await syncCatalog();
    }
  }

  Future<void> selectBranch(String branchId) async {
    final session = ref.read(staffAuthControllerProvider).asData?.value;
    if (session == null || !session.isStaff || branchId.trim().isEmpty) return;
    final normalized = branchId.trim();
    if (normalized == state.activeBranchId && state.catalog.isNotEmpty) return;

    final local = ref.read(posLocalStoreProvider);
    await local.writeSelectedBranchId(tenantId: session.tenantId, branchId: normalized);
    final cachedCatalog = await local.readCatalog(tenantId: session.tenantId, branchId: normalized);
    final cachedOutbox = await local.readOutbox(tenantId: session.tenantId, branchId: normalized);
    final cachedArchive = await local.searchReceiptArchive(
      tenantId: session.tenantId,
      branchId: normalized,
    );
    final invCursor = await local.readSyncCursor(
      tenantId: session.tenantId,
      branchId: normalized,
      resource: PosSyncCursor.resourceInventory,
    );
    final prodCursor = await local.readSyncCursor(
      tenantId: session.tenantId,
      branchId: normalized,
      resource: PosSyncCursor.resourceProducts,
    );

    if (!ref.mounted) return;
    state = state.copyWith(
      activeBranchId: normalized,
      catalog: cachedCatalog,
      outbox: cachedOutbox,
      receiptArchive: cachedArchive,
      lastDeltaSyncedAtIso: invCursor?.cursorIso ?? prodCursor?.cursorIso,
      clearLastDeltaSyncedAt: invCursor == null && prodCursor == null,
      cart: const <PosCartLine>[],
      discountType: PosDiscountType.none,
      discountValue: '',
      clearDiscountOverride: true,
      splitTenders: const <PosPaymentTender>[],
      isCreditSale: false,
      clearParkedSaleId: true,
      clearStatus: true,
    );
    await syncCatalog();
  }

  void selectCustomer(PosCustomer? customer) {
    if (customer == null) {
      state = state.copyWith(
        clearSelectedCustomer: true,
        isCreditSale: false,
        clearDiscountOverride: true,
      );
    } else {
      state = state.copyWith(
        selectedCustomer: customer,
        isCreditSale: customer.isWalkIn ? false : state.isCreditSale,
        clearDiscountOverride: true,
      );
    }
  }

  Future<void> syncCatalog({bool rethrowOnError = false, bool forceFullSync = false}) async {
    final session = ref.read(staffAuthControllerProvider).asData?.value;
    if (session == null || !session.isStaff || state.isSyncingCatalog) return;

    final requestedBranchId = _currentBranchId(session.branchId);
    final local = ref.read(posLocalStoreProvider);
    state = state.copyWith(isSyncingCatalog: true, clearStatus: true);
    try {
      String? productsUpdatedSince;
      String? inventoryUpdatedSince;
      String? customersUpdatedSince;

      if (!forceFullSync && requestedBranchId.isNotEmpty) {
        final hasLocalCatalog =
            state.catalog.isNotEmpty ||
            (await local.readCatalog(
              tenantId: session.tenantId,
              branchId: requestedBranchId,
            )).isNotEmpty;
        final hasLocalCustomers =
            state.customers.isNotEmpty ||
            (await local.readCustomers(tenantId: session.tenantId)).isNotEmpty;

        if (hasLocalCatalog) {
          final prodCursor = await local.readSyncCursor(
            tenantId: session.tenantId,
            branchId: requestedBranchId,
            resource: PosSyncCursor.resourceProducts,
          );
          if (prodCursor != null && !prodCursor.isStale()) {
            productsUpdatedSince = prodCursor.cursorIso;
          }

          final invCursor = await local.readSyncCursor(
            tenantId: session.tenantId,
            branchId: requestedBranchId,
            resource: PosSyncCursor.resourceInventory,
          );
          if (invCursor != null && !invCursor.isStale()) {
            inventoryUpdatedSince = invCursor.cursorIso;
          }
        }

        if (hasLocalCustomers) {
          final custCursor = await local.readSyncCursor(
            tenantId: session.tenantId,
            branchId: requestedBranchId,
            resource: PosSyncCursor.resourceCustomers,
          );
          if (custCursor != null && !custCursor.isStale()) {
            customersUpdatedSince = custCursor.cursorIso;
          }
        }
      }

      final snapshot = await ref
          .read(posRemoteRepositoryProvider)
          .syncBranchData(
            branchId: requestedBranchId,
            allowedBranchIds: session.allowedBranchIds,
            productsUpdatedSince: productsUpdatedSince,
            inventoryUpdatedSince: inventoryUpdatedSince,
            customersUpdatedSince: customersUpdatedSince,
          );
      if (!_isStillActiveTenant(session.tenantId)) return;
      final resolvedBranchId = snapshot.resolvedBranchId.isNotEmpty
          ? snapshot.resolvedBranchId
          : requestedBranchId;

      if (snapshot.branches.isNotEmpty) {
        await local.writeBranches(tenantId: session.tenantId, branches: snapshot.branches);
      }
      if (resolvedBranchId.isNotEmpty) {
        await local.writeSelectedBranchId(tenantId: session.tenantId, branchId: resolvedBranchId);

        if (snapshot.effectiveProductsDelta) {
          await local.applyCatalogDelta(
            tenantId: session.tenantId,
            branchId: resolvedBranchId,
            upserts: snapshot.catalog,
            tombstonedProductIds: snapshot.tombstonedProductIds,
            preserveExistingStock: true,
          );
        } else {
          await local.writeCatalog(
            tenantId: session.tenantId,
            branchId: resolvedBranchId,
            items: snapshot.catalog,
          );
        }

        if (snapshot.effectiveInventoryDelta || snapshot.effectiveProductsDelta) {
          if (snapshot.inventoryStockDelta.isNotEmpty) {
            await local.applyInventoryDelta(
              tenantId: session.tenantId,
              branchId: resolvedBranchId,
              availableStockByProductId: snapshot.inventoryStockDelta,
            );
          }
        }
      }

      if (snapshot.effectiveCustomersDelta) {
        await local.applyCustomersDelta(
          tenantId: session.tenantId,
          branchId: resolvedBranchId,
          upserts: snapshot.customers,
          tombstonedCustomerIds: snapshot.tombstonedCustomerIds,
        );
      } else if (snapshot.customers.isNotEmpty) {
        await local.writeCustomers(tenantId: session.tenantId, customers: snapshot.customers);
      }

      if (snapshot.shopProfile != null) {
        await local.writeShopProfile(tenantId: session.tenantId, profile: snapshot.shopProfile!);
      }
      if (snapshot.walkInCustomerId != null) {
        await local.writeWalkInCustomerId(
          tenantId: session.tenantId,
          customerId: snapshot.walkInCustomerId!,
        );
      }

      // Advance resource cursors ONLY after all local SQLite writes succeed.
      if (resolvedBranchId.isNotEmpty) {
        if (snapshot.productsServerTime != null && snapshot.productsServerTime!.trim().isNotEmpty) {
          await local.writeSyncCursor(
            tenantId: session.tenantId,
            branchId: resolvedBranchId,
            resource: PosSyncCursor.resourceProducts,
            cursorIso: snapshot.productsServerTime!,
          );
        }
        if (snapshot.inventoryServerTime != null &&
            snapshot.inventoryServerTime!.trim().isNotEmpty) {
          await local.writeSyncCursor(
            tenantId: session.tenantId,
            branchId: resolvedBranchId,
            resource: PosSyncCursor.resourceInventory,
            cursorIso: snapshot.inventoryServerTime!,
          );
        }
        if (snapshot.customersServerTime != null &&
            snapshot.customersServerTime!.trim().isNotEmpty) {
          await local.writeSyncCursor(
            tenantId: session.tenantId,
            branchId: resolvedBranchId,
            resource: PosSyncCursor.resourceCustomers,
            cursorIso: snapshot.customersServerTime!,
          );
        }
      }

      final mergedCatalog = resolvedBranchId.isNotEmpty
          ? await local.readCatalog(tenantId: session.tenantId, branchId: resolvedBranchId)
          : snapshot.catalog;
      final mergedCustomers = await local.readCustomers(tenantId: session.tenantId);
      final effectiveCustomers = mergedCustomers.isNotEmpty
          ? mergedCustomers
          : (snapshot.customers.isNotEmpty ? snapshot.customers : state.customers);
      String? resolvedWalkIn = snapshot.walkInCustomerId ?? state.walkInCustomerId;
      if (resolvedWalkIn == null) {
        for (final c in effectiveCustomers) {
          if (c.isWalkIn) {
            resolvedWalkIn = c.id;
            break;
          }
        }
      }

      final outbox = resolvedBranchId.isNotEmpty
          ? await local.readOutbox(tenantId: session.tenantId, branchId: resolvedBranchId)
          : state.outbox;
      final archive = resolvedBranchId.isNotEmpty
          ? await local.searchReceiptArchive(tenantId: session.tenantId, branchId: resolvedBranchId)
          : state.receiptArchive;

      if (!_isStillActiveTenant(session.tenantId)) return;
      final branchName = snapshot.branches
          .where((b) => b.id == resolvedBranchId)
          .map((b) => b.name)
          .firstOrNull;
      final latestServerTime =
          snapshot.inventoryServerTime ??
          snapshot.productsServerTime ??
          snapshot.customersServerTime;

      state = state.copyWith(
        branches: snapshot.branches.isNotEmpty ? snapshot.branches : state.branches,
        activeBranchId: resolvedBranchId,
        catalog: mergedCatalog,
        customers: effectiveCustomers,
        shopProfile: snapshot.shopProfile ?? state.shopProfile,
        walkInCustomerId: resolvedWalkIn,
        outbox: outbox,
        receiptArchive: archive,
        ownerSnapshot: snapshot.ownerSnapshot ?? state.ownerSnapshot,
        lastDeltaSyncedAtIso: latestServerTime ?? state.lastDeltaSyncedAtIso,
        isSyncingCatalog: false,
        lastStatusMessage: snapshot.isDelta
            ? 'Delta synced (${mergedCatalog.length} products${branchName != null ? ' · $branchName' : ''}).'
            : 'Synced ${mergedCatalog.length} products${branchName != null ? ' · $branchName' : ''}.',
      );
    } on PosApiException catch (err) {
      if (_isStillActiveTenant(session.tenantId)) {
        state = state.copyWith(
          isSyncingCatalog: false,
          lastStatusMessage: err.isNetworkOffline
              ? 'Offline mode: using cached catalog (${state.catalog.length} items).'
              : 'Sync error (${err.statusCode ?? 'API'}): ${err.message}',
        );
      }
      if (rethrowOnError) rethrow;
    } catch (_) {
      if (_isStillActiveTenant(session.tenantId)) {
        state = state.copyWith(
          isSyncingCatalog: false,
          lastStatusMessage: 'Offline mode: using cached catalog (${state.catalog.length} items).',
        );
      }
      if (rethrowOnError) rethrow;
    }
  }

  void addItem(PosCatalogItem item) {
    final idx = state.cart.indexWhere((line) => line.product.productId == item.productId);
    if (idx >= 0) {
      final existing = state.cart[idx];
      final nextQty = (MoneyFormatter.parseOrZero(existing.quantity) + Decimal.one).toString();
      final updated = List<PosCartLine>.of(state.cart);
      updated[idx] = existing.copyWith(quantity: nextQty);
      state = state.copyWith(cart: updated, clearDiscountOverride: true, clearStatus: true);
      return;
    }
    final unit = item.defaultUnit;
    state = state.copyWith(
      cart: <PosCartLine>[
        ...state.cart,
        PosCartLine(product: item, unit: unit, quantity: '1', unitPrice: unit.defaultUnitPrice),
      ],
      clearDiscountOverride: true,
      clearStatus: true,
    );
  }

  void updateLineQuantity(int index, String quantityRaw) {
    if (index < 0 || index >= state.cart.length) return;
    final parsed = MoneyFormatter.tryParse(quantityRaw);
    if (parsed == null || parsed <= Decimal.zero) {
      final updated = List<PosCartLine>.of(state.cart)..removeAt(index);
      state = state.copyWith(cart: updated, clearDiscountOverride: true);
      return;
    }
    final line = state.cart[index];
    if (!PosCartCalculator.isQuantityValidForUnit(
      quantityRaw: quantityRaw,
      allowsDecimal: line.unit.allowsDecimal,
    )) {
      state = state.copyWith(
        lastStatusMessage: '${line.unit.unitCode} does not allow fractional quantities.',
      );
      return;
    }
    final updated = List<PosCartLine>.of(state.cart);
    updated[index] = line.copyWith(quantity: parsed.toString());
    state = state.copyWith(cart: updated, clearDiscountOverride: true, clearStatus: true);
  }

  void restoreLine(int index, PosCartLine line) {
    final existingIdx = state.cart.indexWhere((l) => l.product.productId == line.product.productId);
    final updated = List<PosCartLine>.of(state.cart);
    if (existingIdx >= 0) {
      final existing = updated[existingIdx];
      final combined =
          MoneyFormatter.parseOrZero(existing.quantity) + MoneyFormatter.parseOrZero(line.quantity);
      updated[existingIdx] = existing.copyWith(quantity: combined.toString());
    } else {
      final insertAt = index.clamp(0, updated.length);
      updated.insert(insertAt, line);
    }
    state = state.copyWith(cart: updated, clearDiscountOverride: true, clearStatus: true);
  }

  void selectLineUnit(int index, PosUnitOption unit) {
    if (index < 0 || index >= state.cart.length) return;
    final updated = List<PosCartLine>.of(state.cart);
    updated[index] = updated[index].copyWith(unit: unit, unitPrice: unit.defaultUnitPrice);
    state = state.copyWith(cart: updated, clearDiscountOverride: true, clearStatus: true);
  }

  void setLineDiscount(int index, {required PosDiscountType type, required String value}) {
    if (index < 0 || index >= state.cart.length) return;
    final normalizedValue = type == PosDiscountType.none
        ? ''
        : normalizeMyanmarDigits(value).trim();
    final effectiveType = normalizedValue.isEmpty ? PosDiscountType.none : type;
    final updated = List<PosCartLine>.of(state.cart);
    updated[index] = updated[index].copyWith(
      discountType: effectiveType,
      discountValue: normalizedValue,
    );
    state = state.copyWith(cart: updated, clearDiscountOverride: true, clearStatus: true);
  }

  void setPaymentMethod(PosPaymentMethod method) {
    state = state.copyWith(paymentMethod: method, isCreditSale: false, clearStatus: true);
  }

  void addSplitTender(PosPaymentTender tender) {
    final parsed = MoneyFormatter.tryParse(tender.amount);
    if (parsed == null || parsed <= Decimal.zero) return;
    state = state.copyWith(
      splitTenders: <PosPaymentTender>[...state.splitTenders, tender],
      clearStatus: true,
    );
  }

  void removeSplitTenderAt(int index) {
    if (index < 0 || index >= state.splitTenders.length) return;
    final updated = List<PosPaymentTender>.of(state.splitTenders)..removeAt(index);
    state = state.copyWith(splitTenders: updated, clearStatus: true);
  }

  void clearSplitTenders() {
    state = state.copyWith(splitTenders: const <PosPaymentTender>[], clearStatus: true);
  }

  void setCreditSale(bool enabled) {
    if (enabled && !state.canUseCreditSale) {
      state = state.copyWith(
        lastStatusMessage: 'Select a registered customer first to record a Credit (AR) sale.',
      );
      return;
    }
    state = state.copyWith(
      isCreditSale: enabled,
      splitTenders: enabled ? state.splitTenders : state.splitTenders,
      clearStatus: true,
    );
  }

  void setDiscount({required PosDiscountType type, required String value}) {
    state = state.copyWith(discountType: type, discountValue: value, clearDiscountOverride: true);
  }

  void applyDiscountOverride({required String overrideToken, required String approvedByName}) {
    state = state.copyWith(
      activeDiscountOverrideToken: overrideToken.trim(),
      activeDiscountApprovedBy: approvedByName.trim(),
      lastStatusMessage: 'Manager discount override approved by $approvedByName.',
    );
  }

  void clearCart() {
    state = state.copyWith(
      cart: const <PosCartLine>[],
      discountType: PosDiscountType.none,
      discountValue: '',
      clearDiscountOverride: true,
      splitTenders: const <PosPaymentTender>[],
      isCreditSale: false,
      clearParkedSaleId: true,
      clearStatus: true,
    );
  }

  /// Parks or updates the active cart as a server-side `DRAFT` sale (`/api/v1/sales`).
  Future<HeldSaleRecord?> parkCurrentCart({String? notes}) async {
    final session = ref.read(staffAuthControllerProvider).asData?.value;
    if (session == null || !session.isStaff || state.cart.isEmpty || state.isParkingCart) {
      return null;
    }
    final branchId = _currentBranchId(session.branchId);
    final customerId = state.effectiveCustomer?.id ?? state.walkInCustomerId;
    if (branchId.isEmpty || customerId == null || customerId.isEmpty) {
      state = state.copyWith(
        lastStatusMessage: 'Sync branch and customer data before parking a cart.',
      );
      return null;
    }

    state = state.copyWith(isParkingCart: true, clearStatus: true);
    try {
      final repo = ref.read(heldCartRepositoryProvider);
      final items = state.cart
          .map(
            (line) => HeldCartLineInput(
              productId: line.product.productId,
              unitId: line.unit.unitId,
              quantity: line.quantity,
              actualUnitPrice: line.unitPrice,
              discountType: line.hasLineDiscount
                  ? (line.discountType == PosDiscountType.percentage ? 'PERCENTAGE' : 'FIXED')
                  : null,
              discountValue: line.hasLineDiscount ? line.discountValue.trim() : null,
            ),
          )
          .toList(growable: false);
      final discountInput =
          state.discountType != PosDiscountType.none && state.discountValue.trim().isNotEmpty
          ? HeldCartDiscountInput(
              discountType: state.discountType == PosDiscountType.percentage
                  ? 'PERCENTAGE'
                  : 'FIXED',
              discountValue: state.discountValue.trim(),
            )
          : null;

      final HeldSaleRecord saved;
      if (state.activeParkedSaleId != null && state.activeParkedSaleId!.isNotEmpty) {
        saved = await repo.updateDraft(
          saleId: state.activeParkedSaleId!,
          request: UpdateHeldCartRequest(
            customerId: customerId,
            invoiceDiscount: discountInput,
            clearInvoiceDiscount: discountInput == null,
            notes: notes,
            items: items,
          ),
        );
      } else {
        saved = await repo.parkCart(
          ParkCartRequest(
            branchId: branchId,
            customerId: customerId,
            invoiceDiscount: discountInput,
            notes: notes,
            items: items,
          ),
        );
      }

      if (!ref.mounted) return saved;
      state = state.copyWith(
        cart: const <PosCartLine>[],
        discountType: PosDiscountType.none,
        discountValue: '',
        clearDiscountOverride: true,
        splitTenders: const <PosPaymentTender>[],
        isCreditSale: false,
        clearParkedSaleId: true,
        isParkingCart: false,
        lastStatusMessage: 'Cart parked (${saved.saleNumber}).',
      );
      return saved;
    } on PosApiException catch (err) {
      if (ref.mounted) {
        state = state.copyWith(isParkingCart: false, lastStatusMessage: err.message);
      }
      return null;
    } catch (err) {
      if (ref.mounted) {
        state = state.copyWith(
          isParkingCart: false,
          lastStatusMessage: 'Could not park cart: ${_safeErrorSummary(err)}',
        );
      }
      return null;
    }
  }

  /// Restores a server-side `DRAFT` sale back into the active Register cart.
  void resumeHeldCart(HeldSaleRecord draft) {
    final catalogById = <String, PosCatalogItem>{
      for (final item in state.catalog) item.productId: item,
    };

    final restoredLines = <PosCartLine>[];
    for (final line in draft.items) {
      final existing = catalogById[line.productId];
      final fallbackUnit = PosUnitOption(
        unitId: line.unitId,
        unitCode: line.unitCode,
        unitName: line.unitCode,
        factorToBase: line.conversionFactor,
        defaultUnitPrice: line.actualUnitPrice,
        allowsDecimal: line.quantity.contains('.'),
      );
      final product =
          existing ??
          PosCatalogItem(
            productId: line.productId,
            sku: line.sku,
            name: line.productName,
            baseUnitId: line.unitId,
            baseUnitCode: line.unitCode,
            sellingPrice: line.catalogUnitPrice,
            taxRate: '0',
            availableStock: '0',
            units: <PosUnitOption>[fallbackUnit],
          );
      final matchedUnit = product.units.firstWhere(
        (u) => u.unitId == line.unitId,
        orElse: () => fallbackUnit,
      );
      final lineDiscountType = switch ((line.discountType ?? '').trim().toUpperCase()) {
        'FIXED' => PosDiscountType.fixed,
        'PERCENTAGE' => PosDiscountType.percentage,
        _ => PosDiscountType.none,
      };
      restoredLines.add(
        PosCartLine(
          product: product,
          unit: matchedUnit,
          quantity: line.quantity,
          unitPrice: line.actualUnitPrice,
          discountType: lineDiscountType,
          discountValue: line.discountValue ?? '',
        ),
      );
    }

    PosCustomer? matchedCustomer;
    for (final c in state.customers) {
      if (c.id == draft.customerId) {
        matchedCustomer = c;
        break;
      }
    }

    final discountType = switch ((draft.discountType ?? '').trim().toUpperCase()) {
      'FIXED' => PosDiscountType.fixed,
      'PERCENTAGE' => PosDiscountType.percentage,
      _ => PosDiscountType.none,
    };

    state = state.copyWith(
      cart: restoredLines,
      selectedCustomer: matchedCustomer,
      discountType: discountType,
      discountValue: draft.discountValue ?? '',
      clearDiscountOverride: true,
      splitTenders: const <PosPaymentTender>[],
      isCreditSale: false,
      activeParkedSaleId: draft.id,
      lastStatusMessage: 'Resumed held cart ${draft.saleNumber}.',
    );
  }

  /// Parses a raw barcode or Vela Member Pass QR payload from USB/Bluetooth HID
  /// or camera scanners and routes it through [handleScannedIntent].
  Future<PosScanFeedback> handleBarcodeScan(String rawCode) async {
    final intent = ScanResultParser.parse(rawCode);
    if (intent == null) {
      const msg = 'Unrecognized barcode payload.';
      if (ref.mounted) {
        state = state.copyWith(lastStatusMessage: msg);
      }
      return const PosScanFeedback(ok: false, message: msg);
    }
    return handleScannedIntent(intent);
  }

  /// Resolves a scanned camera/USB barcode or Vela Member Pass QR code:
  /// - Customer scan selects the matching member customer.
  /// - Product scan checks indexed local cache / SQLite first, then falls back
  ///   to `GET /api/v1/products/lookup`, and adds 1 unit to the active cart.
  Future<PosScanFeedback> handleScannedIntent(PosScanIntent intent) async {
    switch (intent) {
      case CustomerScanIntent(:final code):
        final normalized = code.trim().toLowerCase();
        for (final customer in state.customers) {
          if (customer.code.trim().toLowerCase() == normalized ||
              customer.id.trim().toLowerCase() == normalized ||
              (customer.phone != null &&
                  normalizeMyanmarDigits(customer.phone!).trim() == normalized)) {
            selectCustomer(customer);
            final msg = 'Customer selected: ${customer.name} (${customer.code})';
            state = state.copyWith(lastStatusMessage: msg);
            return PosScanFeedback(ok: true, message: msg, matchedCustomer: customer);
          }
        }
        final msg = 'Customer "$code" not found in synced directory.';
        state = state.copyWith(lastStatusMessage: msg);
        return PosScanFeedback(ok: false, message: msg);

      case ProductScanIntent(:final code):
        final normalized = code.trim().toLowerCase();
        PosCatalogItem? found;
        for (final item in state.catalog) {
          if (item.barcode?.trim().toLowerCase() == normalized ||
              item.sku.trim().toLowerCase() == normalized) {
            found = item;
            break;
          }
        }

        if (found == null) {
          final session = ref.read(staffAuthControllerProvider).asData?.value;
          final local = ref.read(posLocalStoreProvider);
          if (local is SqlitePosLocalStore && session != null) {
            final branchId = _currentBranchId(session.branchId);
            if (branchId.isNotEmpty) {
              found = await local.findCatalogByExactCode(
                tenantId: session.tenantId,
                branchId: branchId,
                code: code,
              );
            }
          }
        }

        if (found == null) {
          final session = ref.read(staffAuthControllerProvider).asData?.value;
          final branchId = session != null ? _currentBranchId(session.branchId) : '';
          try {
            final lookup = await ref
                .read(productLookupRepositoryProvider)
                .lookup(code: code, branchId: branchId.isNotEmpty ? branchId : null, limit: 5);
            if (lookup.matches.isNotEmpty) {
              found = lookup.matches.first;
            }
          } catch (_) {
            // Fall through to not-found message when offline.
          }
        }

        if (found == null) {
          final msg = 'No product matched "$code".';
          if (ref.mounted) {
            state = state.copyWith(lastStatusMessage: msg);
          }
          return PosScanFeedback(ok: false, message: msg);
        }

        addItem(found);
        final msg = 'Added ${found.name} (${found.sku})';
        if (ref.mounted) {
          state = state.copyWith(lastStatusMessage: msg);
        }
        return PosScanFeedback(ok: true, message: msg);
    }
  }

  /// Completes a POS sale: attempts live cloud checkout first, supporting split
  /// tenders, credit sales, parked draft completion, Manager PIN discount overrides,
  /// and Manager PIN credit-limit overrides. Genuine offline errors or explicit
  /// `forceOffline` persist into the durable Offline Outbox so the counter never stops.
  Future<OfflineQueuedSale?> completeSale({
    required String amountTenderedRaw,
    bool forceOffline = false,
    String? creditLimitApprovalToken,
    bool? printReceiptAfterSale,
  }) async {
    final session = ref.read(staffAuthControllerProvider).asData?.value;
    if (session == null || !session.isStaff || state.cart.isEmpty || state.isCheckingOut) {
      return null;
    }

    final branchId = _currentBranchId(session.branchId);
    if (branchId.isEmpty) {
      state = state.copyWith(
        lastStatusMessage: 'No active branch selected. Sync or choose a branch first.',
      );
      return null;
    }

    final totals = PosCartCalculator.calculate(
      lines: state.cart,
      discountType: state.discountType,
      discountValueRaw: state.discountValue,
      callerMaxDiscountPercentRaw: session.maxDiscountPercent,
      currencyScale: session.currencyScale,
    );

    if (totals.exceedsRoleDiscountCap && !state.hasDiscountOverride) {
      state = state.copyWith(
        lastStatusMessage:
            'Discount (${totals.effectiveDiscountPercent}%) exceeds your role limit (${session.maxDiscountPercent}%). Request Manager PIN override.',
      );
      return null;
    }

    final customer = state.effectiveCustomer;
    final customerId = customer?.id ?? state.walkInCustomerId ?? 'walk-in-offline';
    final customerName = customer?.name ?? 'Walk-in Customer';
    final isWalkIn = customer?.isWalkIn ?? true;

    final hasSplit = state.splitTenders.isNotEmpty;
    final isCredit = state.isCreditSale && !isWalkIn;
    final requiresOnlineOnly =
        isCredit ||
        state.hasDiscountOverride ||
        (state.activeParkedSaleId != null && state.activeParkedSaleId!.isNotEmpty) ||
        (creditLimitApprovalToken != null && creditLimitApprovalToken.trim().isNotEmpty);

    if (forceOffline && requiresOnlineOnly) {
      state = state.copyWith(
        lastStatusMessage: 'Credit sales, parked drafts, and Manager PIN overrides require a live online connection.',
      );
      return null;
    }

    Decimal tendered;
    Decimal changeDue = Decimal.zero;

    if (hasSplit) {
      tendered = state.splitTendersTotal;
      if (isWalkIn && tendered < totals.grandTotal) {
        state = state.copyWith(
          lastStatusMessage: 'Walk-in sales require split tenders to cover the full grand total.',
        );
        return null;
      }
      if (!isCredit && tendered < totals.grandTotal) {
        state = state.copyWith(
          lastStatusMessage: 'Split payments are less than grand total. Enable Credit Sale for partial AR or add remaining tender.',
        );
        return null;
      }
      changeDue = PosCartCalculator.calculateChangeDue(
        grandTotal: totals.grandTotal,
        amountTenderedRaw: tendered.toString(),
      );
    } else if (isCredit) {
      final entered = MoneyFormatter.tryParse(amountTenderedRaw);
      tendered = (entered != null && entered > Decimal.zero) ? entered : Decimal.zero;
      changeDue = PosCartCalculator.calculateChangeDue(
        grandTotal: totals.grandTotal,
        amountTenderedRaw: tendered.toString(),
      );
    } else {
      tendered = MoneyFormatter.tryParse(amountTenderedRaw) ?? totals.grandTotal;
      if (tendered < totals.grandTotal) {
        state = state.copyWith(lastStatusMessage: 'Amount tendered is less than the grand total.');
        return null;
      }
      changeDue = PosCartCalculator.calculateChangeDue(
        grandTotal: totals.grandTotal,
        amountTenderedRaw: tendered.toString(),
      );
    }

    // Build effective split payments for partial credit down-payment when single method entered
    final effectiveSplits = hasSplit
        ? state.splitTenders
        : (isCredit && tendered > Decimal.zero)
        ? <PosPaymentTender>[
            PosPaymentTender(
              paymentMethod: state.paymentMethod,
              amount: (tendered > totals.grandTotal ? totals.grandTotal : tendered).toString(),
            ),
          ]
        : const <PosPaymentTender>[];

    state = state.copyWith(isCheckingOut: true, clearStatus: true);
    try {
      final local = ref.read(posLocalStoreProvider);
      final offlineReceiptNo = await local.nextOfflineReceiptNumber(
        tenantId: session.tenantId,
        branchId: branchId,
      );
      final lines = <OfflineQueuedSaleLine>[
        for (var i = 0; i < state.cart.length; i++)
          OfflineQueuedSaleLine(
            productId: state.cart[i].product.productId,
            productName: state.cart[i].product.name,
            unitId: state.cart[i].unit.unitId,
            unitCode: state.cart[i].unit.unitCode,
            quantity: state.cart[i].quantity,
            baseQuantity: totals.baseQuantities[i].toString(),
            unitPrice: state.cart[i].unitPrice,
            lineTotal: totals.lineTotals[i].toString(),
            discountType: state.cart[i].discountType,
            discountValue: state.cart[i].discountValue,
            itemDiscountAmount: i < totals.lineDiscountAmounts.length
                ? totals.lineDiscountAmounts[i].toString()
                : '0',
          ),
      ];

      var saleRecord = OfflineQueuedSale(
        idempotencyKey: _uuid.v4(),
        offlineReceiptNumber: offlineReceiptNo,
        branchId: branchId,
        customerId: customerId,
        customerName: customerName,
        cashierName: session.fullName,
        soldAtIso: DateTime.now().toUtc().toIso8601String(),
        paymentMethod: hasSplit ? state.splitTenders.first.paymentMethod : state.paymentMethod,
        subtotal: totals.subtotal.toString(),
        discountAmount: totals.discountAmount.toString(),
        taxAmount: totals.taxAmount.toString(),
        grandTotal: totals.grandTotal.toString(),
        amountTendered: tendered.toString(),
        changeDue: changeDue.toString(),
        lines: lines,
        discountType: state.discountType,
        discountValue: state.discountValue,
        splitPayments: effectiveSplits,
        isCreditSale: isCredit,
        parkedSaleId: state.activeParkedSaleId,
        discountOverrideToken: state.activeDiscountOverrideToken,
        creditLimitApprovalToken: creditLimitApprovalToken,
      );

      String statusMsg;
      if (!forceOffline && customerId != 'walk-in-offline') {
        try {
          final synced = await ref.read(posRemoteRepositoryProvider).submitCheckout(saleRecord);
          if (!_isStillActiveTenant(session.tenantId)) return null;
          saleRecord = saleRecord.copyWith(
            status: OfflineSaleStatus.synced,
            syncedInvoiceNumber: synced.invoiceNumber,
            clearError: true,
            clearApprovalTokens: true,
          );
          statusMsg = 'Sale completed: ${synced.invoiceNumber}';
        } on PosApiException catch (err) {
          if (!_isStillActiveTenant(session.tenantId)) return null;
          if (!err.isNetworkOffline) {
            if (err.code == 'CREDIT_LIMIT_EXCEEDED' && customer != null) {
              final projectedAr = err.detailForField('projectedTotalAr') ?? '';
              final creditLimit =
                  err.detailForField('creditLimit') ?? (customer.creditLimit ?? '0.00');
              if (_isStillActiveTenant(session.tenantId)) {
                state = state.copyWith(isCheckingOut: false, lastStatusMessage: err.message);
              }
              throw CreditLimitOverrideRequiredException(
                customerId: customer.id,
                customerName: customer.name,
                projectedTotalAr: projectedAr,
                creditLimit: creditLimit,
                message: err.message,
              );
            }
            if (err.code == 'CASHIER_SESSION_REQUIRED' ||
                err.code == 'CASHIER_SESSION_STALE_DATE' ||
                err.code == 'CASHIER_SESSION_DRAWER_MISMATCH') {
              if (_isStillActiveTenant(session.tenantId)) {
                state = state.copyWith(isCheckingOut: false, lastStatusMessage: err.message);
              }
              throw CashierShiftRequiredException(message: err.message, code: err.code);
            }
            if (_isStillActiveTenant(session.tenantId)) {
              state = state.copyWith(isCheckingOut: false, lastStatusMessage: err.message);
            }
            return null;
          }
          if (requiresOnlineOnly) {
            if (_isStillActiveTenant(session.tenantId)) {
              state = state.copyWith(
                isCheckingOut: false,
                lastStatusMessage: 'Connection lost. Credit sales, parked drafts, and Manager PIN overrides cannot be queued offline — reconnect to complete.',
              );
            }
            return null;
          }
          saleRecord = saleRecord.copyWith(
            status: OfflineSaleStatus.pending,
            lastError: err.message,
          );
          statusMsg = 'Saved offline (${saleRecord.offlineReceiptNumber}) — will sync when online.';
        } catch (err) {
          if (!_isStillActiveTenant(session.tenantId)) return null;
          if (requiresOnlineOnly) {
            if (_isStillActiveTenant(session.tenantId)) {
              state = state.copyWith(
                isCheckingOut: false,
                lastStatusMessage: 'Connection lost. Credit sales, parked drafts, and Manager PIN overrides cannot be queued offline — reconnect to complete.',
              );
            }
            return null;
          }
          saleRecord = saleRecord.copyWith(
            status: OfflineSaleStatus.pending,
            lastError: _safeErrorSummary(err),
          );
          statusMsg = 'Saved offline (${saleRecord.offlineReceiptNumber}) — will sync when online.';
        }
      } else {
        statusMsg = 'Saved offline (${saleRecord.offlineReceiptNumber}) — queued for cloud sync.';
      }

      if (!_isStillActiveTenant(session.tenantId)) return null;
      final nextCatalog = _deductLocalStock(state.catalog, lines);
      final nextOutbox = <OfflineQueuedSale>[saleRecord, ...state.outbox];

      await local.writeCatalog(tenantId: session.tenantId, branchId: branchId, items: nextCatalog);
      await local.writeOutbox(tenantId: session.tenantId, branchId: branchId, sales: nextOutbox);
      await local.upsertReceiptArchive(
        tenantId: session.tenantId,
        branchId: branchId,
        sale: saleRecord,
      );
      final nextArchive = await local.searchReceiptArchive(
        tenantId: session.tenantId,
        branchId: branchId,
      );

      final shouldPrint =
          printReceiptAfterSale ?? ref.read(posPreferencesProvider).autoPrintReceipts;
      if (shouldPrint && state.printerConfig.isConfigured) {
        await printReceipt(saleRecord);
      }

      if (!_isStillActiveTenant(session.tenantId)) return saleRecord;
      state = state.copyWith(
        catalog: nextCatalog,
        outbox: nextOutbox,
        receiptArchive: nextArchive,
        cart: const <PosCartLine>[],
        discountType: PosDiscountType.none,
        discountValue: '',
        clearDiscountOverride: true,
        splitTenders: const <PosPaymentTender>[],
        isCreditSale: false,
        clearParkedSaleId: true,
        isCheckingOut: false,
        lastStatusMessage: statusMsg,
      );

      return saleRecord;
    } finally {
      if (ref.mounted && state.isCheckingOut) {
        state = state.copyWith(isCheckingOut: false);
      }
    }
  }

  /// Alias for [syncOutbox] triggered manually from the Offline Outbox screen.
  Future<int> syncPendingOutbox({
    bool rethrowOnError = false,
    bool refreshInventoryAfterSync = false,
  }) => syncOutbox(
    rethrowOnError: rethrowOnError,
    refreshInventoryAfterSync: refreshInventoryAfterSync,
  );

  /// Replays all pending/failed offline sales chronologically in batches of up to 50
  /// via `POST /api/v1/sales/offline-sync` using their original `idempotencyKey`.
  Future<int> syncOutbox({
    bool rethrowOnError = false,
    bool refreshInventoryAfterSync = false,
  }) async {
    final session = ref.read(staffAuthControllerProvider).asData?.value;
    if (session == null || !session.isStaff || state.isSyncingOutbox) return 0;

    final branchId = _currentBranchId(session.branchId);
    final updated = List<OfflineQueuedSale>.of(state.outbox);
    final pendingIndices = <int>[
      for (var i = 0; i < updated.length; i++)
        if (updated[i].isPendingOrFailed) i,
    ];
    if (pendingIndices.isEmpty) {
      state = state.copyWith(lastStatusMessage: 'No offline sales pending sync.');
      return 0;
    }

    // Sort chronologically oldest-first so stock deductions reflect counter order.
    pendingIndices.sort((a, b) => updated[a].soldAtIso.compareTo(updated[b].soldAtIso));

    state = state.copyWith(
      isSyncingOutbox: true,
      syncOutboxProgressCurrent: 0,
      syncOutboxProgressTotal: pendingIndices.length,
      clearStatus: true,
    );

    final local = ref.read(posLocalStoreProvider);
    var syncedCount = 0;
    var oversoldCount = 0;
    var rejectedCount = 0;
    var processedCount = 0;
    Object? lastFailure;

    for (
      var offset = 0;
      offset < pendingIndices.length;
      offset += RemotePosRepository.maxOfflineSyncBatchSize
    ) {
      final end = offset + RemotePosRepository.maxOfflineSyncBatchSize > pendingIndices.length
          ? pendingIndices.length
          : offset + RemotePosRepository.maxOfflineSyncBatchSize;
      final chunkIndices = pendingIndices.sublist(offset, end);

      final chunkSales = <OfflineQueuedSale>[];
      final indexByIdempotency = <String, int>{};
      final indexByReceipt = <String, int>{};

      for (final idx in chunkIndices) {
        final item = updated[idx];
        final effective = (item.customerId == 'walk-in-offline' && state.walkInCustomerId != null)
            ? OfflineQueuedSale(
                idempotencyKey: item.idempotencyKey,
                offlineReceiptNumber: item.offlineReceiptNumber,
                branchId: item.branchId,
                customerId: state.walkInCustomerId!,
                customerName: item.customerName,
                cashierName: item.cashierName,
                soldAtIso: item.soldAtIso,
                paymentMethod: item.paymentMethod,
                subtotal: item.subtotal,
                discountAmount: item.discountAmount,
                taxAmount: item.taxAmount,
                grandTotal: item.grandTotal,
                amountTendered: item.amountTendered,
                changeDue: item.changeDue,
                lines: item.lines,
                discountType: item.discountType,
                discountValue: item.discountValue,
                splitPayments: item.splitPayments,
                isCreditSale: item.isCreditSale,
                parkedSaleId: item.parkedSaleId,
                status: item.status,
                syncedInvoiceNumber: item.syncedInvoiceNumber,
                lastError: item.lastError,
                reconciliationStatus: item.reconciliationStatus,
                isLateOfflineSync: item.isLateOfflineSync,
                oversoldItems: item.oversoldItems,
              )
            : item;
        updated[idx] = effective;
        chunkSales.add(effective);
        indexByIdempotency[effective.idempotencyKey] = idx;
        indexByReceipt[effective.offlineReceiptNumber] = idx;
      }

      try {
        final batchResponse = await ref
            .read(posRemoteRepositoryProvider)
            .submitOfflineSyncBatch(chunkSales);
        if (!_isStillActiveTenant(session.tenantId)) return syncedCount;

        final matchedIndices = <int>{};
        for (final result in batchResponse.results) {
          final targetIdx =
              indexByIdempotency[result.idempotencyKey] ??
              indexByReceipt[result.offlineReceiptNumber];
          if (targetIdx == null) continue;
          matchedIndices.add(targetIdx);

          final current = updated[targetIdx];
          switch (result.status) {
            case OfflineSyncSaleOutcomeStatus.synced:
            case OfflineSyncSaleOutcomeStatus.alreadySynced:
              updated[targetIdx] = current.copyWith(
                status: OfflineSaleStatus.synced,
                syncedInvoiceNumber: result.invoiceNumber ?? current.syncedInvoiceNumber,
                reconciliationStatus: result.reconciliationStatus ?? 'NONE',
                isLateOfflineSync: result.isLateOfflineSync,
                oversoldItems: const <OfflineOversoldItem>[],
                clearError: true,
                clearApprovalTokens: true,
              );
              syncedCount += 1;
            case OfflineSyncSaleOutcomeStatus.syncedOversold:
              updated[targetIdx] = current.copyWith(
                status: OfflineSaleStatus.oversoldReview,
                syncedInvoiceNumber: result.invoiceNumber ?? current.syncedInvoiceNumber,
                reconciliationStatus: result.reconciliationStatus ?? 'OVERSOLD_OFFLINE',
                isLateOfflineSync: result.isLateOfflineSync,
                oversoldItems: result.oversoldItems,
                clearError: true,
                clearApprovalTokens: true,
              );
              syncedCount += 1;
              oversoldCount += 1;
            case OfflineSyncSaleOutcomeStatus.rejected:
              final errText =
                  result.errorMessage ?? result.errorCode ?? 'Rejected by server reconciliation.';
              updated[targetIdx] = current.copyWith(
                status: OfflineSaleStatus.failed,
                lastError: sanitizeLogText(errText),
              );
              rejectedCount += 1;
          }
        }

        // If any sent item was omitted by the server response, mark retryable cleanly.
        for (final idx in chunkIndices) {
          if (!matchedIndices.contains(idx)) {
            updated[idx] = updated[idx].copyWith(
              status: OfflineSaleStatus.failed,
              lastError: 'Server response omitted this sale; please retry sync.',
            );
            rejectedCount += 1;
          }
        }
      } catch (err) {
        if (!_isStillActiveTenant(session.tenantId)) return syncedCount;
        lastFailure = err;
        final errSummary = _safeErrorSummary(err);
        for (final idx in chunkIndices) {
          updated[idx] = updated[idx].copyWith(
            status: OfflineSaleStatus.failed,
            lastError: errSummary,
          );
          rejectedCount += 1;
        }
      }

      if (!_isStillActiveTenant(session.tenantId)) return syncedCount;
      if (branchId.isNotEmpty) {
        for (final idx in chunkIndices) {
          await local.upsertReceiptArchive(
            tenantId: session.tenantId,
            branchId: branchId,
            sale: updated[idx],
          );
        }
      }

      processedCount += chunkIndices.length;
      if (_isStillActiveTenant(session.tenantId)) {
        state = state.copyWith(
          outbox: List<OfflineQueuedSale>.of(updated),
          syncOutboxProgressCurrent: processedCount,
          syncOutboxProgressTotal: pendingIndices.length,
        );
      }
    }

    if (!_isStillActiveTenant(session.tenantId)) return syncedCount;
    var refreshedArchive = state.receiptArchive;
    if (branchId.isNotEmpty) {
      await local.writeOutbox(tenantId: session.tenantId, branchId: branchId, sales: updated);
      refreshedArchive = await local.searchReceiptArchive(
        tenantId: session.tenantId,
        branchId: branchId,
      );
    }

    final String statusMessage;
    if (syncedCount > 0 && oversoldCount > 0) {
      statusMessage =
          'Synced $syncedCount sale(s) ($oversoldCount need oversold stock review${rejectedCount > 0 ? ', $rejectedCount failed' : ''}).';
    } else if (syncedCount > 0) {
      statusMessage =
          'Synced $syncedCount offline sale(s) to cloud${rejectedCount > 0 ? ' ($rejectedCount failed)' : ''}.';
    } else {
      statusMessage = rejectedCount > 0
          ? '$rejectedCount offline sale(s) could not sync. Check details and retry.'
          : 'No offline sales synced yet.';
    }

    if (_isStillActiveTenant(session.tenantId)) {
      state = state.copyWith(
        outbox: updated,
        receiptArchive: refreshedArchive,
        isSyncingOutbox: false,
        syncOutboxProgressCurrent: 0,
        syncOutboxProgressTotal: 0,
        lastStatusMessage: statusMessage,
      );
    }

    if (refreshInventoryAfterSync && syncedCount > 0 && _isStillActiveTenant(session.tenantId)) {
      try {
        await syncCatalog();
      } catch (_) {
        // Non-fatal: outbox reconciliation already succeeded.
      }
    }

    if (rethrowOnError && lastFailure != null) {
      Error.throwWithStackTrace(lastFailure, StackTrace.current);
    }
    return syncedCount;
  }

  /// Searches the local SQLite offline receipt archive (100% offline).
  Future<List<OfflineQueuedSale>> searchReceiptArchive(String query, {int limit = 100}) async {
    final session = ref.read(staffAuthControllerProvider).asData?.value;
    if (session == null || !session.isStaff) return const <OfflineQueuedSale>[];
    final branchId = _currentBranchId(session.branchId);
    if (branchId.isEmpty) return const <OfflineQueuedSale>[];
    return ref
        .read(posLocalStoreProvider)
        .searchReceiptArchive(
          tenantId: session.tenantId,
          branchId: branchId,
          query: query,
          limit: limit,
        );
  }

  /// Safely clears ONLY local catalog, customer, and sync-cursor caches while
  /// preserving `outbox_sales`, `receipt_archive`, and `printer_config` 100%.
  Future<void> clearLocalCatalogCache() async {
    final session = ref.read(staffAuthControllerProvider).asData?.value;
    if (session == null || !session.isStaff) return;
    final branchId = _currentBranchId(session.branchId);
    final local = ref.read(posLocalStoreProvider);
    await local.clearCatalogAndCustomerCache(
      tenantId: session.tenantId,
      branchId: branchId.isNotEmpty ? branchId : null,
    );
    if (!ref.mounted) return;
    state = state.copyWith(
      catalog: const <PosCatalogItem>[],
      customers: const <PosCustomer>[],
      clearLastDeltaSyncedAt: true,
      lastStatusMessage: 'Local catalog cache cleared. Reloading fresh catalog...',
    );
    await syncCatalog(forceFullSync: true);
  }

  Future<void> savePrinterConfig(ThermalPrinterConfig config) async {
    await ref.read(posLocalStoreProvider).writePrinterConfig(config);
    state = state.copyWith(printerConfig: config, lastStatusMessage: 'Printer settings saved.');
  }

  Future<List<BluetoothPrinterDevice>> discoverBluetoothPrinters() async {
    final transport = ref.read(posPrinterTransportProvider);
    if (transport is BluetoothPrinterDiscovery) {
      return (transport as BluetoothPrinterDiscovery).listPairedDevices();
    }
    return const <BluetoothPrinterDevice>[];
  }

  Future<ThermalPrintResult> testPrint() async {
    final session = ref.read(staffAuthControllerProvider).asData?.value;
    final encoder = EscPosReceiptEncoder(
      paperWidth: state.printerConfig.paperWidthMm == 58
          ? ThermalPaperWidth.mm58
          : ThermalPaperWidth.mm80,
    );
    final bytes = encoder.encodeTestTicket(
      shopName: state.shopProfile?.name.isNotEmpty == true
          ? state.shopProfile!.name
          : (session?.shopName ?? 'Vela POS'),
      printerLabel: state.printerConfig.displayLabel,
    );
    final result = await ref
        .read(posPrinterTransportProvider)
        .sendBytes(config: state.printerConfig, bytes: bytes);
    state = state.copyWith(lastStatusMessage: result.message);
    return result;
  }

  /// Prints any [EscPosReceiptDocument] (counter sales or Stage 4 invoice reprints),
  /// automatically switching to Myanmar Unicode `GS v 0` bitmap mode when enabled
  /// and non-ASCII text is detected.
  Future<ThermalPrintResult> printEscPosDocument(
    EscPosReceiptDocument doc, {
    bool openCashDrawer = false,
  }) async {
    final paperWidth = state.printerConfig.paperWidthMm == 58
        ? ThermalPaperWidth.mm58
        : ThermalPaperWidth.mm80;
    final useBitmap =
        state.printerConfig.preferBitmapForMyanmar &&
        EscPosReceiptEncoder.containsMyanmarOrNonAscii(doc);

    Uint8List bytes;
    if (useBitmap) {
      try {
        bytes = await const EscPosBitmapRenderer().renderReceiptToEscPos(
          doc,
          paperWidth: paperWidth,
          openCashDrawer: openCashDrawer,
        );
      } catch (_) {
        bytes = EscPosReceiptEncoder(paperWidth: paperWidth)
            .encodeReceipt(doc, openCashDrawer: openCashDrawer);
      }
    } else {
      bytes = EscPosReceiptEncoder(paperWidth: paperWidth)
          .encodeReceipt(doc, openCashDrawer: openCashDrawer);
    }

    final result = await ref
        .read(posPrinterTransportProvider)
        .sendBytes(config: state.printerConfig, bytes: bytes);
    if (ref.mounted) {
      state = state.copyWith(lastStatusMessage: result.message);
    }
    return result;
  }

  Future<ThermalPrintResult> printReceipt(OfflineQueuedSale sale) async {
    final session = ref.read(staffAuthControllerProvider).asData?.value;
    final currency = session?.defaultCurrency ?? 'MMK';
    final scale = session?.currencyScale ?? 0;
    final profile = state.shopProfile;

    final splitLines = sale.splitPayments
        .map(
          (t) => EscPosPaymentLine(
            methodLabel: t.paymentMethod.label,
            amountLabel: MoneyFormatter.formatMoney(t.amount, scale: scale, currency: currency),
            referenceNo: t.referenceNo,
          ),
        )
        .toList(growable: false);

    final doc = EscPosReceiptDocument(
      shopName: profile?.name.isNotEmpty == true
          ? profile!.name
          : (session?.shopName ?? 'Vela POS'),
      shopPhone: profile?.phone,
      shopAddress: profile?.address,
      documentNumber: sale.syncedInvoiceNumber ?? sale.offlineReceiptNumber,
      isOfflineReceipt: !sale.isSyncedOrOversold,
      issuedAtLabel: DateFormatter.formatDateTime(sale.soldAtIso),
      cashierName: sale.cashierName,
      customerName: sale.customerName,
      lines: sale.lines
          .map((l) {
            String? itemDiscNote;
            if (MoneyFormatter.isGreaterThanZero(l.itemDiscountAmount)) {
              final formattedAmt = MoneyFormatter.formatMoney(
                l.itemDiscountAmount,
                scale: scale,
                currency: currency,
              );
              itemDiscNote =
                  l.discountType == PosDiscountType.percentage && l.discountValue.trim().isNotEmpty
                  ? 'Disc (${l.discountValue.trim()}%): -$formattedAmt'
                  : 'Disc: -$formattedAmt';
            }
            return EscPosReceiptLine(
              name: l.productName,
              quantityLabel: '${l.quantity} ${l.unitCode}',
              unitPriceLabel: MoneyFormatter.formatMoney(
                l.unitPrice,
                scale: scale,
                currency: currency,
              ),
              lineTotalLabel: MoneyFormatter.formatMoney(
                l.lineTotal,
                scale: scale,
                currency: currency,
              ),
              discountNote: itemDiscNote,
            );
          })
          .toList(growable: false),
      subtotalLabel: MoneyFormatter.formatMoney(sale.subtotal, scale: scale, currency: currency),
      discountLabel: MoneyFormatter.isGreaterThanZero(sale.discountAmount)
          ? MoneyFormatter.formatMoney(sale.discountAmount, scale: scale, currency: currency)
          : null,
      taxLabel: MoneyFormatter.isGreaterThanZero(sale.taxAmount)
          ? MoneyFormatter.formatMoney(sale.taxAmount, scale: scale, currency: currency)
          : null,
      grandTotalLabel: MoneyFormatter.formatMoney(
        sale.grandTotal,
        scale: scale,
        currency: currency,
      ),
      paymentMethodLabel: sale.isCreditSale
          ? 'Credit (AR)'
          : (splitLines.isNotEmpty ? 'Split' : sale.paymentMethod.label),
      amountTenderedLabel: MoneyFormatter.formatMoney(
        sale.amountTendered,
        scale: scale,
        currency: currency,
      ),
      changeDueLabel: MoneyFormatter.isGreaterThanZero(sale.changeDue)
          ? MoneyFormatter.formatMoney(sale.changeDue, scale: scale, currency: currency)
          : null,
      splitPayments: splitLines,
      footerNote: profile?.formattedReceiptFooter,
    );

    final includesCash = sale.splitPayments.isNotEmpty
        ? sale.splitPayments.any((p) => p.paymentMethod == PosPaymentMethod.cash)
        : (!sale.isCreditSale && sale.paymentMethod == PosPaymentMethod.cash);

    return printEscPosDocument(
      doc,
      openCashDrawer: state.printerConfig.autoOpenCashDrawer && includesCash,
    );
  }

  String _safeErrorSummary(Object error) {
    if (error is PosApiException && error.message.trim().isNotEmpty) {
      return sanitizeLogText(error.message.trim());
    }
    final firstLine = error.toString().split(RegExp(r'[\r\n]+')).first.trim();
    final sanitized = sanitizeLogText(firstLine).trim();
    if (sanitized.isEmpty) {
      return 'Request could not be completed. Please try again.';
    }
    return sanitized.length <= 200 ? sanitized : '${sanitized.substring(0, 197)}...';
  }

  List<PosCatalogItem> _deductLocalStock(
    List<PosCatalogItem> catalog,
    List<OfflineQueuedSaleLine> lines,
  ) {
    final deductionByProduct = <String, Decimal>{};
    for (final line in lines) {
      deductionByProduct[line.productId] =
          (deductionByProduct[line.productId] ?? Decimal.zero) +
          MoneyFormatter.parseOrZero(line.baseQuantity);
    }
    return catalog
        .map((item) {
          final deducted = deductionByProduct[item.productId];
          if (deducted == null) return item;
          final remaining = MoneyFormatter.parseOrZero(item.availableStock) - deducted;
          return item.copyWith(availableStock: remaining.toString());
        })
        .toList(growable: false);
  }
}

final posWorkspaceControllerProvider = NotifierProvider<PosWorkspaceController, PosWorkspaceState>(
  PosWorkspaceController.new,
);
