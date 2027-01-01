import 'dart:convert';

import 'package:shared_preferences/shared_preferences.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart';

import '../domain/pos_models.dart';

/// Tenant-and-branch scoped local storage port (backed by SharedPreferences in Phase 1;
/// designed as a clean seam for encrypted SQLite/SQLCipher swap in Phase 3).
abstract interface class PosLocalStore {
  Future<List<PosCatalogItem>> readCatalog({required String tenantId, required String branchId});
  Future<void> writeCatalog({
    required String tenantId,
    required String branchId,
    required List<PosCatalogItem> items,
  });

  Future<List<PosBranch>> readBranches({required String tenantId});
  Future<void> writeBranches({required String tenantId, required List<PosBranch> branches});

  Future<String?> readSelectedBranchId({required String tenantId});
  Future<void> writeSelectedBranchId({required String tenantId, required String branchId});

  Future<List<PosCustomer>> readCustomers({required String tenantId});
  Future<void> writeCustomers({required String tenantId, required List<PosCustomer> customers});

  Future<PosShopProfile?> readShopProfile({required String tenantId});
  Future<void> writeShopProfile({required String tenantId, required PosShopProfile profile});

  Future<String?> readWalkInCustomerId({required String tenantId});
  Future<void> writeWalkInCustomerId({required String tenantId, required String customerId});

  Future<List<OfflineQueuedSale>> readOutbox({required String tenantId, required String branchId});
  Future<void> writeOutbox({
    required String tenantId,
    required String branchId,
    required List<OfflineQueuedSale> sales,
  });

  /// Counts pending or failed offline sales across ALL branches for [tenantId].
  Future<int> countPendingOutboxForTenant({required String tenantId});

  /// Non-secret metadata tracking which tenant last owned operational SQLite data
  /// on this device so cross-tenant switches wipe stale Shop A outbox/logs even
  /// after session expiration.
  Future<String?> readLastActiveTenantId();
  Future<void> writeLastActiveTenantId(String tenantId);

  /// Deletes all operational cache, outbox, cursor, archive, and tenant-scoped
  /// metadata rows belonging to any tenant other than [activeTenantId].
  Future<void> purgeOtherTenantsData({required String activeTenantId});

  Future<String> nextOfflineReceiptNumber({required String tenantId, required String branchId});

  Future<ThermalPrinterConfig> readPrinterConfig();
  Future<void> writePrinterConfig(ThermalPrinterConfig config);

  Future<PosSyncCursor?> readSyncCursor({
    required String tenantId,
    required String branchId,
    required String resource,
  });
  Future<void> writeSyncCursor({
    required String tenantId,
    required String branchId,
    required String resource,
    required String cursorIso,
  });
  Future<void> clearSyncCursors({required String tenantId, String? branchId});

  Future<void> upsertReceiptArchive({
    required String tenantId,
    required String branchId,
    required OfflineQueuedSale sale,
  });
  Future<List<OfflineQueuedSale>> searchReceiptArchive({
    required String tenantId,
    required String branchId,
    String query = '',
    int limit = 100,
  });

  Future<void> applyCatalogDelta({
    required String tenantId,
    required String branchId,
    required List<PosCatalogItem> upserts,
    required Set<String> tombstonedProductIds,
    bool preserveExistingStock = false,
  });
  Future<void> applyInventoryDelta({
    required String tenantId,
    required String branchId,
    required Map<String, String> availableStockByProductId,
  });
  Future<void> applyCustomersDelta({
    required String tenantId,
    required String branchId,
    required List<PosCustomer> upserts,
    required Set<String> tombstonedCustomerIds,
  });

  /// Safe cache reset: clears ONLY catalog, customer, and sync cursor caches.
  /// NEVER touches `outbox_sales`, `receipt_archive`, or `printer_config`.
  Future<void> clearCatalogAndCustomerCache({required String tenantId, String? branchId});

  Future<void> clearTenantData({required String tenantId, required String branchId});
}

class SharedPrefsPosLocalStore implements PosLocalStore {
  const SharedPrefsPosLocalStore();

