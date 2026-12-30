import 'dart:async';
import 'dart:convert';

import 'package:path/path.dart' as p;
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sqflite/sqflite.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart';

import '../domain/pos_models.dart';
import 'pos_local_store.dart';

/// Production SQLite-backed implementation of [PosLocalStore] for Vela POS.
///
/// Security invariant:
/// - NEVER stores JWTs, refresh tokens, passwords, PINs, or `deviceToken`.
/// - Persists strictly non-secret operational POS cache (branches, catalog
///   items, customers, shop profile, non-secret thermal printer settings,
///   monotonic offline receipt counters, and offline outbox sales).
/// - Every tenant-owned table includes `tenant_id` (and `branch_id` for
///   branch-scoped catalog/outbox tables) so multi-shop data is partitioned
///   and can be wiped cleanly via [clearAllCache] on logout or tenant switch.
class SqlitePosLocalStore implements PosLocalStore {
  SqlitePosLocalStore({
    DatabaseFactory? dbFactory,
    this._databasePath,
    this.databaseName = defaultDatabaseName,
    this._legacyPrefs,
    this._legacyPrefsLoader,
    this.enableLegacyMigration = true,
    this.legacyDefaultTenantId = '',
    this.legacyDefaultBranchId = '',
    DateTime Function()? clock,
  }) : _dbFactory = dbFactory ?? databaseFactory,
       _clock = clock ?? DateTime.now;

  static const String defaultDatabaseName = 'vela_pos_offline_v1.db';
  static const int schemaVersion = 1;

  static const String _tableKvMeta = 'kv_meta';
  static const String _tableBranches = 'branches';
  static const String _tableCatalogItems = 'catalog_items';
  static const String _tableCustomers = 'customers';
  static const String _tableOutboxSales = 'outbox_sales';

  static const String _metaPrinterConfig = 'printer_config';
  static const String _metaLegacyMigrationDone = 'legacy_migration_done';

  // Legacy SharedPreferences keys from Phase 1 (`SharedPrefsPosLocalStore`)
  // plus early unscoped `vela_pos_*_v1` fallback keys.
  static const String _legacyBranchesPrefix = 'velapos_branches_';
  static const String _legacySelectedBranchPrefix = 'velapos_selected_branch_';
  static const String _legacyCustomersPrefix = 'velapos_customers_';
  static const String _legacyShopProfilePrefix = 'velapos_shop_profile_';
  static const String _legacyWalkInPrefix = 'velapos_walkin_';
  static const String _legacyCatalogPrefix = 'velapos_catalog_';
  static const String _legacyOutboxPrefix = 'velapos_outbox_';
  static const String _legacySeqPrefix = 'velapos_seq_';
  static const String _legacyPrinterKey = 'velapos_printer_config_v1';

  static const String _legacyUnscopedCatalogKey = 'vela_pos_catalog_v1';
  static const String _legacyUnscopedOutboxKey = 'vela_pos_outbox_v1';
  static const String _legacyUnscopedPrinterKey = 'vela_pos_printer_v1';
  static const String _legacyUnscopedBranchesKey = 'vela_pos_branches_v1';
  static const String _legacyUnscopedCustomersKey = 'vela_pos_customers_v1';
  static const String _legacyUnscopedShopProfileKey = 'vela_pos_shop_profile_v1';
  static const String _legacyUnscopedSelectedBranchKey = 'vela_pos_selected_branch_v1';
  static const String _legacyUnscopedWalkInKey = 'vela_pos_walkin_v1';

  static final RegExp _ymdSuffixPattern = RegExp(r'_(\d{8})$');
  static final RegExp _phoneStripPattern = RegExp(r'[\s\-\(\)\+]');

  final DatabaseFactory _dbFactory;
  final String? _databasePath;
  final String databaseName;
  final SharedPreferences? _legacyPrefs;
  final Future<SharedPreferences> Function()? _legacyPrefsLoader;
  final bool enableLegacyMigration;
  final String legacyDefaultTenantId;
  final String legacyDefaultBranchId;
  final DateTime Function() _clock;

  Future<Database>? _dbFuture;

  String _selectedBranchMetaKey(String tenantId) => 'selected_branch_id:${tenantId.trim()}';
  String _shopProfileMetaKey(String tenantId) => 'shop_profile:${tenantId.trim()}';
  String _walkInMetaKey(String tenantId) => 'walk_in_customer_id:${tenantId.trim()}';
  String _lastSyncedAtMetaKey(String tenantId, String branchId) =>
      'last_synced_at:${tenantId.trim()}:${branchId.trim()}';
  String _receiptCounterMetaKey(String tenantId, String branchId, String dateKey) =>
      'receipt_counter:${tenantId.trim()}:${branchId.trim()}:$dateKey';

  Future<Database> _ensureDatabase() {
    final existing = _dbFuture;
    if (existing != null) {
      return existing;
    }
    final future = _openAndInitialize();
    _dbFuture = future;
    return future.catchError((Object error, StackTrace stackTrace) {
      if (identical(_dbFuture, future)) {
        _dbFuture = null;
      }
      Error.throwWithStackTrace(error, stackTrace);
    });
  }

  Future<Database> _openAndInitialize() async {
    final path = _databasePath ?? p.join(await _dbFactory.getDatabasesPath(), databaseName);
    final isInMemory = path == inMemoryDatabasePath;
    final db = await _dbFactory.openDatabase(
      path,
      options: OpenDatabaseOptions(
        version: schemaVersion,
        singleInstance: !isInMemory,
        onConfigure: (Database database) async {
          if (!isInMemory) {
            try {
              await database.rawQuery('PRAGMA journal_mode = WAL');
            } catch (_) {
              // Ignore if WAL is unsupported by the underlying SQLite build.
            }
          }
        },
        onCreate: _createSchemaV1,
      ),
    );

    if (enableLegacyMigration) {
      await _migrateLegacyPrefsIfNeeded(db);
    }
    return db;
  }

