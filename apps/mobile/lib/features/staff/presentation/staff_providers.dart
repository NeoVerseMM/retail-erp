import 'dart:async';

import 'package:decimal/decimal.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:uuid/uuid.dart';

import '../../../core/di/core_providers.dart';
import '../../../core/errors/app_failure.dart';
import '../../../core/format/myanmar_search.dart';
import '../../../core/l10n/app_l10n.dart';
import '../../../core/money/money_formatter.dart';
import '../../../core/offline/offline_checkout_queue.dart';
import '../../../core/preferences/preferences_controller.dart';
import '../../auth/domain/auth_models.dart';
import '../../auth/presentation/auth_controller.dart';
import '../domain/staff_models.dart';

enum PosPaymentOption {
  cash('CASH', 'Cash'),
  bankTransfer('BANK_TRANSFER', 'Bank Transfer'),
  card('CARD', 'Card'),
  other('OTHER', 'Other'),
  creditAccount('CREDIT_ACCOUNT', 'Credit (AR)');

  const PosPaymentOption(this.apiValue, this.label);

  final String apiValue;
  final String label;

  String localizedLabel(AppL10n l10n) => l10n.paymentOptionLabel(apiValue);
}

@immutable
class PosCashTenderSummary {
  const PosCashTenderSummary({
    required this.isValid,
    this.tendered,
    this.changeDue,
    this.balanceDue,
  });

  final bool isValid;
  final Decimal? tendered;
  final Decimal? changeDue;
  final Decimal? balanceDue;
}

/// Computes exact [Decimal] change due or remaining shortfall for optional cash tendered display.
PosCashTenderSummary calculatePosCashTender({
  required String grandTotal,
  required String tenderedInput,
}) {
  final trimmed = tenderedInput.replaceAll(',', '').trim();
  if (trimmed.isEmpty) {
    return const PosCashTenderSummary(isValid: false);
  }
  final parsedTender = MoneyFormatter.tryParse(trimmed);
  final parsedTotal = MoneyFormatter.tryParse(grandTotal);
  if (parsedTender == null || parsedTotal == null || parsedTender < Decimal.zero) {
    return const PosCashTenderSummary(isValid: false);
  }
  if (parsedTender >= parsedTotal) {
    return PosCashTenderSummary(
      isValid: true,
      tendered: parsedTender,
      changeDue: parsedTender - parsedTotal,
      balanceDue: Decimal.zero,
    );
  }
  return PosCashTenderSummary(
    isValid: true,
    tendered: parsedTender,
    changeDue: Decimal.zero,
    balanceDue: parsedTotal - parsedTender,
  );
}

bool _matchesCategory(StaffProduct product, StaffCategory category) {
  if (product.categoryId != null && product.categoryId!.isNotEmpty) {
    return product.categoryId == category.id;
  }
  final target = normalizeMyanmarSearchText(category.name);
  final targetSecondary = normalizeMyanmarSearchText(category.nameSecondary ?? '');
  final prodCat = normalizeMyanmarSearchText(product.categoryName ?? '');
  final prodCatSec = normalizeMyanmarSearchText(product.categoryNameSecondary ?? '');
  if (prodCat.isEmpty && prodCatSec.isEmpty) {
    return false;
  }
  return (target.isNotEmpty && (prodCat == target || prodCatSec == target)) ||
      (targetSecondary.isNotEmpty && (prodCat == targetSecondary || prodCatSec == targetSecondary));
}

List<StaffProduct> filterStaffProducts(
  List<StaffProduct> products,
  String query, {
  StaffCategory? category,
}) {
  final hasQuery = query.trim().isNotEmpty;
  if (!hasQuery && category == null) {
    return products;
  }
  return products
      .where((product) {
        if (category != null && !_matchesCategory(product, category)) {
          return false;
        }
        if (!hasQuery) {
          return true;
        }
        return buildMyanmarSearchMatch(query, <String?>[
          product.name,
          product.nameSecondary,
          product.sku,
          product.barcode,
          product.categoryName,
          product.categoryNameSecondary,
          product.brandName,
          product.brandNameSecondary,
        ]);
      })
      .toList(growable: false);
}

