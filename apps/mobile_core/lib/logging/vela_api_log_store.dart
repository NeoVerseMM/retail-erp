import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart' show immutable;
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:path/path.dart' as p;
import 'package:sqflite/sqflite.dart';

import 'app_logger.dart';

/// Filter mode for browsing persisted API logs in [VelaApiLogsScreen].
enum VelaApiLogFilter { all, errors, success, slow }

/// Immutable SQLite-backed API activity log entry captured for user-friendly
/// troubleshooting in both **Vela** and **Vela POS**.
///
/// Security guarantee: sensitive headers (`Authorization`, `Cookie`,
/// `x-approval-token`), JWTs, passwords, passcodes, PINs, and phone numbers are
/// stripped/redacted before persistence.
@immutable
class VelaApiLogRecord {
  const VelaApiLogRecord({
    this.id,
    required this.timestampMs,
    required this.appName,
    required this.method,
    required this.endpointPath,
    required this.friendlyTitle,
    this.statusCode,
    this.durationMs,
    required this.isError,
    this.isOffline = false,
    this.requestId,
    this.errorCode,
    this.errorMessage,
    this.requestPreview,
    this.responsePreview,
  });

  factory VelaApiLogRecord.fromMap(Map<String, Object?> map) {
    return VelaApiLogRecord(
      id: (map['id'] as num?)?.toInt(),
      timestampMs: (map['timestamp_ms'] as num?)?.toInt() ?? 0,
      appName: (map['app_name'] as String?) ?? 'vela',
      method: (map['method'] as String?) ?? 'GET',
      endpointPath: (map['endpoint_path'] as String?) ?? '/',
      friendlyTitle: (map['friendly_title'] as String?) ?? 'API Request',
      statusCode: (map['status_code'] as num?)?.toInt(),
      durationMs: (map['duration_ms'] as num?)?.toInt(),
      isError: ((map['is_error'] as num?)?.toInt() ?? 0) != 0,
      isOffline: ((map['is_offline'] as num?)?.toInt() ?? 0) != 0,
      requestId: map['request_id'] as String?,
      errorCode: map['error_code'] as String?,
      errorMessage: map['error_message'] as String?,
      requestPreview: map['request_preview'] as String?,
      responsePreview: map['response_preview'] as String?,
    );
  }

  final int? id;
  final int timestampMs;
  final String appName;
  final String method;
  final String endpointPath;
  final String friendlyTitle;
  final int? statusCode;
  final int? durationMs;
  final bool isError;
  final bool isOffline;
  final String? requestId;
  final String? errorCode;
  final String? errorMessage;
  final String? requestPreview;
  final String? responsePreview;

  DateTime get timestamp => DateTime.fromMillisecondsSinceEpoch(timestampMs);

  bool get isSlow => (durationMs ?? 0) >= VelaApiLogFormatter.slowThresholdMs;

  Map<String, Object?> toMap() => <String, Object?>{
    if (id != null) 'id': id,
    'timestamp_ms': timestampMs,
    'app_name': appName,
    'method': method,
    'endpoint_path': endpointPath,
    'friendly_title': friendlyTitle,
    'status_code': statusCode,
    'duration_ms': durationMs,
    'is_error': isError ? 1 : 0,
    'is_offline': isOffline ? 1 : 0,
    'request_id': requestId,
    'error_code': errorCode,
    'error_message': errorMessage,
    'request_preview': requestPreview,
    'response_preview': responsePreview,
  };

  VelaApiLogRecord copyWith({int? id}) => VelaApiLogRecord(
    id: id ?? this.id,
    timestampMs: timestampMs,
    appName: appName,
    method: method,
    endpointPath: endpointPath,
    friendlyTitle: friendlyTitle,
    statusCode: statusCode,
    durationMs: durationMs,
    isError: isError,
    isOffline: isOffline,
    requestId: requestId,
    errorCode: errorCode,
    errorMessage: errorMessage,
    requestPreview: requestPreview,
    responsePreview: responsePreview,
  );
}

/// Aggregate KPI snapshot for the API Activity Logs header strip.
@immutable
class VelaApiLogStats {
  const VelaApiLogStats({
    this.total = 0,
    this.successCount = 0,
    this.errorCount = 0,
    this.avgDurationMs = 0,
  });

  final int total;
  final int successCount;
  final int errorCount;
  final int avgDurationMs;
}

/// Pure formatter and strict payload sanitizer for local API logs.
abstract final class VelaApiLogFormatter {
  static const int slowThresholdMs = 1000;
  static const int maxPreviewChars = 2000;

