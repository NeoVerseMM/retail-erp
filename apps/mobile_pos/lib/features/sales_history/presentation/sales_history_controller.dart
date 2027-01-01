import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/network/pos_api_client.dart';
import '../../auth/presentation/staff_auth_controller.dart';
import '../data/remote_sales_history_repository.dart';
import '../domain/sales_history_models.dart';
import '../domain/sales_history_repository.dart';

/// Clean decoupled callback signature for Manager PIN approval tokens (`SALE_VOID`,
/// `SALES_RETURN`, `RECEIPT_REPRINT`) — wired to `features/approvals/` in Wave 2.
typedef SalesHistoryApprovalCallback = Future<String?> Function({
  required String action,
  required Map<String, String> binding,
  required String reason,
});

/// Clean decoupled callback for routing `InvoicePrintDataDto` payloads to thermal / PDF printers.
typedef SalesHistoryPrintCallback = Future<void> Function(Map<String, dynamic> printData);

final salesHistoryRepositoryProvider = Provider<SalesHistoryRepository>((ref) {
  final apiClient = ref.watch(posApiClientProvider);
  return RemoteSalesHistoryRepository(
    apiClient: apiClient,
    postWithHeaders: (path, {data, idempotencyKey, headers}) =>
        apiClient.post<Map<String, dynamic>>(
          path,
          data: data,
          idempotencyKey: idempotencyKey,
          headers: headers,
        ),
    appConfig: ref.watch(posAppConfigProvider),
    tokenStorage: ref.watch(posTokenStorageProvider),
  );
});

enum SalesHistoryViewMode { invoices, returns }

@immutable
class SalesHistoryState {
  const SalesHistoryState({
    this.viewMode = SalesHistoryViewMode.invoices,
    this.filter = SalesHistoryFilter.all,
    this.searchQuery = '',
    this.branchId,
    this.invoices = const <InvoiceSummary>[],
    this.returns = const <SalesReturnRecord>[],
    this.isLoading = false,
    this.errorMessage,
  });

  final SalesHistoryViewMode viewMode;
  final SalesHistoryFilter filter;
  final String searchQuery;
  final String? branchId;
  final List<InvoiceSummary> invoices;
  final List<SalesReturnRecord> returns;
  final bool isLoading;
  final String? errorMessage;

  SalesHistoryState copyWith({
    SalesHistoryViewMode? viewMode,
    SalesHistoryFilter? filter,
    String? searchQuery,
    String? branchId,
    List<InvoiceSummary>? invoices,
    List<SalesReturnRecord>? returns,
    bool? isLoading,
    String? errorMessage,
    bool clearError = false,
  }) => SalesHistoryState(
    viewMode: viewMode ?? this.viewMode,
    filter: filter ?? this.filter,
    searchQuery: searchQuery ?? this.searchQuery,
    branchId: branchId ?? this.branchId,
    invoices: invoices ?? this.invoices,
    returns: returns ?? this.returns,
    isLoading: isLoading ?? this.isLoading,
    errorMessage: clearError ? null : (errorMessage ?? this.errorMessage),
  );
}

class SalesHistoryController extends Notifier<SalesHistoryState> {
  @override
  SalesHistoryState build() {
    final session = ref.watch(staffAuthControllerProvider).asData?.value;
    return SalesHistoryState(branchId: session?.branchId);
  }

  Future<void> load({String? branchId, SalesHistoryViewMode? viewMode}) async {
    final effectiveBranch = (branchId ?? state.branchId ?? '').trim();
    final effectiveMode = viewMode ?? state.viewMode;
    state = state.copyWith(
      viewMode: effectiveMode,
      branchId: effectiveBranch.isNotEmpty ? effectiveBranch : state.branchId,
      isLoading: true,
      clearError: true,
    );

    try {
      final repo = ref.read(salesHistoryRepositoryProvider);
      if (effectiveMode == SalesHistoryViewMode.invoices) {
        final (statusParam, unpaidOnly) = switch (state.filter) {
          SalesHistoryFilter.all => (null, false),
          SalesHistoryFilter.finalized => (InvoiceStatusValue.finalized, false),
          SalesHistoryFilter.unpaid => (InvoiceStatusValue.finalized, true),
          SalesHistoryFilter.voided => (InvoiceStatusValue.voided, false),
        };
        final page = await repo.listInvoices(
          branchId: effectiveBranch.isEmpty ? null : effectiveBranch,
          status: statusParam,
          unpaidOnly: unpaidOnly,
          search: state.searchQuery.trim().isEmpty ? null : state.searchQuery.trim(),
          page: 1,
          limit: 30,
        );
        if (!ref.mounted) return;
        state = state.copyWith(invoices: page.data, isLoading: false, clearError: true);
      } else {
        final page = await repo.listSalesReturns(
          branchId: effectiveBranch.isEmpty ? null : effectiveBranch,
          page: 1,
          limit: 30,
        );
        if (!ref.mounted) return;
        state = state.copyWith(returns: page.data, isLoading: false, clearError: true);
      }
    } on PosApiException catch (err) {
      if (!ref.mounted) return;
      state = state.copyWith(isLoading: false, errorMessage: err.message);
    } catch (_) {
      if (!ref.mounted) return;
      state = state.copyWith(isLoading: false, errorMessage: 'Unable to load sales history.');
    }
  }

  Future<void> setViewMode(SalesHistoryViewMode mode) async {
    if (mode == state.viewMode) return;
    state = state.copyWith(viewMode: mode, clearError: true);
    await load();
  }

  Future<void> setFilter(SalesHistoryFilter filter) async {
    if (filter == state.filter) return;
    state = state.copyWith(filter: filter, clearError: true);
    await load();
  }

  Future<void> setSearchQuery(String query) async {
    state = state.copyWith(searchQuery: query, clearError: true);
    await load();
  }

  void updateInvoiceSummary(InvoiceDetail detail) {
    final next = state.invoices
        .map((inv) => inv.id == detail.id ? detail : inv)
        .toList(growable: false);
    state = state.copyWith(invoices: next);
  }

  void prependReturn(SalesReturnRecord created) {
    final next = <SalesReturnRecord>[created, ...state.returns.where((r) => r.id != created.id)];
    state = state.copyWith(returns: next);
  }
}

final salesHistoryControllerProvider = NotifierProvider<SalesHistoryController, SalesHistoryState>(
  SalesHistoryController.new,
);
