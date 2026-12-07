import 'dart:ui' show ImageFilter;

import 'package:material_ui/material_ui.dart';

import '../theme/app_theme.dart';
import '../theme/app_tokens.dart';

enum AppGlassTier { chrome, floating, overlay }

/// Wave 3B Liquid Mist material container (`ADR-0011` / `ADR-0021`) strictly scoped to
/// top bars (`chrome`), floating navigation capsules (`floating`), and modal sheets (`overlay`).
/// Automatically suppresses underlying route blurs (`<= 2` active `BackdropFilter`s budget)
/// when covered by a modal route, and degrades cleanly to solid opaque surfaces when
/// `reduceTransparency`, `MediaQuery.highContrastOf`, or `MediaQuery.disableAnimationsOf` is active.
class AppGlassSurface extends StatelessWidget {
  const AppGlassSurface({
    super.key,
    required this.child,
    this.tier = AppGlassTier.floating,
    this.borderRadius = const BorderRadius.all(Radius.circular(AppRadius.card)),
    this.padding,
    this.borderColor,
    this.border,
    this.boxShadow,
    this.showTopSpecular,
    this.suppressWhenCovered = true,
    this.forceOpaque = false,
  });

  final Widget child;
  final AppGlassTier tier;
  final BorderRadius borderRadius;
  final EdgeInsetsGeometry? padding;
  final Color? borderColor;
  final BoxBorder? border;
  final List<BoxShadow>? boxShadow;
  final bool? showTopSpecular;
  final bool suppressWhenCovered;
  final bool forceOpaque;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final materials = context.appMaterials;
    final highContrast = materials.reduceTransparency || MediaQuery.highContrastOf(context);
    final isCoveredByModal = suppressWhenCovered && !(ModalRoute.isCurrentOf(context) ?? true);
    final shouldUseOpaqueFallback =
        forceOpaque || highContrast || isCoveredByModal || MediaQuery.disableAnimationsOf(context);

    final bool isZeroRadius = borderRadius == BorderRadius.zero;
    final BorderRadius? effectiveDecorationRadius = isZeroRadius ? null : borderRadius;
    final Widget body = padding != null ? Padding(padding: padding!, child: child) : child;

    if (shouldUseOpaqueFallback) {
      final Color fallbackBg = tier == AppGlassTier.chrome
          ? colors.surface
          : colors.surfaceElevated;
      final BoxBorder fallbackBorder =
          border ??
          Border.all(
            color: borderColor ?? (highContrast ? colors.controlBorder : colors.border),
            width: 1,
          );
      final List<BoxShadow>? fallbackShadows =
          boxShadow ?? (tier == AppGlassTier.chrome ? const <BoxShadow>[] : null);

      return DecoratedBox(
        decoration: BoxDecoration(
          color: fallbackBg,
          borderRadius: effectiveDecorationRadius,
          border: fallbackBorder,
          boxShadow: fallbackShadows,
        ),
        child: Material(
          type: MaterialType.transparency,
          borderRadius: effectiveDecorationRadius,
          clipBehavior: isZeroRadius ? Clip.none : Clip.antiAlias,
          child: body,
        ),
      );
    }

    final double rawSigma = switch (tier) {
      AppGlassTier.chrome => materials.chromeBlurSigma,
      AppGlassTier.floating => materials.floatingBlurSigma,
      AppGlassTier.overlay => materials.overlayBlurSigma,
    };
    final double clampedSigma = rawSigma.clamp(0.0, 14.0).toDouble();
    final Color bgColor = switch (tier) {
      AppGlassTier.chrome => materials.chromeBg,
      AppGlassTier.floating => materials.floatingBg,
      AppGlassTier.overlay => materials.overlayBg,
    };
    final Color resolvedBorderColor =
        borderColor ??
        switch (tier) {
          AppGlassTier.chrome => materials.chromeBorder,
          AppGlassTier.floating => materials.floatingBorder,
          AppGlassTier.overlay => materials.overlayBorder,
        };
    final BoxBorder resolvedBorder = border ?? Border.all(color: resolvedBorderColor, width: 1);
    final Color specularColor = switch (tier) {
      AppGlassTier.chrome => materials.chromeSpecular,
      AppGlassTier.floating => materials.floatingSpecular,
      AppGlassTier.overlay => materials.overlaySpecular,
    };
    final bool effectiveShowSpecular = showTopSpecular ?? (tier != AppGlassTier.chrome);

    final bool isDark = Theme.of(context).brightness == Brightness.dark;
    final List<BoxShadow> effectiveShadows =
        boxShadow ??
        (tier == AppGlassTier.chrome
            ? const <BoxShadow>[]
            : (isDark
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
                    ]));

    final Widget blurredBox = BackdropFilter(
      filter: ImageFilter.blur(sigmaX: clampedSigma, sigmaY: clampedSigma),
      child: DecoratedBox(
        decoration: BoxDecoration(
          color: bgColor,
          borderRadius: effectiveDecorationRadius,
          border: resolvedBorder,
        ),
        child: Stack(
          fit: StackFit.passthrough,
          children: <Widget>[
            Material(
              type: MaterialType.transparency,
              borderRadius: effectiveDecorationRadius,
              clipBehavior: isZeroRadius ? Clip.none : Clip.antiAlias,
              child: body,
            ),
            if (effectiveShowSpecular)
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
    );

    final Widget clipped = isZeroRadius
        ? ClipRect(child: blurredBox)
        : ClipRRect(borderRadius: borderRadius, child: blurredBox);

    if (effectiveShadows.isEmpty) {
      return clipped;
    }

    return DecoratedBox(
      decoration: BoxDecoration(
        borderRadius: effectiveDecorationRadius,
        boxShadow: effectiveShadows,
      ),
      child: clipped,
    );
  }
}