  String _catalogKey(String tenantId, String branchId) => 'velapos_catalog_${tenantId}_$branchId';
  String _branchesKey(String tenantId) => 'velapos_branches_$tenantId';
  String _selectedBranchKey(String tenantId) => 'velapos_selected_branch_$tenantId';
  String _customersKey(String tenantId) => 'velapos_customers_$tenantId';
  String _shopProfileKey(String tenantId) => 'velapos_shop_profile_$tenantId';
  String _walkInKey(String tenantId) => 'velapos_walkin_$tenantId';
  String _outboxKey(String tenantId, String branchId) => 'velapos_outbox_${tenantId}_$branchId';
  String _seqKey(String tenantId, String branchId, String ymd) =>
      'velapos_seq_${tenantId}_${branchId}_$ymd';
  String _cursorKey(String tenantId, String branchId, String resource) =>
      'velapos_cursor_${tenantId}_${branchId}_$resource';
  String _archiveKey(String tenantId, String branchId) =>
      'velapos_receipt_archive_${tenantId}_$branchId';
  static const String _printerKey = 'velapos_printer_config_v1';
  static const String _lastActiveTenantKey = 'velapos_last_active_tenant_id_v1';

  @override
  Future<List<PosCatalogItem>> readCatalog({
    required String tenantId,
    required String branchId,
  }) async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_catalogKey(tenantId, branchId));
    if (raw == null || raw.isEmpty) {
      return const <PosCatalogItem>[];
    }
    try {
      final list = jsonDecode(raw) as List<dynamic>;
      return list
          .whereType<Map<String, dynamic>>()
          .map(PosCatalogItem.fromJson)
          .toList(growable: false);
    } catch (_) {
      return const <PosCatalogItem>[];
    }
  }

  @override
  Future<void> writeCatalog({
    required String tenantId,
    required String branchId,
    required List<PosCatalogItem> items,
  }) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(
      _catalogKey(tenantId, branchId),
      jsonEncode(items.map((e) => e.toJson()).toList(growable: false)),
    );
  }

  @override
  Future<List<PosBranch>> readBranches({required String tenantId}) async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_branchesKey(tenantId));
    if (raw == null || raw.isEmpty) return const <PosBranch>[];
    try {
      final list = jsonDecode(raw) as List<dynamic>;
      return list.whereType<Map<String, dynamic>>().map(PosBranch.fromJson).toList(growable: false);
    } catch (_) {
      return const <PosBranch>[];
    }
  }

  @override
  Future<void> writeBranches({required String tenantId, required List<PosBranch> branches}) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(
      _branchesKey(tenantId),
      jsonEncode(branches.map((b) => b.toJson()).toList(growable: false)),
    );
  }

  @override
  Future<String?> readSelectedBranchId({required String tenantId}) async {
    final prefs = await SharedPreferences.getInstance();
    final value = prefs.getString(_selectedBranchKey(tenantId))?.trim();
    return (value != null && value.isNotEmpty) ? value : null;
  }

  @override
  Future<void> writeSelectedBranchId({required String tenantId, required String branchId}) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_selectedBranchKey(tenantId), branchId.trim());
  }

  @override
  Future<List<PosCustomer>> readCustomers({required String tenantId}) async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_customersKey(tenantId));
    if (raw == null || raw.isEmpty) return const <PosCustomer>[];
    try {
      final list = jsonDecode(raw) as List<dynamic>;
      return list
          .whereType<Map<String, dynamic>>()
          .map(PosCustomer.fromJson)
          .toList(growable: false);
    } catch (_) {
      return const <PosCustomer>[];
    }
  }

  @override
  Future<void> writeCustomers({
    required String tenantId,
    required List<PosCustomer> customers,
  }) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(
      _customersKey(tenantId),
      jsonEncode(customers.map((c) => c.toJson()).toList(growable: false)),
    );
  }

  @override
  Future<PosShopProfile?> readShopProfile({required String tenantId}) async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_shopProfileKey(tenantId));
    if (raw == null || raw.isEmpty) return null;
    try {
      final map = jsonDecode(raw) as Map<String, dynamic>;
      return PosShopProfile.fromJson(map);
    } catch (_) {
      return null;
    }
  }

  @override
  Future<void> writeShopProfile({required String tenantId, required PosShopProfile profile}) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_shopProfileKey(tenantId), jsonEncode(profile.toJson()));
  }

  @override
  Future<String?> readWalkInCustomerId({required String tenantId}) async {
    final prefs = await SharedPreferences.getInstance();
    final value = prefs.getString(_walkInKey(tenantId))?.trim();
    return (value != null && value.isNotEmpty) ? value : null;
  }

  @override
  Future<void> writeWalkInCustomerId({required String tenantId, required String customerId}) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_walkInKey(tenantId), customerId.trim());
  }

  @override
  Future<List<OfflineQueuedSale>> readOutbox({
    required String tenantId,
    required String branchId,
  }) async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_outboxKey(tenantId, branchId));
    if (raw == null || raw.isEmpty) {
      return const <OfflineQueuedSale>[];
    }
    try {
      final list = jsonDecode(raw) as List<dynamic>;
      return list
          .whereType<Map<String, dynamic>>()
          .map(OfflineQueuedSale.fromJson)
          .toList(growable: false);
    } catch (_) {
      return const <OfflineQueuedSale>[];
    }
  }

  @override
  Future<void> writeOutbox({
    required String tenantId,
    required String branchId,
    required List<OfflineQueuedSale> sales,
  }) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(
      _outboxKey(tenantId, branchId),
      jsonEncode(sales.map((e) => e.toJson()).toList(growable: false)),
    );
  }

  @override
  Future<int> countPendingOutboxForTenant({required String tenantId}) async {
    final prefs = await SharedPreferences.getInstance();
    final prefix = 'velapos_outbox_${tenantId.trim()}_';
    var total = 0;
    for (final key in prefs.getKeys()) {
      if (!key.startsWith(prefix)) continue;
      final raw = prefs.getString(key);
      if (raw == null || raw.isEmpty) continue;
      try {
        final list = jsonDecode(raw) as List<dynamic>;
        for (final item in list.whereType<Map<String, dynamic>>()) {
          final sale = OfflineQueuedSale.fromJson(item);
          if (sale.isPendingOrFailed) {
            total += 1;
          }
        }
      } catch (_) {
        // Ignore malformed legacy entry.
      }
    }
    return total;
  }

  @override
  Future<String?> readLastActiveTenantId() async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_lastActiveTenantKey)?.trim();
    return (raw != null && raw.isNotEmpty) ? raw : null;
  }

  @override
  Future<void> writeLastActiveTenantId(String tenantId) async {
    final normalized = tenantId.trim();
    if (normalized.isEmpty) return;
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_lastActiveTenantKey, normalized);
  }

  @override
  Future<void> purgeOtherTenantsData({required String activeTenantId}) async {
    final normalized = activeTenantId.trim();
    final prefs = await SharedPreferences.getInstance();
    for (final key in prefs.getKeys()) {
      if (key == _printerKey || key == _lastActiveTenantKey) continue;
      if (!key.startsWith('velapos_')) continue;
      if (!key.contains(normalized)) {
        await prefs.remove(key);
      }
    }
  }

  @override
  Future<String> nextOfflineReceiptNumber({
    required String tenantId,
    required String branchId,
  }) async {
    final now = DateTime.now();
    final ymd =
        '${now.year}${now.month.toString().padLeft(2, '0')}${now.day.toString().padLeft(2, '0')}';
    final prefs = await SharedPreferences.getInstance();
    final key = _seqKey(tenantId, branchId, ymd);
    final next = (prefs.getInt(key) ?? 0) + 1;
    await prefs.setInt(key, next);
    return 'OFF-POS-$ymd-${next.toString().padLeft(4, '0')}';
  }

  @override
  Future<ThermalPrinterConfig> readPrinterConfig() async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_printerKey);
    if (raw == null || raw.isEmpty) {
      return const ThermalPrinterConfig();
    }
    try {
      final map = jsonDecode(raw) as Map<String, dynamic>;
      return ThermalPrinterConfig(
        connectionType: map['connectionType'] == 'bluetooth'
            ? ThermalPrinterConnectionType.bluetooth
            : ThermalPrinterConnectionType.lanTcp,
        host: map['host'] as String? ?? '',
        port: (map['port'] as num?)?.toInt() ?? 9100,
        bluetoothAddress: map['bluetoothAddress'] as String? ?? '',
        bluetoothName: map['bluetoothName'] as String? ?? '',
        paperWidthMm: (map['paperWidthMm'] as num?)?.toInt() == 58 ? 58 : 80,
        autoOpenCashDrawer: map['autoOpenCashDrawer'] == true,
      );
    } catch (_) {
      return const ThermalPrinterConfig();
    }
  }

  @override
  Future<void> writePrinterConfig(ThermalPrinterConfig config) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(
      _printerKey,
      jsonEncode(<String, Object?>{
        'connectionType': config.connectionType == ThermalPrinterConnectionType.bluetooth
            ? 'bluetooth'
            : 'lanTcp',
        'host': config.host.trim(),
        'port': config.port,
        'bluetoothAddress': config.bluetoothAddress.trim(),
        'bluetoothName': config.bluetoothName.trim(),
        'paperWidthMm': config.paperWidthMm,
        'autoOpenCashDrawer': config.autoOpenCashDrawer,
      }),
    );
  }

  @override
  Future<PosSyncCursor?> readSyncCursor({
    required String tenantId,
    required String branchId,
    required String resource,
  }) async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_cursorKey(tenantId, branchId, resource));
    if (raw == null || raw.isEmpty) return null;
    try {
      final map = jsonDecode(raw) as Map<String, dynamic>;
      return PosSyncCursor.fromJson(map);
    } catch (_) {
      return null;
    }
  }

  @override
  Future<void> writeSyncCursor({
    required String tenantId,
    required String branchId,
    required String resource,
    required String cursorIso,
  }) async {
    final prefs = await SharedPreferences.getInstance();
    final cursor = PosSyncCursor(
      resource: resource,
      cursorIso: cursorIso.trim(),
      updatedAtIso: DateTime.now().toUtc().toIso8601String(),
    );
    await prefs.setString(_cursorKey(tenantId, branchId, resource), jsonEncode(cursor.toJson()));
  }

  @override
  Future<void> clearSyncCursors({required String tenantId, String? branchId}) async {
    final prefs = await SharedPreferences.getInstance();
    final prefix = branchId != null && branchId.trim().isNotEmpty
        ? 'velapos_cursor_${tenantId.trim()}_${branchId.trim()}_'
        : 'velapos_cursor_${tenantId.trim()}_';
    for (final key in prefs.getKeys()) {
      if (key.startsWith(prefix)) {
        await prefs.remove(key);
      }
    }
  }

  @override
  Future<void> upsertReceiptArchive({
    required String tenantId,
    required String branchId,
    required OfflineQueuedSale sale,
  }) async {
    final prefs = await SharedPreferences.getInstance();
    final existing = await searchReceiptArchive(tenantId: tenantId, branchId: branchId, limit: 500);
    final key = sale.idempotencyKey.trim().isNotEmpty
        ? sale.idempotencyKey.trim()
        : sale.offlineReceiptNumber.trim();
    final cutoff = DateTime.now().toUtc().subtract(const Duration(days: 30)).toIso8601String();
    final merged =
        <OfflineQueuedSale>[
            sale,
            for (final row in existing)
              if ((row.idempotencyKey.trim().isNotEmpty
                      ? row.idempotencyKey.trim()
                      : row.offlineReceiptNumber.trim()) !=
                  key)
                row,
          ].where((r) => r.soldAtIso.compareTo(cutoff) >= 0).toList()
          ..sort((a, b) => b.soldAtIso.compareTo(a.soldAtIso));
    final trimmed = merged.length > 500 ? merged.sublist(0, 500) : merged;
    await prefs.setString(
      _archiveKey(tenantId, branchId),
      jsonEncode(trimmed.map((s) => s.toJson()).toList(growable: false)),
    );
  }

  @override
  Future<List<OfflineQueuedSale>> searchReceiptArchive({
    required String tenantId,
    required String branchId,
    String query = '',
    int limit = 100,
  }) async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_archiveKey(tenantId, branchId));
    if (raw == null || raw.isEmpty) return const <OfflineQueuedSale>[];
    try {
      final list = jsonDecode(raw) as List<dynamic>;
      final all = list
          .whereType<Map<String, dynamic>>()
          .map(OfflineQueuedSale.fromJson)
          .toList(growable: false);
      final trimmedQuery = query.trim();
      final filtered = trimmedQuery.isEmpty
          ? all
          : all
                .where(
                  (sale) => buildMyanmarSearchMatch(trimmedQuery, <String?>[
                    sale.syncedInvoiceNumber,
                    sale.offlineReceiptNumber,
                    sale.customerName,
                    sale.cashierName,
                  ]),
                )
                .toList(growable: false);
      return filtered.take(limit.clamp(1, 500)).toList(growable: false);
    } catch (_) {
      return const <OfflineQueuedSale>[];
    }
  }

  @override
  Future<void> applyCatalogDelta({
    required String tenantId,
    required String branchId,
    required List<PosCatalogItem> upserts,
    required Set<String> tombstonedProductIds,
    bool preserveExistingStock = false,
  }) async {
    final current = await readCatalog(tenantId: tenantId, branchId: branchId);
    final byId = <String, PosCatalogItem>{
      for (final item in current)
        if (!tombstonedProductIds.contains(item.productId)) item.productId: item,
    };
    for (final item in upserts) {
      if (tombstonedProductIds.contains(item.productId)) continue;
      final existing = byId[item.productId];
      byId[item.productId] = (preserveExistingStock && existing != null)
          ? item.copyWith(availableStock: existing.availableStock)
          : item;
    }
    await writeCatalog(
      tenantId: tenantId,
      branchId: branchId,
      items: byId.values.toList(growable: false),
    );
  }

  @override
  Future<void> applyInventoryDelta({
    required String tenantId,
    required String branchId,
    required Map<String, String> availableStockByProductId,
  }) async {
    if (availableStockByProductId.isEmpty) return;
    final current = await readCatalog(tenantId: tenantId, branchId: branchId);
    final updated = current
        .map((item) {
          final nextStock = availableStockByProductId[item.productId];
          return nextStock != null ? item.copyWith(availableStock: nextStock) : item;
        })
        .toList(growable: false);
    await writeCatalog(tenantId: tenantId, branchId: branchId, items: updated);
  }

  @override
  Future<void> applyCustomersDelta({
    required String tenantId,
    required String branchId,
    required List<PosCustomer> upserts,
    required Set<String> tombstonedCustomerIds,
  }) async {
    final current = await readCustomers(tenantId: tenantId);
    final byId = <String, PosCustomer>{
      for (final customer in current)
        if (!tombstonedCustomerIds.contains(customer.id)) customer.id: customer,
    };
    for (final customer in upserts) {
      if (tombstonedCustomerIds.contains(customer.id)) continue;
      byId[customer.id] = customer;
    }
    await writeCustomers(tenantId: tenantId, customers: byId.values.toList(growable: false));
  }

  @override
  Future<void> clearCatalogAndCustomerCache({required String tenantId, String? branchId}) async {
    final prefs = await SharedPreferences.getInstance();
    if (branchId != null && branchId.trim().isNotEmpty) {
      await prefs.remove(_catalogKey(tenantId, branchId.trim()));
    } else {
      final prefix = 'velapos_catalog_${tenantId.trim()}_';
      for (final key in prefs.getKeys()) {
        if (key.startsWith(prefix)) {
          await prefs.remove(key);
        }
      }
    }
    await prefs.remove(_customersKey(tenantId));
    await clearSyncCursors(tenantId: tenantId, branchId: branchId);
  }

  @override
  Future<void> clearTenantData({required String tenantId, required String branchId}) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_catalogKey(tenantId, branchId));
    await prefs.remove(_branchesKey(tenantId));
    await prefs.remove(_selectedBranchKey(tenantId));
    await prefs.remove(_customersKey(tenantId));
    await prefs.remove(_shopProfileKey(tenantId));
    await prefs.remove(_walkInKey(tenantId));
    await clearSyncCursors(tenantId: tenantId, branchId: branchId);
  }
}

