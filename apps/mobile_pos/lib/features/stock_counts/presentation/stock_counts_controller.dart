import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:uuid/uuid.dart';

import '../../../core/network/pos_api_client.dart';
import '../../auth/presentation/staff_auth_controller.dart';
import '../data/remote_stock_count_repository.dart';
import '../domain/stock_count_models.dart';
import '../domain/stock_count_repository.dart';

final stockCountRepositoryProvider = Provider<StockCountRepository>(
  (ref) => RemoteStockCountRepository(apiClient: ref.watch(posApiClientProvider)),
);

@immutable
class StockCountsListState {
  const StockCountsListState({
    this.sessions = const <StockCountSummary>[],
    this.suggestions = const <CycleCountCandidate>[],
    this.branchId,
    this.statusFilter,
    this.isLoading = false,
    this.isLoadingSuggestions = false,
    this.isCreating = false,
    this.errorMessage,
  });

  final List<StockCountSummary> sessions;
  final List<CycleCountCandidate> suggestions;
  final String? branchId;
  final StockCountStatus? statusFilter;
  final bool isLoading;
  final bool isLoadingSuggestions;
  final bool isCreating;
  final String? errorMessage;

  StockCountsListState copyWith({
    List<StockCountSummary>? sessions,
    List<CycleCountCandidate>? suggestions,
    String? branchId,
    StockCountStatus? statusFilter,
    bool clearStatusFilter = false,
    bool? isLoading,
    bool? isLoadingSuggestions,
    bool? isCreating,
    String? errorMessage,
    bool clearError = false,
  }) => StockCountsListState(
    sessions: sessions ?? this.sessions,
    suggestions: suggestions ?? this.suggestions,
    branchId: branchId ?? this.branchId,
    statusFilter: clearStatusFilter ? null : (statusFilter ?? this.statusFilter),
    isLoading: isLoading ?? this.isLoading,
    isLoadingSuggestions: isLoadingSuggestions ?? this.isLoadingSuggestions,
    isCreating: isCreating ?? this.isCreating,
    errorMessage: clearError ? null : (errorMessage ?? this.errorMessage),
  );
}

class StockCountsController extends Notifier<StockCountsListState> {
  static const Uuid _uuid = Uuid();

  @override
  StockCountsListState build() {
    final session = ref.watch(staffAuthControllerProvider).asData?.value;
    return StockCountsListState(branchId: session?.branchId);
  }

  Future<void> loadSessions({String? branchId, StockCountStatus? statusFilter}) async {
    final effectiveBranch = (branchId ?? state.branchId ?? '').trim();
    state = state.copyWith(
      branchId: effectiveBranch.isNotEmpty ? effectiveBranch : state.branchId,
      isLoading: true,
      clearError: true,
    );
    try {
      final result = await ref
          .read(stockCountRepositoryProvider)
          .listStockCounts(
            branchId: effectiveBranch.isEmpty ? null : effectiveBranch,
            status: statusFilter ?? state.statusFilter,
            page: 1,
            limit: 50,
          );
      if (!ref.mounted) return;
      state = state.copyWith(sessions: result.data, isLoading: false, clearError: true);
    } on PosApiException catch (err) {
      if (!ref.mounted) return;
      state = state.copyWith(isLoading: false, errorMessage: err.message);
    } catch (_) {
      if (!ref.mounted) return;
      state = state.copyWith(
        isLoading: false,
        errorMessage: 'Unable to load stock count sessions.',
      );
    }
  }

  Future<void> setStatusFilter(StockCountStatus? status) async {
    state = state.copyWith(
      statusFilter: status,
      clearStatusFilter: status == null,
      clearError: true,
    );
    await loadSessions(statusFilter: status);
  }

  Future<List<CycleCountCandidate>> loadSuggestions({
    required String branchId,
    int limit = 50,
  }) async {
    state = state.copyWith(isLoadingSuggestions: true, clearError: true);
    try {
      final candidates = await ref
          .read(stockCountRepositoryProvider)
          .getSuggestions(branchId: branchId, limit: limit);
      if (!ref.mounted) return candidates;
      state = state.copyWith(suggestions: candidates, isLoadingSuggestions: false);
      return candidates;
    } on PosApiException catch (err) {
      if (ref.mounted) {
        state = state.copyWith(isLoadingSuggestions: false, errorMessage: err.message);
      }
      rethrow;
    } catch (_) {
      if (ref.mounted) {
        state = state.copyWith(
          isLoadingSuggestions: false,
          errorMessage: 'Unable to load cycle count suggestions.',
        );
      }
      rethrow;
    }
  }

