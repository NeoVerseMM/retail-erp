import 'package:decimal/decimal.dart';
import 'package:flutter/foundation.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart';

enum CashMovementKind {
  cashDrop('CASH_DROP', 'Cash Drop'),
  otherCashIn('OTHER_CASH_IN', 'Other Cash In');

  const CashMovementKind(this.apiValue, this.label);

  final String apiValue;
  final String label;
}

enum ShiftCloseReason {
  handover('HANDOVER', 'Shift Handover'),
  endOfDay('END_OF_DAY', 'End of Day');

  const ShiftCloseReason(this.apiValue, this.label);

  final String apiValue;
  final String label;

  static ShiftCloseReason? tryFromApi(String? raw) {
    if (raw == null) return null;
    final normalized = raw.trim().toUpperCase();
    for (final item in values) {
      if (item.apiValue == normalized) return item;
    }
    return null;
  }
}

@immutable
class CashDrawer {
  const CashDrawer({
    required this.id,
    required this.branchId,
    this.branchCode = '',
    this.branchName = '',
    required this.code,
    required this.name,
    required this.defaultOpeningFloat,
    this.isActive = true,
  });

  final String id;
  final String branchId;
  final String branchCode;
  final String branchName;
  final String code;
  final String name;
  final String defaultOpeningFloat;
  final bool isActive;

  factory CashDrawer.fromJson(Map<String, dynamic> json) => CashDrawer(
    id: json['id'] as String? ?? '',
    branchId: json['branchId'] as String? ?? '',
    branchCode: json['branchCode'] as String? ?? '',
    branchName: json['branchName'] as String? ?? '',
    code: json['code'] as String? ?? '',
    name: json['name'] as String? ?? '',
    defaultOpeningFloat: json['defaultOpeningFloat']?.toString() ?? '0',
    isActive: json['isActive'] != false,
  );
}

@immutable
class CashierSession {
  const CashierSession({
    required this.id,
    required this.branchId,
    this.branchCode = '',
    this.branchName = '',
    required this.cashDrawerId,
    this.cashDrawerCode = '',
    this.cashDrawerName = '',
    this.posTerminalId,
    required this.sessionNumber,
    required this.businessDate,
    required this.status,
    required this.cashierUserId,
    required this.cashierMembershipId,
    required this.cashierName,
    required this.openedAt,
    required this.openingFloat,
    this.openingNote,
    this.designatedNextFloat,
    this.floatOverrideReason,
    this.handoverFromSessionId,
    this.handoverExpectedAmount,
    this.handoverDifference,
    this.handoverNote,
    this.closeReason,
    this.closedAt,
    this.expectedClosingCash,
    this.actualClosingCash,
    this.cashVariance,
    this.varianceReason,
    this.closingNote,
    this.version = 1,
  });

  final String id;
  final String branchId;
  final String branchCode;
  final String branchName;
  final String cashDrawerId;
  final String cashDrawerCode;
  final String cashDrawerName;
  final String? posTerminalId;
  final String sessionNumber;
  final String businessDate;
  final String status;
  final String cashierUserId;
  final String cashierMembershipId;
  final String cashierName;
  final String openedAt;
  final String openingFloat;
  final String? openingNote;
  final String? designatedNextFloat;
  final String? floatOverrideReason;
  final String? handoverFromSessionId;
  final String? handoverExpectedAmount;
  final String? handoverDifference;
  final String? handoverNote;
  final ShiftCloseReason? closeReason;
  final String? closedAt;
  final String? expectedClosingCash;
  final String? actualClosingCash;
  final String? cashVariance;
  final String? varianceReason;
  final String? closingNote;
  final int version;

  bool get isOpen => status.trim().toUpperCase() == 'OPEN';

