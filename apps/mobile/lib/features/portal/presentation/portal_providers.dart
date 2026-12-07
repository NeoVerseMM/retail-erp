import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/di/core_providers.dart';
import '../../../core/errors/app_failure.dart';
import '../../../core/network/network_connectivity.dart';
import '../../../core/preferences/preferences_controller.dart';
import '../../auth/domain/auth_models.dart';
import '../../auth/presentation/auth_controller.dart';
import '../domain/portal_models.dart';
import 'portal_invoice_filter.dart';

export 'portal_invoice_filter.dart';

String _portalScopeKey(Ref ref) {
  return ref.watch(
    authControllerProvider.select((async) {
      final session = async.asData?.value;
      if (session == null || session.actorType != AppActorType.customer) {
        return 'none';
      }
      return '${session.tenant?.id ?? ''}:${session.customer?.id ?? ''}';
    }),
  );
}

AppFailure _toAppFailure(Object err) {
  if (err is AppFailure) {
    return err;
  }
  return ServerFailure(message: err.toString());
}

void _recordPortalConnectivity(Ref ref, {AppFailure? failure}) {
  final tracker = ref.read(networkConnectivityTrackerProvider);
  if (failure == null) {
    tracker.reportOnline();
    return;
  }
  if (failure is NetworkFailure &&
      (failure.kind == NetworkErrorKind.offline || failure.kind == NetworkErrorKind.timeout)) {
    tracker.reportOffline();
  }
}

@immutable
class PortalPagedListState<T> {
  const PortalPagedListState({required this.items, required this.meta, this.isLoadingMore = false});

  final List<T> items;
  final PortalPageMeta meta;
  final bool isLoadingMore;

  int get page => meta.page;
  int get limit => meta.limit;
  int get totalItems => meta.totalItems > 0 ? meta.totalItems : items.length;
  int get totalPages => meta.totalPages;
  bool get hasMore => meta.hasMore;
  bool get isEmpty => items.isEmpty;
  bool get isNotEmpty => items.isNotEmpty;

  PortalPagedListState<T> copyWith({List<T>? items, PortalPageMeta? meta, bool? isLoadingMore}) {
    return PortalPagedListState<T>(
      items: items ?? this.items,
      meta: meta ?? this.meta,
      isLoadingMore: isLoadingMore ?? this.isLoadingMore,
    );
  }
}

@immutable
class PortalLoyaltyPageState {
  const PortalLoyaltyPageState({
    required this.currentBalance,
    required this.lifetimeEarned,
    required this.lifetimeRedeemed,
    required this.transactions,
    required this.totalItems,
    required this.page,
    required this.limit,
    required this.totalPages,
    required this.hasMore,
    this.isLoadingMore = false,
  });

  factory PortalLoyaltyPageState.fromSummary(
    PortalLoyaltySummary summary, {
    bool isLoadingMore = false,
  }) {
    return PortalLoyaltyPageState(
      currentBalance: summary.currentBalance,
      lifetimeEarned: summary.lifetimeEarned,
      lifetimeRedeemed: summary.lifetimeRedeemed,
      transactions: summary.transactions,
      totalItems: summary.totalItems,
      page: summary.page,
      limit: summary.limit,
      totalPages: summary.totalPages,
      hasMore: summary.hasMore,
      isLoadingMore: isLoadingMore,
    );
  }

  final String currentBalance;
  final String lifetimeEarned;
  final String lifetimeRedeemed;
  final List<PortalLoyaltyTransaction> transactions;
  final int totalItems;
  final int page;
  final int limit;
  final int totalPages;
  final bool hasMore;
  final bool isLoadingMore;