  Future<StockCountSummary?> createSession({
    required String branchId,
    required StockCountType countType,
    required bool isBlind,
    List<String>? productIds,
    int? cycleLimit,
    String? title,
    String? notes,
    String? idempotencyKey,
  }) async {
    if (state.isCreating) return null;
    state = state.copyWith(isCreating: true, clearError: true);
    try {
      final created = await ref
          .read(stockCountRepositoryProvider)
          .createStockCount(
            idempotencyKey: idempotencyKey ?? _uuid.v4(),
            branchId: branchId,
            countType: countType,
            isBlind: isBlind,
            productIds: productIds,
            cycleLimit: cycleLimit,
            title: title,
            notes: notes,
          );
      if (!ref.mounted) return created;
      state = state.copyWith(
        sessions: <StockCountSummary>[created, ...state.sessions.where((s) => s.id != created.id)],
        isCreating: false,
        clearError: true,
      );
      return created;
    } on PosApiException catch (err) {
      if (ref.mounted) {
        state = state.copyWith(isCreating: false, errorMessage: err.message);
      }
      return null;
    } catch (_) {
      if (ref.mounted) {
        state = state.copyWith(isCreating: false, errorMessage: 'Unable to create stock count.');
      }
      return null;
    }
  }

  void upsertSession(StockCountSummary updated) {
    final exists = state.sessions.any((s) => s.id == updated.id);
    final next = exists
        ? state.sessions.map((s) => s.id == updated.id ? updated : s).toList(growable: false)
        : <StockCountSummary>[updated, ...state.sessions];
    state = state.copyWith(sessions: next);
  }
}

final stockCountsControllerProvider = NotifierProvider<StockCountsController, StockCountsListState>(
  StockCountsController.new,
);

@immutable
class StockCountWorkbenchState {
  const StockCountWorkbenchState({
    this.summary,
    this.lines = const <StockCountLine>[],
    this.searchQuery = '',
    this.lineStatusFilter,
    this.isLoading = false,
    this.isMutating = false,
    this.errorMessage,
    this.statusMessage,
  });

  final StockCountSummary? summary;
  final List<StockCountLine> lines;
  final String searchQuery;
  final StockCountLineStatus? lineStatusFilter;
  final bool isLoading;
  final bool isMutating;
  final String? errorMessage;
  final String? statusMessage;

  StockCountWorkbenchState copyWith({
    StockCountSummary? summary,
    List<StockCountLine>? lines,
    String? searchQuery,
    StockCountLineStatus? lineStatusFilter,
    bool clearLineStatusFilter = false,
    bool? isLoading,
    bool? isMutating,
    String? errorMessage,
    bool clearError = false,
    String? statusMessage,
    bool clearStatus = false,
  }) => StockCountWorkbenchState(
    summary: summary ?? this.summary,
    lines: lines ?? this.lines,
    searchQuery: searchQuery ?? this.searchQuery,
    lineStatusFilter: clearLineStatusFilter ? null : (lineStatusFilter ?? this.lineStatusFilter),
    isLoading: isLoading ?? this.isLoading,
    isMutating: isMutating ?? this.isMutating,
    errorMessage: clearError ? null : (errorMessage ?? this.errorMessage),
    statusMessage: clearStatus ? null : (statusMessage ?? this.statusMessage),
  );
}

class StockCountWorkbenchController extends Notifier<StockCountWorkbenchState> {
  static const Uuid _uuid = Uuid();

  @override
  StockCountWorkbenchState build() {
    ref.watch(staffAuthControllerProvider);
    return const StockCountWorkbenchState();
  }

  Future<void> openSession(String stockCountId, {StockCountSummary? initialSummary}) async {
    state = StockCountWorkbenchState(summary: initialSummary, isLoading: true);
    await refresh(stockCountId: stockCountId);
  }

