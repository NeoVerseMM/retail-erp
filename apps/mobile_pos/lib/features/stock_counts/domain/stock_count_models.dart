import 'package:decimal/decimal.dart';
import 'package:flutter/foundation.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart';

enum StockCountType {
  full('FULL', 'Full'),
  cycle('CYCLE', 'Cycle'),
  category('CATEGORY', 'Category'),
  spot('SPOT', 'Spot');

  const StockCountType(this.apiValue, this.label);

  final String apiValue;
  final String label;

  static StockCountType fromApi(String? raw) => values.firstWhere(
    (t) => t.apiValue == (raw ?? '').trim().toUpperCase(),
    orElse: () => StockCountType.cycle,
  );
}

enum StockCountStatus {
  inProgress('IN_PROGRESS', 'In Progress'),
  submitted('SUBMITTED', 'Submitted'),
  approved('APPROVED', 'Approved'),
  cancelled('CANCELLED', 'Cancelled');

  const StockCountStatus(this.apiValue, this.label);

  final String apiValue;
  final String label;

  static StockCountStatus fromApi(String? raw) => values.firstWhere(
    (s) => s.apiValue == (raw ?? '').trim().toUpperCase(),
    orElse: () => StockCountStatus.inProgress,
  );
}

enum StockCountLineStatus {
  pending('PENDING', 'Pending'),
  counted('COUNTED', 'Counted'),
  recountRequired('RECOUNT_REQUIRED', 'Recount'),
  skipped('SKIPPED', 'Skipped'),
  adjusted('ADJUSTED', 'Adjusted');

  const StockCountLineStatus(this.apiValue, this.label);

  final String apiValue;
  final String label;

  static StockCountLineStatus fromApi(String? raw) => values.firstWhere(
    (s) => s.apiValue == (raw ?? '').trim().toUpperCase(),
    orElse: () => StockCountLineStatus.pending,
  );
}

@immutable
class StockCountPaginationMeta {
  const StockCountPaginationMeta({
    this.page = 1,
    this.limit = 50,
    this.totalItems = 0,
    this.totalPages = 1,
    this.hasNextPage = false,
  });

  final int page;
  final int limit;
  final int totalItems;
  final int totalPages;
  final bool hasNextPage;

  factory StockCountPaginationMeta.fromJson(Map<String, dynamic>? json) {
    if (json == null) return const StockCountPaginationMeta();
    return StockCountPaginationMeta(
      page: (json['page'] as num?)?.toInt() ?? 1,
      limit: (json['limit'] as num?)?.toInt() ?? 50,
      totalItems: (json['totalItems'] as num?)?.toInt() ?? 0,
      totalPages: (json['totalPages'] as num?)?.toInt() ?? 1,
      hasNextPage: json['hasNextPage'] == true,
    );
  }
}

@immutable
class PaginatedStockCounts {
  const PaginatedStockCounts({required this.data, required this.meta});

  final List<StockCountSummary> data;
  final StockCountPaginationMeta meta;
}

@immutable
class PaginatedStockCountLines {
  const PaginatedStockCountLines({required this.data, required this.meta});

  final List<StockCountLine> data;
  final StockCountPaginationMeta meta;
}

@immutable
class CycleCountCandidate {
  const CycleCountCandidate({
    required this.productId,
    required this.sku,
    required this.name,
    this.nameSecondary,
    this.categoryName,
    required this.baseUnitCode,
    required this.quantityOnHand,
    required this.averageCost,
    required this.stockValue,
    required this.movementCount30d,
    required this.mismatchCount90d,
    this.lastCountedAt,
    this.daysSinceLastCount,
    required this.priorityScore,
    required this.priorityReasons,
  });

  final String productId;
  final String sku;
  final String name;
  final String? nameSecondary;
  final String? categoryName;
  final String baseUnitCode;
  final String quantityOnHand;
  final String averageCost;
  final String stockValue;
  final int movementCount30d;
  final int mismatchCount90d;
  final String? lastCountedAt;
  final int? daysSinceLastCount;
  final int priorityScore;
  final List<String> priorityReasons;