class InMemoryPosLocalStore implements PosLocalStore {
  InMemoryPosLocalStore({DateTime Function()? clock}) : _clock = clock ?? DateTime.now;

  final DateTime Function() _clock;
  final Map<String, List<PosCatalogItem>> _catalogs = <String, List<PosCatalogItem>>{};
  final Map<String, List<PosBranch>> _branches = <String, List<PosBranch>>{};
  final Map<String, String> _selectedBranches = <String, String>{};
  final Map<String, List<PosCustomer>> _customers = <String, List<PosCustomer>>{};
  final Map<String, PosShopProfile> _shopProfiles = <String, PosShopProfile>{};
  final Map<String, String> _walkIns = <String, String>{};
  final Map<String, List<OfflineQueuedSale>> _outboxes = <String, List<OfflineQueuedSale>>{};
  final Map<String, PosSyncCursor> _cursors = <String, PosSyncCursor>{};
  final Map<String, List<OfflineQueuedSale>> _archives = <String, List<OfflineQueuedSale>>{};
  String? _lastActiveTenantId;
  int _seq = 0;
  ThermalPrinterConfig _printer = const ThermalPrinterConfig();

  @override
  Future<List<PosCatalogItem>> readCatalog({
    required String tenantId,
    required String branchId,
  }) async => _catalogs['$tenantId:$branchId'] ?? const <PosCatalogItem>[];

