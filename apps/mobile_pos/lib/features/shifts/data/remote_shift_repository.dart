import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:uuid/uuid.dart';

import '../../../core/network/pos_api_client.dart';
import '../../auth/presentation/staff_auth_controller.dart';
import '../domain/shift_models.dart';
import '../domain/shift_repository.dart';

class RemoteShiftRepository implements ShiftRepository {
  RemoteShiftRepository({required this._apiClient, Uuid? uuid}) : _uuid = uuid ?? const Uuid();

  final PosApiClient _apiClient;
  final Uuid _uuid;

  @override
  Future<CurrentCashierSessionStatus> getCurrentSession({
    required String branchId,
    String? cashDrawerId,
  }) async {
    final trimmedDrawerId = cashDrawerId?.trim();
    final response = await _apiClient.get<Map<String, dynamic>>(
      '/api/v1/cashier-sessions/current',
      queryParameters: <String, Object?>{
        'branchId': branchId.trim(),
        if (trimmedDrawerId != null && trimmedDrawerId.isNotEmpty) 'cashDrawerId': trimmedDrawerId,
      },
    );
    return CurrentCashierSessionStatus.fromJson(response.data ?? const <String, dynamic>{});
  }

  @override
  Future<List<CashDrawer>> listDrawers({required String branchId}) async {
    final response = await _apiClient.get<List<dynamic>>(
      '/api/v1/cash/drawers',
      queryParameters: <String, Object?>{'branchId': branchId.trim()},
    );
    final rows = response.data ?? const <dynamic>[];
    return rows
        .whereType<Map<String, dynamic>>()
        .map(CashDrawer.fromJson)
        .where((drawer) => drawer.id.isNotEmpty)
        .toList(growable: false);
  }

  @override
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
  }) async {
    final formattedFloat = ShiftMoneyMath.formatForApi(openingFloatAmount, currencyScale);
    final trimmedDrawerId = cashDrawerId?.trim();
    final trimmedOpeningNote = openingNote?.trim();
    final trimmedOverrideReason = floatOverrideReason?.trim();
    final trimmedOverrideToken = overrideApprovalToken?.trim();
    final trimmedHandoverId = handoverFromSessionId?.trim();
    final trimmedHandoverNote = handoverNote?.trim();

    final response = await _apiClient.post<Map<String, dynamic>>(
      '/api/v1/cashier-sessions/open',
      idempotencyKey: (idempotencyKey != null && idempotencyKey.trim().isNotEmpty)
          ? idempotencyKey.trim()
          : _uuid.v4(),
      data: <String, Object?>{
        'branchId': branchId.trim(),
        if (trimmedDrawerId != null && trimmedDrawerId.isNotEmpty) 'cashDrawerId': trimmedDrawerId,
        'openingFloatAmount': formattedFloat,
        if (trimmedOpeningNote != null && trimmedOpeningNote.isNotEmpty)
          'openingNote': trimmedOpeningNote,
        if (trimmedOverrideReason != null && trimmedOverrideReason.isNotEmpty)
          'floatOverrideReason': trimmedOverrideReason,
        if (trimmedOverrideToken != null && trimmedOverrideToken.isNotEmpty)
          'overrideApprovalToken': trimmedOverrideToken,
        if (trimmedHandoverId != null && trimmedHandoverId.isNotEmpty)
          'handoverFromSessionId': trimmedHandoverId,
        if (trimmedHandoverNote != null && trimmedHandoverNote.isNotEmpty)
          'handoverNote': trimmedHandoverNote,
      },
    );
    return CashierSession.fromJson(response.data ?? const <String, dynamic>{});
  }

  @override
  Future<CashierSessionSummary> getSessionSummary(String sessionId) async {
    final response = await _apiClient.get<Map<String, dynamic>>(
      '/api/v1/cashier-sessions/${sessionId.trim()}/summary',
    );
    return CashierSessionSummary.fromJson(response.data ?? const <String, dynamic>{});
  }

  @override
  Future<CashierSessionSummary> recordCashMovement({
    required String sessionId,
    required CashMovementKind type,
    required String amount,
    required int currencyScale,
    required String reason,
    String? approvalToken,
    String? idempotencyKey,
  }) async {
    final formattedAmount = ShiftMoneyMath.formatForApi(amount, currencyScale);
    final trimmedApprovalToken = approvalToken?.trim();
    final response = await _apiClient.post<Map<String, dynamic>>(
      '/api/v1/cashier-sessions/${sessionId.trim()}/cash-movements',
      idempotencyKey: (idempotencyKey != null && idempotencyKey.trim().isNotEmpty)
          ? idempotencyKey.trim()
          : _uuid.v4(),
      data: <String, Object?>{
        'type': type.apiValue,
        'amount': formattedAmount,
        'reason': reason.trim(),
        if (trimmedApprovalToken != null && trimmedApprovalToken.isNotEmpty)
          'approvalToken': trimmedApprovalToken,
      },
    );
    return CashierSessionSummary.fromJson(response.data ?? const <String, dynamic>{});
  }

  @override
  Future<CashierSession> closeSession({
    required String sessionId,
    required String actualClosingCash,
    required int currencyScale,
    required ShiftCloseReason closeReason,
    String? varianceReason,
    String? closingNote,
    String? designatedNextFloat,
    String? idempotencyKey,
  }) async {
    final formattedClosing = ShiftMoneyMath.formatForApi(actualClosingCash, currencyScale);
    final trimmedVarianceReason = varianceReason?.trim();
    final trimmedClosingNote = closingNote?.trim();
    final trimmedNextFloat = designatedNextFloat?.trim();
    final formattedNextFloat =
        (closeReason == ShiftCloseReason.endOfDay &&
            trimmedNextFloat != null &&
            trimmedNextFloat.isNotEmpty)
        ? ShiftMoneyMath.formatForApi(trimmedNextFloat, currencyScale)
        : null;

    final response = await _apiClient.post<Map<String, dynamic>>(
      '/api/v1/cashier-sessions/${sessionId.trim()}/close',
      idempotencyKey: (idempotencyKey != null && idempotencyKey.trim().isNotEmpty)
          ? idempotencyKey.trim()
          : _uuid.v4(),
      data: <String, Object?>{
        'actualClosingCash': formattedClosing,
        'closeReason': closeReason.apiValue,
        if (trimmedVarianceReason != null && trimmedVarianceReason.isNotEmpty)
          'varianceReason': trimmedVarianceReason,
        if (trimmedClosingNote != null && trimmedClosingNote.isNotEmpty)
          'closingNote': trimmedClosingNote,
        'designatedNextFloat': ?formattedNextFloat,
      },
    );
    return CashierSession.fromJson(response.data ?? const <String, dynamic>{});
  }
}

final shiftRepositoryProvider = Provider<ShiftRepository>((ref) {
  return RemoteShiftRepository(apiClient: ref.watch(posApiClientProvider));
});
