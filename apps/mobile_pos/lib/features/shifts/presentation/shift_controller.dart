import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:uuid/uuid.dart';

import '../../../core/network/pos_api_client.dart';
import '../../auth/presentation/staff_auth_controller.dart';
import '../data/remote_shift_repository.dart';
import '../domain/shift_models.dart';

@immutable
class CashShiftState {
  const CashShiftState({
    this.branchId = '',
    this.selectedDrawerId,
    this.drawers = const <CashDrawer>[],
    this.currentStatus,
    this.summary,
    this.isLoading = false,
    this.isMutating = false,
    this.errorMessage,
    this.lastStatusMessage,
  });

  final String branchId;
  final String? selectedDrawerId;
  final List<CashDrawer> drawers;
  final CurrentCashierSessionStatus? currentStatus;
  final CashierSessionSummary? summary;
  final bool isLoading;
  final bool isMutating;
  final String? errorMessage;
  final String? lastStatusMessage;

  CashierSession? get activeSession => summary?.session ?? currentStatus?.session;
  bool get hasOpenSession => activeSession?.isOpen == true;
  String get expectedCash => summary?.expectedCash ?? activeSession?.openingFloat ?? '0';
  PendingHandover? get pendingHandover => currentStatus?.pendingHandover;
  OpeningFloatSuggestion? get openingFloatSuggestion => currentStatus?.openingFloatSuggestion;
  ActiveDrawerSessionSummary? get activeDrawerSession => currentStatus?.activeDrawerSession;

  CashDrawer? get selectedDrawer {
    final targetId = selectedDrawerId ?? activeSession?.cashDrawerId;
    if (targetId != null && targetId.isNotEmpty) {
      for (final drawer in drawers) {
        if (drawer.id == targetId) return drawer;
      }
    }
    return drawers.isNotEmpty ? drawers.first : null;
  }

  CashShiftState copyWith({
    String? branchId,
    String? selectedDrawerId,
    bool clearSelectedDrawer = false,
    List<CashDrawer>? drawers,
    CurrentCashierSessionStatus? currentStatus,
    bool clearCurrentStatus = false,
    CashierSessionSummary? summary,
    bool clearSummary = false,
    bool? isLoading,
    bool? isMutating,
    String? errorMessage,
    bool clearError = false,
    String? lastStatusMessage,
    bool clearStatus = false,
  }) => CashShiftState(
    branchId: branchId ?? this.branchId,
    selectedDrawerId: clearSelectedDrawer ? null : (selectedDrawerId ?? this.selectedDrawerId),
    drawers: drawers ?? this.drawers,
    currentStatus: clearCurrentStatus ? null : (currentStatus ?? this.currentStatus),
    summary: clearSummary ? null : (summary ?? this.summary),
    isLoading: isLoading ?? this.isLoading,
    isMutating: isMutating ?? this.isMutating,
    errorMessage: clearError ? null : (errorMessage ?? this.errorMessage),
    lastStatusMessage: clearStatus ? null : (lastStatusMessage ?? this.lastStatusMessage),
  );
}

class CashShiftController extends Notifier<CashShiftState> {
  static const Uuid _uuid = Uuid();

  @override
  CashShiftState build() {
    ref.watch(staffAuthControllerProvider);
    return const CashShiftState();
  }