  Future<void> _createSchemaV1(Database db, int version) async {
    await db.execute('''
      CREATE TABLE $_tableKvMeta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      )
    ''');

    await db.execute('''
      CREATE TABLE $_tableBranches (
        tenant_id TEXT NOT NULL,
        id TEXT NOT NULL,
        code TEXT NOT NULL,
        name TEXT NOT NULL,
        is_default INTEGER NOT NULL,
        sort_order INTEGER NOT NULL DEFAULT 0,
        payload_json TEXT NOT NULL,
        PRIMARY KEY (tenant_id, id)
      )
    ''');
    await db.execute('''
      CREATE INDEX idx_branches_tenant
      ON $_tableBranches (tenant_id, is_default DESC, sort_order ASC)
    ''');

    await db.execute('''
      CREATE TABLE $_tableCatalogItems (
        tenant_id TEXT NOT NULL,
        branch_id TEXT NOT NULL,
        product_id TEXT NOT NULL,
        sku TEXT NOT NULL,
        sku_norm TEXT NOT NULL,
        barcode TEXT,
        barcode_norm TEXT,
        name TEXT NOT NULL,
        name_secondary TEXT,
        category_name TEXT,
        search_text TEXT NOT NULL,
        available_stock TEXT NOT NULL,
        sort_order INTEGER NOT NULL DEFAULT 0,
        payload_json TEXT NOT NULL,
        PRIMARY KEY (tenant_id, branch_id, product_id)
      )
    ''');
    await db.execute('''
      CREATE INDEX idx_catalog_sku
      ON $_tableCatalogItems (tenant_id, branch_id, sku_norm)
    ''');
    await db.execute('''
      CREATE INDEX idx_catalog_barcode
      ON $_tableCatalogItems (tenant_id, branch_id, barcode_norm)
    ''');
    await db.execute('''
      CREATE INDEX idx_catalog_category
      ON $_tableCatalogItems (tenant_id, branch_id, category_name)
    ''');
    await db.execute('''
      CREATE INDEX idx_catalog_search
      ON $_tableCatalogItems (tenant_id, branch_id, search_text)
    ''');

    await db.execute('''
      CREATE TABLE $_tableCustomers (
        tenant_id TEXT NOT NULL,
        id TEXT NOT NULL,
        code TEXT NOT NULL,
        code_norm TEXT NOT NULL,
        name TEXT NOT NULL,
        phone TEXT,
        phone_norm TEXT,
        is_walk_in INTEGER NOT NULL,
        search_text TEXT NOT NULL,
        sort_order INTEGER NOT NULL DEFAULT 0,
        payload_json TEXT NOT NULL,
        PRIMARY KEY (tenant_id, id)
      )
    ''');
    await db.execute('''
      CREATE INDEX idx_customers_code
      ON $_tableCustomers (tenant_id, code_norm)
    ''');
    await db.execute('''
      CREATE INDEX idx_customers_phone
      ON $_tableCustomers (tenant_id, phone_norm)
    ''');
    await db.execute('''
      CREATE INDEX idx_customers_search
      ON $_tableCustomers (tenant_id, search_text)
    ''');
    await db.execute('''
      CREATE INDEX idx_customers_walkin
      ON $_tableCustomers (tenant_id, is_walk_in DESC, sort_order ASC)
    ''');

    await db.execute('''
      CREATE TABLE $_tableOutboxSales (
        tenant_id TEXT NOT NULL,
        branch_id TEXT NOT NULL,
        idempotency_key TEXT NOT NULL,
        status TEXT NOT NULL,
        sold_at_iso TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        PRIMARY KEY (tenant_id, branch_id, idempotency_key)
      )
    ''');
    await db.execute('''
      CREATE INDEX idx_outbox_status_sold_at
      ON $_tableOutboxSales (tenant_id, branch_id, status, sold_at_iso DESC)
    ''');
    await db.execute('''
      CREATE INDEX idx_outbox_sold_at
      ON $_tableOutboxSales (tenant_id, branch_id, sold_at_iso DESC)
    ''');
  }

  Future<SharedPreferences?> _resolveLegacyPrefs() async {
    if (_legacyPrefs != null) {
      return _legacyPrefs;
    }
    if (_legacyPrefsLoader != null) {
      return _legacyPrefsLoader();
    }
    try {
      return await SharedPreferences.getInstance();
    } catch (_) {
      return null;
    }
  }