  factory CycleCountCandidate.fromJson(Map<String, dynamic> json) => CycleCountCandidate(
    productId: json['productId'] as String? ?? '',
    sku: json['sku'] as String? ?? '',
    name: json['name'] as String? ?? '',
    nameSecondary: (json['nameSecondary'] as String?)?.trim(),
    categoryName: (json['categoryName'] as String?)?.trim(),
    baseUnitCode: json['baseUnitCode'] as String? ?? 'PCS',
    quantityOnHand: json['quantityOnHand']?.toString() ?? '0',
    averageCost: json['averageCost']?.toString() ?? '0',
    stockValue: json['stockValue']?.toString() ?? '0',
    movementCount30d: (json['movementCount30d'] as num?)?.toInt() ?? 0,
    mismatchCount90d: (json['mismatchCount90d'] as num?)?.toInt() ?? 0,
    lastCountedAt: json['lastCountedAt'] as String?,
    daysSinceLastCount: (json['daysSinceLastCount'] as num?)?.toInt(),
    priorityScore: (json['priorityScore'] as num?)?.toInt() ?? 0,
    priorityReasons: ((json['priorityReasons'] as List<dynamic>?) ?? const <dynamic>[])
        .map((e) => e.toString())
        .where((e) => e.isNotEmpty)
        .toList(growable: false),
  );
}

@immutable
class StockCountSummary {
  const StockCountSummary({
    required this.id,
    required this.tenantId,
    required this.branchId,
    required this.branchCode,
    required this.branchName,
    this.branchNameSecondary,
    required this.countNumber,
    required this.countType,
    required this.status,
    required this.isBlind,
    required this.blindMasked,
    this.categoryId,
    this.categoryName,
    this.title,
    this.notes,
    required this.createdById,
    this.createdByName,
    this.submittedById,
    this.submittedByName,
    this.submittedAt,
    this.approvedById,
    this.approvedByName,
    this.approvedAt,
    this.approvalNotes,
    this.cancelledById,
    this.cancelledAt,
    this.cancelReason,
    required this.totalLines,
    required this.pendingLines,
    required this.countedLines,
    required this.recountLines,
    required this.skippedLines,
    required this.adjustedLines,
    this.varianceLines,
    required this.makerCheckerBlocked,
    required this.createdAt,
    required this.updatedAt,
  });

  final String id;
  final String tenantId;
  final String branchId;
  final String branchCode;
  final String branchName;
  final String? branchNameSecondary;
  final String countNumber;
  final StockCountType countType;
  final StockCountStatus status;
  final bool isBlind;
  final bool blindMasked;
  final String? categoryId;
  final String? categoryName;
  final String? title;
  final String? notes;
  final String createdById;
  final String? createdByName;
  final String? submittedById;
  final String? submittedByName;
  final String? submittedAt;
  final String? approvedById;
  final String? approvedByName;
  final String? approvedAt;
  final String? approvalNotes;
  final String? cancelledById;
  final String? cancelledAt;
  final String? cancelReason;
  final int totalLines;
  final int pendingLines;
  final int countedLines;
  final int recountLines;
  final int skippedLines;
  final int adjustedLines;
  final int? varianceLines;
  final bool makerCheckerBlocked;
  final String createdAt;
  final String updatedAt;

  /// Progress fraction for `LinearProgressIndicator` (`0.0` to `1.0`).
  double get progressFraction {
    if (totalLines <= 0) return 0;
    final completed = countedLines + adjustedLines + skippedLines;
    return (completed / totalLines).clamp(0, 1);
  }