List<InventoryBalanceItem> filterInventoryBalances(
  List<InventoryBalanceItem> items,
  String query, {
  String? branchId,
  bool lowStockOnly = false,
  Map<String, StaffProduct> productsById = const <String, StaffProduct>{},
}) {
  return items
      .where((item) {
        if (branchId != null && branchId.isNotEmpty && item.branchId != branchId) {
          return false;
        }
        if (lowStockOnly && !item.isLowStock) {
          return false;
        }
        if (query.trim().isEmpty) {
          return true;
        }
        final linkedProduct = productsById[item.productId];
        return buildMyanmarSearchMatch(query, <String?>[
          item.productName,
          item.productNameSecondary,
          linkedProduct?.nameSecondary,
          item.sku,
          linkedProduct?.barcode,
          item.branchName,
          item.branchNameSecondary,
          item.branchCode,
        ]);
      })
      .toList(growable: false);
}

class _StaffCatalogCache {
  final Map<String, List<StaffProduct>> byScope = <String, List<StaffProduct>>{};
}

class _StaffInventoryCache {
  final Map<String, List<InventoryBalanceItem>> byKey = <String, List<InventoryBalanceItem>>{};

  void clearScope(String scopeKey) {
    byKey.removeWhere((key, _) => key.startsWith('$scopeKey|'));
  }
}

final _staffCatalogCacheProvider = Provider<_StaffCatalogCache>((ref) => _StaffCatalogCache());
final _staffInventoryCacheProvider = Provider<_StaffInventoryCache>(
  (ref) => _StaffInventoryCache(),
);

({String tenantId, String userId})? _scopeFromSession(AuthSession? session) {
  if (session == null || session.actorType != AppActorType.staff) {
    return null;
  }
  final tenantId = session.tenant?.id ?? '';
  final userId = session.user.id;
  if (tenantId.isEmpty || userId.isEmpty) {
    return null;
  }
  return (tenantId: tenantId, userId: userId);
}

({String tenantId, String userId})? _activeStaffScope(Ref ref) {
  return ref.watch(
    authControllerProvider.select((async) => _scopeFromSession(async.asData?.value)),
  );
}

({String tenantId, String userId})? _readActiveStaffScope(Ref ref) {
  final session = ref.read(authControllerProvider).asData?.value;
  return _scopeFromSession(session);
}

String _staffScopeKey(Ref ref) {
  final scope = _activeStaffScope(ref);
  if (scope == null) {
    return 'none';
  }
  return '${scope.tenantId}:${scope.userId}';
}

String _readStaffScopeKey(Ref ref) {
  final scope = _readActiveStaffScope(ref);
  if (scope == null) {
    return 'none';
  }
  return '${scope.tenantId}:${scope.userId}';
}

class StaffSelectedBranchNotifier extends Notifier<String?> {
  @override
  String? build() {
    _staffScopeKey(ref);
    return null;
  }

  void select(String? branchId) {
    state = branchId;
  }
}

final staffSelectedBranchIdProvider = NotifierProvider<StaffSelectedBranchNotifier, String?>(
  StaffSelectedBranchNotifier.new,
);

class StaffProductSearchNotifier extends Notifier<String> {
  @override
  String build() {
    _staffScopeKey(ref);
    return '';
  }

  void setQuery(String query) {
    state = query;
  }
}

final staffProductSearchProvider = NotifierProvider<StaffProductSearchNotifier, String>(
  StaffProductSearchNotifier.new,
);

class StaffInventorySearchNotifier extends Notifier<String> {
  @override
  String build() {
    _staffScopeKey(ref);
    return '';
  }

  void setQuery(String query) {
    state = query;
  }
}

final staffInventorySearchProvider = NotifierProvider<StaffInventorySearchNotifier, String>(
  StaffInventorySearchNotifier.new,
);

class StaffLowStockOnlyNotifier extends Notifier<bool> {
  @override
  bool build() {
    _staffScopeKey(ref);
    return false;
  }

  void setLowStockOnly(bool value) {
    state = value;
  }
}