  Future<void> _migrateLegacyPrefsIfNeeded(Database db) async {
    final doneRows = await db.query(
      _tableKvMeta,
      columns: const <String>['value'],
      where: 'key = ?',
      whereArgs: const <Object?>[_metaLegacyMigrationDone],
      limit: 1,
    );
    if (doneRows.isNotEmpty) {
      return;
    }

    final hasExistingRows = await _hasAnyOperationalData(db);
    if (hasExistingRows) {
      await db.insert(_tableKvMeta, const <String, Object?>{
        'key': _metaLegacyMigrationDone,
        'value': '1',
      }, conflictAlgorithm: ConflictAlgorithm.replace);
      return;
    }

    final prefs = await _resolveLegacyPrefs();
    if (prefs == null) {
      return;
    }

    final allKeys = prefs.getKeys();
    final knownTenants = <String>{};
    final knownBranches = <String>{};
    if (legacyDefaultTenantId.trim().isNotEmpty) {
      knownTenants.add(legacyDefaultTenantId.trim());
    }
    if (legacyDefaultBranchId.trim().isNotEmpty) {
      knownBranches.add(legacyDefaultBranchId.trim());
    }

    // Pass 1: discover tenant/branch identifiers from single-scoped legacy keys.
    for (final key in allKeys) {
      if (_isForbiddenSecretKey(key)) {
        continue;
      }
      if (key.startsWith(_legacyBranchesPrefix)) {
        final tenantId = key.substring(_legacyBranchesPrefix.length).trim();
        if (tenantId.isNotEmpty) {
          knownTenants.add(tenantId);
          for (final branch in _decodeList(prefs.getString(key), PosBranch.fromJson)) {
            if (branch.id.trim().isNotEmpty) {
              knownBranches.add(branch.id.trim());
            }
          }
        }
      } else if (key.startsWith(_legacySelectedBranchPrefix)) {
        final tenantId = key.substring(_legacySelectedBranchPrefix.length).trim();
        if (tenantId.isNotEmpty) {
          knownTenants.add(tenantId);
        }
        final branchId = prefs.getString(key)?.trim();
        if (branchId != null && branchId.isNotEmpty) {
          knownBranches.add(branchId);
        }
      } else if (key.startsWith(_legacyCustomersPrefix)) {
        final tenantId = key.substring(_legacyCustomersPrefix.length).trim();
        if (tenantId.isNotEmpty) knownTenants.add(tenantId);
      } else if (key.startsWith(_legacyShopProfilePrefix)) {
        final tenantId = key.substring(_legacyShopProfilePrefix.length).trim();
        if (tenantId.isNotEmpty) knownTenants.add(tenantId);
      } else if (key.startsWith(_legacyWalkInPrefix)) {
        final tenantId = key.substring(_legacyWalkInPrefix.length).trim();
        if (tenantId.isNotEmpty) knownTenants.add(tenantId);
      }
    }

    await db.transaction((Transaction txn) async {
      final alreadyDone = await txn.query(
        _tableKvMeta,
        columns: const <String>['value'],
        where: 'key = ?',
        whereArgs: const <Object?>[_metaLegacyMigrationDone],
        limit: 1,
      );
      if (alreadyDone.isNotEmpty) {
        return;
      }

      final batch = txn.batch();
      final defaultTenant = legacyDefaultTenantId.trim();
      var resolvedDefaultBranch = legacyDefaultBranchId.trim();

      // Unscoped selected branch first so unscoped catalog/outbox can reuse it.
      final unscopedSelectedBranch = prefs.getString(_legacyUnscopedSelectedBranchKey)?.trim();
      if (unscopedSelectedBranch != null && unscopedSelectedBranch.isNotEmpty) {
        if (resolvedDefaultBranch.isEmpty) {
          resolvedDefaultBranch = unscopedSelectedBranch;
        }
        batch.insert(_tableKvMeta, <String, Object?>{
          'key': _selectedBranchMetaKey(defaultTenant),
          'value': unscopedSelectedBranch,
        }, conflictAlgorithm: ConflictAlgorithm.replace);
      }

      // Migrate printer config (`velapos_printer_config_v1` takes priority over `vela_pos_printer_v1`).
      final rawPrinter =
          prefs.getString(_legacyPrinterKey) ?? prefs.getString(_legacyUnscopedPrinterKey);
      if (rawPrinter != null && rawPrinter.trim().isNotEmpty) {
        final sanitizedPrinterJson = _sanitizePrinterJson(rawPrinter);
        if (sanitizedPrinterJson != null) {
          batch.insert(_tableKvMeta, <String, Object?>{
            'key': _metaPrinterConfig,
            'value': sanitizedPrinterJson,
          }, conflictAlgorithm: ConflictAlgorithm.replace);
        }
      }

      // Unscoped v1 fallback keys (strictly non-secret operational cache).
      final unscopedBranches = _decodeList(
        prefs.getString(_legacyUnscopedBranchesKey),
        PosBranch.fromJson,
      );
      for (var i = 0; i < unscopedBranches.length; i++) {
        batch.insert(
          _tableBranches,
          _branchRow(tenantId: defaultTenant, branch: unscopedBranches[i], sortOrder: i),
          conflictAlgorithm: ConflictAlgorithm.replace,
        );
      }

      final unscopedCustomers = _decodeList(
        prefs.getString(_legacyUnscopedCustomersKey),
        PosCustomer.fromJson,
      );
      for (var i = 0; i < unscopedCustomers.length; i++) {
        batch.insert(
          _tableCustomers,
          _customerRow(tenantId: defaultTenant, customer: unscopedCustomers[i], sortOrder: i),
          conflictAlgorithm: ConflictAlgorithm.replace,
        );
      }

      final unscopedShopProfile = _decodeObject(
        prefs.getString(_legacyUnscopedShopProfileKey),
        PosShopProfile.fromJson,
      );
      if (unscopedShopProfile != null) {
        batch.insert(_tableKvMeta, <String, Object?>{
          'key': _shopProfileMetaKey(defaultTenant),
          'value': jsonEncode(unscopedShopProfile.toJson()),
        }, conflictAlgorithm: ConflictAlgorithm.replace);
      }

      final unscopedWalkIn = prefs.getString(_legacyUnscopedWalkInKey)?.trim();
      if (unscopedWalkIn != null && unscopedWalkIn.isNotEmpty) {
        batch.insert(_tableKvMeta, <String, Object?>{
          'key': _walkInMetaKey(defaultTenant),
          'value': unscopedWalkIn,
        }, conflictAlgorithm: ConflictAlgorithm.replace);
      }

      final unscopedCatalog = _decodeList(
        prefs.getString(_legacyUnscopedCatalogKey),
        PosCatalogItem.fromJson,
      );
      for (var i = 0; i < unscopedCatalog.length; i++) {
        batch.insert(
          _tableCatalogItems,
          _catalogRow(
            tenantId: defaultTenant,
            branchId: resolvedDefaultBranch,
            item: unscopedCatalog[i],
            sortOrder: i,
          ),
          conflictAlgorithm: ConflictAlgorithm.replace,
        );
      }

      final unscopedOutbox = _decodeList(
        prefs.getString(_legacyUnscopedOutboxKey),
        OfflineQueuedSale.fromJson,
      );
      for (final sale in unscopedOutbox) {
        if (sale.idempotencyKey.trim().isEmpty) continue;
        final effectiveBranch = sale.branchId.trim().isNotEmpty
            ? sale.branchId.trim()
            : resolvedDefaultBranch;
        batch.insert(
          _tableOutboxSales,
          _outboxRow(tenantId: defaultTenant, branchId: effectiveBranch, sale: sale),
          conflictAlgorithm: ConflictAlgorithm.replace,
        );
      }

      // Migrate Phase 1 tenant-and-branch scoped `velapos_*` keys.
      for (final key in allKeys) {
        if (_isForbiddenSecretKey(key)) {
          continue;
        }
        if (key.startsWith(_legacyBranchesPrefix)) {
          final tenantId = key.substring(_legacyBranchesPrefix.length).trim();
          final branches = _decodeList(prefs.getString(key), PosBranch.fromJson);
          for (var i = 0; i < branches.length; i++) {
            batch.insert(
              _tableBranches,
              _branchRow(tenantId: tenantId, branch: branches[i], sortOrder: i),
              conflictAlgorithm: ConflictAlgorithm.replace,
            );
          }
        } else if (key.startsWith(_legacySelectedBranchPrefix)) {
          final tenantId = key.substring(_legacySelectedBranchPrefix.length).trim();
          final branchId = prefs.getString(key)?.trim();
          if (branchId != null && branchId.isNotEmpty) {
            batch.insert(_tableKvMeta, <String, Object?>{
              'key': _selectedBranchMetaKey(tenantId),
              'value': branchId,
            }, conflictAlgorithm: ConflictAlgorithm.replace);
          }
        } else if (key.startsWith(_legacyCustomersPrefix)) {
          final tenantId = key.substring(_legacyCustomersPrefix.length).trim();
          final customers = _decodeList(prefs.getString(key), PosCustomer.fromJson);
          for (var i = 0; i < customers.length; i++) {
            batch.insert(
              _tableCustomers,
              _customerRow(tenantId: tenantId, customer: customers[i], sortOrder: i),
              conflictAlgorithm: ConflictAlgorithm.replace,
            );
          }
        } else if (key.startsWith(_legacyShopProfilePrefix)) {
          final tenantId = key.substring(_legacyShopProfilePrefix.length).trim();
          final profile = _decodeObject(prefs.getString(key), PosShopProfile.fromJson);
          if (profile != null) {
            batch.insert(_tableKvMeta, <String, Object?>{
              'key': _shopProfileMetaKey(tenantId),
              'value': jsonEncode(profile.toJson()),
            }, conflictAlgorithm: ConflictAlgorithm.replace);
          }
        } else if (key.startsWith(_legacyWalkInPrefix)) {
          final tenantId = key.substring(_legacyWalkInPrefix.length).trim();
          final walkInId = prefs.getString(key)?.trim();
          if (walkInId != null && walkInId.isNotEmpty) {
            batch.insert(_tableKvMeta, <String, Object?>{
              'key': _walkInMetaKey(tenantId),
              'value': walkInId,
            }, conflictAlgorithm: ConflictAlgorithm.replace);
          }
        } else if (key.startsWith(_legacyCatalogPrefix)) {
          final rest = key.substring(_legacyCatalogPrefix.length);
          final pair = _splitTenantAndBranch(rest, knownTenants, knownBranches);
          if (pair == null) continue;
          final items = _decodeList(prefs.getString(key), PosCatalogItem.fromJson);
          for (var i = 0; i < items.length; i++) {
            batch.insert(
              _tableCatalogItems,
              _catalogRow(tenantId: pair.$1, branchId: pair.$2, item: items[i], sortOrder: i),
              conflictAlgorithm: ConflictAlgorithm.replace,
            );
          }
        } else if (key.startsWith(_legacyOutboxPrefix)) {
          final rest = key.substring(_legacyOutboxPrefix.length);
          final sales = _decodeList(prefs.getString(key), OfflineQueuedSale.fromJson);
          final extraBranches = <String>{
            ...knownBranches,
            for (final sale in sales)
              if (sale.branchId.trim().isNotEmpty) sale.branchId.trim(),
          };
          final pair = _splitTenantAndBranch(rest, knownTenants, extraBranches);
          if (pair == null) continue;
          for (final sale in sales) {
            if (sale.idempotencyKey.trim().isEmpty) continue;
            batch.insert(
              _tableOutboxSales,
              _outboxRow(tenantId: pair.$1, branchId: pair.$2, sale: sale),
              conflictAlgorithm: ConflictAlgorithm.replace,
            );
          }
        } else if (key.startsWith(_legacySeqPrefix)) {
          final rest = key.substring(_legacySeqPrefix.length);
          final match = _ymdSuffixPattern.firstMatch(rest);
          if (match == null) continue;
          final dateKey = match.group(1)!;
          final scopePart = rest.substring(0, match.start);
          final pair = _splitTenantAndBranch(scopePart, knownTenants, knownBranches);
          final count = prefs.getInt(key);
          if (pair == null || count == null || count <= 0) continue;
          batch.insert(_tableKvMeta, <String, Object?>{
            'key': _receiptCounterMetaKey(pair.$1, pair.$2, dateKey),
            'value': count.toString(),
          }, conflictAlgorithm: ConflictAlgorithm.replace);
        }
      }

      batch.insert(_tableKvMeta, const <String, Object?>{
        'key': _metaLegacyMigrationDone,
        'value': '1',
      }, conflictAlgorithm: ConflictAlgorithm.replace);
      await batch.commit(noResult: true);
    });

    // Clean up migrated legacy plaintext keys from SharedPreferences so no stale
    // duplicate customer/catalog cache lingers after migration completes.
    for (final key in prefs.getKeys()) {
      if (_isForbiddenSecretKey(key)) continue;
      if (key.startsWith('velapos_') || key.startsWith('vela_pos_') && key.endsWith('_v1')) {
        await prefs.remove(key);
      }
    }
  }

