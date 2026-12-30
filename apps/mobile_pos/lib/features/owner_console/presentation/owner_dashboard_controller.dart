import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../../core/network/pos_api_client.dart';
import '../../auth/presentation/staff_auth_controller.dart';
import '../data/remote_owner_dashboard_repository.dart';
import '../domain/owner_dashboard_models.dart';
import '../domain/owner_dashboard_repository.dart';

final ownerDashboardRepositoryProvider = Provider<OwnerDashboardRepository>(
  (ref) => RemoteOwnerDashboardRepository(apiClient: ref.watch(posApiClientProvider)),
);

@immutable
class OwnerDashboardState {
  const OwnerDashboardState({
    this.report,
    required this.businessDate,
    this.allBranches = false,
    this.selectedBranchId,
    this.isLoading = false,
    this.isForbidden = false,
    this.errorMessage,
    this.lastRefreshedAt,
  });

  final OwnerDashboardReport? report;
  final String businessDate;
  final bool allBranches;
  final String? selectedBranchId;
  final bool isLoading;
  final bool isForbidden;
  final String? errorMessage;
  final DateTime? lastRefreshedAt;

  OwnerDashboardState copyWith({
    OwnerDashboardReport? report,
    bool clearReport = false,
    String? businessDate,
    bool? allBranches,
    String? selectedBranchId,
    bool clearSelectedBranchId = false,
    bool? isLoading,
    bool? isForbidden,
    String? errorMessage,
    bool clearError = false,
    DateTime? lastRefreshedAt,
  }) => OwnerDashboardState(
    report: clearReport ? null : (report ?? this.report),
    businessDate: businessDate ?? this.businessDate,
    allBranches: allBranches ?? this.allBranches,
    selectedBranchId: clearSelectedBranchId ? null : (selectedBranchId ?? this.selectedBranchId),
    isLoading: isLoading ?? this.isLoading,
    isForbidden: isForbidden ?? this.isForbidden,
    errorMessage: clearError ? null : (errorMessage ?? this.errorMessage),
    lastRefreshedAt: lastRefreshedAt ?? this.lastRefreshedAt,
  );
}

class OwnerDashboardController extends Notifier<OwnerDashboardState> {
  static final DateFormat _dateFormat = DateFormat('yyyy-MM-dd');

  static String formatBusinessDate(DateTime date) => _dateFormat.format(date);

  @override
  OwnerDashboardState build() {
    final session = ref.watch(staffAuthControllerProvider).asData?.value;
    final defaultBranch = session?.branchId.trim();
    return OwnerDashboardState(
      businessDate: formatBusinessDate(DateTime.now()),
      allBranches: defaultBranch == null || defaultBranch.isEmpty,
      selectedBranchId: (defaultBranch != null && defaultBranch.isNotEmpty) ? defaultBranch : null,
    );
  }

  Future<void> syncBranchContext(String? branchId) async {
    final normalized = branchId?.trim();
    final nextBranch = (normalized != null && normalized.isNotEmpty) ? normalized : null;
    if (nextBranch == state.selectedBranchId && state.report != null) {
      return;
    }
    state = state.copyWith(selectedBranchId: nextBranch, clearSelectedBranchId: nextBranch == null);
    if (!state.allBranches) {
      await load();
    }
  }

  Future<void> selectBusinessDate(String yyyyMmDd) async {
    if (yyyyMmDd == state.businessDate && state.report != null) return;
    state = state.copyWith(businessDate: yyyyMmDd, clearError: true);
    await load();
  }

  Future<void> setAllBranches(bool allBranches) async {
    if (allBranches == state.allBranches && state.report != null) return;
    state = state.copyWith(allBranches: allBranches, clearError: true);
    await load();
  }

  Future<void> load({String? overrideBranchId}) async {
    if (overrideBranchId != null && overrideBranchId.trim().isNotEmpty) {
      state = state.copyWith(selectedBranchId: overrideBranchId.trim());
    }
    if (state.isLoading) return;

    state = state.copyWith(isLoading: true, clearError: true, isForbidden: false);
    try {
      final branchParam = state.allBranches ? null : state.selectedBranchId;
      final report = await ref
          .read(ownerDashboardRepositoryProvider)
          .fetchOwnerDashboard(branchId: branchParam, businessDate: state.businessDate);
      if (!ref.mounted) return;
      state = state.copyWith(
        report: report,
        isLoading: false,
        isForbidden: false,
        clearError: true,
        lastRefreshedAt: DateTime.now(),
      );
    } on PosApiException catch (err) {
      if (!ref.mounted) return;
      if (err.statusCode == 403) {
        state = state.copyWith(
          clearReport: true,
          isLoading: false,
          isForbidden: true,
          errorMessage: err.message,
        );
      } else {
        state = state.copyWith(isLoading: false, isForbidden: false, errorMessage: err.message);
      }
    } catch (_) {
      if (!ref.mounted) return;
      state = state.copyWith(
        isLoading: false,
        isForbidden: false,
        errorMessage: 'Unable to load owner dashboard. Please try again.',
      );
    }
  }
}

final ownerDashboardControllerProvider =
    NotifierProvider<OwnerDashboardController, OwnerDashboardState>(OwnerDashboardController.new);