  PortalLoyaltyPageState copyWith({
    String? currentBalance,
    String? lifetimeEarned,
    String? lifetimeRedeemed,
    List<PortalLoyaltyTransaction>? transactions,
    int? totalItems,
    int? page,
    int? limit,
    int? totalPages,
    bool? hasMore,
    bool? isLoadingMore,
  }) {
    return PortalLoyaltyPageState(
      currentBalance: currentBalance ?? this.currentBalance,
      lifetimeEarned: lifetimeEarned ?? this.lifetimeEarned,
      lifetimeRedeemed: lifetimeRedeemed ?? this.lifetimeRedeemed,
      transactions: transactions ?? this.transactions,
      totalItems: totalItems ?? this.totalItems,
      page: page ?? this.page,
      limit: limit ?? this.limit,
      totalPages: totalPages ?? this.totalPages,
      hasMore: hasMore ?? this.hasMore,
      isLoadingMore: isLoadingMore ?? this.isLoadingMore,
    );
  }
}

class PortalProfileController extends AsyncNotifier<PortalProfile> {
  Future<PortalProfile> _fetchProfile() async {
    try {
      final profile = await ref.read(portalRepositoryProvider).getProfile();
      _recordPortalConnectivity(ref);
      if (ref.mounted && profile.preferences != null) {
        ref
            .read(preferencesControllerProvider.notifier)
            .hydrateFromPortalProfile(profile.preferences!);
      }
      return profile;
    } catch (err) {
      _recordPortalConnectivity(ref, failure: _toAppFailure(err));
      rethrow;
    }
  }

  @override
  Future<PortalProfile> build() async {
    _portalScopeKey(ref);
    return _fetchProfile();
  }

  Future<AppFailure?> refresh() async {
    if (state.hasValue) {
      try {
        final fresh = await _fetchProfile();
        if (ref.mounted) {
          state = AsyncData<PortalProfile>(fresh);
        }
        return null;
      } catch (err) {
        return _toAppFailure(err);
      }
    }
    state = const AsyncLoading<PortalProfile>();
    final next = await AsyncValue.guard(_fetchProfile);
    if (ref.mounted) {
      state = next;
    }
    return null;
  }
}

final portalProfileProvider =
    AsyncNotifierProvider.autoDispose<PortalProfileController, PortalProfile>(
      PortalProfileController.new,
      retry: (_, _) => null,
    );

/// Dedicated unfiltered recent-invoices provider (`page: 1, limit: 5`) for
/// [PortalOverviewScreen] so filtering on the Invoices tab never mutates Overview.
class PortalRecentInvoicesController extends AsyncNotifier<List<PortalInvoiceSummary>> {
  Future<List<PortalInvoiceSummary>> _fetchRecent() async {
    try {
      final page = await ref.read(portalRepositoryProvider).listInvoices(page: 1, limit: 5);
      _recordPortalConnectivity(ref);
      return page.items.take(5).toList(growable: false);
    } catch (err) {
      _recordPortalConnectivity(ref, failure: _toAppFailure(err));
      rethrow;
    }
  }

  @override
  Future<List<PortalInvoiceSummary>> build() async {
    _portalScopeKey(ref);
    return _fetchRecent();
  }

  Future<AppFailure?> refresh() async {
    if (state.hasValue) {
      try {
        final fresh = await _fetchRecent();
        if (ref.mounted) {
          state = AsyncData<List<PortalInvoiceSummary>>(fresh);
        }
        return null;
      } catch (err) {
        return _toAppFailure(err);
      }
    }
    state = const AsyncLoading<List<PortalInvoiceSummary>>();
    final next = await AsyncValue.guard(_fetchRecent);
    if (ref.mounted) {
      state = next;
    }
    return null;
  }
}

final portalRecentInvoicesProvider =
    AsyncNotifierProvider.autoDispose<PortalRecentInvoicesController, List<PortalInvoiceSummary>>(
      PortalRecentInvoicesController.new,
      retry: (_, _) => null,
    );

class PortalInvoicesController extends AsyncNotifier<PortalPagedListState<PortalInvoiceSummary>> {
  static const int _pageSize = 25;