  factory CashierSession.fromJson(Map<String, dynamic> json) => CashierSession(
    id: json['id'] as String? ?? '',
    branchId: json['branchId'] as String? ?? '',
    branchCode: json['branchCode'] as String? ?? '',
    branchName: json['branchName'] as String? ?? '',
    cashDrawerId: json['cashDrawerId'] as String? ?? '',
    cashDrawerCode: json['cashDrawerCode'] as String? ?? '',
    cashDrawerName: json['cashDrawerName'] as String? ?? '',
    posTerminalId: json['posTerminalId'] as String?,
    sessionNumber: json['sessionNumber'] as String? ?? '',
    businessDate: json['businessDate'] as String? ?? '',
    status: (json['status'] as String? ?? 'OPEN').trim().toUpperCase(),
    cashierUserId: json['cashierUserId'] as String? ?? '',
    cashierMembershipId: json['cashierMembershipId'] as String? ?? '',
    cashierName: json['cashierName'] as String? ?? '',
    openedAt: json['openedAt'] as String? ?? '',
    openingFloat: json['openingFloat']?.toString() ?? '0',
    openingNote: json['openingNote'] as String?,
    designatedNextFloat: json['designatedNextFloat']?.toString(),
    floatOverrideReason: json['floatOverrideReason'] as String?,
    handoverFromSessionId: json['handoverFromSessionId'] as String?,
    handoverExpectedAmount: json['handoverExpectedAmount']?.toString(),
    handoverDifference: json['handoverDifference']?.toString(),
    handoverNote: json['handoverNote'] as String?,
    closeReason: ShiftCloseReason.tryFromApi(json['closeReason'] as String?),
    closedAt: json['closedAt'] as String?,
    expectedClosingCash: json['expectedClosingCash']?.toString(),
    actualClosingCash: json['actualClosingCash']?.toString(),
    cashVariance: json['cashVariance']?.toString(),
    varianceReason: json['varianceReason'] as String?,
    closingNote: json['closingNote'] as String?,
    version: (json['version'] as num?)?.toInt() ?? 1,
  );
}

@immutable
class ActiveDrawerSessionSummary {
  const ActiveDrawerSessionSummary({
    required this.sessionId,
    required this.sessionNumber,
    required this.branchId,
    required this.cashDrawerId,
    required this.cashDrawerCode,
    required this.cashDrawerName,
    required this.cashierUserId,
    required this.cashierName,
    required this.businessDate,
    required this.openedAt,
    required this.isCurrentUser,
  });

  final String sessionId;
  final String sessionNumber;
  final String branchId;
  final String cashDrawerId;
  final String cashDrawerCode;
  final String cashDrawerName;
  final String cashierUserId;
  final String cashierName;
  final String businessDate;
  final String openedAt;
  final bool isCurrentUser;

  factory ActiveDrawerSessionSummary.fromJson(Map<String, dynamic> json) =>
      ActiveDrawerSessionSummary(
        sessionId: json['sessionId'] as String? ?? '',
        sessionNumber: json['sessionNumber'] as String? ?? '',
        branchId: json['branchId'] as String? ?? '',
        cashDrawerId: json['cashDrawerId'] as String? ?? '',
        cashDrawerCode: json['cashDrawerCode'] as String? ?? '',
        cashDrawerName: json['cashDrawerName'] as String? ?? '',
        cashierUserId: json['cashierUserId'] as String? ?? '',
        cashierName: json['cashierName'] as String? ?? '',
        businessDate: json['businessDate'] as String? ?? '',
        openedAt: json['openedAt'] as String? ?? '',
        isCurrentUser: json['isCurrentUser'] == true,
      );
}

@immutable
class PendingHandover {
  const PendingHandover({
    required this.sessionId,
    required this.sessionNumber,
    required this.cashDrawerId,
    required this.cashDrawerCode,
    required this.cashDrawerName,
    required this.cashierUserId,
    required this.cashierName,
    required this.closedAt,
    this.handoverAcknowledgedByOutgoingAt,
  });

  final String sessionId;
  final String sessionNumber;
  final String cashDrawerId;
  final String cashDrawerCode;
  final String cashDrawerName;
  final String cashierUserId;
  final String cashierName;
  final String closedAt;
  final String? handoverAcknowledgedByOutgoingAt;

  factory PendingHandover.fromJson(Map<String, dynamic> json) => PendingHandover(
    sessionId: json['sessionId'] as String? ?? '',
    sessionNumber: json['sessionNumber'] as String? ?? '',
    cashDrawerId: json['cashDrawerId'] as String? ?? '',
    cashDrawerCode: json['cashDrawerCode'] as String? ?? '',
    cashDrawerName: json['cashDrawerName'] as String? ?? '',
    cashierUserId: json['cashierUserId'] as String? ?? '',
    cashierName: json['cashierName'] as String? ?? '',
    closedAt: json['closedAt'] as String? ?? '',
    handoverAcknowledgedByOutgoingAt: json['handoverAcknowledgedByOutgoingAt'] as String?,
  );
}

@immutable
class OpeningFloatSuggestion {
  const OpeningFloatSuggestion({
    required this.source,
    required this.suggestedOpeningFloat,
    this.previousSessionId,
    this.previousSessionNumber,
    required this.drawerDefaultOpeningFloat,
    this.requiresOverrideApproval = false,
  });

  final String source;
  final String suggestedOpeningFloat;
  final String? previousSessionId;
  final String? previousSessionNumber;
  final String drawerDefaultOpeningFloat;
  final bool requiresOverrideApproval;