final staffLowStockOnlyProvider = NotifierProvider<StaffLowStockOnlyNotifier, bool>(
  StaffLowStockOnlyNotifier.new,
);

class StaffInvoiceStatusFilterNotifier extends Notifier<String?> {
  @override
  String? build() {
    _staffScopeKey(ref);
    return null;
  }

  void setStatus(String? status) {
    state = status;
  }
}

final staffInvoiceStatusFilterProvider =
    NotifierProvider<StaffInvoiceStatusFilterNotifier, String?>(
      StaffInvoiceStatusFilterNotifier.new,
    );

class StaffSelectedCategoryIdNotifier extends Notifier<String?> {
  @override
  String? build() {
    _staffScopeKey(ref);
    return null;
  }

  void select(String? categoryId) {
    state = categoryId;
  }
}

final staffSelectedCategoryIdProvider = NotifierProvider<StaffSelectedCategoryIdNotifier, String?>(
  StaffSelectedCategoryIdNotifier.new,
);

final staffShopProfileProvider = FutureProvider.autoDispose<StaffShopProfile?>((ref) async {
  _staffScopeKey(ref);
  try {
    return await ref.read(staffRepositoryProvider).getShopProfile();
  } catch (_) {
    return null;
  }
});

final staffCategoriesProvider = FutureProvider.autoDispose<List<StaffCategory>>((ref) async {
  _staffScopeKey(ref);
  try {
    final items = await ref.read(staffRepositoryProvider).listCategories();
    return items.where((c) => c.isActive).toList(growable: false);
  } catch (_) {
    return const <StaffCategory>[];
  }
});

final staffBranchesProvider = FutureProvider.autoDispose<List<StaffBranch>>((ref) async {
  _staffScopeKey(ref);
  return ref.read(staffRepositoryProvider).listBranches();
});

final staffProductsProvider = FutureProvider.autoDispose<List<StaffProduct>>((ref) async {
  final scopeKey = _staffScopeKey(ref);
  final search = ref.watch(staffProductSearchProvider);
  final selectedCategoryId = ref.watch(staffSelectedCategoryIdProvider);
  final categories = ref.watch(staffCategoriesProvider).asData?.value ?? const <StaffCategory>[];
  StaffCategory? selectedCategory;
  if (selectedCategoryId != null && selectedCategoryId.isNotEmpty) {
    for (final cat in categories) {
      if (cat.id == selectedCategoryId) {
        selectedCategory = cat;
        break;
      }
    }
  }

  final cache = ref.read(_staffCatalogCacheProvider);
  final repo = ref.read(staffRepositoryProvider);

  try {
    final items = await repo.listProducts(search: search);
    if (search.trim().isEmpty) {
      cache.byScope[scopeKey] = items;
      return filterStaffProducts(items, search, category: selectedCategory);
    }
    final filtered = filterStaffProducts(items, search, category: selectedCategory);
    if (filtered.isNotEmpty) {
      return filtered;
    }
    final cached = cache.byScope[scopeKey];
    if (cached != null) {
      return filterStaffProducts(cached, search, category: selectedCategory);
    }
    return filtered;
  } on NetworkFailure {
    final cached = cache.byScope[scopeKey];
    if (cached != null) {
      return filterStaffProducts(cached, search, category: selectedCategory);
    }
    rethrow;
  }
});

final staffCustomersProvider = FutureProvider.autoDispose<List<StaffCustomer>>((ref) async {
  _staffScopeKey(ref);
  return ref.read(staffRepositoryProvider).listCustomers();
});

