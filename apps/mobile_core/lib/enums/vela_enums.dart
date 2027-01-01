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

/// Size presets for [VelaButton]. Each preset renders a sleek compact visual
/// capsule ([visualHeight]) centered inside the `>= 48 dp` mobile accessibility
/// touch target floor ([minHeight], `ADR-0023`).
enum VelaButtonSize {
  compact(
    minHeight: VelaConstants.minTouchTarget,
    visualHeight: 34,
    horizontalPadding: 12,
    verticalPadding: 5,
  ),
  standard(
    minHeight: VelaConstants.minTouchTarget,
    visualHeight: 38,
    horizontalPadding: 15,
    verticalPadding: 7,
  ),
  large(
    minHeight: VelaConstants.minTouchTarget,
    visualHeight: 44,
    horizontalPadding: 18,
    verticalPadding: 9,
  );

  const VelaButtonSize({
    required this.minHeight,
    required this.visualHeight,
    required this.horizontalPadding,
    required this.verticalPadding,
  });

  final double minHeight;
  final double visualHeight;
  final double horizontalPadding;
  final double verticalPadding;
}

/// Semantic tone for opaque Material 3 [VelaDialogs].
enum VelaDialogTone { neutral, info, warning, danger }

/// Route transition presets for `buildVelaTransitionPage`.
enum VelaTransitionType { slideFade, fadeScale, sharedAxisY, platform }

/// Information density mode for dense operational lists vs comfortable customer views.
enum VelaDensityMode { comfortable, compact }