  Future<bool> _hasAnyOperationalData(Database db) async {
    for (final table in const <String>[
      _tableBranches,
      _tableCatalogItems,
      _tableCustomers,
      _tableOutboxSales,
    ]) {
      final rows = await db.rawQuery('SELECT 1 FROM $table LIMIT 1');
      if (rows.isNotEmpty) {
        return true;
      }
    }
    return false;
  }

  static bool _isForbiddenSecretKey(String key) {
    final lower = key.toLowerCase();
    return lower.contains('token') ||
        lower.contains('jwt') ||
        lower.contains('password') ||
        lower.contains('secret') ||
        lower.contains('pin') ||
        lower.contains('auth') ||
        lower.contains('session') ||
        lower.contains('credential');
  }

  static (String, String)? _splitTenantAndBranch(
    String raw,
    Set<String> knownTenants,
    Set<String> knownBranches,
  ) {
    final sortedTenants = knownTenants.toList(growable: false)
      ..sort((a, b) => b.length.compareTo(a.length));
    for (final tenant in sortedTenants) {
      final prefix = '${tenant}_';
      if (raw.startsWith(prefix) && raw.length > prefix.length) {
        return (tenant, raw.substring(prefix.length).trim());
      }
    }

    final sortedBranches = knownBranches.toList(growable: false)
      ..sort((a, b) => b.length.compareTo(a.length));
    for (final branch in sortedBranches) {
      final suffix = '_$branch';
      if (raw.endsWith(suffix) && raw.length > suffix.length) {
        return (raw.substring(0, raw.length - suffix.length).trim(), branch);
      }
    }

    final sep = raw.indexOf('_');
    if (sep <= 0 || sep >= raw.length - 1) {
      return null;
    }
    return (raw.substring(0, sep).trim(), raw.substring(sep + 1).trim());
  }

  @override
  Future<List<PosCatalogItem>> readCatalog({
    required String tenantId,
    required String branchId,
  }) async {
    final db = await _ensureDatabase();
    final rows = await db.query(
      _tableCatalogItems,
      columns: const <String>['payload_json'],
      where: 'tenant_id = ? AND branch_id = ?',
      whereArgs: <Object?>[tenantId.trim(), branchId.trim()],
      orderBy: 'sort_order ASC, name ASC',
    );
    return _decodeRows(rows, PosCatalogItem.fromJson);
  }

  @override
  Future<void> writeCatalog({
    required String tenantId,
    required String branchId,
    required List<PosCatalogItem> items,
  }) async {
    final normalizedTenant = tenantId.trim();
    final normalizedBranch = branchId.trim();
    final db = await _ensureDatabase();
    await db.transaction((Transaction txn) async {
      await txn.delete(
        _tableCatalogItems,
        where: 'tenant_id = ? AND branch_id = ?',
        whereArgs: <Object?>[normalizedTenant, normalizedBranch],
      );
      if (items.isEmpty) {
        return;
      }
      final batch = txn.batch();
      for (var i = 0; i < items.length; i++) {
        batch.insert(
          _tableCatalogItems,
          _catalogRow(
            tenantId: normalizedTenant,
            branchId: normalizedBranch,
            item: items[i],
            sortOrder: i,
          ),
          conflictAlgorithm: ConflictAlgorithm.replace,
        );
      }
      await batch.commit(noResult: true);
    });
  }

  /// Fast indexed catalog search supporting English, Myanmar Unicode
  /// (`၀`/`ဝ` and `င့်`/`င့်` equivalence), Myanmar digits (`၀-၉`), category
  /// filtering, and exact barcode/SKU match prioritization.
  Future<List<PosCatalogItem>> searchCatalog({
    required String tenantId,
    required String branchId,
    String query = '',
    String? categoryName,
    int limit = 200,
  }) async {
    final db = await _ensureDatabase();
    final normalizedTenant = tenantId.trim();
    final normalizedBranch = branchId.trim();
    final normalizedCategory = categoryName?.trim();
    final effectiveLimit = limit.clamp(1, 1000);
    final trimmedQuery = query.trim();

    final whereClauses = <String>['tenant_id = ?', 'branch_id = ?'];
    final whereArgs = <Object?>[normalizedTenant, normalizedBranch];

    if (normalizedCategory != null && normalizedCategory.isNotEmpty) {
      whereClauses.add('category_name = ?');
      whereArgs.add(normalizedCategory);
    }

    if (trimmedQuery.isEmpty) {
      final rows = await db.rawQuery(
        '''
        SELECT payload_json
        FROM $_tableCatalogItems
        WHERE ${whereClauses.join(' AND ')}
        ORDER BY sort_order ASC, name ASC
        LIMIT ?
        ''',
        <Object?>[...whereArgs, effectiveLimit],
      );
      return _decodeRows(rows, PosCatalogItem.fromJson);
    }

    final exactCode = _normalizeExactCode(trimmedQuery);
    final qText = normalizeMyanmarSearchText(trimmedQuery);
    final qDigits = normalizeMyanmarSearchText(normalizeMyanmarDigits(trimmedQuery));
    final escapedText = _escapeLikePattern(qText);
    final escapedDigits = _escapeLikePattern(qDigits);
    final escapedExact = _escapeLikePattern(exactCode);

    if (qText == qDigits) {
      whereClauses.add("(barcode_norm = ? OR sku_norm = ? OR search_text LIKE ? ESCAPE '\\')");
      whereArgs.addAll(<Object?>[exactCode, exactCode, '%$escapedText%']);
    } else {
      whereClauses.add(
        "(barcode_norm = ? OR sku_norm = ? OR search_text LIKE ? ESCAPE '\\' OR search_text LIKE ? ESCAPE '\\')",
      );
      whereArgs.addAll(<Object?>[exactCode, exactCode, '%$escapedText%', '%$escapedDigits%']);
    }

    final rows = await db.rawQuery(
      '''
      SELECT payload_json
      FROM $_tableCatalogItems
      WHERE ${whereClauses.join(' AND ')}
      ORDER BY
        CASE
          WHEN barcode_norm = ? THEN 0
          WHEN sku_norm = ? THEN 1
          WHEN sku_norm LIKE ? ESCAPE '\\' THEN 2
          ELSE 3
        END ASC,
        sort_order ASC,
        name ASC
      LIMIT ?
      ''',
      <Object?>[...whereArgs, exactCode, exactCode, '$escapedExact%', effectiveLimit],
    );
    return _decodeRows(rows, PosCatalogItem.fromJson);
  }

