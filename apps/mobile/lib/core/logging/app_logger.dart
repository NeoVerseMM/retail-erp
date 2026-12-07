import 'dart:developer' as developer;

import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// Severity levels for in-app diagnostics and `dart:developer` logging.
enum AppLogLevel {
  debug('DEBUG', 500),
  info('INFO', 800),
  warn('WARN', 900),
  error('ERROR', 1000);

  const AppLogLevel(this.label, this.developerLevel);

  final String label;
  final int developerLevel;
}

/// Immutable diagnostic entry captured by [AppLogger].
@immutable
class AppLogEntry {
  const AppLogEntry({
    required this.id,
    required this.timestamp,
    required this.level,
    required this.tag,
    required this.message,
    this.method,
    this.url,
    this.statusCode,
    this.durationMs,
    this.requestId,
    this.errorType,
    this.errorDetail,
  });

  final String id;
  final DateTime timestamp;
  final AppLogLevel level;
  final String tag;
  final String message;
  final String? method;
  final String? url;
  final int? statusCode;
  final int? durationMs;
  final String? requestId;
  final String? errorType;
  final String? errorDetail;

  bool get isHttpEntry => tag == 'HTTP' || method != null || url != null;

  bool get isErrorEntry => level == AppLogLevel.error;
}

const Set<String> _sensitiveKeyNames = <String>{
  'password',
  'passcode',
  'pin',
  'phone',
  'phonenumber',
  'phone_number',
  'refreshtoken',
  'refresh_token',
  'accesstoken',
  'access_token',
  'authorization',
  'cookie',
  'set-cookie',
  'token',
  'secret',
  'apikey',
  'api_key',
};

typedef CrashReporterCallback = void Function(AppLogEntry entry);

final RegExp _bearerPattern = RegExp(r'\bBearer\s+[A-Za-z0-9\-._~+/]+=*', caseSensitive: false);

final RegExp _jwtTokenPattern = RegExp(r'\beyJ[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]*');

final RegExp _quotedSecretFieldPattern = RegExp(
  r'''(["']?(?:password|passcode|pin|phone(?:_?number)?|refresh_?token|access_?token|authorization|cookie|token|secret|api_?key)["']?\s*[:=]\s*)(?:"[^"]*"|'[^']*')''',
  caseSensitive: false,
);

final RegExp _unquotedSecretFieldPattern = RegExp(
  r'''(\b(?:password|passcode|pin|phone(?:_?number)?|refresh_?token|access_?token|authorization|cookie|token|secret|api_?key)\s*[:=]\s*)(?!\[REDACTED\])(?:Bearer\s+)?([^\s,&;}\]"]+)''',
  caseSensitive: false,
);

final RegExp _proseSecretDigitsPattern = RegExp(
  r'''(\b(?:passcode|password|pin)\s+)(?:"\d{4,12}"|'\d{4,12}'|\d{4,12})\b''',
  caseSensitive: false,
);

final RegExp _myanmarLocalPhonePattern = RegExp(r'(?<![A-Za-z0-9_.\-])09(?:[\s\-]?\d){7,9}\b');

final RegExp _myanmarCountryPhonePattern = RegExp(r'(?<![A-Za-z0-9_.\-])959(?:[\s\-]?\d){7,9}\b');

final RegExp _internationalPhonePattern = RegExp(r'(?<![A-Za-z0-9_])\+\d(?:[\s\-]?\d){7,14}\b');

/// Strips/redacts sensitive credentials, JWTs, passcodes, and customer phone numbers from log text.
String sanitizeLogText(String input) {
  if (input.isEmpty) {
    return input;
  }
  var output = input.replaceAll(_bearerPattern, 'Bearer [REDACTED]');
  output = output.replaceAll(_jwtTokenPattern, '[REDACTED]');
  output = output.replaceAllMapped(_quotedSecretFieldPattern, (match) {
    final prefix = match.group(1)!;
    final raw = match.group(0)!;
    if (raw.endsWith("'")) {
      return "$prefix'[REDACTED]'";
    }
    return '$prefix"[REDACTED]"';
  });
  output = output.replaceAllMapped(
    _unquotedSecretFieldPattern,
    (match) => '${match.group(1)!}[REDACTED]',
  );
  output = output.replaceAllMapped(
    _proseSecretDigitsPattern,
    (match) => '${match.group(1)!}[REDACTED]',
  );
  output = output.replaceAll(_internationalPhonePattern, '[REDACTED]');
  output = output.replaceAll(_myanmarCountryPhonePattern, '[REDACTED]');
  output = output.replaceAll(_myanmarLocalPhonePattern, '[REDACTED]');
  return output;
}

/// Scrubs uncaught exception and stack-trace text using [sanitizeLogText] rules.
String sanitizeCrashText(String input) => sanitizeLogText(input);

String? _sanitizeOptionalLogText(String? input) {
  if (input == null) {
    return null;
  }
  final cleaned = sanitizeLogText(input.trim());
  return cleaned.isEmpty ? null : cleaned;
}