  static const Set<String> _redactedKeyFragments = <String>{
    'password',
    'passcode',
    'pin',
    'token',
    'authorization',
    'cookie',
    'secret',
    'apikey',
    'api_key',
    'phone',
    'otp',
    'credential',
  };

  /// Maps raw HTTP method + endpoint path to a clean human-friendly action title.
  static String friendlyTitle(String method, String rawPath, {bool isMyanmar = false}) {
    final upper = method.trim().toUpperCase();
    final path = normalizePath(rawPath);

    if (path.contains('/auth/staff/pin-login')) {
      return isMyanmar ? 'ဝန်ထမ်း PIN ဝင်ရောက်ခြင်း' : 'Staff PIN Switch';
    }
    if (path.contains('/auth/staff/login')) {
      return isMyanmar ? 'ဝန်ထမ်း အကောင့်ဝင်ခြင်း' : 'Staff Sign In';
    }
    if (path.contains('/auth/customer/login') || path.contains('/portal/auth/login')) {
      return isMyanmar ? 'ဖောက်သည် အကောင့်ဝင်ခြင်း' : 'Customer Sign In';
    }
    if (path.contains('/auth/refresh')) {
      return isMyanmar ? 'Session သက်တမ်းတိုးခြင်း' : 'Refresh Session';
    }
    if (path.contains('/auth/logout')) {
      return isMyanmar ? 'အကောင့်ထွက်ခြင်း' : 'Sign Out';
    }
    if (path.contains('/auth/change-password') || path.contains('/users/me/password')) {
      return isMyanmar ? 'စကားဝှက် ပြောင်းလဲခြင်း' : 'Change Password';
    }
    if (path.contains('/sales/checkout')) {
      return isMyanmar ? 'POS အရောင်း ငွေရှင်းခြင်း' : 'Checkout Sale';
    }
    if (path.contains('/sales/hold') || path.contains('/sales/held')) {
      return upper == 'POST'
          ? (isMyanmar ? 'ဈေးခြင်း ခေတ္တသိမ်းခြင်း' : 'Hold Cart')
          : (isMyanmar ? 'သိမ်းထားသော ဈေးခြင်းများ' : 'Load Held Carts');
    }
    if (path.contains('/sales-returns') || path.contains('/returns')) {
      return upper == 'POST'
          ? (isMyanmar ? 'ကုန်ပြန်အမ်း ဖန်တီးခြင်း' : 'Create Sales Return')
          : (isMyanmar ? 'ပြန်အမ်းမှတ်တမ်း ကြည့်ခြင်း' : 'Load Sales Returns');
    }
    if (path.contains('/portal/profile') || path.contains('/portal/me/preferences')) {
      return upper == 'PATCH'
          ? (isMyanmar ? 'ဆက်တင် သိမ်းဆည်းခြင်း' : 'Update Preferences')
          : (isMyanmar ? 'အကောင့်အချက်အလက် ဖတ်ခြင်း' : 'Load Customer Profile');
    }
    if (path.contains('/portal/invoices')) {
      return isMyanmar ? 'ဘောက်ချာများ ဖတ်ခြင်း' : 'Load Customer Invoices';
    }
    if (path.contains('/portal/receipts')) {
      return isMyanmar ? 'ငွေလက်ခံများ ဖတ်ခြင်း' : 'Load Payment Receipts';
    }
    if (path.contains('/portal/loyalty')) {
      return isMyanmar ? 'အမှတ်မှတ်တမ်း ဖတ်ခြင်း' : 'Load Loyalty Ledger';
    }
    if (path.contains('/invoices')) {
      return upper == 'POST'
          ? (isMyanmar ? 'ဘောက်ချာ လုပ်ဆောင်ခြင်း' : 'Update Invoice')
          : (isMyanmar ? 'ဘောက်ချာစာရင်း ဖတ်ခြင်း' : 'Load Invoices');
    }
    if (path.contains('/products') || path.contains('/catalog')) {
      return isMyanmar ? 'ကုန်ပစ္စည်းစာရင်း ဖတ်ခြင်း' : 'Sync Product Catalog';
    }
    if (path.contains('/stock-counts')) {
      return upper == 'POST' || upper == 'PATCH'
          ? (isMyanmar ? 'စာရင်းစစ် သိမ်းဆည်းခြင်း' : 'Update Stock Count')
          : (isMyanmar ? 'စာရင်းစစ်မှတ်တမ်း ဖတ်ခြင်း' : 'Load Stock Counts');
    }
    if (path.contains('/inventory')) {
      return isMyanmar ? 'ကုန်လက်ကျန် စစ်ဆေးခြင်း' : 'Load Inventory Stock';
    }
    if (path.contains('/cash-sessions') || path.contains('/shifts')) {
      return upper == 'POST'
          ? (isMyanmar ? 'ကောင်တာအဆိုင်း လုပ်ဆောင်ခြင်း' : 'Update Cashier Shift')
          : (isMyanmar ? 'ကောင်တာအဆိုင်း ဖတ်ခြင်း' : 'Load Cashier Shift');
    }
    if (path.contains('/reports/')) {
      return isMyanmar ? 'ဆိုင်ရှင် အစီရင်ခံစာ ဖတ်ခြင်း' : 'Load Owner Dashboard';
    }
    if (path.contains('/customers')) {
      return isMyanmar ? 'ဖောက်သည်စာရင်း ဖတ်ခြင်း' : 'Load Customers';
    }
    if (path.contains('/branches')) {
      return isMyanmar ? 'ဆိုင်ခွဲစာရင်း ဖတ်ခြင်း' : 'Load Branches';
    }
    if (path.contains('/users/me/preferences')) {
      return upper == 'PATCH'
          ? (isMyanmar ? 'ဝန်ထမ်းဆက်တင် သိမ်းခြင်း' : 'Save Staff Preferences')
          : (isMyanmar ? 'ဝန်ထမ်းဆက်တင် ဖတ်ခြင်း' : 'Load Staff Preferences');
    }
    if (path.contains('/users/me')) {
      return upper == 'PATCH'
          ? (isMyanmar ? 'ပရိုဖိုင် ပြင်ဆင်ခြင်း' : 'Update Staff Profile')
          : (isMyanmar ? 'ပရိုဖိုင် ဖတ်ခြင်း' : 'Load Staff Profile');
    }
    if (path.contains('/approvals')) {
      return isMyanmar ? 'မန်နေဂျာ ခွင့်ပြုချက် စစ်ခြင်း' : 'Manager Approval';
    }
    if (path.contains('/health')) {
      return isMyanmar ? 'ဆာဗာ ချိတ်ဆက်မှု စစ်ခြင်း' : 'Server Health Check';
    }

    // Readable fallback from path segments (skipping /api/v1 and UUIDs).
    final segments = path
        .split('/')
        .where((String s) => s.isNotEmpty && s != 'api' && s != 'v1' && !_looksLikeId(s))
        .take(2)
        .map(_titleCaseSegment)
        .toList(growable: false);
    final verb = switch (upper) {
      'GET' => 'Load',
      'POST' => 'Submit',
      'PATCH' || 'PUT' => 'Update',
      'DELETE' => 'Delete',
      _ => upper,
    };
    if (segments.isEmpty) {
      return '$verb API Request';
    }
    return '$verb ${segments.join(' ')}';
  }

