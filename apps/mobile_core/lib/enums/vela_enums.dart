import '../constants/vela_constants.dart';

/// Viewport width classification driving proportionate layout, typography,
/// icon sizing, QR dimensions, and grid columns across compact Android phones
/// through wide tablets.
enum VelaScreenClass {
  compactPhone,
  phone,
  largePhone,
  tablet,
  desktop;

  bool get isCompactPhone => this == VelaScreenClass.compactPhone;

  bool get isPhone =>
      this == VelaScreenClass.compactPhone ||
      this == VelaScreenClass.phone ||
      this == VelaScreenClass.largePhone;

  bool get isTabletUp => this == VelaScreenClass.tablet || this == VelaScreenClass.desktop;
}

/// Semantic status tone shared across badges, snackbars, and feedback surfaces.
enum VelaStatusTone { neutral, info, success, warning, danger, accent }

/// Visual hierarchy variants for [VelaButton].
enum VelaButtonVariant { primary, secondary, tonal, ghost, danger, softDanger }

/// Size presets for [VelaButton]. Every size enforces the `>= 48 dp` mobile
/// accessibility touch target floor (`ADR-0023`).
enum VelaButtonSize {
  compact(minHeight: VelaConstants.minTouchTarget, horizontalPadding: 14, verticalPadding: 8),
  standard(minHeight: 50, horizontalPadding: 18, verticalPadding: 12),
  large(minHeight: 54, horizontalPadding: 22, verticalPadding: 14);

  const VelaButtonSize({
    required this.minHeight,
    required this.horizontalPadding,
    required this.verticalPadding,
  });

  final double minHeight;
  final double horizontalPadding;
  final double verticalPadding;
}

/// Semantic tone for opaque Material 3 [VelaDialogs].
enum VelaDialogTone { neutral, info, warning, danger }

/// Route transition presets for `buildVelaTransitionPage`.
enum VelaTransitionType { slideFade, fadeScale, sharedAxisY, platform }

/// Information density mode for dense operational lists vs comfortable customer views.
enum VelaDensityMode { comfortable, compact }