  Future<void> refresh({String? stockCountId, String? search, StockCountLineStatus? status}) async {
    final targetId = (stockCountId ?? state.summary?.id ?? '').trim();
    if (targetId.isEmpty) {
      state = state.copyWith(
        isLoading: false,
        errorMessage: 'Invalid stock count session identifier.',
      );
      return;
    }

    final nextSearch = search ?? state.searchQuery;
    final nextStatus = status ?? state.lineStatusFilter;
    state = state.copyWith(isLoading: true, clearError: true);
    try {
      final repo = ref.read(stockCountRepositoryProvider);
      final detailFuture = repo.getStockCountDetail(targetId);
      final linesFuture = repo.listStockCountLines(
        stockCountId: targetId,
        page: 1,
        limit: 100,
        search: nextSearch.isEmpty ? null : nextSearch,
        status: nextStatus,
      );
      final detail = await detailFuture;
      final lines = await linesFuture;
      if (!ref.mounted) return;
      state = state.copyWith(
        summary: detail,
        lines: lines.data,
        searchQuery: nextSearch,
        isLoading: false,
        clearError: true,
      );
      ref.read(stockCountsControllerProvider.notifier).upsertSession(detail);
    } on PosApiException catch (err) {
      if (!ref.mounted) return;
      state = state.copyWith(isLoading: false, errorMessage: err.message);
    } catch (_) {
      if (!ref.mounted) return;
      state = state.copyWith(isLoading: false, errorMessage: 'Unable to load stock count lines.');
    }
  }

  Future<void> setLineFilter({
    String? search,
    StockCountLineStatus? status,
    bool clearStatus = false,
  }) async {
    final targetId = state.summary?.id ?? '';
    state = state.copyWith(
      searchQuery: search ?? state.searchQuery,
      lineStatusFilter: clearStatus ? null : (status ?? state.lineStatusFilter),
      clearLineStatusFilter: clearStatus,
    );
    if (targetId.isNotEmpty) {
      await refresh(stockCountId: targetId);
    }
  }

  Future<bool> recordLineCount({
    required String lineId,
    required String unitId,
    required String enteredQuantity,
    String? notes,
  }) async {
    final stockCountId = state.summary?.id ?? '';
    if (stockCountId.isEmpty || state.isMutating) return false;

    state = state.copyWith(isMutating: true, clearError: true, clearStatus: true);
    try {
      final repo = ref.read(stockCountRepositoryProvider);
      final updatedLine = await repo.recordLineCount(
        stockCountId: stockCountId,
        lineId: lineId,
        unitId: unitId,
        enteredQuantity: enteredQuantity,
        notes: notes,
      );
      final refreshedSummary = await repo.getStockCountDetail(stockCountId);
      if (!ref.mounted) return true;
      final nextLines = state.lines
          .map((l) => l.id == updatedLine.id ? updatedLine : l)
          .toList(growable: false);
      state = state.copyWith(
        summary: refreshedSummary,
        lines: nextLines,
        isMutating: false,
        statusMessage: 'Saved count for ${updatedLine.sku}.',
      );
      ref.read(stockCountsControllerProvider.notifier).upsertSession(refreshedSummary);
      return true;
    } on PosApiException catch (err) {
      if (ref.mounted) {
        state = state.copyWith(isMutating: false, errorMessage: err.message);
      }
      return false;
    } catch (_) {
      if (ref.mounted) {
        state = state.copyWith(isMutating: false, errorMessage: 'Unable to save line count.');
      }
      return false;
    }
  }

  Future<bool> submitCount({required bool skipUncounted}) async {
    final stockCountId = state.summary?.id ?? '';
    if (stockCountId.isEmpty || state.isMutating) return false;

    state = state.copyWith(isMutating: true, clearError: true, clearStatus: true);
    try {
      final updated = await ref
          .read(stockCountRepositoryProvider)
          .submitStockCount(stockCountId: stockCountId, skipUncounted: skipUncounted);
      if (!ref.mounted) return true;
      state = state.copyWith(
        summary: updated,
        isMutating: false,
        statusMessage: 'Stock count ${updated.countNumber} submitted for review.',
      );
      ref.read(stockCountsControllerProvider.notifier).upsertSession(updated);
      await refresh(stockCountId: stockCountId);
      return true;
    } on PosApiException catch (err) {
      if (ref.mounted) {
        state = state.copyWith(isMutating: false, errorMessage: err.message);
      }
      return false;
    } catch (_) {
      if (ref.mounted) {
        state = state.copyWith(isMutating: false, errorMessage: 'Unable to submit stock count.');
      }
      return false;
    }
  }

