import 'package:material_ui/material_ui.dart';

import '../constants/vela_constants.dart';
import '../enums/vela_enums.dart';

/// Immutable responsive geometry and typography metrics computed from the active
/// viewport size and OS [TextScaler].
///
/// Scales widgets, icons, spacing, and base font sizes smoothly from compact
/// Android phones (`< 360 dp`) through wide tablets (`>= 900 dp`) without
/// overriding OS accessibility font scaling ([TextScaler]).
@immutable
class VelaResponsiveData {
  const VelaResponsiveData({
    required this.screenSize,
    required this.screenClass,
    required this.scale,
    required this.pagePadding,
    required this.cardPadding,
    required this.sectionGap,
    required this.gridColumns,
    required this.textScaler,
  });

  /// Computes responsive metrics from [MediaQuery.sizeOf] and [MediaQuery.textScalerOf].
  factory VelaResponsiveData.of(BuildContext context) {
    return VelaResponsiveData.fromSize(
      MediaQuery.sizeOf(context),
      textScaler: MediaQuery.textScalerOf(context),
    );
  }

  /// Pure deterministic factory for testing and layout calculations.
  factory VelaResponsiveData.fromSize(Size size, {TextScaler textScaler = TextScaler.noScaling}) {
    final width = size.width;
    if (width < 360) {
      return VelaResponsiveData(
        screenSize: size,
        screenClass: VelaScreenClass.compactPhone,
        scale: 0.90,
        pagePadding: 12,
        cardPadding: 12,
        sectionGap: 14,
        gridColumns: 2,
        textScaler: textScaler,
      );
    }
    if (width < 420) {
      return VelaResponsiveData(
        screenSize: size,
        screenClass: VelaScreenClass.phone,
        scale: 0.96,
        pagePadding: 16,
        cardPadding: 14,
        sectionGap: 16,
        gridColumns: 2,
        textScaler: textScaler,
      );
    }
    if (width < 600) {
      return VelaResponsiveData(
        screenSize: size,
        screenClass: VelaScreenClass.largePhone,
        scale: 1.00,
        pagePadding: 16,
        cardPadding: 16,
        sectionGap: 18,
        gridColumns: 2,
        textScaler: textScaler,
      );
    }
    if (width < 900) {
      return VelaResponsiveData(
        screenSize: size,
        screenClass: VelaScreenClass.tablet,
        scale: 1.06,
        pagePadding: 20,
        cardPadding: 18,
        sectionGap: 20,
        gridColumns: 3,
        textScaler: textScaler,
      );
    }
    return VelaResponsiveData(
      screenSize: size,
      screenClass: VelaScreenClass.desktop,
      scale: 1.08,
      pagePadding: 24,
      cardPadding: 20,
      sectionGap: 24,
      gridColumns: 4,
      textScaler: textScaler,
    );
  }

  final Size screenSize;
  final VelaScreenClass screenClass;
  final double scale;
  final double pagePadding;
  final double cardPadding;
  final double sectionGap;
  final int gridColumns;
  final TextScaler textScaler;

  bool get isCompactPhone => screenClass.isCompactPhone;
  bool get isPhone => screenClass.isPhone;
  bool get isTabletUp => screenClass.isTabletUp;
  bool get isDesktop => screenClass == VelaScreenClass.desktop;

  /// Returns `true` when OS accessibility font scaling is significantly enlarged.
  bool get isLargeTextScale => textScaler.scale(1.0) >= 1.35;

  /// Scales [base] font size smoothly by [scale] and clamps to `[min, max]`,
  /// while leaving Flutter's [TextScaler] to honor OS accessibility preferences.
  double fontSize(double base, {double min = 11, double max = 36}) {
    assert(min <= max, 'min ($min) must be <= max ($max)');
    return (base * scale).clamp(min, max).toDouble();
  }

  /// Scales [base] icon size proportionally by [scale] and clamps to `[min, max]`.
  double iconSize(double base, {double min = 14, double max = 40}) {
    assert(min <= max, 'min ($min) must be <= max ($max)');
    return (base * scale).clamp(min, max).toDouble();
  }

  /// Scales a spacing token proportionally to [scale].
  double spacing(double base) => base * scale;

  /// Responsive Member Pass QR code dimension (`168` compact, `196` phone, `224` tablet+).
  double qrSize() => switch (screenClass) {
    VelaScreenClass.compactPhone => 168,
    VelaScreenClass.phone || VelaScreenClass.largePhone => 196,
    VelaScreenClass.tablet || VelaScreenClass.desktop => 224,
  };

  /// Standard page-level padding adapted to [screenClass].
  EdgeInsets get screenPadding => EdgeInsets.all(pagePadding);

  /// Horizontal-only screen edge padding adapted to [screenClass].
  EdgeInsets get horizontalPadding => EdgeInsets.symmetric(horizontal: pagePadding);

  /// Standard inner card padding adapted to [screenClass].
  EdgeInsets get cardContentPadding => EdgeInsets.all(cardPadding);

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is VelaResponsiveData &&
          runtimeType == other.runtimeType &&
          screenSize == other.screenSize &&
          screenClass == other.screenClass &&
          scale == other.scale &&
          pagePadding == other.pagePadding &&
          cardPadding == other.cardPadding &&
          sectionGap == other.sectionGap &&
          gridColumns == other.gridColumns &&
          textScaler == other.textScaler;

  @override
  int get hashCode => Object.hash(
    screenSize,
    screenClass,
    scale,
    pagePadding,
    cardPadding,
    sectionGap,
    gridColumns,
    textScaler,
  );
}

/// Concise responsive ergonomics helpers on [BuildContext].
extension VelaResponsiveContext on BuildContext {
  VelaResponsiveData get velaResponsive => VelaResponsiveData.of(this);

  double velaIcon(double base, {double min = 14, double max = 40}) =>
      velaResponsive.iconSize(base, min: min, max: max);

  double velaFont(double base, {double min = 11, double max = 36}) =>
      velaResponsive.fontSize(base, min: min, max: max);

  double velaSpacing(double base) => velaResponsive.spacing(base);

  bool get isCompactPhone => velaResponsive.isCompactPhone;

  bool get isTabletUp => velaResponsive.isTabletUp;
}

/// Centers page content inside a responsive [maxWidth] container with
/// adaptive [VelaResponsiveData.screenPadding] so screens feel proportionate
/// on both compact Android phones and wide tablets.
class VelaResponsiveContainer extends StatelessWidget {
  const VelaResponsiveContainer({
    super.key,
    required this.child,
    this.maxWidth = VelaConstants.maxShellContentWidth,
    this.padding,
    this.alignment = Alignment.topCenter,
  });

  final Widget child;
  final double maxWidth;
  final EdgeInsetsGeometry? padding;
  final AlignmentGeometry alignment;

  @override
  Widget build(BuildContext context) {
    final responsive = context.velaResponsive;
    return Align(
      alignment: alignment,
      child: ConstrainedBox(
        constraints: BoxConstraints(maxWidth: maxWidth),
        child: Padding(padding: padding ?? responsive.screenPadding, child: child),
      ),
    );
  }
}