final staffInventoryProvider = FutureProvider.autoDispose<List<InventoryBalanceItem>>((ref) async {
  final scopeKey = _staffScopeKey(ref);
  final branchId = ref.watch(staffSelectedBranchIdProvider);
  final search = ref.watch(staffInventorySearchProvider);
  final lowStockOnly = ref.watch(staffLowStockOnlyProvider);
  final invCache = ref.read(_staffInventoryCacheProvider);
  final catalogCache = ref.read(_staffCatalogCacheProvider);
  final repo = ref.read(staffRepositoryProvider);

  final cacheKey = '$scopeKey|${branchId ?? ''}|$lowStockOnly';
  final cachedProducts = catalogCache.byScope[scopeKey] ?? const <StaffProduct>[];
  final productsById = <String, StaffProduct>{for (final p in cachedProducts) p.id: p};

  try {
    final items = await repo.listInventory(
      branchId: branchId,
      search: search,
      lowStockOnly: lowStockOnly,
    );
    if (search.trim().isEmpty) {
      invCache.byKey[cacheKey] = items;
      return items;
    }
    final filtered = filterInventoryBalances(
      items,
      search,
      branchId: branchId,
      lowStockOnly: lowStockOnly,
      productsById: productsById,
    );
    if (filtered.isNotEmpty) {
      return filtered;
    }
    final cached = invCache.byKey[cacheKey];
    if (cached != null) {
      return filterInventoryBalances(
        cached,
        search,
        branchId: branchId,
        lowStockOnly: lowStockOnly,
        productsById: productsById,
      );
    }
    return filtered;
  } on NetworkFailure {
    final cached = invCache.byKey[cacheKey];
    if (cached != null) {
      return filterInventoryBalances(
        cached,
        search,
        branchId: branchId,
        lowStockOnly: lowStockOnly,
        productsById: productsById,
      );
    }
    rethrow;
  }
});

void invalidateStaffInventoryCache(WidgetRef ref) {
  final session = ref.read(authControllerProvider).asData?.value;
  final scope = _scopeFromSession(session);
  final scopeKey = scope == null ? 'none' : '${scope.tenantId}:${scope.userId}';
  ref.read(_staffInventoryCacheProvider).clearScope(scopeKey);
}

final staffInvoicesProvider = FutureProvider.autoDispose<List<StaffInvoiceSummary>>((ref) async {
  _staffScopeKey(ref);
  final status = ref.watch(staffInvoiceStatusFilterProvider);
  return ref.read(staffRepositoryProvider).listInvoices(status: status);
});

final staffInvoiceDetailProvider = FutureProvider.autoDispose.family<StaffInvoiceDetail, String>((
  ref,
  invoiceId,
) async {
  _staffScopeKey(ref);
  return ref.read(staffRepositoryProvider).getInvoiceDetail(invoiceId);
});

final staffReceiptsProvider = FutureProvider.autoDispose<List<StaffReceiptSummary>>((ref) async {
  _staffScopeKey(ref);
  return ref.read(staffRepositoryProvider).listReceipts();
});

final staffReceiptDetailProvider = FutureProvider.autoDispose.family<StaffReceiptDetail, String>((
  ref,
  receiptId,
) async {
  _staffScopeKey(ref);
  return ref.read(staffRepositoryProvider).getReceiptDetail(receiptId);
});

@immutable
class OfflineQueueState {
  const OfflineQueueState({
    this.items = const <QueuedCheckoutItem>[],
    this.isSyncing = false,
    this.statusMessage,
    this.errorMessage,
  });

  final List<QueuedCheckoutItem> items;
  final bool isSyncing;
  final String? statusMessage;
  final String? errorMessage;

  OfflineQueueState copyWith({
    List<QueuedCheckoutItem>? items,
    bool? isSyncing,
    String? statusMessage,
    String? errorMessage,
    bool clearStatus = false,
    bool clearError = false,
  }) => OfflineQueueState(
    items: items ?? this.items,
    isSyncing: isSyncing ?? this.isSyncing,
    statusMessage: clearStatus ? null : (statusMessage ?? this.statusMessage),
    errorMessage: clearError ? null : (errorMessage ?? this.errorMessage),
  );
}

class OfflineQueueController extends Notifier<OfflineQueueState> {
  @override
  OfflineQueueState build() {
    final scope = _activeStaffScope(ref);
    if (scope != null) {
      Future<void>.microtask(() => _loadScope(scope.tenantId, scope.userId));
    }
    return const OfflineQueueState();
  }

  Future<void> _loadScope(String tenantId, String userId) async {
    try {
      final items = await ref
          .read(offlineQueueProvider)
          .loadAll(tenantId: tenantId, userId: userId);
      if (!ref.mounted) {
        return;
      }
      state = state.copyWith(items: items, clearError: true);
    } catch (_) {
      // Ignore storage initialization failures in transient environments.
    }
  }

