import 'package:intl/intl.dart';

/// Shared date/time formatters for Portal and Staff ledger views.
class DateFormatter {
  DateFormatter._();

  static final DateFormat _dateFormat = DateFormat('yyyy-MM-dd', 'en_US');
  static final DateFormat _dateTimeFormat = DateFormat('yyyy-MM-dd HH:mm', 'en_US');
  static final DateFormat _timeOnlyFormat = DateFormat('hh:mm a', 'en_US');
  static final DateFormat _monthDayFormat = DateFormat('MMM d', 'en_US');
  static final DateFormat _monthDayYearFormat = DateFormat('MMM d, yyyy', 'en_US');

  static const int _asciiDigitZero = 0x30;
  static const int _myanmarDigitZero = 0x1040;

  /// Safely parses an ISO-8601 timestamp string, returning `null` for null,
  /// blank, or malformed input.
  static DateTime? parseIsoSafe(String? iso) {
    if (iso == null) {
      return null;
    }
    final trimmed = iso.trim();
    if (trimmed.isEmpty) {
      return null;
    }
    return DateTime.tryParse(trimmed);
  }

  /// Formats an ISO-8601 string in local time as `yyyy-MM-dd`.
  static String formatDate(String? rawIso) {
    if (rawIso == null || rawIso.trim().isEmpty) {
      return '-';
    }
    final parsed = parseIsoSafe(rawIso);
    if (parsed == null) {
      return rawIso;
    }
    return _dateFormat.format(parsed.toLocal());
  }

  /// Formats an ISO-8601 string in local time as `yyyy-MM-dd HH:mm`.
  static String formatDateTime(String? rawIso) {
    if (rawIso == null || rawIso.trim().isEmpty) {
      return '-';
    }
    final parsed = parseIsoSafe(rawIso);
    if (parsed == null) {
      return rawIso;
    }
    return _dateTimeFormat.format(parsed.toLocal());
  }

  /// Formats a calendar [DateTime] as a canonical `YYYY-MM-DD` business date
  /// without shifting timezone offsets.
  static String formatBusinessDate(DateTime dt) => _dateFormat.format(dt);

  /// Formats an ISO-8601 string in local time as `hh:mm a` (e.g., `09:42 PM`).
  static String formatTimeOnly(String? iso) {
    if (iso == null || iso.trim().isEmpty) {
      return '-';
    }
    final parsed = parseIsoSafe(iso);
    if (parsed == null) {
      return iso;
    }
    return _timeOnlyFormat.format(parsed.toLocal());
  }

  /// Formats an ISO-8601 timestamp as a relative human-readable label in English
  /// or Myanmar (`isMyanmar: true`), falling back to `yyyy-MM-dd` for older dates.
  ///
  /// English examples: `'Just now'`, `'5m ago'`, `'2h ago'`, `'Yesterday'`, `'2026-12-20'`.
  /// Myanmar examples: `'ယခုလေးတင်'`, `'၅ မိနစ်အကြာ'`, `'၂ နာရီအကြာ'`, `'မနေ့က'`, `'2026-12-20'`.
  static String formatRelativeTime(String? iso, {DateTime? now, bool isMyanmar = false}) {
    if (iso == null || iso.trim().isEmpty) {
      return '-';
    }
    final parsed = parseIsoSafe(iso);
    if (parsed == null) {
      return iso;
    }

    final localTarget = parsed.toLocal();
    final localNow = (now ?? DateTime.now()).toLocal();
    final diff = localNow.difference(localTarget);

    if (diff.isNegative) {
      if (diff.inSeconds > -60) {
        return isMyanmar ? 'ယခုလေးတင်' : 'Just now';
      }
      return _dateFormat.format(localTarget);
    }

    if (diff.inSeconds < 60) {
      return isMyanmar ? 'ယခုလေးတင်' : 'Just now';
    }

    if (diff.inMinutes < 60) {
      final minutes = diff.inMinutes;
      return isMyanmar ? '${_toMyanmarDigits(minutes)} မိနစ်အကြာ' : '${minutes}m ago';
    }

    if (diff.inHours < 24) {
      final hours = diff.inHours;
      return isMyanmar ? '${_toMyanmarDigits(hours)} နာရီအကြာ' : '${hours}h ago';
    }

    final nowDay = DateTime.utc(localNow.year, localNow.month, localNow.day);
    final targetDay = DateTime.utc(localTarget.year, localTarget.month, localTarget.day);
    final calendarDayDiff = nowDay.difference(targetDay).inDays;
    if (calendarDayDiff == 1) {
      return isMyanmar ? 'မနေ့က' : 'Yesterday';
    }

    return _dateFormat.format(localTarget);
  }

  /// Formats an inclusive calendar date range (e.g., `'Dec 1 – Dec 29, 2026'`).
  static String formatDateRange(DateTime start, DateTime end) {
    final orderedStart = start.isAfter(end) ? end : start;
    final orderedEnd = start.isAfter(end) ? start : end;

    final isSameDay =
        orderedStart.year == orderedEnd.year &&
        orderedStart.month == orderedEnd.month &&
        orderedStart.day == orderedEnd.day;
    if (isSameDay) {
      return _monthDayYearFormat.format(orderedStart);
    }

    if (orderedStart.year == orderedEnd.year) {
      return '${_monthDayFormat.format(orderedStart)} \u2013 '
          '${_monthDayYearFormat.format(orderedEnd)}';
    }

    return '${_monthDayYearFormat.format(orderedStart)} \u2013 '
        '${_monthDayYearFormat.format(orderedEnd)}';
  }

  static String _toMyanmarDigits(int value) {
    final ascii = value.toString();
    final buffer = StringBuffer();
    for (var i = 0; i < ascii.length; i++) {
      final code = ascii.codeUnitAt(i);
      if (code >= _asciiDigitZero && code <= _asciiDigitZero + 9) {
        buffer.writeCharCode(_myanmarDigitZero + (code - _asciiDigitZero));
      } else {
        buffer.writeCharCode(code);
      }
    }
    return buffer.toString();
  }
}