  Future<PortalPagedListState<PortalInvoiceSummary>> _fetchPage(
    PortalInvoiceFilter filter,
    int page,
  ) async {
    try {
      final result = await ref
          .read(portalRepositoryProvider)
          .listInvoices(
            status: filter.statusParam,
            unpaidOnly: filter.unpaidOnly,
            page: page,
            limit: _pageSize,
          );
      _recordPortalConnectivity(ref);
      return PortalPagedListState<PortalInvoiceSummary>(items: result.items, meta: result.meta);
    } catch (err) {
      _recordPortalConnectivity(ref, failure: _toAppFailure(err));
      rethrow;
    }
  }

  @override
  Future<PortalPagedListState<PortalInvoiceSummary>> build() async {
    _portalScopeKey(ref);
    final filter = ref.watch(portalInvoiceFilterProvider);
    return _fetchPage(filter, 1);
  }

  Future<AppFailure?> refresh() async {
    final filter = ref.read(portalInvoiceFilterProvider);
    if (state.hasValue) {
      try {
        final fresh = await _fetchPage(filter, 1);
        if (ref.mounted) {
          state = AsyncData<PortalPagedListState<PortalInvoiceSummary>>(fresh);
        }
        return null;
      } catch (err) {
        return _toAppFailure(err);
      }
    }
    state = const AsyncLoading<PortalPagedListState<PortalInvoiceSummary>>();
    final next = await AsyncValue.guard(() => _fetchPage(filter, 1));
    if (ref.mounted) {
      state = next;
    }
    return null;
  }

  Future<AppFailure?> loadMore() async {
    final current = state.asData?.value;
    if (current == null || !current.hasMore || current.isLoadingMore) {
      return null;
    }
    final filter = ref.read(portalInvoiceFilterProvider);
    state = AsyncData<PortalPagedListState<PortalInvoiceSummary>>(
      current.copyWith(isLoadingMore: true),
    );
    try {
      final nextPage = await _fetchPage(filter, current.page + 1);
      if (!ref.mounted) {
        return null;
      }
      final seenIds = current.items.map((item) => item.id).toSet();
      final merged = <PortalInvoiceSummary>[
        ...current.items,
        for (final item in nextPage.items)
          if (!seenIds.contains(item.id)) item,
      ];
      state = AsyncData<PortalPagedListState<PortalInvoiceSummary>>(
        PortalPagedListState<PortalInvoiceSummary>(
          items: merged,
          meta: nextPage.meta,
          isLoadingMore: false,
        ),
      );
      return null;
    } catch (err) {
      if (ref.mounted) {
        state = AsyncData<PortalPagedListState<PortalInvoiceSummary>>(
          current.copyWith(isLoadingMore: false),
        );
      }
      return _toAppFailure(err);
    }
  }
}

final portalInvoicesProvider =
    AsyncNotifierProvider.autoDispose<
      PortalInvoicesController,
      PortalPagedListState<PortalInvoiceSummary>
    >(PortalInvoicesController.new, retry: (_, _) => null);

class PortalInvoiceDetailController extends AsyncNotifier<PortalInvoiceDetail> {
  PortalInvoiceDetailController(this.invoiceId);

  final String invoiceId;

  Future<PortalInvoiceDetail> _fetchDetail() async {
    try {
      final detail = await ref.read(portalRepositoryProvider).getInvoiceDetail(invoiceId);
      _recordPortalConnectivity(ref);
      return detail;
    } catch (err) {
      _recordPortalConnectivity(ref, failure: _toAppFailure(err));
      rethrow;
    }
  }

  @override
  Future<PortalInvoiceDetail> build() async {
    _portalScopeKey(ref);
    return _fetchDetail();
  }

