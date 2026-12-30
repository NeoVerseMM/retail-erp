import 'package:material_ui/material_ui.dart';

/// Canonical shared layout, pagination, timeout, input, QR, iconography, and
/// Myanmar Unicode safety constants for **Vela** (`apps/mobile`) and
/// **Vela POS** (`apps/mobile_pos`).
abstract final class VelaConstants {
  // Pagination & list slicing
  static const int defaultPageSize = 20;
  static const int posCatalogPageSize = 100;
  static const int maxPageSize = 100;
  static const int recentItemsPreviewCount = 5;

  // Responsive max content widths (dp)
  static const double maxDialogWidth = 440;
  static const double maxFormWidth = 560;
  static const double maxDetailWidth = 760;
  static const double maxShellContentWidth = 840;
  static const double maxPosSplitWidth = 1280;

  // Network, debounce & transient feedback durations
  static const Duration searchDebounce = Duration(milliseconds: 250);
  static const Duration connectTimeout = Duration(seconds: 15);
  static const Duration receiveTimeout = Duration(seconds: 30);
  static const Duration snackBarDuration = Duration(seconds: 3);
  static const Duration snackBarErrorDuration = Duration(seconds: 4);
  static const Duration shimmerPeriod = Duration(milliseconds: 1400);

  // Input & touch ergonomics
  static const double minTouchTarget = 48;
  static const double minInputHeight = 52;
  static const int minPasscodeLength = 4;
  static const int maxPasscodeLength = 12;
  static const int maxSearchQueryLength = 120;
  static const int maxNoteLength = 500;

  // Member Pass QR contract (100% compatible with Vela POS ScanResultParser)
  static const String memberQrUriPrefix = 'vela://member/';
  static const double qrQuietZonePadding = 14;
  static const Color qrModuleColor = Color(0xFF0F172A);
  static const Color qrQuietZoneBackground = Color(0xFFFFFFFF);

  // Standard icon scale (base dp prior to VelaResponsiveData scaling)
  static const double iconXs = 14;
  static const double iconSm = 16;
  static const double iconMd = 20;
  static const double iconLg = 24;
  static const double iconXl = 32;

  // Myanmar Unicode safety (`U+1000..U+109F`, `U+AA60..U+AA7F`, `U+A9E0..U+A9FF`)
  static final RegExp myanmarScriptRegex = RegExp(r'[\u1000-\u109F\uAA60-\uAA7F\uA9E0-\uA9FF]');
  static const double myanmarLineHeightFloor = 1.6;

  /// Returns `true` when [text] contains any Myanmar Unicode script character.
  static bool containsMyanmar(String text) => text.isNotEmpty && myanmarScriptRegex.hasMatch(text);

  // Elevation & border geometry
  static const double elevationNone = 0;
  static const double elevationCard = 1;
  static const double elevationMenu = 6;
  static const double elevationDialog = 8;

  static const double borderWidthHairline = 1;
  static const double borderWidthHighContrast = 1.25;
  static const double borderWidthFocus = 1.5;
}