  Future<void> refresh() async {
    final scope = _readActiveStaffScope(ref);
    if (scope == null) {
      state = const OfflineQueueState();
      return;
    }
    await _loadScope(scope.tenantId, scope.userId);
  }

  Future<QueuedCheckoutItem?> enqueue({
    required String branchId,
    required String customerId,
    required String customerName,
    required String estimatedTotal,
    required List<QueuedCheckoutLine> items,
    required List<QueuedCheckoutPayment> payments,
    String? customerNameSecondary,
    String? idempotencyKey,
    String? notes,
    String? lastError,
  }) async {
    final scope = _readActiveStaffScope(ref);
    if (scope == null) {
      return null;
    }
    final created = await ref
        .read(offlineQueueProvider)
        .enqueue(
          tenantId: scope.tenantId,
          userId: scope.userId,
          branchId: branchId,
          customerId: customerId,
          customerName: customerName,
          customerNameSecondary: customerNameSecondary,
          estimatedTotal: estimatedTotal,
          items: items,
          payments: payments,
          idempotencyKey: idempotencyKey,
          notes: notes,
          lastError: lastError,
        );
    await _loadScope(scope.tenantId, scope.userId);
    return created;
  }

  Future<void> dismissItem(String idempotencyKey) async {
    final scope = _readActiveStaffScope(ref);
    if (scope == null) {
      return;
    }
    final remaining = await ref
        .read(offlineQueueProvider)
        .remove(tenantId: scope.tenantId, userId: scope.userId, idempotencyKey: idempotencyKey);
    state = state.copyWith(items: remaining, clearError: true, clearStatus: true);
  }

  Future<void> syncAll() async {
    final scope = _readActiveStaffScope(ref);
    if (scope == null || state.isSyncing) {
      return;
    }
    final pending = List<QueuedCheckoutItem>.from(state.items);
    if (pending.isEmpty) {
      return;
    }

    final l10n = AppL10n.forLocale(ref.read(preferencesControllerProvider).locale);
    state = state.copyWith(isSyncing: true, clearError: true, clearStatus: true);
    final queue = ref.read(offlineQueueProvider);
    final repo = ref.read(staffRepositoryProvider);
    var syncedCount = 0;
    String? failureMessage;

    for (final item in pending) {
      try {
        await repo.checkout(idempotencyKey: item.idempotencyKey, payload: item.toCheckoutPayload());
        await queue.remove(
          tenantId: scope.tenantId,
          userId: scope.userId,
          idempotencyKey: item.idempotencyKey,
        );
        syncedCount += 1;
      } on NetworkFailure catch (failure) {
        await queue.markAttemptFailed(
          tenantId: scope.tenantId,
          userId: scope.userId,
          idempotencyKey: item.idempotencyKey,
          errorMessage: failure.message,
        );
        failureMessage = failure.message;
        break;
      } on AppFailure catch (failure) {
        await queue.markAttemptFailed(
          tenantId: scope.tenantId,
          userId: scope.userId,
          idempotencyKey: item.idempotencyKey,
          errorMessage: failure.message,
        );
        failureMessage ??= failure.message;
      } catch (_) {
        await queue.markAttemptFailed(
          tenantId: scope.tenantId,
          userId: scope.userId,
          idempotencyKey: item.idempotencyKey,
          errorMessage: l10n.unexpectedQueueSyncError,
        );
        failureMessage ??= l10n.unexpectedQueueSyncError;
      }
    }

    final remaining = await queue.loadAll(tenantId: scope.tenantId, userId: scope.userId);
    if (syncedCount > 0) {
      ref.read(_staffInventoryCacheProvider).clearScope(_readStaffScopeKey(ref));
      ref.invalidate(staffInventoryProvider);
      ref.invalidate(staffInvoicesProvider);
      ref.invalidate(staffReceiptsProvider);
    }

    state = OfflineQueueState(
      items: remaining,
      isSyncing: false,
      statusMessage: syncedCount > 0 ? l10n.syncedQueuedMessage(syncedCount) : null,
      errorMessage: failureMessage,
    );
  }
}