  Future<AppFailure?> refresh() async {
    if (state.hasValue) {
      try {
        final fresh = await _fetchDetail();
        if (ref.mounted) {
          state = AsyncData<PortalInvoiceDetail>(fresh);
        }
        return null;
      } catch (err) {
        return _toAppFailure(err);
      }
    }
    state = const AsyncLoading<PortalInvoiceDetail>();
    final next = await AsyncValue.guard(_fetchDetail);
    if (ref.mounted) {
      state = next;
    }
    return null;
  }
}

final portalInvoiceDetailProvider = AsyncNotifierProvider.autoDispose
    .family<PortalInvoiceDetailController, PortalInvoiceDetail, String>(
      PortalInvoiceDetailController.new,
      retry: (_, _) => null,
    );

class PortalReceiptsController extends AsyncNotifier<PortalPagedListState<PortalReceiptSummary>> {
  static const int _pageSize = 25;

  Future<PortalPagedListState<PortalReceiptSummary>> _fetchPage(int page) async {
    try {
      final result = await ref
          .read(portalRepositoryProvider)
          .listReceipts(page: page, limit: _pageSize);
      _recordPortalConnectivity(ref);
      return PortalPagedListState<PortalReceiptSummary>(items: result.items, meta: result.meta);
    } catch (err) {
      _recordPortalConnectivity(ref, failure: _toAppFailure(err));
      rethrow;
    }
  }

  @override
  Future<PortalPagedListState<PortalReceiptSummary>> build() async {
    _portalScopeKey(ref);
    return _fetchPage(1);
  }

  Future<AppFailure?> refresh() async {
    if (state.hasValue) {
      try {
        final fresh = await _fetchPage(1);
        if (ref.mounted) {
          state = AsyncData<PortalPagedListState<PortalReceiptSummary>>(fresh);
        }
        return null;
      } catch (err) {
        return _toAppFailure(err);
      }
    }
    state = const AsyncLoading<PortalPagedListState<PortalReceiptSummary>>();
    final next = await AsyncValue.guard(() => _fetchPage(1));
    if (ref.mounted) {
      state = next;
    }
    return null;
  }

  Future<AppFailure?> loadMore() async {
    final current = state.asData?.value;
    if (current == null || !current.hasMore || current.isLoadingMore) {
      return null;
    }
    state = AsyncData<PortalPagedListState<PortalReceiptSummary>>(
      current.copyWith(isLoadingMore: true),
    );
    try {
      final nextPage = await _fetchPage(current.page + 1);
      if (!ref.mounted) {
        return null;
      }
      final seenIds = current.items.map((item) => item.id).toSet();
      final merged = <PortalReceiptSummary>[
        ...current.items,
        for (final item in nextPage.items)
          if (!seenIds.contains(item.id)) item,
      ];
      state = AsyncData<PortalPagedListState<PortalReceiptSummary>>(
        PortalPagedListState<PortalReceiptSummary>(
          items: merged,
          meta: nextPage.meta,
          isLoadingMore: false,
        ),
      );
      return null;
    } catch (err) {
      if (ref.mounted) {
        state = AsyncData<PortalPagedListState<PortalReceiptSummary>>(
          current.copyWith(isLoadingMore: false),
        );
      }
      return _toAppFailure(err);
    }
  }
}

final portalReceiptsProvider =
    AsyncNotifierProvider.autoDispose<
      PortalReceiptsController,
      PortalPagedListState<PortalReceiptSummary>
    >(PortalReceiptsController.new, retry: (_, _) => null);

class PortalReceiptDetailController extends AsyncNotifier<PortalReceiptDetail> {
  PortalReceiptDetailController(this.receiptId);

  final String receiptId;

  Future<PortalReceiptDetail> _fetchDetail() async {
    try {
      final detail = await ref.read(portalRepositoryProvider).getReceiptDetail(receiptId);
      _recordPortalConnectivity(ref);
      return detail;
    } catch (err) {
      _recordPortalConnectivity(ref, failure: _toAppFailure(err));
      rethrow;
    }
  }

  @override
  Future<PortalReceiptDetail> build() async {
    _portalScopeKey(ref);
    return _fetchDetail();
  }

