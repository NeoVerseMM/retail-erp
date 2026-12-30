import 'shift_models.dart';

abstract interface class ShiftRepository {
  Future<CurrentCashierSessionStatus> getCurrentSession({
    required String branchId,
    String? cashDrawerId,
  });

  Future<List<CashDrawer>> listDrawers({required String branchId});

  Future<CashierSession> openSession({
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
  });

  Future<CashierSessionSummary> getSessionSummary(String sessionId);

  Future<CashierSessionSummary> recordCashMovement({
    required String sessionId,
    required CashMovementKind type,
    required String amount,
    required int currencyScale,
    required String reason,
    String? approvalToken,
    String? idempotencyKey,
  });

  Future<CashierSession> closeSession({
    required String sessionId,
    required String actualClosingCash,
    required int currencyScale,
    required ShiftCloseReason closeReason,
    String? varianceReason,
    String? closingNote,
    String? designatedNextFloat,
    String? idempotencyKey,
  });
}