  Future<void> loadForBranch({required String branchId, String? cashDrawerId}) async {
    final normalizedBranch = branchId.trim();
    if (normalizedBranch.isEmpty) return;

    state = state.copyWith(
      branchId: normalizedBranch,
      selectedDrawerId: cashDrawerId ?? state.selectedDrawerId,
      isLoading: true,
      clearError: true,
    );

    try {
      final repo = ref.read(shiftRepositoryProvider);
      final drawers = await repo.listDrawers(branchId: normalizedBranch);
      final activeDrawers = drawers.where((d) => d.isActive).toList(growable: false);
      String? resolvedDrawerId = cashDrawerId?.trim();
      if (resolvedDrawerId == null ||
          resolvedDrawerId.isEmpty ||
          !activeDrawers.any((d) => d.id == resolvedDrawerId)) {
        resolvedDrawerId = activeDrawers.length == 1 ? activeDrawers.first.id : null;
      }

      final current = await repo.getCurrentSession(
        branchId: normalizedBranch,
        cashDrawerId: resolvedDrawerId,
      );
      final effectiveDrawerId =
          current.session?.cashDrawerId ??
          resolvedDrawerId ??
          (activeDrawers.isNotEmpty ? activeDrawers.first.id : null);

      CashierSessionSummary? summary;
      if (current.session != null && current.session!.id.isNotEmpty) {
        summary = await repo.getSessionSummary(current.session!.id);
      }

      if (!ref.mounted) return;
      state = state.copyWith(
        branchId: normalizedBranch,
        selectedDrawerId: effectiveDrawerId,
        drawers: activeDrawers,
        currentStatus: current,
        summary: summary,
        clearSummary: summary == null,
        isLoading: false,
        clearError: true,
      );
    } on PosApiException catch (err) {
      if (!ref.mounted) return;
      state = state.copyWith(isLoading: false, errorMessage: err.message);
    } catch (_) {
      if (!ref.mounted) return;
      state = state.copyWith(isLoading: false, errorMessage: 'Unable to load shift status.');
    }
  }

  Future<void> selectDrawer(String drawerId) async {
    final normalizedDrawer = drawerId.trim();
    if (normalizedDrawer.isEmpty || state.branchId.isEmpty) return;
    state = state.copyWith(selectedDrawerId: normalizedDrawer, isLoading: true, clearError: true);
    try {
      final repo = ref.read(shiftRepositoryProvider);
      final current = await repo.getCurrentSession(
        branchId: state.branchId,
        cashDrawerId: normalizedDrawer,
      );
      CashierSessionSummary? summary;
      if (current.session != null && current.session!.id.isNotEmpty) {
        summary = await repo.getSessionSummary(current.session!.id);
      }
      if (!ref.mounted) return;
      state = state.copyWith(
        selectedDrawerId: normalizedDrawer,
        currentStatus: current,
        summary: summary,
        clearSummary: summary == null,
        isLoading: false,
      );
    } on PosApiException catch (err) {
      if (!ref.mounted) return;
      state = state.copyWith(isLoading: false, errorMessage: err.message);
    } catch (_) {
      if (!ref.mounted) return;
      state = state.copyWith(isLoading: false, errorMessage: 'Unable to switch cash drawer.');
    }
  }

  Future<CashierSession?> openShift({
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
  }) async {
    if (state.isMutating) return null;
    state = state.copyWith(isMutating: true, clearError: true, clearStatus: true);
    try {
      final repo = ref.read(shiftRepositoryProvider);
      final opened = await repo.openSession(
        branchId: branchId,
        cashDrawerId: cashDrawerId ?? state.selectedDrawerId,
        openingFloatAmount: openingFloatAmount,
        currencyScale: currencyScale,
        openingNote: openingNote,
        floatOverrideReason: floatOverrideReason,
        overrideApprovalToken: overrideApprovalToken,
        handoverFromSessionId: handoverFromSessionId,
        handoverNote: handoverNote,
        idempotencyKey: idempotencyKey ?? _uuid.v4(),
      );
      final summary = await repo.getSessionSummary(opened.id);
      final current = await repo.getCurrentSession(
        branchId: branchId,
        cashDrawerId: opened.cashDrawerId,
      );
      if (!ref.mounted) return opened;
      state = state.copyWith(
        branchId: branchId,
        selectedDrawerId: opened.cashDrawerId,
        currentStatus: current,
        summary: summary,
        isMutating: false,
        lastStatusMessage: 'Shift ${opened.sessionNumber} opened.',
      );
      return opened;
    } on FormatException catch (err) {
      if (ref.mounted) {
        state = state.copyWith(isMutating: false, errorMessage: err.message);
      }
      return null;
    } on PosApiException catch (err) {
      if (ref.mounted) {
        state = state.copyWith(isMutating: false, errorMessage: err.message);
      }
      return null;
    } catch (_) {
      if (ref.mounted) {
        state = state.copyWith(isMutating: false, errorMessage: 'Unable to open shift.');
      }
      return null;
    }
  }

