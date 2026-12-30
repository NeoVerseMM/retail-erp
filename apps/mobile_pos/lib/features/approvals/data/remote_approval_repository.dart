import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart';

import '../../../core/network/pos_api_client.dart';
import '../../auth/presentation/staff_auth_controller.dart';
import '../domain/approval_models.dart';
import '../domain/approval_repository.dart';

class RemoteApprovalRepository implements ApprovalRepository {
  const RemoteApprovalRepository({required this._apiClient});

  final PosApiClient _apiClient;

  @override
  Future<List<ApproverOption>> listEligibleApprovers({
    required String branchId,
    String? action,
  }) async {
    final trimmedAction = action?.trim();
    final response = await _apiClient.get<List<dynamic>>(
      '/api/v1/approvals/approvers',
      queryParameters: <String, Object?>{
        'branchId': branchId.trim(),
        if (trimmedAction != null && trimmedAction.isNotEmpty) 'action': trimmedAction,
      },
    );
    final rawList = response.data ?? const <dynamic>[];
    return rawList
        .whereType<Map<String, dynamic>>()
        .map(ApproverOption.fromJson)
        .where((item) => item.membershipId.isNotEmpty)
        .toList(growable: false);
  }

  @override
  Future<ManagerApprovalResult> requestManagerApproval({
    required ManagerApprovalAction action,
    required String branchId,
    required Map<String, String> binding,
    required String approverMembershipId,
    required String approverPin,
    required String reason,
  }) async {
    final normalizedPin = normalizeMyanmarDigits(approverPin).trim();
    final response = await _apiClient.post<Map<String, dynamic>>(
      '/api/v1/approvals',
      data: <String, Object?>{
        'action': action.apiValue,
        'branchId': branchId.trim(),
        'binding': binding,
        'approverMembershipId': approverMembershipId.trim(),
        'approverPin': normalizedPin,
        'reason': reason.trim(),
      },
    );
    return ManagerApprovalResult.fromJson(response.data ?? const <String, dynamic>{});
  }

  @override
  Future<DiscountOverrideResult> requestDiscountOverride(DiscountOverrideRequest request) async {
    final response = await _apiClient.post<Map<String, dynamic>>(
      '/api/v1/sales/discount-overrides',
      data: request.toJson(),
    );
    return DiscountOverrideResult.fromJson(response.data ?? const <String, dynamic>{});
  }
}

final approvalRepositoryProvider = Provider<ApprovalRepository>((ref) {
  return RemoteApprovalRepository(apiClient: ref.watch(posApiClientProvider));
});
