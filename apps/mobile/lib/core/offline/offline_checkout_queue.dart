import 'dart:convert';

import 'package:shared_preferences/shared_preferences.dart';
import 'package:uuid/uuid.dart';

class QueuedCheckoutLine {
  const QueuedCheckoutLine({
    required this.productId,
    required this.productName,
    required this.unitId,
    required this.quantity,
    this.productNameSecondary,
  });

  final String productId;
  final String productName;
  final String? productNameSecondary;
  final String unitId;
  final String quantity;

  Map<String, Object?> toApiJson() => <String, Object?>{
    'productId': productId,
    'unitId': unitId,
    'quantity': quantity,
  };

  Map<String, Object?> toStorageJson() => <String, Object?>{
    'productId': productId,
    'productName': productName,
    if (productNameSecondary != null) 'productNameSecondary': productNameSecondary,
    'unitId': unitId,
    'quantity': quantity,
  };

  factory QueuedCheckoutLine.fromJson(Map<String, dynamic> json) => QueuedCheckoutLine(
    productId: json['productId'] as String? ?? '',
    productName: json['productName'] as String? ?? '',
    productNameSecondary: json['productNameSecondary'] as String?,
    unitId: json['unitId'] as String? ?? '',
    quantity: json['quantity'] as String? ?? '1',
  );
}

class QueuedCheckoutPayment {
  const QueuedCheckoutPayment({required this.paymentMethod, required this.amount});

  final String paymentMethod;
  final String amount;

  Map<String, Object?> toJson() => <String, Object?>{
    'paymentMethod': paymentMethod,
    'amount': amount,
  };

  factory QueuedCheckoutPayment.fromJson(Map<String, dynamic> json) => QueuedCheckoutPayment(
    paymentMethod: json['paymentMethod'] as String? ?? 'CASH',
    amount: json['amount'] as String? ?? '0',
  );
}

class QueuedCheckoutItem {
  const QueuedCheckoutItem({
    required this.idempotencyKey,
    required this.branchId,
    required this.customerId,
    required this.customerName,
    required this.estimatedTotal,
    required this.items,
    required this.payments,
    required this.queuedAtIso,
    this.customerNameSecondary,
    this.notes,
    this.retryCount = 0,
    this.lastError,
  });

  final String idempotencyKey;
  final String branchId;
  final String customerId;
  final String customerName;
  final String? customerNameSecondary;
  final String estimatedTotal;
  final List<QueuedCheckoutLine> items;
  final List<QueuedCheckoutPayment> payments;
  final String queuedAtIso;
  final String? notes;
  final int retryCount;
  final String? lastError;

  Map<String, Object?> toCheckoutPayload() => <String, Object?>{
    'branchId': branchId,
    'customerId': customerId,
    'channel': 'POS',
    if (notes != null && notes!.trim().isNotEmpty) 'notes': notes!.trim(),
    'items': items.map((i) => i.toApiJson()).toList(growable: false),
    'payments': payments.map((p) => p.toJson()).toList(growable: false),
  };

  Map<String, Object?> toStorageJson() => <String, Object?>{
    'idempotencyKey': idempotencyKey,
    'branchId': branchId,
    'customerId': customerId,
    'customerName': customerName,
    if (customerNameSecondary != null) 'customerNameSecondary': customerNameSecondary,
    'estimatedTotal': estimatedTotal,
    'items': items.map((i) => i.toStorageJson()).toList(growable: false),
    'payments': payments.map((p) => p.toJson()).toList(growable: false),
    'queuedAtIso': queuedAtIso,
    if (notes != null) 'notes': notes,
    'retryCount': retryCount,
    if (lastError != null) 'lastError': lastError,
  };

  factory QueuedCheckoutItem.fromJson(Map<String, dynamic> json) => QueuedCheckoutItem(
    idempotencyKey: json['idempotencyKey'] as String? ?? '',
    branchId: json['branchId'] as String? ?? '',
    customerId: json['customerId'] as String? ?? '',
    customerName: json['customerName'] as String? ?? '',
    customerNameSecondary: json['customerNameSecondary'] as String?,
    estimatedTotal: json['estimatedTotal'] as String? ?? '0',
    items: (json['items'] as List<dynamic>? ?? const <dynamic>[])
        .map((e) => QueuedCheckoutLine.fromJson(e as Map<String, dynamic>))
        .toList(growable: false),
    payments: (json['payments'] as List<dynamic>? ?? const <dynamic>[])
        .map((e) => QueuedCheckoutPayment.fromJson(e as Map<String, dynamic>))
        .toList(growable: false),
    queuedAtIso: json['queuedAtIso'] as String? ?? '',
    notes: json['notes'] as String?,
    retryCount: json['retryCount'] as int? ?? 0,
    lastError: json['lastError'] as String?,
  );