  /// Indexed exact case-insensitive lookup on `barcode` (priority) or `sku`.
  Future<PosCatalogItem?> findCatalogByExactCode({
    required String tenantId,
    required String branchId,
    required String code,
  }) async {
    final exactCode = _normalizeExactCode(code);
    if (exactCode.isEmpty) {
      return null;
    }
    final db = await _ensureDatabase();
    final normalizedTenant = tenantId.trim();
    final normalizedBranch = branchId.trim();

    final barcodeRows = await db.query(
      _tableCatalogItems,
      columns: const <String>['payload_json'],
      where: 'tenant_id = ? AND branch_id = ? AND barcode_norm = ?',
      whereArgs: <Object?>[normalizedTenant, normalizedBranch, exactCode],
      limit: 1,
    );
    if (barcodeRows.isNotEmpty) {
      return _decodeSingleRow(barcodeRows.first, PosCatalogItem.fromJson);
    }

    final skuRows = await db.query(
      _tableCatalogItems,
      columns: const <String>['payload_json'],
      where: 'tenant_id = ? AND branch_id = ? AND sku_norm = ?',
      whereArgs: <Object?>[normalizedTenant, normalizedBranch, exactCode],
      limit: 1,
    );
    if (skuRows.isEmpty) {
      return null;
    }
    return _decodeSingleRow(skuRows.first, PosCatalogItem.fromJson);
  }

  /// Returns distinct non-empty category names for a branch catalog using the
  /// `idx_catalog_category` index.
  Future<List<String>> readCatalogCategories({
    required String tenantId,
    required String branchId,
  }) async {
    final db = await _ensureDatabase();
    final rows = await db.rawQuery(
      '''
      SELECT DISTINCT category_name
      FROM $_tableCatalogItems
      WHERE tenant_id = ? AND branch_id = ? AND category_name IS NOT NULL AND category_name != ''
      ORDER BY category_name ASC
      ''',
      <Object?>[tenantId.trim(), branchId.trim()],
    );
    return rows
        .map((Map<String, Object?> row) => row['category_name'])
        .whereType<String>()
        .toList(growable: false);
  }

  @override
  Future<List<PosBranch>> readBranches({required String tenantId}) async {
    final db = await _ensureDatabase();
    final rows = await db.query(
      _tableBranches,
      columns: const <String>['payload_json'],
      where: 'tenant_id = ?',
      whereArgs: <Object?>[tenantId.trim()],
      orderBy: 'sort_order ASC, is_default DESC, name ASC',
    );
    return _decodeRows(rows, PosBranch.fromJson);
  }

  @override
  Future<void> writeBranches({required String tenantId, required List<PosBranch> branches}) async {
    final normalizedTenant = tenantId.trim();
    final db = await _ensureDatabase();
    await db.transaction((Transaction txn) async {
      await txn.delete(
        _tableBranches,
        where: 'tenant_id = ?',
        whereArgs: <Object?>[normalizedTenant],
      );
      if (branches.isEmpty) {
        return;
      }
      final batch = txn.batch();
      for (var i = 0; i < branches.length; i++) {
        batch.insert(
          _tableBranches,
          _branchRow(tenantId: normalizedTenant, branch: branches[i], sortOrder: i),
          conflictAlgorithm: ConflictAlgorithm.replace,
        );
      }
      await batch.commit(noResult: true);
    });
  }

  @override
  Future<String?> readSelectedBranchId({required String tenantId}) async {
    final value = await _readMeta(_selectedBranchMetaKey(tenantId));
    final trimmed = value?.trim();
    return (trimmed != null && trimmed.isNotEmpty) ? trimmed : null;
  }

  @override
  Future<void> writeSelectedBranchId({required String tenantId, required String branchId}) async {
    await _writeMeta(_selectedBranchMetaKey(tenantId), branchId.trim());
  }

  @override
  Future<List<PosCustomer>> readCustomers({required String tenantId}) async {
    final db = await _ensureDatabase();
    final rows = await db.query(
      _tableCustomers,
      columns: const <String>['payload_json'],
      where: 'tenant_id = ?',
      whereArgs: <Object?>[tenantId.trim()],
      orderBy: 'sort_order ASC, is_walk_in DESC, name ASC',
    );
    return _decodeRows(rows, PosCustomer.fromJson);
  }

  @override
  Future<void> writeCustomers({
    required String tenantId,
    required List<PosCustomer> customers,
  }) async {
    final normalizedTenant = tenantId.trim();
    final db = await _ensureDatabase();
    await db.transaction((Transaction txn) async {
      await txn.delete(
        _tableCustomers,
        where: 'tenant_id = ?',
        whereArgs: <Object?>[normalizedTenant],
      );
      if (customers.isEmpty) {
        return;
      }
      final batch = txn.batch();
      for (var i = 0; i < customers.length; i++) {
        batch.insert(
          _tableCustomers,
          _customerRow(tenantId: normalizedTenant, customer: customers[i], sortOrder: i),
          conflictAlgorithm: ConflictAlgorithm.replace,
        );
      }
      await batch.commit(noResult: true);
    });
  }

  /// Fast indexed customer lookup by `code` (e.g. `CUST-DW-001`), phone
  /// (ASCII or Myanmar digits, with or without dashes), English name, or
  /// Myanmar secondary name. Walk-In surfaces first on empty queries.
  Future<List<PosCustomer>> searchCustomers({
    required String tenantId,
    String query = '',
    int limit = 100,
  }) async {
    final db = await _ensureDatabase();
    final normalizedTenant = tenantId.trim();
    final effectiveLimit = limit.clamp(1, 500);
    final trimmedQuery = query.trim();

    if (trimmedQuery.isEmpty) {
      final rows = await db.rawQuery(
        '''
        SELECT payload_json
        FROM $_tableCustomers
        WHERE tenant_id = ?
        ORDER BY is_walk_in DESC, sort_order ASC, name ASC
        LIMIT ?
        ''',
        <Object?>[normalizedTenant, effectiveLimit],
      );
      return _decodeRows(rows, PosCustomer.fromJson);
    }

    final exactCode = _normalizeExactCode(trimmedQuery);
    final phoneQuery = _normalizePhone(trimmedQuery);
    final qText = normalizeMyanmarSearchText(trimmedQuery);
    final qDigits = normalizeMyanmarSearchText(normalizeMyanmarDigits(trimmedQuery));
    final escapedText = _escapeLikePattern(qText);
    final escapedDigits = _escapeLikePattern(qDigits);

    final matchParts = <String>["code_norm = ?", "search_text LIKE ? ESCAPE '\\'"];
    final args = <Object?>[normalizedTenant, exactCode, '%$escapedText%'];

    if (qDigits != qText) {
      matchParts.add("search_text LIKE ? ESCAPE '\\'");
      args.add('%$escapedDigits%');
    }
    if (phoneQuery.isNotEmpty) {
      matchParts.add("phone_norm LIKE ? ESCAPE '\\'");
      args.add('%${_escapeLikePattern(phoneQuery)}%');
    }

    final rows = await db.rawQuery(
      '''
      SELECT payload_json
      FROM $_tableCustomers
      WHERE tenant_id = ? AND (${matchParts.join(' OR ')})
      ORDER BY
        CASE
          WHEN code_norm = ? THEN 0
          WHEN ? != '' AND phone_norm = ? THEN 1
          WHEN is_walk_in = 1 THEN 2
          ELSE 3
        END ASC,
        sort_order ASC,
        name ASC
      LIMIT ?
      ''',
      <Object?>[...args, exactCode, phoneQuery, phoneQuery, effectiveLimit],
    );
    return _decodeRows(rows, PosCustomer.fromJson);
  }