  @override
  Future<void> writeCatalog({
    required String tenantId,
    required String branchId,
    required List<PosCatalogItem> items,
  }) async {
    _catalogs['$tenantId:$branchId'] = List<PosCatalogItem>.of(items);
  }

  @override
  Future<List<PosBranch>> readBranches({required String tenantId}) async =>
      _branches[tenantId] ?? const <PosBranch>[];

  @override
  Future<void> writeBranches({required String tenantId, required List<PosBranch> branches}) async {
    _branches[tenantId] = List<PosBranch>.of(branches);
  }

  @override
  Future<String?> readSelectedBranchId({required String tenantId}) async =>
      _selectedBranches[tenantId];

  @override
  Future<void> writeSelectedBranchId({required String tenantId, required String branchId}) async {
    _selectedBranches[tenantId] = branchId;
  }

  @override
  Future<List<PosCustomer>> readCustomers({required String tenantId}) async =>
      _customers[tenantId] ?? const <PosCustomer>[];

  @override
  Future<void> writeCustomers({
    required String tenantId,
    required List<PosCustomer> customers,
  }) async {
    _customers[tenantId] = List<PosCustomer>.of(customers);
  }

  @override
  Future<PosShopProfile?> readShopProfile({required String tenantId}) async =>
      _shopProfiles[tenantId];