  factory OpeningFloatSuggestion.fromJson(Map<String, dynamic> json) => OpeningFloatSuggestion(
    source: (json['source'] as String? ?? 'NONE').trim().toUpperCase(),
    suggestedOpeningFloat: json['suggestedOpeningFloat']?.toString() ?? '0',
    previousSessionId: json['previousSessionId'] as String?,
    previousSessionNumber: json['previousSessionNumber'] as String?,
    drawerDefaultOpeningFloat: json['drawerDefaultOpeningFloat']?.toString() ?? '0',
    requiresOverrideApproval: json['requiresOverrideApproval'] == true,
  );
}

@immutable
class CurrentCashierSessionStatus {
  const CurrentCashierSessionStatus({
    this.session,
    this.activeDrawerSession,
    this.openDrawerSessions = const <ActiveDrawerSessionSummary>[],
    this.activeDrawerCount = 0,
    this.pendingHandover,
    this.openingFloatSuggestion,
  });

  final CashierSession? session;
  final ActiveDrawerSessionSummary? activeDrawerSession;
  final List<ActiveDrawerSessionSummary> openDrawerSessions;
  final int activeDrawerCount;
  final PendingHandover? pendingHandover;
  final OpeningFloatSuggestion? openingFloatSuggestion;

  factory CurrentCashierSessionStatus.fromJson(Map<String, dynamic> json) {
    final sessionMap = json['session'] as Map<String, dynamic>?;
    final activeDrawerMap = json['activeDrawerSession'] as Map<String, dynamic>?;
    final handoverMap = json['pendingHandover'] as Map<String, dynamic>?;
    final suggestionMap = json['openingFloatSuggestion'] as Map<String, dynamic>?;

    return CurrentCashierSessionStatus(
      session: sessionMap != null ? CashierSession.fromJson(sessionMap) : null,
      activeDrawerSession: activeDrawerMap != null
          ? ActiveDrawerSessionSummary.fromJson(activeDrawerMap)
          : null,
      openDrawerSessions: ((json['openDrawerSessions'] as List<dynamic>?) ?? const <dynamic>[])
          .whereType<Map<String, dynamic>>()
          .map(ActiveDrawerSessionSummary.fromJson)
          .toList(growable: false),
      activeDrawerCount: (json['activeDrawerCount'] as num?)?.toInt() ?? 0,
      pendingHandover: handoverMap != null ? PendingHandover.fromJson(handoverMap) : null,
      openingFloatSuggestion: suggestionMap != null
          ? OpeningFloatSuggestion.fromJson(suggestionMap)
          : null,
    );
  }
}

@immutable
class SessionCashBreakdown {
  const SessionCashBreakdown({
    this.openingFloat = '0',
    this.cashSales = '0',
    this.customerCashCollections = '0',
    this.otherCashIn = '0',
    this.cashRefunds = '0',
    this.cashExpenses = '0',
    this.supplierCashPayments = '0',
    this.cashDrops = '0',
    this.cashPaymentReversals = '0',
    this.totalCashIn = '0',
    this.totalCashOut = '0',
    this.expectedClosingCash = '0',
  });

  final String openingFloat;
  final String cashSales;
  final String customerCashCollections;
  final String otherCashIn;
  final String cashRefunds;
  final String cashExpenses;
  final String supplierCashPayments;
  final String cashDrops;
  final String cashPaymentReversals;
  final String totalCashIn;
  final String totalCashOut;
  final String expectedClosingCash;

  factory SessionCashBreakdown.fromJson(Map<String, dynamic> json) => SessionCashBreakdown(
    openingFloat: json['openingFloat']?.toString() ?? '0',
    cashSales: json['cashSales']?.toString() ?? '0',
    customerCashCollections: json['customerCashCollections']?.toString() ?? '0',
    otherCashIn: json['otherCashIn']?.toString() ?? '0',
    cashRefunds: json['cashRefunds']?.toString() ?? '0',
    cashExpenses: json['cashExpenses']?.toString() ?? '0',
    supplierCashPayments: json['supplierCashPayments']?.toString() ?? '0',
    cashDrops: json['cashDrops']?.toString() ?? '0',
    cashPaymentReversals: json['cashPaymentReversals']?.toString() ?? '0',
    totalCashIn: json['totalCashIn']?.toString() ?? '0',
    totalCashOut: json['totalCashOut']?.toString() ?? '0',
    expectedClosingCash: json['expectedClosingCash']?.toString() ?? '0',
  );
}