/// Formats [uri] for diagnostic logs while redacting any sensitive query parameters.
String sanitizeUriForLog(Uri uri) {
  if (!uri.hasQuery) {
    return sanitizeLogText(uri.toString());
  }
  final redactedQuery = <String, dynamic>{};
  for (final entry in uri.queryParametersAll.entries) {
    final normalizedKey = entry.key.trim().toLowerCase();
    final isSensitive =
        _sensitiveKeyNames.contains(normalizedKey) ||
        normalizedKey.contains('password') ||
        normalizedKey.contains('passcode') ||
        normalizedKey.contains('phone') ||
        normalizedKey.contains('token') ||
        normalizedKey.contains('secret') ||
        normalizedKey.contains('apikey') ||
        normalizedKey.contains('api_key');
    if (isSensitive) {
      redactedQuery[entry.key] = '[REDACTED]';
    } else if (entry.value.length == 1) {
      redactedQuery[entry.key] = entry.value.single;
    } else {
      redactedQuery[entry.key] = entry.value;
    }
  }
  return sanitizeLogText(uri.replace(queryParameters: redactedQuery).toString());
}

/// Bounded in-memory ring-buffer logger mirroring sanitized events to `dart:developer` in debug builds.
class AppLogger extends ChangeNotifier {
  AppLogger({this.maxEntries = defaultMaxEntries, this.isReleaseMode = kReleaseMode, this.onCrash})
    : assert(maxEntries > 0);

  static const int defaultMaxEntries = 200;

  final int maxEntries;
  final bool isReleaseMode;
  final CrashReporterCallback? onCrash;
  final List<AppLogEntry> _entries = <AppLogEntry>[];
  String? _latestRequestId;
  int _nextId = 1;
  bool _disposed = false;

  /// Chronological snapshot (oldest first, capped at [maxEntries]).
  List<AppLogEntry> get entries => List<AppLogEntry>.unmodifiable(_entries);

  /// Most recent sanitized `x-request-id` observed in this customer session, if any.
  String? get latestRequestId {
    for (var i = _entries.length - 1; i >= 0; i--) {
      final candidate = _entries[i].requestId;
      if (candidate != null && candidate.isNotEmpty) {
        return candidate;
      }
    }
    return _latestRequestId;
  }

  /// Tracks the latest `x-request-id` for support reference without storing verbose HTTP URLs.
  void recordRequestId(String? requestId) {
    if (_disposed) {
      return;
    }
    final sanitized = _sanitizeOptionalLogText(requestId);
    if (sanitized == null || sanitized == _latestRequestId) {
      return;
    }
    _latestRequestId = sanitized;
    notifyListeners();
  }

  void debug({
    required String tag,
    required String message,
    String? method,
    String? url,
    int? statusCode,
    int? durationMs,
    String? requestId,
    String? errorType,
    String? errorDetail,
  }) => _record(
    level: AppLogLevel.debug,
    tag: tag,
    message: message,
    method: method,
    url: url,
    statusCode: statusCode,
    durationMs: durationMs,
    requestId: requestId,
    errorType: errorType,
    errorDetail: errorDetail,
  );

  void info({
    required String tag,
    required String message,
    String? method,
    String? url,
    int? statusCode,
    int? durationMs,
    String? requestId,
    String? errorType,
    String? errorDetail,
  }) => _record(
    level: AppLogLevel.info,
    tag: tag,
    message: message,
    method: method,
    url: url,
    statusCode: statusCode,
    durationMs: durationMs,
    requestId: requestId,
    errorType: errorType,
    errorDetail: errorDetail,
  );

  void warn({
    required String tag,
    required String message,
    String? method,
    String? url,
    int? statusCode,
    int? durationMs,
    String? requestId,
    String? errorType,
    String? errorDetail,
  }) => _record(
    level: AppLogLevel.warn,
    tag: tag,
    message: message,
    method: method,
    url: url,
    statusCode: statusCode,
    durationMs: durationMs,
    requestId: requestId,
    errorType: errorType,
    errorDetail: errorDetail,
  );

  void error({
    required String tag,
    required String message,
    String? method,
    String? url,
    int? statusCode,
    int? durationMs,
    String? requestId,
    String? errorType,
    String? errorDetail,
  }) => _record(
    level: AppLogLevel.error,
    tag: tag,
    message: message,
    method: method,
    url: url,
    statusCode: statusCode,
    durationMs: durationMs,
    requestId: requestId,
    errorType: errorType,
    errorDetail: errorDetail,
  );

  /// Records an uncaught Flutter or PlatformDispatcher crash after scrubbing
  /// JWTs, passcodes, credentials, and phone numbers.
  AppLogEntry? recordCrash(Object error, StackTrace stackTrace, {String source = 'FLUTTER'}) {
    final normalizedSource = source.trim().isEmpty ? 'CRASH' : source.trim().toUpperCase();
    final entry = _record(
      level: AppLogLevel.error,
      tag: normalizedSource,
      message: sanitizeCrashText(error.toString()),
      errorType: error.runtimeType.toString(),
      errorDetail: sanitizeCrashText(stackTrace.toString()),
    );
    if (entry != null) {
      onCrash?.call(entry);
    }
    return entry;
  }