  Future<AppFailure?> refresh() async {
    if (state.hasValue) {
      try {
        final fresh = await _fetchDetail();
        if (ref.mounted) {
          state = AsyncData<PortalReceiptDetail>(fresh);
        }
        return null;
      } catch (err) {
        return _toAppFailure(err);
      }
    }
    state = const AsyncLoading<PortalReceiptDetail>();
    final next = await AsyncValue.guard(_fetchDetail);
    if (ref.mounted) {
      state = next;
    }
    return null;
  }
}

final portalReceiptDetailProvider = AsyncNotifierProvider.autoDispose
    .family<PortalReceiptDetailController, PortalReceiptDetail, String>(
      PortalReceiptDetailController.new,
      retry: (_, _) => null,
    );

class PortalLoyaltyController extends AsyncNotifier<PortalLoyaltyPageState> {
  static const int _pageSize = 25;

  Future<PortalLoyaltySummary> _fetchSummary(int page) async {
    try {
      final summary = await ref
          .read(portalRepositoryProvider)
          .getLoyalty(page: page, limit: _pageSize);
      _recordPortalConnectivity(ref);
      return summary;
    } catch (err) {
      _recordPortalConnectivity(ref, failure: _toAppFailure(err));
      rethrow;
    }
  }

  @override
  Future<PortalLoyaltyPageState> build() async {
    _portalScopeKey(ref);
    final summary = await _fetchSummary(1);
    return PortalLoyaltyPageState.fromSummary(summary);
  }

  Future<AppFailure?> refresh() async {
    if (state.hasValue) {
      try {
        final fresh = await _fetchSummary(1);
        if (ref.mounted) {
          state = AsyncData<PortalLoyaltyPageState>(PortalLoyaltyPageState.fromSummary(fresh));
        }
        return null;
      } catch (err) {
        return _toAppFailure(err);
      }
    }
    state = const AsyncLoading<PortalLoyaltyPageState>();
    final next = await AsyncValue.guard(() async {
      final summary = await _fetchSummary(1);
      return PortalLoyaltyPageState.fromSummary(summary);
    });
    if (ref.mounted) {
      state = next;
    }
    return null;
  }

  Future<AppFailure?> loadMore() async {
    final current = state.asData?.value;
    if (current == null || !current.hasMore || current.isLoadingMore) {
      return null;
    }
    state = AsyncData<PortalLoyaltyPageState>(current.copyWith(isLoadingMore: true));
    try {
      final nextSummary = await _fetchSummary(current.page + 1);
      if (!ref.mounted) {
        return null;
      }
      final seenIds = current.transactions.map((tx) => tx.id).toSet();
      final merged = <PortalLoyaltyTransaction>[
        ...current.transactions,
        for (final tx in nextSummary.transactions)
          if (!seenIds.contains(tx.id)) tx,
      ];
      state = AsyncData<PortalLoyaltyPageState>(
        PortalLoyaltyPageState(
          currentBalance: nextSummary.currentBalance,
          lifetimeEarned: nextSummary.lifetimeEarned,
          lifetimeRedeemed: nextSummary.lifetimeRedeemed,
          transactions: merged,
          totalItems: nextSummary.totalItems,
          page: nextSummary.page,
          limit: nextSummary.limit,
          totalPages: nextSummary.totalPages,
          hasMore: nextSummary.hasMore,
          isLoadingMore: false,
        ),
      );
      return null;
    } catch (err) {
      if (ref.mounted) {
        state = AsyncData<PortalLoyaltyPageState>(current.copyWith(isLoadingMore: false));
      }
      return _toAppFailure(err);
    }
  }
}

final portalLoyaltyProvider =
    AsyncNotifierProvider.autoDispose<PortalLoyaltyController, PortalLoyaltyPageState>(
      PortalLoyaltyController.new,
      retry: (_, _) => null,
    );