final offlineQueueControllerProvider = NotifierProvider<OfflineQueueController, OfflineQueueState>(
  OfflineQueueController.new,
);

@immutable
class PosCartLine {
  const PosCartLine({required this.product, required this.quantity});

  final StaffProduct product;
  final String quantity;

  PosCartLine copyWith({String? quantity}) =>
      PosCartLine(product: product, quantity: quantity ?? this.quantity);
}

@immutable
class PosCartState {
  const PosCartState({
    this.branchId,
    this.customerId,
    this.lines = const <PosCartLine>[],
    this.paymentOption = PosPaymentOption.cash,
    this.notes = '',
    this.preview,
    this.isCalculating = false,
    this.isSubmitting = false,
    this.lastCheckout,
    this.errorMessage,
    this.infoMessage,
  });

  final String? branchId;
  final String? customerId;
  final List<PosCartLine> lines;
  final PosPaymentOption paymentOption;
  final String notes;
  final CalculatedCartPreview? preview;
  final bool isCalculating;
  final bool isSubmitting;
  final StaffCheckoutResponse? lastCheckout;
  final String? errorMessage;
  final String? infoMessage;

  PosCartState copyWith({
    String? branchId,
    String? customerId,
    List<PosCartLine>? lines,
    PosPaymentOption? paymentOption,
    String? notes,
    CalculatedCartPreview? preview,
    bool clearPreview = false,
    bool? isCalculating,
    bool? isSubmitting,
    StaffCheckoutResponse? lastCheckout,
    bool clearLastCheckout = false,
    String? errorMessage,
    bool clearError = false,
    String? infoMessage,
    bool clearInfo = false,
  }) => PosCartState(
    branchId: branchId ?? this.branchId,
    customerId: customerId ?? this.customerId,
    lines: lines ?? this.lines,
    paymentOption: paymentOption ?? this.paymentOption,
    notes: notes ?? this.notes,
    preview: clearPreview ? null : (preview ?? this.preview),
    isCalculating: isCalculating ?? this.isCalculating,
    isSubmitting: isSubmitting ?? this.isSubmitting,
    lastCheckout: clearLastCheckout ? null : (lastCheckout ?? this.lastCheckout),
    errorMessage: clearError ? null : (errorMessage ?? this.errorMessage),
    infoMessage: clearInfo ? null : (infoMessage ?? this.infoMessage),
  );
}

class PosCartController extends Notifier<PosCartState> {
  static const Uuid _uuid = Uuid();

  @override
  PosCartState build() {
    _staffScopeKey(ref);
    return const PosCartState();
  }

  void setBranchId(String branchId) {
    if (state.branchId == branchId) {
      return;
    }
    state = state.copyWith(branchId: branchId, clearError: true, clearInfo: true);
    unawaited(recalculate());
  }

  void setCustomerId(String customerId) {
    if (state.customerId == customerId) {
      return;
    }
    state = state.copyWith(customerId: customerId, clearError: true, clearInfo: true);
    unawaited(recalculate());
  }

  void setPaymentOption(PosPaymentOption option) {
    state = state.copyWith(paymentOption: option, clearError: true);
  }

  void setNotes(String notes) {
    state = state.copyWith(notes: notes);
  }

  void addProduct(StaffProduct product) {
    final existingIdx = state.lines.indexWhere((line) => line.product.id == product.id);
    final List<PosCartLine> nextLines;
    if (existingIdx >= 0) {
      final currentQty = state.lines[existingIdx].quantity;
      final incremented = MoneyFormatter.add(currentQty, '1').toString();
      nextLines = [
        for (var i = 0; i < state.lines.length; i++)
          if (i == existingIdx) state.lines[i].copyWith(quantity: incremented) else state.lines[i],
      ];
    } else {
      nextLines = [...state.lines, PosCartLine(product: product, quantity: '1')];
    }
    state = state.copyWith(
      lines: nextLines,
      clearError: true,
      clearInfo: true,
      clearLastCheckout: true,
    );
    unawaited(recalculate());
  }