  factory StockCountSummary.fromJson(Map<String, dynamic> json) => StockCountSummary(
    id: json['id'] as String? ?? '',
    tenantId: json['tenantId'] as String? ?? '',
    branchId: json['branchId'] as String? ?? '',
    branchCode: json['branchCode'] as String? ?? '',
    branchName: json['branchName'] as String? ?? '',
    branchNameSecondary: (json['branchNameSecondary'] as String?)?.trim(),
    countNumber: json['countNumber'] as String? ?? '',
    countType: StockCountType.fromApi(json['countType'] as String?),
    status: StockCountStatus.fromApi(json['status'] as String?),
    isBlind: json['isBlind'] == true,
    blindMasked: json['blindMasked'] == true,
    categoryId: json['categoryId'] as String?,
    categoryName: (json['categoryName'] as String?)?.trim(),
    title: (json['title'] as String?)?.trim(),
    notes: (json['notes'] as String?)?.trim(),
    createdById: json['createdById'] as String? ?? '',
    createdByName: (json['createdByName'] as String?)?.trim(),
    submittedById: json['submittedById'] as String?,
    submittedByName: (json['submittedByName'] as String?)?.trim(),
    submittedAt: json['submittedAt'] as String?,
    approvedById: json['approvedById'] as String?,
    approvedByName: (json['approvedByName'] as String?)?.trim(),
    approvedAt: json['approvedAt'] as String?,
    approvalNotes: (json['approvalNotes'] as String?)?.trim(),
    cancelledById: json['cancelledById'] as String?,
    cancelledAt: json['cancelledAt'] as String?,
    cancelReason: (json['cancelReason'] as String?)?.trim(),
    totalLines: (json['totalLines'] as num?)?.toInt() ?? 0,
    pendingLines: (json['pendingLines'] as num?)?.toInt() ?? 0,
    countedLines: (json['countedLines'] as num?)?.toInt() ?? 0,
    recountLines: (json['recountLines'] as num?)?.toInt() ?? 0,
    skippedLines: (json['skippedLines'] as num?)?.toInt() ?? 0,
    adjustedLines: (json['adjustedLines'] as num?)?.toInt() ?? 0,
    varianceLines: (json['varianceLines'] as num?)?.toInt(),
    makerCheckerBlocked: json['makerCheckerBlocked'] == true,
    createdAt: json['createdAt'] as String? ?? '',
    updatedAt: json['updatedAt'] as String? ?? '',
  );
}

@immutable
class StockCountUnitOption {
  const StockCountUnitOption({
    required this.unitId,
    required this.unitCode,
    required this.unitName,
    required this.allowsDecimal,
    required this.factorToBase,
    required this.isBaseUnit,
  });

  final String unitId;
  final String unitCode;
  final String unitName;
  final bool allowsDecimal;
  final String factorToBase;
  final bool isBaseUnit;

  factory StockCountUnitOption.fromJson(Map<String, dynamic> json) => StockCountUnitOption(
    unitId: json['unitId'] as String? ?? '',
    unitCode: json['unitCode'] as String? ?? 'PCS',
    unitName: json['unitName'] as String? ?? '',
    allowsDecimal: json['allowsDecimal'] == true,
    factorToBase: json['factorToBase']?.toString() ?? '1',
    isBaseUnit: json['isBaseUnit'] == true,
  );
}

@immutable
class StockCountEntry {
  const StockCountEntry({
    required this.id,
    required this.attemptNumber,
    required this.unitId,
    required this.unitCode,
    required this.enteredQuantity,
    required this.conversionFactor,
    required this.countedBaseQuantity,
    this.systemQuantityAtCount,
    this.varianceBaseQuantity,
    required this.countedById,
    this.countedByName,
    this.notes,
    required this.createdAt,
  });

  final String id;
  final int attemptNumber;
  final String unitId;
  final String unitCode;
  final String enteredQuantity;
  final String conversionFactor;
  final String countedBaseQuantity;
  final String? systemQuantityAtCount;
  final String? varianceBaseQuantity;
  final String countedById;
  final String? countedByName;
  final String? notes;
  final String createdAt;