  @override
  Future<PosShopProfile?> readShopProfile({required String tenantId}) async {
    final raw = await _readMeta(_shopProfileMetaKey(tenantId));
    return _decodeObject(raw, PosShopProfile.fromJson);
  }

  @override
  Future<void> writeShopProfile({required String tenantId, required PosShopProfile profile}) async {
    await _writeMeta(_shopProfileMetaKey(tenantId), jsonEncode(profile.toJson()));
  }

  @override
  Future<String?> readWalkInCustomerId({required String tenantId}) async {
    final value = await _readMeta(_walkInMetaKey(tenantId));
    final trimmed = value?.trim();
    return (trimmed != null && trimmed.isNotEmpty) ? trimmed : null;
  }

  @override
  Future<void> writeWalkInCustomerId({required String tenantId, required String customerId}) async {
    await _writeMeta(_walkInMetaKey(tenantId), customerId.trim());
  }

  @override
  Future<List<OfflineQueuedSale>> readOutbox({
    required String tenantId,
    required String branchId,
  }) async {
    final db = await _ensureDatabase();
    final rows = await db.query(
      _tableOutboxSales,
      columns: const <String>['payload_json'],
      where: 'tenant_id = ? AND branch_id = ?',
      whereArgs: <Object?>[tenantId.trim(), branchId.trim()],
      orderBy: 'sold_at_iso DESC, rowid DESC',
    );
    return _decodeRows(rows, OfflineQueuedSale.fromJson);
  }

  @override
  Future<void> writeOutbox({
    required String tenantId,
    required String branchId,
    required List<OfflineQueuedSale> sales,
  }) async {
    final normalizedTenant = tenantId.trim();
    final normalizedBranch = branchId.trim();
    final db = await _ensureDatabase();
    await db.transaction((Transaction txn) async {
      await txn.delete(
        _tableOutboxSales,
        where: 'tenant_id = ? AND branch_id = ?',
        whereArgs: <Object?>[normalizedTenant, normalizedBranch],
      );
      if (sales.isEmpty) {
        return;
      }
      final batch = txn.batch();
      for (final sale in sales) {
        if (sale.idempotencyKey.trim().isEmpty) continue;
        batch.insert(
          _tableOutboxSales,
          _outboxRow(tenantId: normalizedTenant, branchId: normalizedBranch, sale: sale),
          conflictAlgorithm: ConflictAlgorithm.replace,
        );
      }
      await batch.commit(noResult: true);
    });
  }

  /// Inserts or updates a single outbox sale atomically without rewriting the
  /// entire outbox table.
  Future<void> upsertOutboxSale({
    required String tenantId,
    required String branchId,
    required OfflineQueuedSale sale,
  }) async {
    final db = await _ensureDatabase();
    await db.insert(
      _tableOutboxSales,
      _outboxRow(tenantId: tenantId.trim(), branchId: branchId.trim(), sale: sale),
      conflictAlgorithm: ConflictAlgorithm.replace,
    );
  }

  /// Updates an outbox sale's sync status and server invoice reference in place
  /// inside a transaction so concurrent updates remain consistent.
  Future<OfflineQueuedSale?> updateOutboxSaleStatus({
    required String tenantId,
    required String branchId,
    required String idempotencyKey,
    required OfflineSaleStatus status,
    String? syncedInvoiceNumber,
    String? lastError,
    bool clearError = false,
  }) async {
    final normalizedTenant = tenantId.trim();
    final normalizedBranch = branchId.trim();
    final normalizedKey = idempotencyKey.trim();
    final db = await _ensureDatabase();
    return db.transaction<OfflineQueuedSale?>((Transaction txn) async {
      final rows = await txn.query(
        _tableOutboxSales,
        columns: const <String>['payload_json'],
        where: 'tenant_id = ? AND branch_id = ? AND idempotency_key = ?',
        whereArgs: <Object?>[normalizedTenant, normalizedBranch, normalizedKey],
        limit: 1,
      );
      if (rows.isEmpty) {
        return null;
      }
      final existing = _decodeSingleRow(rows.first, OfflineQueuedSale.fromJson);
      if (existing == null) {
        return null;
      }
      final updated = existing.copyWith(
        status: status,
        syncedInvoiceNumber: syncedInvoiceNumber,
        lastError: lastError,
        clearError: clearError,
      );
      await txn.update(
        _tableOutboxSales,
        <String, Object?>{
          'status': updated.status.name,
          'sold_at_iso': updated.soldAtIso,
          'payload_json': jsonEncode(updated.toJson()),
        },
        where: 'tenant_id = ? AND branch_id = ? AND idempotency_key = ?',
        whereArgs: <Object?>[normalizedTenant, normalizedBranch, normalizedKey],
      );
      return updated;
    });
  }

  /// Returns unsynced (`pending` or `failed`) sales ordered oldest-first for
  /// deterministic FIFO cloud replay.
  Future<List<OfflineQueuedSale>> readPendingOutbox({
    required String tenantId,
    required String branchId,
  }) async {
    final db = await _ensureDatabase();
    final rows = await db.query(
      _tableOutboxSales,
      columns: const <String>['payload_json'],
      where: 'tenant_id = ? AND branch_id = ? AND status IN (?, ?)',
      whereArgs: <Object?>[
        tenantId.trim(),
        branchId.trim(),
        OfflineSaleStatus.pending.name,
        OfflineSaleStatus.failed.name,
      ],
      orderBy: 'sold_at_iso ASC, rowid ASC',
    );
    return _decodeRows(rows, OfflineQueuedSale.fromJson);
  }

  /// Fast indexed count of unsynced (`pending` or `failed`) outbox sales.
  Future<int> countPendingOutbox({required String tenantId, required String branchId}) async {
    final db = await _ensureDatabase();
    final rows = await db.rawQuery(
      '''
      SELECT COUNT(*) AS cnt
      FROM $_tableOutboxSales
      WHERE tenant_id = ? AND branch_id = ? AND status IN (?, ?)
      ''',
      <Object?>[
        tenantId.trim(),
        branchId.trim(),
        OfflineSaleStatus.pending.name,
        OfflineSaleStatus.failed.name,
      ],
    );
    return Sqflite.firstIntValue(rows) ?? 0;
  }