  QueuedCheckoutItem copyWith({int? retryCount, String? lastError}) => QueuedCheckoutItem(
    idempotencyKey: idempotencyKey,
    branchId: branchId,
    customerId: customerId,
    customerName: customerName,
    customerNameSecondary: customerNameSecondary,
    estimatedTotal: estimatedTotal,
    items: items,
    payments: payments,
    queuedAtIso: queuedAtIso,
    notes: notes,
    retryCount: retryCount ?? this.retryCount,
    lastError: lastError,
  );
}

/// Persists failed offline POS checkouts per active `(tenantId, userId)` scope with
/// their original UUIDv4 `Idempotency-Key` so retries never double-charge or leak across tenants.
class OfflineCheckoutQueue {
  OfflineCheckoutQueue({required this._prefsFactory, Uuid? uuid}) : _uuid = uuid ?? const Uuid();

  static const String storageKeyPrefix = 'retail_erp_offline_pos_queue_v1';

  static String storageKeyFor({required String tenantId, required String userId}) =>
      '${storageKeyPrefix}_${tenantId}_$userId';

  final Future<SharedPreferences> Function() _prefsFactory;
  final Uuid _uuid;

  Future<List<QueuedCheckoutItem>> loadAll({
    required String tenantId,
    required String userId,
  }) async {
    final prefs = await _prefsFactory();
    final key = storageKeyFor(tenantId: tenantId, userId: userId);
    final raw = prefs.getString(key);
    if (raw == null || raw.isEmpty) {
      return const <QueuedCheckoutItem>[];
    }
    try {
      final decoded = jsonDecode(raw) as List<dynamic>;
      return decoded
          .whereType<Map<String, dynamic>>()
          .map(QueuedCheckoutItem.fromJson)
          .where((item) => item.idempotencyKey.isNotEmpty)
          .toList(growable: false);
    } catch (_) {
      return const <QueuedCheckoutItem>[];
    }
  }

  Future<QueuedCheckoutItem> enqueue({
    required String tenantId,
    required String userId,
    required String branchId,
    required String customerId,
    required String customerName,
    required String estimatedTotal,
    required List<QueuedCheckoutLine> items,
    required List<QueuedCheckoutPayment> payments,
    String? customerNameSecondary,
    String? idempotencyKey,
    String? notes,
    String? lastError,
  }) async {
    final existing = await loadAll(tenantId: tenantId, userId: userId);
    final key = (idempotencyKey != null && idempotencyKey.isNotEmpty) ? idempotencyKey : _uuid.v4();

    final duplicateIdx = existing.indexWhere((item) => item.idempotencyKey == key);
    if (duplicateIdx >= 0) {
      return existing[duplicateIdx];
    }

    final item = QueuedCheckoutItem(
      idempotencyKey: key,
      branchId: branchId,
      customerId: customerId,
      customerName: customerName,
      customerNameSecondary: customerNameSecondary,
      estimatedTotal: estimatedTotal,
      items: items,
      payments: payments,
      queuedAtIso: DateTime.now().toUtc().toIso8601String(),
      notes: notes,
      retryCount: 0,
      lastError: lastError,
    );
    await _save(tenantId: tenantId, userId: userId, items: <QueuedCheckoutItem>[...existing, item]);
    return item;
  }

  Future<List<QueuedCheckoutItem>> markAttemptFailed({
    required String tenantId,
    required String userId,
    required String idempotencyKey,
    required String errorMessage,
  }) async {
    final existing = await loadAll(tenantId: tenantId, userId: userId);
    final updated = existing
        .map((item) {
          if (item.idempotencyKey != idempotencyKey) return item;
          return item.copyWith(retryCount: item.retryCount + 1, lastError: errorMessage);
        })
        .toList(growable: false);
    await _save(tenantId: tenantId, userId: userId, items: updated);
    return updated;
  }

  Future<List<QueuedCheckoutItem>> remove({
    required String tenantId,
    required String userId,
    required String idempotencyKey,
  }) async {
    final existing = await loadAll(tenantId: tenantId, userId: userId);
    final updated = existing
        .where((item) => item.idempotencyKey != idempotencyKey)
        .toList(growable: false);
    await _save(tenantId: tenantId, userId: userId, items: updated);
    return updated;
  }

  Future<void> clear({required String tenantId, required String userId}) async {
    final prefs = await _prefsFactory();
    await prefs.remove(storageKeyFor(tenantId: tenantId, userId: userId));
  }

  Future<void> clearAll() async {
    final prefs = await _prefsFactory();
    final keysToRemove = prefs
        .getKeys()
        .where((key) => key == storageKeyPrefix || key.startsWith('${storageKeyPrefix}_'))
        .toList(growable: false);
    for (final key in keysToRemove) {
      await prefs.remove(key);
    }
  }

  Future<void> _save({
    required String tenantId,
    required String userId,
    required List<QueuedCheckoutItem> items,
  }) async {
    final prefs = await _prefsFactory();
    await prefs.setString(
      storageKeyFor(tenantId: tenantId, userId: userId),
      jsonEncode(items.map((e) => e.toStorageJson()).toList(growable: false)),
    );
  }
}