  factory StockCountEntry.fromJson(Map<String, dynamic> json) => StockCountEntry(
    id: json['id'] as String? ?? '',
    attemptNumber: (json['attemptNumber'] as num?)?.toInt() ?? 1,
    unitId: json['unitId'] as String? ?? '',
    unitCode: json['unitCode'] as String? ?? '',
    enteredQuantity: json['enteredQuantity']?.toString() ?? '0',
    conversionFactor: json['conversionFactor']?.toString() ?? '1',
    countedBaseQuantity: json['countedBaseQuantity']?.toString() ?? '0',
    systemQuantityAtCount: json['systemQuantityAtCount']?.toString(),
    varianceBaseQuantity: json['varianceBaseQuantity']?.toString(),
    countedById: json['countedById'] as String? ?? '',
    countedByName: (json['countedByName'] as String?)?.trim(),
    notes: (json['notes'] as String?)?.trim(),
    createdAt: json['createdAt'] as String? ?? '',
  );
}

@immutable
class StockCountLine {
  const StockCountLine({
    required this.id,
    required this.stockCountId,
    required this.productId,
    required this.sku,
    required this.productName,
    this.productNameSecondary,
    this.categoryName,
    required this.baseUnitId,
    required this.baseUnitCode,
    required this.baseUnitAllowsDecimal,
    required this.status,
    this.systemQuantitySnapshot,
    this.liveQuantityOnHand,
    this.hasStockChangedSinceCount = false,
    this.unitCostSnapshot,
    this.countedUnitId,
    this.countedUnitCode,
    this.enteredQuantity,
    this.conversionFactor,
    this.countedBaseQuantity,
    this.varianceBaseQuantity,
    this.varianceValue,
    this.recountCount = 0,
    this.recountReason,
    this.countedById,
    this.countedByName,
    this.countedAt,
    this.notes,
    this.availableUnits = const <StockCountUnitOption>[],
    this.entries = const <StockCountEntry>[],
  });

  final String id;
  final String stockCountId;
  final String productId;
  final String sku;
  final String productName;
  final String? productNameSecondary;
  final String? categoryName;
  final String baseUnitId;
  final String baseUnitCode;
  final bool baseUnitAllowsDecimal;
  final StockCountLineStatus status;
  final String? systemQuantitySnapshot;
  final String? liveQuantityOnHand;
  final bool hasStockChangedSinceCount;
  final String? unitCostSnapshot;
  final String? countedUnitId;
  final String? countedUnitCode;
  final String? enteredQuantity;
  final String? conversionFactor;
  final String? countedBaseQuantity;
  final String? varianceBaseQuantity;
  final String? varianceValue;
  final int recountCount;
  final String? recountReason;
  final String? countedById;
  final String? countedByName;
  final String? countedAt;
  final String? notes;
  final List<StockCountUnitOption> availableUnits;
  final List<StockCountEntry> entries;

  StockCountUnitOption get defaultUnit {
    if (availableUnits.isEmpty) {
      return StockCountUnitOption(
        unitId: baseUnitId,
        unitCode: baseUnitCode,
        unitName: baseUnitCode,
        allowsDecimal: baseUnitAllowsDecimal,
        factorToBase: '1',
        isBaseUnit: true,
      );
    }
    if (countedUnitId != null && countedUnitId!.isNotEmpty) {
      for (final u in availableUnits) {
        if (u.unitId == countedUnitId) return u;
      }
    }
    for (final u in availableUnits) {
      if (u.isBaseUnit) return u;
    }
    return availableUnits.first;
  }