  /// Atomically increments and returns the daily monotonic offline receipt
  /// counter (`1, 2, 3, ...`) scoped to `(tenantId, branchId, YYYYMMDD)`.
  Future<int> nextOfflineReceiptSequence({
    required String tenantId,
    required String branchId,
    DateTime? now,
  }) async {
    final effectiveNow = now ?? _clock();
    final dateKey = _formatDateKey(effectiveNow);
    final metaKey = _receiptCounterMetaKey(tenantId, branchId, dateKey);
    final db = await _ensureDatabase();

    return db.transaction<int>((Transaction txn) async {
      final rows = await txn.query(
        _tableKvMeta,
        columns: const <String>['value'],
        where: 'key = ?',
        whereArgs: <Object?>[metaKey],
        limit: 1,
      );
      final current = rows.isEmpty ? 0 : (int.tryParse(rows.first['value'] as String? ?? '') ?? 0);
      final next = current + 1;
      await txn.insert(_tableKvMeta, <String, Object?>{
        'key': metaKey,
        'value': next.toString(),
      }, conflictAlgorithm: ConflictAlgorithm.replace);
      return next;
    });
  }

  @override
  Future<String> nextOfflineReceiptNumber({
    required String tenantId,
    required String branchId,
  }) async {
    final now = _clock();
    final ymd = _formatDateKey(now);
    final next = await nextOfflineReceiptSequence(tenantId: tenantId, branchId: branchId, now: now);
    return 'OFF-POS-$ymd-${next.toString().padLeft(4, '0')}';
  }

  Future<DateTime?> readLastSyncedAt({required String tenantId, required String branchId}) async {
    final raw = await _readMeta(_lastSyncedAtMetaKey(tenantId, branchId));
    if (raw == null || raw.trim().isEmpty) {
      return null;
    }
    return DateTime.tryParse(raw.trim());
  }

  Future<void> writeLastSyncedAt({
    required String tenantId,
    required String branchId,
    required DateTime timestamp,
  }) async {
    await _writeMeta(_lastSyncedAtMetaKey(tenantId, branchId), timestamp.toUtc().toIso8601String());
  }