  void incrementLine(String productId) {
    final nextLines = [
      for (final line in state.lines)
        if (line.product.id == productId)
          line.copyWith(quantity: MoneyFormatter.add(line.quantity, '1').toString())
        else
          line,
    ];
    state = state.copyWith(lines: nextLines, clearError: true);
    unawaited(recalculate());
  }

  void decrementLine(String productId) {
    final nextLines = <PosCartLine>[];
    for (final line in state.lines) {
      if (line.product.id != productId) {
        nextLines.add(line);
        continue;
      }
      final decremented = MoneyFormatter.subtract(line.quantity, '1').toString();
      if (MoneyFormatter.isGreaterThanZero(decremented)) {
        nextLines.add(line.copyWith(quantity: decremented));
      }
    }
    state = state.copyWith(lines: nextLines, clearPreview: nextLines.isEmpty, clearError: true);
    unawaited(recalculate());
  }

  void setLineQuantity(String productId, String rawQuantity) {
    final l10n = AppL10n.forLocale(ref.read(preferencesControllerProvider).locale);
    final parsed = MoneyFormatter.tryParse(rawQuantity);
    if (parsed == null || parsed <= Decimal.zero) {
      state = state.copyWith(errorMessage: l10n.enterPositiveQtyError);
      return;
    }
    final nextLines = [
      for (final line in state.lines)
        if (line.product.id == productId)
          line.copyWith(
            quantity: line.product.baseUnitAllowsDecimal
                ? parsed.toString()
                : parsed.truncate().toString(),
          )
        else
          line,
    ];
    state = state.copyWith(lines: nextLines, clearError: true);
    unawaited(recalculate());
  }

  void clearCart() {
    state = PosCartState(
      branchId: state.branchId,
      customerId: state.customerId,
      paymentOption: state.paymentOption,
    );
  }

  Future<void> recalculate() async {
    final branchId = state.branchId;
    final customerId = state.customerId;
    if (branchId == null || branchId.isEmpty || customerId == null || customerId.isEmpty) {
      return;
    }
    if (state.lines.isEmpty) {
      state = state.copyWith(clearPreview: true, isCalculating: false);
      return;
    }

    final l10n = AppL10n.forLocale(ref.read(preferencesControllerProvider).locale);
    state = state.copyWith(isCalculating: true, clearError: true);
    try {
      final preview = await ref
          .read(staffRepositoryProvider)
          .calculateCart(
            branchId: branchId,
            customerId: customerId,
            items: state.lines
                .map(
                  (line) => <String, Object?>{
                    'productId': line.product.id,
                    'unitId': line.product.baseUnitId,
                    'quantity': line.quantity,
                  },
                )
                .toList(growable: false),
          );
      if (!ref.mounted) {
        return;
      }
      state = state.copyWith(preview: preview, isCalculating: false);
    } on AppFailure catch (failure) {
      if (!ref.mounted) {
        return;
      }
      state = state.copyWith(isCalculating: false, errorMessage: failure.message);
    } catch (_) {
      if (!ref.mounted) {
        return;
      }
      state = state.copyWith(isCalculating: false, errorMessage: l10n.unexpectedCartCalcError);
    }
  }