  factory StockCountLine.fromJson(Map<String, dynamic> json) => StockCountLine(
    id: json['id'] as String? ?? '',
    stockCountId: json['stockCountId'] as String? ?? '',
    productId: json['productId'] as String? ?? '',
    sku: json['sku'] as String? ?? '',
    productName: json['productName'] as String? ?? '',
    productNameSecondary: (json['productNameSecondary'] as String?)?.trim(),
    categoryName: (json['categoryName'] as String?)?.trim(),
    baseUnitId: json['baseUnitId'] as String? ?? '',
    baseUnitCode: json['baseUnitCode'] as String? ?? 'PCS',
    baseUnitAllowsDecimal: json['baseUnitAllowsDecimal'] == true,
    status: StockCountLineStatus.fromApi(json['status'] as String?),
    systemQuantitySnapshot: json['systemQuantitySnapshot']?.toString(),
    liveQuantityOnHand: json['liveQuantityOnHand']?.toString(),
    hasStockChangedSinceCount: json['hasStockChangedSinceCount'] == true,
    unitCostSnapshot: json['unitCostSnapshot']?.toString(),
    countedUnitId: json['countedUnitId'] as String?,
    countedUnitCode: json['countedUnitCode'] as String?,
    enteredQuantity: json['enteredQuantity']?.toString(),
    conversionFactor: json['conversionFactor']?.toString(),
    countedBaseQuantity: json['countedBaseQuantity']?.toString(),
    varianceBaseQuantity: json['varianceBaseQuantity']?.toString(),
    varianceValue: json['varianceValue']?.toString(),
    recountCount: (json['recountCount'] as num?)?.toInt() ?? 0,
    recountReason: (json['recountReason'] as String?)?.trim(),
    countedById: json['countedById'] as String?,
    countedByName: (json['countedByName'] as String?)?.trim(),
    countedAt: json['countedAt'] as String?,
    notes: (json['notes'] as String?)?.trim(),
    availableUnits: ((json['availableUnits'] as List<dynamic>?) ?? const <dynamic>[])
        .whereType<Map<String, dynamic>>()
        .map(StockCountUnitOption.fromJson)
        .toList(growable: false),
    entries: ((json['entries'] as List<dynamic>?) ?? const <dynamic>[])
        .whereType<Map<String, dynamic>>()
        .map(StockCountEntry.fromJson)
        .toList(growable: false),
  );
}

@immutable
class StockCountQuantityValidation {
  const StockCountQuantityValidation._({this.formattedQuantity, this.errorMessage});

  const StockCountQuantityValidation.valid(String formatted) : this._(formattedQuantity: formatted);

  const StockCountQuantityValidation.invalid(String error) : this._(errorMessage: error);

  final String? formattedQuantity;
  final String? errorMessage;

  bool get isValid => formattedQuantity != null && errorMessage == null;
}

/// Validates and normalizes a physical shelf count quantity against NestJS `QUANTITY_INPUT_PATTERN`
/// (`^\d+(\.\d{1,4})?$`) and unit `allowsDecimal` rules using exact `Decimal` math.
StockCountQuantityValidation validateAndFormatStockCountQuantity(
  String rawInput, {
  required bool allowsDecimal,
  String unitCode = 'unit',
}) {
  final normalized = normalizeMyanmarDigits(rawInput).trim();
  if (normalized.isEmpty) {
    return const StockCountQuantityValidation.invalid('Enter a counted quantity (0 or greater).');
  }
  if (!MoneyFormatter.isValidQuantityInput(normalized)) {
    return const StockCountQuantityValidation.invalid(
      'Enter a non-negative quantity with up to 4 decimal places.',
    );
  }
  final dec = Decimal.tryParse(normalized);
  if (dec == null || dec < Decimal.zero) {
    return const StockCountQuantityValidation.invalid('Quantity must be 0 or greater.');
  }
  if (!allowsDecimal && dec != dec.truncate()) {
    return StockCountQuantityValidation.invalid(
      '$unitCode does not allow fractional quantities. Enter a whole number.',
    );
  }
  if (!allowsDecimal) {
    return StockCountQuantityValidation.valid(dec.truncate().toString());
  }
  final fixed = dec.toStringAsFixed(4);
  final trimmed = fixed.replaceFirst(RegExp(r'0+$'), '').replaceFirst(RegExp(r'\.$'), '');
  return StockCountQuantityValidation.valid(trimmed.isEmpty ? '0' : trimmed);
}