  @override
  Future<ThermalPrinterConfig> readPrinterConfig() async {
    final raw = await _readMeta(_metaPrinterConfig);
    if (raw == null || raw.trim().isEmpty) {
      return const ThermalPrinterConfig();
    }
    try {
      final map = jsonDecode(raw);
      if (map is! Map<String, dynamic>) {
        return const ThermalPrinterConfig();
      }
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
        preferBitmapForMyanmar: map['preferBitmapForMyanmar'] != false,
      );
    } catch (_) {
      return const ThermalPrinterConfig();
    }
  }

  @override
  Future<void> writePrinterConfig(ThermalPrinterConfig config) async {
    final payload = <String, Object?>{
      'connectionType': config.connectionType == ThermalPrinterConnectionType.bluetooth
          ? 'bluetooth'
          : 'lanTcp',
      'host': config.host.trim(),
      'port': config.port,
      'bluetoothAddress': config.bluetoothAddress.trim(),
      'bluetoothName': config.bluetoothName.trim(),
      'paperWidthMm': config.paperWidthMm,
      'autoOpenCashDrawer': config.autoOpenCashDrawer,
      'preferBitmapForMyanmar': config.preferBitmapForMyanmar,
    };
    await _writeMeta(_metaPrinterConfig, jsonEncode(payload));
  }

  @override
  Future<void> clearTenantData({required String tenantId, required String branchId}) async {
    final normalizedTenant = tenantId.trim();
    final normalizedBranch = branchId.trim();
    final db = await _ensureDatabase();
    await db.transaction((Transaction txn) async {
      if (normalizedBranch.isEmpty) {
        await txn.delete(
          _tableCatalogItems,
          where: 'tenant_id = ?',
          whereArgs: <Object?>[normalizedTenant],
        );
      } else {
        await txn.delete(
          _tableCatalogItems,
          where: 'tenant_id = ? AND branch_id = ?',
          whereArgs: <Object?>[normalizedTenant, normalizedBranch],
        );
      }
      await txn.delete(
        _tableBranches,
        where: 'tenant_id = ?',
        whereArgs: <Object?>[normalizedTenant],
      );
      await txn.delete(
        _tableCustomers,
        where: 'tenant_id = ?',
        whereArgs: <Object?>[normalizedTenant],
      );
      await txn.delete(
        _tableKvMeta,
        where: 'key IN (?, ?, ?) OR key LIKE ?',
        whereArgs: <Object?>[
          _selectedBranchMetaKey(normalizedTenant),
          _shopProfileMetaKey(normalizedTenant),
          _walkInMetaKey(normalizedTenant),
          'last_synced_at:$normalizedTenant:%',
        ],
      );
    });
  }

  /// Clears cached operational tables across all tenants for clean logout /
  /// tenant-switch hygiene so Shop A cache can never bleed into Shop B.
  ///
  /// Preserves unsynced [outbox_sales] (which remain tenant-partitioned by
  /// `tenant_id`) and device-level hardware `printer_config` unless explicitly
  /// requested via [includeOutbox] / [includePrinterConfig].
  Future<void> clearAllCache({
    bool includeOutbox = false,
    bool includePrinterConfig = false,
  }) async {
    final db = await _ensureDatabase();
    await db.transaction((Transaction txn) async {
      await txn.delete(_tableCatalogItems);
      await txn.delete(_tableBranches);
      await txn.delete(_tableCustomers);
      await txn.delete(
        _tableKvMeta,
        where: "key LIKE 'selected_branch_id:%' OR key LIKE 'shop_profile:%' OR key LIKE 'walk_in_customer_id:%' OR key LIKE 'last_synced_at:%'",
      );
      if (includeOutbox) {
        await txn.delete(_tableOutboxSales);
        await txn.delete(_tableKvMeta, where: "key LIKE 'receipt_counter:%'");
      } else {
        // Prune already-synced outbox receipts (which contain customer/cashier PII)
        // while preserving unsynced pending/failed financial records for replay.
        await txn.delete(
          _tableOutboxSales,
          where: 'status = ?',
          whereArgs: <Object?>[OfflineSaleStatus.synced.name],
        );
      }
      if (includePrinterConfig) {
        await txn.delete(
          _tableKvMeta,
          where: 'key = ?',
          whereArgs: const <Object?>[_metaPrinterConfig],
        );
      }
    });
  }

  /// Closes the underlying SQLite connection cleanly.
  Future<void> close() async {
    final existing = _dbFuture;
    _dbFuture = null;
    if (existing == null) {
      return;
    }
    try {
      final db = await existing;
      if (db.isOpen) {
        await db.close();
      }
    } catch (_) {
      // Ignore errors from a failed open during teardown.
    }
  }

  Future<String?> _readMeta(String key) async {
    final db = await _ensureDatabase();
    final rows = await db.query(
      _tableKvMeta,
      columns: const <String>['value'],
      where: 'key = ?',
      whereArgs: <Object?>[key],
      limit: 1,
    );
    if (rows.isEmpty) {
      return null;
    }
    return rows.first['value'] as String?;
  }

  Future<void> _writeMeta(String key, String value) async {
    final db = await _ensureDatabase();
    await db.insert(_tableKvMeta, <String, Object?>{
      'key': key,
      'value': value,
    }, conflictAlgorithm: ConflictAlgorithm.replace);
  }

  static String? _sanitizePrinterJson(String raw) {
    try {
      final decoded = jsonDecode(raw);
      if (decoded is! Map<String, dynamic>) {
        return null;
      }
      final sanitized = <String, Object?>{
        'connectionType': decoded['connectionType'] == 'bluetooth' ? 'bluetooth' : 'lanTcp',
        'host': (decoded['host'] as String? ?? '').trim(),
        'port': (decoded['port'] as num?)?.toInt() ?? 9100,
        'bluetoothAddress': (decoded['bluetoothAddress'] as String? ?? '').trim(),
        'bluetoothName': (decoded['bluetoothName'] as String? ?? '').trim(),
        'paperWidthMm': (decoded['paperWidthMm'] as num?)?.toInt() == 58 ? 58 : 80,
        'autoOpenCashDrawer': decoded['autoOpenCashDrawer'] == true,
        'preferBitmapForMyanmar': decoded['preferBitmapForMyanmar'] != false,
      };
      return jsonEncode(sanitized);
    } catch (_) {
      return null;
    }
  }

  static Map<String, Object?> _branchRow({
    required String tenantId,
    required PosBranch branch,
    required int sortOrder,
  }) {
    return <String, Object?>{
      'tenant_id': tenantId,
      'id': branch.id,
      'code': branch.code,
      'name': branch.name,
      'is_default': branch.isDefault ? 1 : 0,
      'sort_order': sortOrder,
      'payload_json': jsonEncode(branch.toJson()),
    };
  }

  static Map<String, Object?> _catalogRow({
    required String tenantId,
    required String branchId,
    required PosCatalogItem item,
    required int sortOrder,
  }) {
    final barcode = item.barcode?.trim();
    final hasBarcode = barcode != null && barcode.isNotEmpty;
    return <String, Object?>{
      'tenant_id': tenantId,
      'branch_id': branchId,
      'product_id': item.productId,
      'sku': item.sku,
      'sku_norm': _normalizeExactCode(item.sku),
      'barcode': hasBarcode ? barcode : null,
      'barcode_norm': hasBarcode ? _normalizeExactCode(barcode) : null,
      'name': item.name,
      'name_secondary': item.nameSecondary,
      'category_name': item.categoryName?.trim().isEmpty == true ? null : item.categoryName?.trim(),
      'search_text': _buildSearchBlob(<String?>[
        item.sku,
        item.barcode,
        item.name,
        item.nameSecondary,
        item.categoryName,
      ]),
      // Store exact Decimal stock string verbatim; never convert to IEEE-754 float.
      'available_stock': item.availableStock,
      'sort_order': sortOrder,
      'payload_json': jsonEncode(item.toJson()),
    };
  }

  static Map<String, Object?> _customerRow({
    required String tenantId,
    required PosCustomer customer,
    required int sortOrder,
  }) {
    final phone = customer.phone?.trim();
    final phoneNorm = phone != null && phone.isNotEmpty ? _normalizePhone(phone) : null;
    return <String, Object?>{
      'tenant_id': tenantId,
      'id': customer.id,
      'code': customer.code,
      'code_norm': _normalizeExactCode(customer.code),
      'name': customer.name,
      'phone': (phone != null && phone.isNotEmpty) ? phone : null,
      'phone_norm': (phoneNorm != null && phoneNorm.isNotEmpty) ? phoneNorm : null,
      'is_walk_in': customer.isWalkIn ? 1 : 0,
      'search_text': _buildSearchBlob(<String?>[
        customer.code,
        customer.name,
        customer.nameSecondary,
        customer.phone,
        phoneNorm,
      ]),
      'sort_order': sortOrder,
      'payload_json': jsonEncode(customer.toJson()),
    };
  }

  static Map<String, Object?> _outboxRow({
    required String tenantId,
    required String branchId,
    required OfflineQueuedSale sale,
  }) {
    return <String, Object?>{
      'tenant_id': tenantId,
      'branch_id': branchId,
      'idempotency_key': sale.idempotencyKey,
      'status': sale.status.name,
      'sold_at_iso': sale.soldAtIso,
      'payload_json': jsonEncode(sale.toJson()),
    };
  }

  static String _normalizeExactCode(String value) {
    return normalizeMyanmarDigits(value).trim().toLowerCase();
  }

  static String _normalizePhone(String value) {
    final ascii = normalizeMyanmarDigits(value).trim();
    final stripped = ascii.replaceAll(_phoneStripPattern, '');
    if (stripped.isEmpty) {
      return '';
    }
    // Only treat as a phone token when it contains at least one ASCII digit.
    final hasDigit = stripped.codeUnits.any((int unit) => unit >= 0x30 && unit <= 0x39);
    return hasDigit ? stripped.toLowerCase() : '';
  }

  static String _buildSearchBlob(Iterable<String?> fields) {
    final tokens = <String>{};
    for (final raw in fields) {
      if (raw == null || raw.trim().isEmpty) {
        continue;
      }
      final canonical = normalizeMyanmarSearchText(raw);
      if (canonical.isNotEmpty) {
        tokens.add(canonical);
      }
      final digitNormalized = normalizeMyanmarSearchText(normalizeMyanmarDigits(raw));
      if (digitNormalized.isNotEmpty) {
        tokens.add(digitNormalized);
      }
    }
    return tokens.join(' ');
  }

  static String _escapeLikePattern(String input) {
    return input.replaceAll(r'\', r'\\').replaceAll('%', r'\%').replaceAll('_', r'\_');
  }

  static String _formatDateKey(DateTime now) {
    return '${now.year}${now.month.toString().padLeft(2, '0')}${now.day.toString().padLeft(2, '0')}';
  }

  static List<T> _decodeRows<T>(
    List<Map<String, Object?>> rows,
    T Function(Map<String, dynamic>) fromJson,
  ) {
    final result = <T>[];
    for (final row in rows) {
      final item = _decodeSingleRow(row, fromJson);
      if (item != null) {
        result.add(item);
      }
    }
    return List<T>.unmodifiable(result);
  }

  static T? _decodeSingleRow<T>(
    Map<String, Object?> row,
    T Function(Map<String, dynamic>) fromJson,
  ) {
    final payload = row['payload_json'];
    if (payload is! String || payload.isEmpty) {
      return null;
    }
    return _decodeObject(payload, fromJson);
  }

  static T? _decodeObject<T>(String? raw, T Function(Map<String, dynamic>) fromJson) {
    if (raw == null || raw.trim().isEmpty) {
      return null;
    }
    try {
      final decoded = jsonDecode(raw);
      if (decoded is Map<String, dynamic>) {
        return fromJson(decoded);
      }
    } catch (_) {
      return null;
    }
    return null;
  }

  static List<T> _decodeList<T>(String? raw, T Function(Map<String, dynamic>) fromJson) {
    if (raw == null || raw.trim().isEmpty) {
      return const <Never>[];
    }
    try {
      final decoded = jsonDecode(raw);
      if (decoded is! List<dynamic>) {
        return const <Never>[];
      }
      return decoded.whereType<Map<String, dynamic>>().map(fromJson).toList(growable: false);
    } catch (_) {
      return const <Never>[];
    }
  }
}