  @override
  Future<void> writeShopProfile({required String tenantId, required PosShopProfile profile}) async {
    _shopProfiles[tenantId] = profile;
  }

  @override
  Future<String?> readWalkInCustomerId({required String tenantId}) async => _walkIns[tenantId];

  @override
  Future<void> writeWalkInCustomerId({required String tenantId, required String customerId}) async {
    _walkIns[tenantId] = customerId;
  }

  @override
  Future<List<OfflineQueuedSale>> readOutbox({
    required String tenantId,
    required String branchId,
  }) async => _outboxes['$tenantId:$branchId'] ?? const <OfflineQueuedSale>[];

  @override
  Future<void> writeOutbox({
    required String tenantId,
    required String branchId,
    required List<OfflineQueuedSale> sales,
  }) async {
    _outboxes['$tenantId:$branchId'] = List<OfflineQueuedSale>.of(sales);
  }

  @override
  Future<int> countPendingOutboxForTenant({required String tenantId}) async {
    final prefix = '${tenantId.trim()}:';
    var total = 0;
    for (final entry in _outboxes.entries) {
      if (!entry.key.startsWith(prefix)) continue;
      total += entry.value.where((s) => s.isPendingOrFailed).length;
    }
    return total;
  }

  @override
  Future<String?> readLastActiveTenantId() async => _lastActiveTenantId;

