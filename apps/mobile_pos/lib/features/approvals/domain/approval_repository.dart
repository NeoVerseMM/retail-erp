import 'approval_models.dart';

abstract interface class ApprovalRepository {
  Future<List<ApproverOption>> listEligibleApprovers({required String branchId, String? action});

  Future<ManagerApprovalResult> requestManagerApproval({
    required ManagerApprovalAction action,
    required String branchId,
    required Map<String, String> binding,
    required String approverMembershipId,
    required String approverPin,
    required String reason,
  });

  Future<DiscountOverrideResult> requestDiscountOverride(DiscountOverrideRequest request);
}
