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

  Future<String> nextOfflineReceiptNumber({required String tenantId, required String branchId});

  Future<ThermalPrinterConfig> readPrinterConfig();
  Future<void> writePrinterConfig(ThermalPrinterConfig config);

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
  static const String _printerKey = 'velapos_printer_config_v1';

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
  Future<void> clearTenantData({required String tenantId, required String branchId}) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_catalogKey(tenantId, branchId));
    await prefs.remove(_branchesKey(tenantId));
    await prefs.remove(_selectedBranchKey(tenantId));
    await prefs.remove(_customersKey(tenantId));
    await prefs.remove(_shopProfileKey(tenantId));
    await prefs.remove(_walkInKey(tenantId));
  }
}

class InMemoryPosLocalStore implements PosLocalStore {
  final Map<String, List<PosCatalogItem>> _catalogs = <String, List<PosCatalogItem>>{};
  final Map<String, List<PosBranch>> _branches = <String, List<PosBranch>>{};
  final Map<String, String> _selectedBranches = <String, String>{};
  final Map<String, List<PosCustomer>> _customers = <String, List<PosCustomer>>{};
  final Map<String, PosShopProfile> _shopProfiles = <String, PosShopProfile>{};
  final Map<String, String> _walkIns = <String, String>{};
  final Map<String, List<OfflineQueuedSale>> _outboxes = <String, List<OfflineQueuedSale>>{};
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
  Future<void> clearTenantData({required String tenantId, required String branchId}) async {
    _catalogs.remove('$tenantId:$branchId');
    _branches.remove(tenantId);
    _selectedBranches.remove(tenantId);
    _customers.remove(tenantId);
    _shopProfiles.remove(tenantId);
    _walkIns.remove(tenantId);
  }
}
