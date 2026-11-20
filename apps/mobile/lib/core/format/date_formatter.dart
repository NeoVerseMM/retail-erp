import 'package:intl/intl.dart';

/// Shared date/time formatters for Portal and Staff ledger views.
class DateFormatter {
  DateFormatter._();

  static final DateFormat _dateFormat = DateFormat('yyyy-MM-dd');
  static final DateFormat _dateTimeFormat = DateFormat('yyyy-MM-dd HH:mm');

  static String formatDate(String? rawIso) {
    if (rawIso == null || rawIso.trim().isEmpty) {
      return '-';
    }
    final parsed = DateTime.tryParse(rawIso.trim());
    if (parsed == null) {
      return rawIso;
    }
    return _dateFormat.format(parsed.toLocal());
  }

  static String formatDateTime(String? rawIso) {
    if (rawIso == null || rawIso.trim().isEmpty) {
      return '-';
    }
    final parsed = DateTime.tryParse(rawIso.trim());
    if (parsed == null) {
      return rawIso;
    }
    return _dateTimeFormat.format(parsed.toLocal());
  }
}