  /// Normalizes a URI or path string to a clean query-free path.
  static String normalizePath(String rawPath) {
    final trimmed = rawPath.trim();
    if (trimmed.isEmpty) return '/';
    final uri = Uri.tryParse(trimmed);
    if (uri != null && uri.path.isNotEmpty) {
      return sanitizeLogText(uri.path);
    }
    return sanitizeLogText(trimmed.split('?').first);
  }

  /// Recursively sanitizes and pretty-prints request/response JSON payloads,
  /// stripping credentials/tokens/phones and capping length safely.
  static String? sanitizePayload(Object? payload, {int maxChars = maxPreviewChars}) {
    if (payload == null) return null;
    try {
      final sanitized = _redactValue(payload, depth: 0);
      String formatted;
      if (sanitized is String) {
        formatted = sanitizeLogText(sanitized.trim());
      } else {
        formatted = const JsonEncoder.withIndent('  ').convert(sanitized);
        formatted = sanitizeLogText(formatted);
      }
      if (formatted.isEmpty) return null;
      if (formatted.length <= maxChars) {
        return formatted;
      }
      return '${formatted.substring(0, maxChars - 16)}\n... (truncated)';
    } catch (_) {
      final raw = sanitizeLogText(payload.toString().trim());
      if (raw.isEmpty) return null;
      return raw.length <= maxChars ? raw : '${raw.substring(0, maxChars - 16)}...';
    }
  }