  void clear() {
    if (_disposed || (_entries.isEmpty && _latestRequestId == null)) {
      return;
    }
    _entries.clear();
    _latestRequestId = null;
    notifyListeners();
  }

  /// Exports bounded diagnostic logs in sanitized plain text for sharing or support.
  String exportPlainText({String? activeServerUrl}) {
    final buffer = StringBuffer()
      ..writeln('Retail ERP Mobile Diagnostics')
      ..writeln('Generated: ${DateTime.now().toUtc().toIso8601String()}');
    if (activeServerUrl != null && activeServerUrl.trim().isNotEmpty) {
      buffer.writeln('Active Server URL: ${sanitizeLogText(activeServerUrl.trim())}');
    }
    buffer
      ..writeln('Entries: ${_entries.length}')
      ..writeln('---');

    for (final entry in _entries) {
      final parts = <String>[
        entry.timestamp.toUtc().toIso8601String(),
        '[${entry.level.label}]',
        '[${entry.tag}]',
        if (entry.method != null) entry.method!,
        if (entry.statusCode != null) 'status=${entry.statusCode}',
        if (entry.durationMs != null) '${entry.durationMs}ms',
        if (entry.requestId != null) 'req=${entry.requestId}',
        entry.message,
      ];
      buffer.writeln(parts.join(' '));
      if (entry.url != null) {
        buffer.writeln('  url: ${entry.url}');
      }
      if (entry.errorType != null) {
        buffer.writeln('  errorType: ${entry.errorType}');
      }
      if (entry.errorDetail != null) {
        buffer.writeln('  detail: ${entry.errorDetail}');
      }
    }
    return buffer.toString();
  }

  AppLogEntry? _record({
    required AppLogLevel level,
    required String tag,
    required String message,
    String? method,
    String? url,
    int? statusCode,
    int? durationMs,
    String? requestId,
    String? errorType,
    String? errorDetail,
  }) {
    if (_disposed) {
      return null;
    }

    final safeTag = sanitizeLogText(tag.trim().isEmpty ? 'APP' : tag.trim());
    final safeMessage = sanitizeLogText(message);
    final safeUrl = _sanitizeOptionalLogText(url);
    final safeMethod = _sanitizeOptionalLogText(method);
    final safeRequestId = _sanitizeOptionalLogText(requestId);
    final safeErrorType = _sanitizeOptionalLogText(errorType);
    final safeErrorDetail = _sanitizeOptionalLogText(errorDetail);

    if (safeRequestId != null) {
      _latestRequestId = safeRequestId;
    }

    final entry = AppLogEntry(
      id: '${_nextId++}',
      timestamp: DateTime.now(),
      level: level,
      tag: safeTag,
      message: safeMessage,
      method: safeMethod,
      url: safeUrl,
      statusCode: statusCode,
      durationMs: durationMs,
      requestId: safeRequestId,
      errorType: safeErrorType,
      errorDetail: safeErrorDetail,
    );

    _entries.add(entry);
    if (_entries.length > maxEntries) {
      _entries.removeRange(0, _entries.length - maxEntries);
    }

    if (!isReleaseMode) {
      final devSummary = <String>[
        '[${level.label}]',
        ?safeMethod,
        if (statusCode != null) '$statusCode',
        if (durationMs != null) '${durationMs}ms',
        ?safeUrl,
        safeMessage,
        if (safeRequestId != null) '(req=$safeRequestId)',
      ].join(' ');

      developer.log(
        devSummary,
        time: entry.timestamp,
        name: 'retail_erp.$safeTag',
        level: level.developerLevel,
        error: safeErrorDetail,
      );
    }

    notifyListeners();
    return entry;
  }

  @override
  void dispose() {
    _disposed = true;
    super.dispose();
  }
}

final appLoggerProvider = Provider<AppLogger>((ref) {
  final logger = AppLogger();
  ref.onDispose(logger.dispose);
  return logger;
});

/// Coalesces [AppLogger] change notifications onto a microtask so log writes
/// occurring mid-frame/build never trigger synchronous widget rebuild errors.
class AppLogEntriesNotifier extends Notifier<List<AppLogEntry>> {
  bool _pendingUpdate = false;

  @override
  List<AppLogEntry> build() {
    final logger = ref.watch(appLoggerProvider);
    void listener() {
      if (_pendingUpdate) {
        return;
      }
      _pendingUpdate = true;
      Future<void>.microtask(() {
        _pendingUpdate = false;
        if (ref.mounted) {
          state = logger.entries;
        }
      });
    }

    logger.addListener(listener);
    ref.onDispose(() => logger.removeListener(listener));
    return logger.entries;
  }
}

final appLogEntriesProvider = NotifierProvider<AppLogEntriesNotifier, List<AppLogEntry>>(
  AppLogEntriesNotifier.new,
);