@immutable
class SessionPaymentMethodSummary {
  const SessionPaymentMethodSummary({
    required this.paymentMethod,
    required this.count,
    required this.totalAmount,
  });

  final String paymentMethod;
  final int count;
  final String totalAmount;

  factory SessionPaymentMethodSummary.fromJson(Map<String, dynamic> json) =>
      SessionPaymentMethodSummary(
        paymentMethod: json['paymentMethod'] as String? ?? '',
        count: (json['count'] as num?)?.toInt() ?? 0,
        totalAmount: json['totalAmount']?.toString() ?? '0',
      );
}

@immutable
class CashMovementItem {
  const CashMovementItem({
    required this.id,
    required this.movementType,
    required this.direction,
    required this.amount,
    required this.sourceType,
    required this.sourceId,
    this.reason,
    required this.actorId,
    this.approvedById,
    required this.occurredAt,
  });

  final String id;
  final String movementType;
  final String direction;
  final String amount;
  final String sourceType;
  final String sourceId;
  final String? reason;
  final String actorId;
  final String? approvedById;
  final String occurredAt;

  factory CashMovementItem.fromJson(Map<String, dynamic> json) => CashMovementItem(
    id: json['id'] as String? ?? '',
    movementType: json['movementType'] as String? ?? '',
    direction: (json['direction'] as String? ?? 'IN').trim().toUpperCase(),
    amount: json['amount']?.toString() ?? '0',
    sourceType: json['sourceType'] as String? ?? '',
    sourceId: json['sourceId'] as String? ?? '',
    reason: json['reason'] as String?,
    actorId: json['actorId'] as String? ?? '',
    approvedById: json['approvedById'] as String?,
    occurredAt: json['occurredAt'] as String? ?? '',
  );
}

@immutable
class CashCountItem {
  const CashCountItem({
    required this.id,
    required this.countType,
    required this.currencyCode,
    required this.totalAmount,
    required this.countedById,
    required this.countedAt,
    this.notes,
  });

  final String id;
  final String countType;
  final String currencyCode;
  final String totalAmount;
  final String countedById;
  final String countedAt;
  final String? notes;

  factory CashCountItem.fromJson(Map<String, dynamic> json) => CashCountItem(
    id: json['id'] as String? ?? '',
    countType: json['countType'] as String? ?? '',
    currencyCode: json['currencyCode'] as String? ?? 'MMK',
    totalAmount: json['totalAmount']?.toString() ?? '0',
    countedById: json['countedById'] as String? ?? '',
    countedAt: json['countedAt'] as String? ?? '',
    notes: json['notes'] as String?,
  );
}

@immutable
class CashierSessionSummary {
  const CashierSessionSummary({
    required this.session,
    required this.expectedCash,
    required this.cashBreakdown,
    required this.salesCount,
    required this.salesTotal,
    this.paymentsByMethod = const <SessionPaymentMethodSummary>[],
    this.movements = const <CashMovementItem>[],
    this.counts = const <CashCountItem>[],
  });

  final CashierSession session;
  final String expectedCash;
  final SessionCashBreakdown cashBreakdown;
  final int salesCount;
  final String salesTotal;
  final List<SessionPaymentMethodSummary> paymentsByMethod;
  final List<CashMovementItem> movements;
  final List<CashCountItem> counts;

  factory CashierSessionSummary.fromJson(Map<String, dynamic> json) => CashierSessionSummary(
    session: CashierSession.fromJson(
      json['session'] as Map<String, dynamic>? ?? const <String, dynamic>{},
    ),
    expectedCash: json['expectedCash']?.toString() ?? '0',
    cashBreakdown: SessionCashBreakdown.fromJson(
      json['cashBreakdown'] as Map<String, dynamic>? ?? const <String, dynamic>{},
    ),
    salesCount: (json['salesCount'] as num?)?.toInt() ?? 0,
    salesTotal: json['salesTotal']?.toString() ?? '0',
    paymentsByMethod: ((json['paymentsByMethod'] as List<dynamic>?) ?? const <dynamic>[])
        .whereType<Map<String, dynamic>>()
        .map(SessionPaymentMethodSummary.fromJson)
        .toList(growable: false),
    movements: ((json['movements'] as List<dynamic>?) ?? const <dynamic>[])
        .whereType<Map<String, dynamic>>()
        .map(CashMovementItem.fromJson)
        .toList(growable: false),
    counts: ((json['counts'] as List<dynamic>?) ?? const <dynamic>[])
        .whereType<Map<String, dynamic>>()
        .map(CashCountItem.fromJson)
        .toList(growable: false),
  );
}