  static Object? _redactValue(Object? value, {required int depth}) {
    if (value == null || value is num || value is bool) {
      return value;
    }
    if (depth >= 5) {
      return '[...]';
    }
    if (value is String) {
      final cleaned = sanitizeLogText(value);
      return cleaned.length > 260 ? '${cleaned.substring(0, 257)}...' : cleaned;
    }
    if (value is Map) {
      final out = <String, Object?>{};
      var count = 0;
      for (final entry in value.entries) {
        if (count >= 40) {
          out['...'] = '${value.length - count} more fields';
          break;
        }
        final keyStr = entry.key.toString();
        if (_isSensitiveKey(keyStr)) {
          out[keyStr] = '[REDACTED]';
        } else {
          out[keyStr] = _redactValue(entry.value, depth: depth + 1);
        }
        count++;
      }
      return out;
    }
    if (value is Iterable) {
      final list = value.toList(growable: false);
      const maxItems = 12;
      final out = <Object?>[
        for (var i = 0; i < list.length && i < maxItems; i++)
          _redactValue(list[i], depth: depth + 1),
      ];
      if (list.length > maxItems) {
        out.add('... (+${list.length - maxItems} more items)');
      }
      return out;
    }
    return sanitizeLogText(value.toString());
  }

  static bool _isSensitiveKey(String key) {
    final lower = key.trim().toLowerCase();
    for (final frag in _redactedKeyFragments) {
      if (lower.contains(frag)) {
        return true;
      }
    }
    return false;
  }

  static bool _looksLikeId(String segment) {
    if (segment.length >= 24 && RegExp(r'^[0-9a-fA-F-]+$').hasMatch(segment)) {
      return true;
    }
    return RegExp(r'^\d+$').hasMatch(segment);
  }

  static String _titleCaseSegment(String segment) {
    return segment
        .split(RegExp(r'[-_]'))
        .where((String p) => p.isNotEmpty)
        .map((String p) => '${p[0].toUpperCase()}${p.substring(1).toLowerCase()}')
        .join(' ');
  }
}

/// Abstract Clean Architecture repository port for local API log persistence.
abstract class VelaApiLogStore {
  Future<void> insert(VelaApiLogRecord record);

  Future<List<VelaApiLogRecord>> query({
    VelaApiLogFilter filter = VelaApiLogFilter.all,
    String search = '',
    int limit = 200,
  });

  Future<VelaApiLogStats> getStats();

  Future<void> clear();

  Future<String> exportReadableReport({String? activeServerUrl});
}

/// Local SQLite implementation (`sqflite`) storing up to [maxRecords] recent
/// sanitized API logs on device so users can inspect failures across restarts.
class SqliteVelaApiLogStore implements VelaApiLogStore {
  SqliteVelaApiLogStore({
    this.databaseName = 'vela_api_logs.db',
    this.maxRecords = defaultMaxRecords,
    this.databaseFactoryOverride,
    this.databasePathOverride,
  }) : assert(maxRecords > 0);

  static const int defaultMaxRecords = 500;
  static const int _schemaVersion = 1;
  static const String _tableName = 'api_logs';

  final String databaseName;
  final int maxRecords;
  final DatabaseFactory? databaseFactoryOverride;
  final String? databasePathOverride;

  Database? _db;
  Future<Database>? _opening;

  Future<Database> _openDb() async {
    final existing = _db;
    if (existing != null && existing.isOpen) {
      return existing;
    }
    final inFlight = _opening;
    if (inFlight != null) {
      return inFlight;
    }
    final future = _doOpen();
    _opening = future;
    try {
      final db = await future;
      _db = db;
      return db;
    } finally {
      _opening = null;
    }
  }

  Future<Database> _doOpen() async {
    final factory = databaseFactoryOverride ?? databaseFactory;
    final dbPath = databasePathOverride ?? p.join(await factory.getDatabasesPath(), databaseName);
    return factory.openDatabase(
      dbPath,
      options: OpenDatabaseOptions(
        version: _schemaVersion,
        onCreate: (Database db, int version) async {
          await db.execute('''
            CREATE TABLE $_tableName (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              timestamp_ms INTEGER NOT NULL,
              app_name TEXT NOT NULL,
              method TEXT NOT NULL,
              endpoint_path TEXT NOT NULL,
              friendly_title TEXT NOT NULL,
              status_code INTEGER,
              duration_ms INTEGER,
              is_error INTEGER NOT NULL DEFAULT 0,
              is_offline INTEGER NOT NULL DEFAULT 0,
              request_id TEXT,
              error_code TEXT,
              error_message TEXT,
              request_preview TEXT,
              response_preview TEXT
            )
          ''');
          await db.execute('CREATE INDEX idx_api_logs_ts ON $_tableName (timestamp_ms DESC)');
          await db.execute(
            'CREATE INDEX idx_api_logs_error ON $_tableName (is_error, timestamp_ms DESC)',
          );
        },
      ),
    );
  }