  @override
  Future<void> writeLastActiveTenantId(String tenantId) async {
    final normalized = tenantId.trim();
    if (normalized.isNotEmpty) {
      _lastActiveTenantId = normalized;
    }
  }

  @override
  Future<void> purgeOtherTenantsData({required String activeTenantId}) async {
    final normalized = activeTenantId.trim();
    final scopePrefix = '$normalized:';
    _catalogs.removeWhere((key, _) => !key.startsWith(scopePrefix));
    _branches.removeWhere((key, _) => key != normalized);
    _selectedBranches.removeWhere((key, _) => key != normalized);
    _customers.removeWhere((key, _) => key != normalized);
    _shopProfiles.removeWhere((key, _) => key != normalized);
    _walkIns.removeWhere((key, _) => key != normalized);
    _outboxes.removeWhere((key, _) => !key.startsWith(scopePrefix));
    _cursors.removeWhere((key, _) => !key.startsWith(scopePrefix));
    _archives.removeWhere((key, _) => !key.startsWith(scopePrefix));
  }

  @override
  Future<String> nextOfflineReceiptNumber({
    required String tenantId,
    required String branchId,
  }) async {
    _seq += 1;
    return 'OFF-POS-20261228-${_seq.toString().padLeft(4, '0')}';
  }