  Future<bool> requestRecount({required List<String> lineIds, required String reason}) async {
    final stockCountId = state.summary?.id ?? '';
    if (stockCountId.isEmpty || state.isMutating || lineIds.isEmpty) return false;

    state = state.copyWith(isMutating: true, clearError: true, clearStatus: true);
    try {
      final updated = await ref
          .read(stockCountRepositoryProvider)
          .requestRecount(stockCountId: stockCountId, lineIds: lineIds, reason: reason);
      if (!ref.mounted) return true;
      state = state.copyWith(
        summary: updated,
        isMutating: false,
        statusMessage: 'Flagged ${lineIds.length} line(s) for recount.',
      );
      ref.read(stockCountsControllerProvider.notifier).upsertSession(updated);
      await refresh(stockCountId: stockCountId);
      return true;
    } on PosApiException catch (err) {
      if (ref.mounted) {
        state = state.copyWith(isMutating: false, errorMessage: err.message);
      }
      return false;
    } catch (_) {
      if (ref.mounted) {
        state = state.copyWith(isMutating: false, errorMessage: 'Unable to request recount.');
      }
      return false;
    }
  }

  Future<bool> approveCount({
    String? notes,
    List<String>? skipLineIds,
    String? idempotencyKey,
  }) async {
    final summary = state.summary;
    if (summary == null || summary.makerCheckerBlocked || state.isMutating) {
      return false;
    }

    state = state.copyWith(isMutating: true, clearError: true, clearStatus: true);
    try {
      final updated = await ref
          .read(stockCountRepositoryProvider)
          .approveStockCount(
            idempotencyKey: idempotencyKey ?? _uuid.v4(),
            stockCountId: summary.id,
            notes: notes,
            skipLineIds: skipLineIds,
          );
      if (!ref.mounted) return true;
      state = state.copyWith(
        summary: updated,
        isMutating: false,
        statusMessage: 'Approved ${updated.countNumber} and posted stock adjustments.',
      );
      ref.read(stockCountsControllerProvider.notifier).upsertSession(updated);
      await refresh(stockCountId: summary.id);
      return true;
    } on PosApiException catch (err) {
      if (ref.mounted) {
        state = state.copyWith(isMutating: false, errorMessage: err.message);
      }
      return false;
    } catch (_) {
      if (ref.mounted) {
        state = state.copyWith(isMutating: false, errorMessage: 'Unable to approve stock count.');
      }
      return false;
    }
  }

  Future<bool> cancelCount({required String reason}) async {
    final stockCountId = state.summary?.id ?? '';
    if (stockCountId.isEmpty || state.isMutating) return false;

    state = state.copyWith(isMutating: true, clearError: true, clearStatus: true);
    try {
      final updated = await ref
          .read(stockCountRepositoryProvider)
          .cancelStockCount(stockCountId: stockCountId, reason: reason);
      if (!ref.mounted) return true;
      state = state.copyWith(
        summary: updated,
        isMutating: false,
        statusMessage: 'Cancelled ${updated.countNumber}.',
      );
      ref.read(stockCountsControllerProvider.notifier).upsertSession(updated);
      return true;
    } on PosApiException catch (err) {
      if (ref.mounted) {
        state = state.copyWith(isMutating: false, errorMessage: err.message);
      }
      return false;
    } catch (_) {
      if (ref.mounted) {
        state = state.copyWith(isMutating: false, errorMessage: 'Unable to cancel stock count.');
      }
      return false;
    }
  }
}

final stockCountWorkbenchControllerProvider =
    NotifierProvider<StockCountWorkbenchController, StockCountWorkbenchState>(
      StockCountWorkbenchController.new,
    );