  Future<void> close() async {
    final db = _db;
    _db = null;
    if (db != null && db.isOpen) {
      await db.close();
    }
  }

  @override
  Future<void> insert(VelaApiLogRecord record) async {
    try {
      final db = await _openDb();
      final map = record.toMap()..remove('id');
      await db.insert(_tableName, map);
      await db.execute(
        '''
        DELETE FROM $_tableName
        WHERE id NOT IN (
          SELECT id FROM $_tableName ORDER BY timestamp_ms DESC, id DESC LIMIT ?
        )
        ''',
        <Object?>[maxRecords],
      );
    } catch (_) {
      // Never allow local diagnostic DB write failures to disrupt live API calls.
    }
  }

  @override
  Future<List<VelaApiLogRecord>> query({
    VelaApiLogFilter filter = VelaApiLogFilter.all,
    String search = '',
    int limit = 200,
  }) async {
    try {
      final db = await _openDb();
      final whereClauses = <String>[];
      final whereArgs = <Object?>[];

      switch (filter) {
        case VelaApiLogFilter.all:
          break;
        case VelaApiLogFilter.errors:
          whereClauses.add('is_error = 1');
        case VelaApiLogFilter.success:
          whereClauses.add('is_error = 0');
        case VelaApiLogFilter.slow:
          whereClauses.add('duration_ms >= ?');
          whereArgs.add(VelaApiLogFormatter.slowThresholdMs);
      }

      final trimmed = search.trim().toLowerCase();
      if (trimmed.isNotEmpty) {
        final pattern = '%$trimmed%';
        whereClauses.add(
          '(LOWER(friendly_title) LIKE ? OR LOWER(endpoint_path) LIKE ? '
          'OR LOWER(method) LIKE ? OR LOWER(COALESCE(request_id, \'\')) LIKE ? '
          'OR LOWER(COALESCE(error_message, \'\')) LIKE ? '
          'OR CAST(COALESCE(status_code, 0) AS TEXT) LIKE ?)',
        );
        whereArgs.addAll(<Object?>[pattern, pattern, pattern, pattern, pattern, pattern]);
      }

      final rows = await db.query(
        _tableName,
        where: whereClauses.isEmpty ? null : whereClauses.join(' AND '),
        whereArgs: whereArgs.isEmpty ? null : whereArgs,
        orderBy: 'timestamp_ms DESC, id DESC',
        limit: limit,
      );
      return rows.map(VelaApiLogRecord.fromMap).toList(growable: false);
    } catch (_) {
      return const <VelaApiLogRecord>[];
    }
  }

  @override
  Future<VelaApiLogStats> getStats() async {
    try {
      final db = await _openDb();
      final rows = await db.rawQuery('''
        SELECT
          COUNT(*) AS total,
          SUM(CASE WHEN is_error = 0 THEN 1 ELSE 0 END) AS success_count,
          SUM(CASE WHEN is_error = 1 THEN 1 ELSE 0 END) AS error_count,
          AVG(CASE WHEN duration_ms IS NOT NULL THEN duration_ms END) AS avg_ms
        FROM $_tableName
      ''');
      if (rows.isEmpty) {
        return const VelaApiLogStats();
      }
      final row = rows.first;
      return VelaApiLogStats(
        total: (row['total'] as num?)?.toInt() ?? 0,
        successCount: (row['success_count'] as num?)?.toInt() ?? 0,
        errorCount: (row['error_count'] as num?)?.toInt() ?? 0,
        avgDurationMs: (row['avg_ms'] as num?)?.round() ?? 0,
      );
    } catch (_) {
      return const VelaApiLogStats();
    }
  }

  @override
  Future<void> clear() async {
    try {
      final db = await _openDb();
      await db.delete(_tableName);
    } catch (_) {
      // Ignore cleanup errors on closed/uninitialized DBs.
    }
  }

  @override
  Future<String> exportReadableReport({String? activeServerUrl}) async {
    final records = await query(limit: 100);
    return _formatReadableReport(records, activeServerUrl: activeServerUrl);
  }
}

