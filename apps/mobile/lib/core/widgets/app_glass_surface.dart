import 'dart:ui' show ImageFilter;

import 'package:material_ui/material_ui.dart';

import '../theme/app_theme.dart';
import '../theme/app_tokens.dart';

enum AppGlassTier { floating, overlay }

/// Wave 3A Liquid Mist material container (`ADR-0011`) strictly scoped to
/// static floating chrome (`floating`) and modal sheets (`overlay`).
/// Degrades automatically to solid opaque high-contrast surfaces when
/// `reduceTransparency`, `MediaQuery.highContrastOf`, or
/// `MediaQuery.disableAnimationsOf` is active.
class AppGlassSurface extends StatelessWidget {
  const AppGlassSurface({
    super.key,
    required this.child,
    this.tier = AppGlassTier.floating,
    this.borderRadius = const BorderRadius.all(Radius.circular(AppRadius.card)),
    this.padding,
    this.borderColor,
    this.boxShadow,
    this.forceOpaque = false,
  });

  final Widget child;
  final AppGlassTier tier;
  final BorderRadius borderRadius;
  final EdgeInsetsGeometry? padding;
  final Color? borderColor;
  final List<BoxShadow>? boxShadow;
  final bool forceOpaque;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final materials = context.appMaterials;
    final shouldUseOpaqueFallback =
        forceOpaque ||
        materials.reduceTransparency ||
        MediaQuery.highContrastOf(context) ||
        MediaQuery.disableAnimationsOf(context);

    final Widget body = padding != null ? Padding(padding: padding!, child: child) : child;

    if (shouldUseOpaqueFallback) {
      return DecoratedBox(
        decoration: BoxDecoration(
          color: colors.surfaceElevated,
          borderRadius: borderRadius,
          border: Border.all(color: borderColor ?? colors.controlBorder, width: 1),
          boxShadow: boxShadow,
        ),
        child: Material(
          type: MaterialType.transparency,
          borderRadius: borderRadius,
          clipBehavior: Clip.antiAlias,
          child: body,
        ),
      );
    }

    final rawSigma = tier == AppGlassTier.floating
        ? materials.floatingBlurSigma
        : materials.overlayBlurSigma;
    final clampedSigma = rawSigma.clamp(0.0, 14.0).toDouble();
    final bgColor = tier == AppGlassTier.floating ? materials.floatingBg : materials.overlayBg;
    final resolvedBorderColor =
        borderColor ??
        (tier == AppGlassTier.floating ? materials.floatingBorder : materials.overlayBorder);
    final specularColor = tier == AppGlassTier.floating
        ? materials.floatingSpecular
        : materials.overlaySpecular;

    final isDark = Theme.of(context).brightness == Brightness.dark;
    final effectiveShadows =
        boxShadow ??
        (isDark
            ? const <BoxShadow>[
                BoxShadow(
                  color: Color(0x99000000),
                  blurRadius: 28,
                  spreadRadius: -8,
                  offset: Offset(0, 12),
                ),
                BoxShadow(color: Color(0x59000000), blurRadius: 8, offset: Offset(0, 2)),
              ]
            : const <BoxShadow>[
                BoxShadow(
                  color: Color(0x240D1B31),
                  blurRadius: 26,
                  spreadRadius: -8,
                  offset: Offset(0, 10),
                ),
                BoxShadow(color: Color(0x100D1B31), blurRadius: 6, offset: Offset(0, 2)),
              ]);

    return DecoratedBox(
      decoration: BoxDecoration(borderRadius: borderRadius, boxShadow: effectiveShadows),
      child: ClipRRect(
        borderRadius: borderRadius,
        child: BackdropFilter(
          filter: ImageFilter.blur(sigmaX: clampedSigma, sigmaY: clampedSigma),
          child: DecoratedBox(
            decoration: BoxDecoration(
              color: bgColor,
              borderRadius: borderRadius,
              border: Border.all(color: resolvedBorderColor, width: 1),
            ),
            child: Stack(
              fit: StackFit.passthrough,
              children: <Widget>[
                Material(
                  type: MaterialType.transparency,
                  borderRadius: borderRadius,
                  clipBehavior: Clip.antiAlias,
                  child: body,
                ),
                Positioned(
                  top: 0,
                  left: 0,
                  right: 0,
                  height: 1,
                  child: IgnorePointer(
                    child: ExcludeSemantics(child: ColoredBox(color: specularColor)),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