  Future<CashierSessionSummary?> recordCashMovement({
    required CashMovementKind type,
    required String amount,
    required int currencyScale,
    required String reason,
    String? approvalToken,
    String? idempotencyKey,
  }) async {
    final session = state.activeSession;
    if (session == null || !session.isOpen || state.isMutating) return null;
    state = state.copyWith(isMutating: true, clearError: true, clearStatus: true);
    try {
      final repo = ref.read(shiftRepositoryProvider);
      final updatedSummary = await repo.recordCashMovement(
        sessionId: session.id,
        type: type,
        amount: amount,
        currencyScale: currencyScale,
        reason: reason,
        approvalToken: approvalToken,
        idempotencyKey: idempotencyKey ?? _uuid.v4(),
      );
      if (!ref.mounted) return updatedSummary;
      state = state.copyWith(
        summary: updatedSummary,
        isMutating: false,
        lastStatusMessage: '${type.label} recorded.',
      );
      return updatedSummary;
    } on FormatException catch (err) {
      if (ref.mounted) {
        state = state.copyWith(isMutating: false, errorMessage: err.message);
      }
      return null;
    } on PosApiException catch (err) {
      if (ref.mounted) {
        state = state.copyWith(isMutating: false, errorMessage: err.message);
      }
      return null;
    } catch (_) {
      if (ref.mounted) {
        state = state.copyWith(isMutating: false, errorMessage: 'Unable to record cash movement.');
      }
      return null;
    }
  }

  Future<CashierSession?> closeShift({
    required String actualClosingCash,
    required int currencyScale,
    required ShiftCloseReason closeReason,
    String? varianceReason,
    String? closingNote,
    String? designatedNextFloat,
    String? idempotencyKey,
  }) async {
    final session = state.activeSession;
    if (session == null || !session.isOpen || state.isMutating) return null;

    final needsReason = ShiftMoneyMath.requiresVarianceReason(
      expectedCash: state.expectedCash,
      actualCash: actualClosingCash,
      currencyScale: currencyScale,
    );
    if (needsReason && (varianceReason == null || varianceReason.trim().length < 3)) {
      state = state.copyWith(
        errorMessage: 'Variance reason (at least 3 characters) is required when cash differs.',
      );
      return null;
    }

    if (closeReason == ShiftCloseReason.endOfDay &&
        designatedNextFloat != null &&
        designatedNextFloat.trim().isNotEmpty) {
      final floatError = ShiftMoneyMath.validateDesignatedNextFloat(
        designatedRaw: designatedNextFloat,
        actualClosingRaw: actualClosingCash,
        currencyScale: currencyScale,
      );
      if (floatError != null) {
        state = state.copyWith(errorMessage: floatError);
        return null;
      }
    }

    state = state.copyWith(isMutating: true, clearError: true, clearStatus: true);
    try {
      final repo = ref.read(shiftRepositoryProvider);
      final closed = await repo.closeSession(
        sessionId: session.id,
        actualClosingCash: actualClosingCash,
        currencyScale: currencyScale,
        closeReason: closeReason,
        varianceReason: varianceReason,
        closingNote: closingNote,
        designatedNextFloat: closeReason == ShiftCloseReason.endOfDay ? designatedNextFloat : null,
        idempotencyKey: idempotencyKey ?? _uuid.v4(),
      );
      final nextCurrent = await repo.getCurrentSession(
        branchId: session.branchId,
        cashDrawerId: session.cashDrawerId,
      );
      if (!ref.mounted) return closed;
      state = state.copyWith(
        currentStatus: nextCurrent,
        clearSummary: true,
        isMutating: false,
        lastStatusMessage: 'Shift ${closed.sessionNumber} closed (${closeReason.label}).',
      );
      return closed;
    } on FormatException catch (err) {
      if (ref.mounted) {
        state = state.copyWith(isMutating: false, errorMessage: err.message);
      }
      return null;
    } on PosApiException catch (err) {
      if (ref.mounted) {
        state = state.copyWith(isMutating: false, errorMessage: err.message);
      }
      return null;
    } catch (_) {
      if (ref.mounted) {
        state = state.copyWith(isMutating: false, errorMessage: 'Unable to close shift.');
      }
      return null;
    }
  }
}

final cashShiftControllerProvider = NotifierProvider<CashShiftController, CashShiftState>(
  CashShiftController.new,
);