/// Pure in-memory [VelaApiLogStore] for fast deterministic unit and widget tests.
class InMemoryVelaApiLogStore implements VelaApiLogStore {
  InMemoryVelaApiLogStore({this.maxRecords = SqliteVelaApiLogStore.defaultMaxRecords});

  final int maxRecords;
  final List<VelaApiLogRecord> _records = <VelaApiLogRecord>[];
  int _nextId = 1;

  List<VelaApiLogRecord> get snapshot => List<VelaApiLogRecord>.unmodifiable(_records);

  @override
  Future<void> insert(VelaApiLogRecord record) async {
    _records.insert(0, record.copyWith(id: _nextId++));
    if (_records.length > maxRecords) {
      _records.removeRange(maxRecords, _records.length);
    }
  }

  @override
  Future<List<VelaApiLogRecord>> query({
    VelaApiLogFilter filter = VelaApiLogFilter.all,
    String search = '',
    int limit = 200,
  }) async {
    final trimmed = search.trim().toLowerCase();
    final filtered = _records.where((VelaApiLogRecord r) {
      switch (filter) {
        case VelaApiLogFilter.all:
          break;
        case VelaApiLogFilter.errors:
          if (!r.isError) return false;
        case VelaApiLogFilter.success:
          if (r.isError) return false;
        case VelaApiLogFilter.slow:
          if (!r.isSlow) return false;
      }
      if (trimmed.isEmpty) return true;
      return r.friendlyTitle.toLowerCase().contains(trimmed) ||
          r.endpointPath.toLowerCase().contains(trimmed) ||
          r.method.toLowerCase().contains(trimmed) ||
          (r.requestId?.toLowerCase().contains(trimmed) ?? false) ||
          (r.errorMessage?.toLowerCase().contains(trimmed) ?? false) ||
          '${r.statusCode ?? ''}'.contains(trimmed);
    });
    return filtered.take(limit).toList(growable: false);
  }

  @override
  Future<VelaApiLogStats> getStats() async {
    if (_records.isEmpty) return const VelaApiLogStats();
    var ok = 0;
    var err = 0;
    var msSum = 0;
    var msCount = 0;
    for (final r in _records) {
      if (r.isError) {
        err++;
      } else {
        ok++;
      }
      if (r.durationMs != null) {
        msSum += r.durationMs!;
        msCount++;
      }
    }
    return VelaApiLogStats(
      total: _records.length,
      successCount: ok,
      errorCount: err,
      avgDurationMs: msCount == 0 ? 0 : (msSum / msCount).round(),
    );
  }

  @override
  Future<void> clear() async => _records.clear();

  @override
  Future<String> exportReadableReport({String? activeServerUrl}) async {
    return _formatReadableReport(
      _records.take(100).toList(growable: false),
      activeServerUrl: activeServerUrl,
    );
  }
}

String _formatReadableReport(List<VelaApiLogRecord> records, {String? activeServerUrl}) {
  final buffer = StringBuffer()
    ..writeln('Vela Mobile API Activity Report (Sanitized)')
    ..writeln('Generated: ${DateTime.now().toUtc().toIso8601String()}');
  if (activeServerUrl != null && activeServerUrl.trim().isNotEmpty) {
    buffer.writeln('Server: ${sanitizeLogText(activeServerUrl.trim())}');
  }
  buffer
    ..writeln('Entries: ${records.length}')
    ..writeln('---');

  for (final r in records) {
    final status = r.isOffline
        ? 'OFFLINE'
        : (r.statusCode != null ? 'HTTP ${r.statusCode}' : (r.isError ? 'ERROR' : 'OK'));
    final ms = r.durationMs != null ? ' (${r.durationMs}ms)' : '';
    buffer.writeln(
      '${r.timestamp.toIso8601String()} | $status$ms | ${r.friendlyTitle} [${r.method} ${r.endpointPath}]',
    );
    if (r.requestId != null && r.requestId!.isNotEmpty) {
      buffer.writeln('  Request ID: ${r.requestId}');
    }
    if (r.errorMessage != null && r.errorMessage!.isNotEmpty) {
      buffer.writeln('  Message: ${r.errorMessage}');
    }
  }
  return buffer.toString();
}

/// Shared Riverpod provider for the local SQLite API log store (overridable in tests).
final velaApiLogStoreProvider = Provider<VelaApiLogStore>((Ref ref) {
  final store = SqliteVelaApiLogStore();
  ref.onDispose(() => unawaited(store.close()));
  return store;
});