/// Pure exact-`Decimal` shift math & strict `currencyScale` formatting matching NestJS
/// `cash-calculator.ts` and `normalizeSimpleCashAmount`.
abstract final class ShiftMoneyMath {
  /// Validates a non-negative cash amount against [currencyScale] (`0..2`) without silently
  /// rounding excess decimal places, and returns the parsed [Decimal] or `null` if invalid.
  static Decimal? tryParseForScale(String raw, int currencyScale) {
    final normalized = normalizeMyanmarDigits(raw).trim().replaceAll(',', '');
    if (normalized.isEmpty) return null;
    final parsed = Decimal.tryParse(normalized);
    if (parsed == null || parsed < Decimal.zero) return null;
    final clampedScale = currencyScale.clamp(0, 2);
    if (parsed != parsed.round(scale: clampedScale)) {
      return null;
    }
    return parsed;
  }

  /// Formats a valid non-negative cash amount strictly to [currencyScale] decimal places
  /// (e.g. `"50000"` when `scale == 0`, `"50000.00"` when `scale == 2`).
  /// Throws [FormatException] if invalid, negative, or exceeding [currencyScale] fractional digits.
  static String formatForApi(String raw, int currencyScale) {
    final clampedScale = currencyScale.clamp(0, 2);
    final parsed = tryParseForScale(raw, clampedScale);
    if (parsed == null) {
      throw FormatException(
        clampedScale == 0
            ? 'Amount must be a non-negative whole number.'
            : 'Amount must be non-negative with at most $clampedScale decimal places.',
      );
    }
    return parsed.toStringAsFixed(clampedScale);
  }

  /// Computes exact cash variance (`actualClosingCash - expectedCash`) using `Decimal`.
  /// Negative means short; positive means over; zero means balanced.
  static Decimal calculateVariance({
    required String expectedCash,
    required String actualCash,
    required int currencyScale,
  }) {
    final clampedScale = currencyScale.clamp(0, 2);
    final expected = MoneyFormatter.parseOrZero(normalizeMyanmarDigits(expectedCash));
    final actual = MoneyFormatter.parseOrZero(normalizeMyanmarDigits(actualCash));
    return (actual - expected).round(scale: clampedScale);
  }

  static bool requiresVarianceReason({
    required String expectedCash,
    required String actualCash,
    required int currencyScale,
  }) {
    return calculateVariance(
          expectedCash: expectedCash,
          actualCash: actualCash,
          currencyScale: currencyScale,
        ) !=
        Decimal.zero;
  }

  /// Validates `designatedNextFloat` for `END_OF_DAY` closings (`0 <= designated <= actualClosing`).
  static String? validateDesignatedNextFloat({
    required String designatedRaw,
    required String actualClosingRaw,
    required int currencyScale,
  }) {
    final trimmed = normalizeMyanmarDigits(designatedRaw).trim();
    if (trimmed.isEmpty) return null;
    final clampedScale = currencyScale.clamp(0, 2);
    final designated = tryParseForScale(trimmed, clampedScale);
    if (designated == null) {
      return clampedScale == 0
          ? 'Next opening float must be a non-negative whole number.'
          : 'Next opening float must have at most $clampedScale decimal places.';
    }
    final actual = tryParseForScale(actualClosingRaw, clampedScale);
    if (actual != null && designated > actual) {
      return 'Designated next float cannot exceed actual closing cash.';
    }
    return null;
  }

  /// Determines whether opening a drawer with [openingFloatRaw] requires a float override reason
  /// (and Manager PIN approval if caller lacks `cash.session.review` / `cash.settings.manage`).
  static bool requiresFloatOverrideReason({
    required OpeningFloatSuggestion? suggestion,
    required String openingFloatRaw,
    required int currencyScale,
  }) {
    if (suggestion == null || !suggestion.requiresOverrideApproval) return false;
    final entered = tryParseForScale(openingFloatRaw, currencyScale);
    final suggested = tryParseForScale(suggestion.suggestedOpeningFloat, currencyScale);
    if (entered == null || suggested == null) return false;
    return entered != suggested;
  }

  static bool requiresFloatOverrideApproval({
    required OpeningFloatSuggestion? suggestion,
    required String openingFloatRaw,
    required int currencyScale,
    required List<String> permissions,
  }) {
    if (!requiresFloatOverrideReason(
      suggestion: suggestion,
      openingFloatRaw: openingFloatRaw,
      currencyScale: currencyScale,
    )) {
      return false;
    }
    return !permissions.contains('cash.session.review') &&
        !permissions.contains('cash.settings.manage');
  }
}