  @override
  Future<ThermalPrinterConfig> readPrinterConfig() async => _printer;

  @override
  Future<void> writePrinterConfig(ThermalPrinterConfig config) async {
    _printer = config;
  }

  @override
  Future<PosSyncCursor?> readSyncCursor({
    required String tenantId,
    required String branchId,
    required String resource,
  }) async => _cursors['${tenantId.trim()}:${branchId.trim()}:${resource.trim()}'];

  @override
  Future<void> writeSyncCursor({
    required String tenantId,
    required String branchId,
    required String resource,
    required String cursorIso,
  }) async {
    _cursors['${tenantId.trim()}:${branchId.trim()}:${resource.trim()}'] = PosSyncCursor(
      resource: resource.trim(),
      cursorIso: cursorIso.trim(),
      updatedAtIso: _clock().toUtc().toIso8601String(),
    );
  }

  @override
  Future<void> clearSyncCursors({required String tenantId, String? branchId}) async {
    final prefix = branchId != null && branchId.trim().isNotEmpty
        ? '${tenantId.trim()}:${branchId.trim()}:'
        : '${tenantId.trim()}:';
    _cursors.removeWhere((key, _) => key.startsWith(prefix));
  }

  @override
  Future<void> upsertReceiptArchive({
    required String tenantId,
    required String branchId,
    required OfflineQueuedSale sale,
  }) async {
    final scope = '${tenantId.trim()}:${branchId.trim()}';
    final existing = _archives[scope] ?? const <OfflineQueuedSale>[];
    final key = sale.idempotencyKey.trim().isNotEmpty
        ? sale.idempotencyKey.trim()
        : sale.offlineReceiptNumber.trim();
    final cutoff = _clock().toUtc().subtract(const Duration(days: 30)).toIso8601String();
    final merged =
        <OfflineQueuedSale>[
            sale,
            for (final item in existing)
              if ((item.idempotencyKey.trim().isNotEmpty
                      ? item.idempotencyKey.trim()
                      : item.offlineReceiptNumber.trim()) !=
                  key)
                item,
          ].where((r) => r.soldAtIso.compareTo(cutoff) >= 0).toList()
          ..sort((a, b) => b.soldAtIso.compareTo(a.soldAtIso));
    _archives[scope] = merged.length > 500 ? merged.sublist(0, 500) : merged;
  }