  Future<void> submitCheckout({
    required StaffBranch branch,
    required StaffCustomer customer,
  }) async {
    if (state.isSubmitting || state.lines.isEmpty) {
      return;
    }
    final l10n = AppL10n.forLocale(ref.read(preferencesControllerProvider).locale);
    if (customer.isWalkIn && state.paymentOption == PosPaymentOption.creditAccount) {
      state = state.copyWith(errorMessage: l10n.walkInMustTenderError);
      return;
    }

    state = state.copyWith(
      isSubmitting: true,
      clearError: true,
      clearInfo: true,
      clearLastCheckout: true,
    );

    final idempotencyKey = _uuid.v4();
    final repo = ref.read(staffRepositoryProvider);

    try {
      CalculatedCartPreview? latestPreview = state.preview;
      if (latestPreview == null ||
          latestPreview.branchId != branch.id ||
          latestPreview.customerId != customer.id) {
        latestPreview = await repo.calculateCart(
          branchId: branch.id,
          customerId: customer.id,
          items: state.lines
              .map(
                (line) => <String, Object?>{
                  'productId': line.product.id,
                  'unitId': line.product.baseUnitId,
                  'quantity': line.quantity,
                },
              )
              .toList(growable: false),
        );
      }

      final grandTotal = latestPreview.grandTotal;
      final payments = state.paymentOption == PosPaymentOption.creditAccount
          ? const <QueuedCheckoutPayment>[]
          : <QueuedCheckoutPayment>[
              QueuedCheckoutPayment(
                paymentMethod: state.paymentOption.apiValue,
                amount: grandTotal,
              ),
            ];

      final payload = <String, Object?>{
        'branchId': branch.id,
        'customerId': customer.id,
        'channel': 'POS',
        if (state.notes.trim().isNotEmpty) 'notes': state.notes.trim(),
        'items': state.lines
            .map(
              (line) => <String, Object?>{
                'productId': line.product.id,
                'unitId': line.product.baseUnitId,
                'quantity': line.quantity,
              },
            )
            .toList(growable: false),
        'payments': payments.map((p) => p.toJson()).toList(growable: false),
      };

      final result = await repo.checkout(idempotencyKey: idempotencyKey, payload: payload);
      if (!ref.mounted) {
        return;
      }

      ref.read(_staffInventoryCacheProvider).clearScope(_readStaffScopeKey(ref));
      ref.invalidate(staffInventoryProvider);
      ref.invalidate(staffInvoicesProvider);
      ref.invalidate(staffReceiptsProvider);

      state = PosCartState(
        branchId: branch.id,
        customerId: customer.id,
        paymentOption: state.paymentOption,
        lastCheckout: result,
        infoMessage: '${l10n.checkoutCompletedPrefix}: ${result.invoice.displayNumber}',
      );
    } on NetworkFailure catch (failure) {
      final estimatedTotal = state.preview?.grandTotal ?? _estimateFallbackTotal(state.lines);
      final payments = state.paymentOption == PosPaymentOption.creditAccount
          ? const <QueuedCheckoutPayment>[]
          : <QueuedCheckoutPayment>[
              QueuedCheckoutPayment(
                paymentMethod: state.paymentOption.apiValue,
                amount: estimatedTotal,
              ),
            ];

      await ref
          .read(offlineQueueControllerProvider.notifier)
          .enqueue(
            idempotencyKey: idempotencyKey,
            branchId: branch.id,
            customerId: customer.id,
            customerName: customer.name,
            customerNameSecondary: customer.nameSecondary,
            estimatedTotal: estimatedTotal,
            items: state.lines
                .map(
                  (line) => QueuedCheckoutLine(
                    productId: line.product.id,
                    productName: line.product.name,
                    productNameSecondary: line.product.nameSecondary,
                    unitId: line.product.baseUnitId,
                    quantity: line.quantity,
                  ),
                )
                .toList(growable: false),
            payments: payments,
            notes: state.notes.trim().isEmpty ? null : state.notes.trim(),
            lastError: failure.message,
          );
      if (!ref.mounted) {
        return;
      }

      state = PosCartState(
        branchId: branch.id,
        customerId: customer.id,
        paymentOption: state.paymentOption,
        infoMessage: l10n.offlineQueuedInfo,
      );
    } on AppFailure catch (failure) {
      if (!ref.mounted) {
        return;
      }
      state = state.copyWith(isSubmitting: false, errorMessage: failure.message);
    } catch (_) {
      if (!ref.mounted) {
        return;
      }
      state = state.copyWith(isSubmitting: false, errorMessage: l10n.unexpectedCheckoutError);
    }
  }

  String _estimateFallbackTotal(List<PosCartLine> lines) {
    var running = '0';
    for (final line in lines) {
      final lineSub = MoneyFormatter.multiply(
        line.product.defaultSellingPrice,
        line.quantity,
      ).toString();
      running = MoneyFormatter.add(running, lineSub).toString();
    }
    return running;
  }
}

final posCartControllerProvider = NotifierProvider<PosCartController, PosCartState>(
  PosCartController.new,
);