  @override
  Future<List<OfflineQueuedSale>> searchReceiptArchive({
    required String tenantId,
    required String branchId,
    String query = '',
    int limit = 100,
  }) async {
    final scope = '${tenantId.trim()}:${branchId.trim()}';
    final list = _archives[scope] ?? const <OfflineQueuedSale>[];
    final trimmed = query.trim();
    final matches = trimmed.isEmpty
        ? list
        : list
              .where(
                (sale) => buildMyanmarSearchMatch(trimmed, <String?>[
                  sale.syncedInvoiceNumber,
                  sale.offlineReceiptNumber,
                  sale.customerName,
                  sale.cashierName,
                ]),
              )
              .toList(growable: false);
    return matches.take(limit.clamp(1, 500)).toList(growable: false);
  }

  @override
  Future<void> applyCatalogDelta({
    required String tenantId,
    required String branchId,
    required List<PosCatalogItem> upserts,
    required Set<String> tombstonedProductIds,
    bool preserveExistingStock = false,
  }) async {
    final scope = '${tenantId.trim()}:${branchId.trim()}';
    final current = _catalogs[scope] ?? const <PosCatalogItem>[];
    final byId = <String, PosCatalogItem>{
      for (final item in current)
        if (!tombstonedProductIds.contains(item.productId)) item.productId: item,
    };
    for (final item in upserts) {
      if (tombstonedProductIds.contains(item.productId)) continue;
      final existing = byId[item.productId];
      byId[item.productId] = (preserveExistingStock && existing != null)
          ? item.copyWith(availableStock: existing.availableStock)
          : item;
    }
    _catalogs[scope] = byId.values.toList(growable: false);
  }

  @override
  Future<void> applyInventoryDelta({
    required String tenantId,
    required String branchId,
    required Map<String, String> availableStockByProductId,
  }) async {
    if (availableStockByProductId.isEmpty) return;
    final scope = '${tenantId.trim()}:${branchId.trim()}';
    final current = _catalogs[scope] ?? const <PosCatalogItem>[];
    _catalogs[scope] = current
        .map((item) {
          final next = availableStockByProductId[item.productId];
          return next != null ? item.copyWith(availableStock: next) : item;
        })
        .toList(growable: false);
  }

  @override
  Future<void> applyCustomersDelta({
    required String tenantId,
    required String branchId,
    required List<PosCustomer> upserts,
    required Set<String> tombstonedCustomerIds,
  }) async {
    final current = _customers[tenantId.trim()] ?? const <PosCustomer>[];
    final byId = <String, PosCustomer>{
      for (final customer in current)
        if (!tombstonedCustomerIds.contains(customer.id)) customer.id: customer,
    };
    for (final customer in upserts) {
      if (tombstonedCustomerIds.contains(customer.id)) continue;
      byId[customer.id] = customer;
    }
    _customers[tenantId.trim()] = byId.values.toList(growable: false);
  }

  @override
  Future<void> clearCatalogAndCustomerCache({required String tenantId, String? branchId}) async {
    final t = tenantId.trim();
    if (branchId != null && branchId.trim().isNotEmpty) {
      _catalogs.remove('$t:${branchId.trim()}');
    } else {
      _catalogs.removeWhere((key, _) => key.startsWith('$t:'));
    }
    _customers.remove(t);
    await clearSyncCursors(tenantId: t, branchId: branchId);
  }

  @override
  Future<void> clearTenantData({required String tenantId, required String branchId}) async {
    _catalogs.remove('$tenantId:$branchId');
    _branches.remove(tenantId);
    _selectedBranches.remove(tenantId);
    _customers.remove(tenantId);
    _shopProfiles.remove(tenantId);
    _walkIns.remove(tenantId);
    await clearSyncCursors(tenantId: tenantId, branchId: branchId);
  }
}
