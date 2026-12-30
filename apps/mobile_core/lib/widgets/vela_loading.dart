import 'dart:async';

import 'package:material_ui/material_ui.dart';

import '../constants/vela_constants.dart';
import '../responsive/vela_responsive.dart';
import '../theme/app_theme.dart';
import '../theme/app_tokens.dart';
import 'vela_card.dart';

/// Centered Royal Indigo loading indicator with optional Myanmar-safe caption
/// and Reduce Motion parity (renders static progress when animations are disabled).
class VelaLoadingIndicator extends StatelessWidget {
  const VelaLoadingIndicator({super.key, this.caption, this.isMyanmar = false});

  final String? caption;
  final bool isMyanmar;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final responsive = context.velaResponsive;
    final reduceMotion = AppMotion.shouldReduceMotion(context);
    final myLocale = isMyanmar || context.isMyanmarLocale;
    final captionMyanmar = caption != null && (myLocale || VelaConstants.containsMyanmar(caption!));
    final double spinnerSize = responsive.iconSize(VelaConstants.iconXl, min: 26, max: 38);

    return Center(
      child: Semantics(
        container: true,
        liveRegion: true,
        label: caption ?? (myLocale ? 'လုပ်ဆောင်နေသည်...' : 'Loading...'),
        child: ExcludeSemantics(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              SizedBox(
                width: spinnerSize,
                height: spinnerSize,
                child: CircularProgressIndicator(
                  value: reduceMotion ? 0.72 : null,
                  strokeWidth: 3,
                  color: colors.primary,
                ),
              ),
              if (caption != null && caption!.trim().isNotEmpty) ...<Widget>[
                const SizedBox(height: AppSpacing.md),
                Text(
                  caption!,
                  textAlign: TextAlign.center,
                  style: AppTypography.withMyanmarSafety(
                    AppTypography.body(
                      colors.textSecondary,
                      myanmar: captionMyanmar,
                    ).copyWith(fontSize: responsive.fontSize(14, min: 12.5, max: 16)),
                    forceLineHeight: captionMyanmar,
                  ),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

/// 100% opaque tonal skeleton block with a subtle pulse animation that
/// automatically collapses to a calm static tonal block under OS Reduce Motion.
class VelaShimmerSkeleton extends StatefulWidget {
  const VelaShimmerSkeleton({
    super.key,
    this.width,
    required this.height,
    this.borderRadius = AppRadius.sm,
    this.isCircle = false,
  });

  final double? width;
  final double height;
  final double borderRadius;
  final bool isCircle;

  @override
  State<VelaShimmerSkeleton> createState() => _VelaShimmerSkeletonState();
}

class _VelaShimmerSkeletonState extends State<VelaShimmerSkeleton>
    with SingleTickerProviderStateMixin {
  AnimationController? _controller;

  void _syncController(bool reduceMotion) {
    if (reduceMotion) {
      _controller?.stop();
      _controller?.dispose();
      _controller = null;
      return;
    }
    if (_controller == null) {
      final controller = AnimationController(vsync: this, duration: VelaConstants.shimmerPeriod);
      _controller = controller;
      unawaited(controller.repeat(reverse: true));
    }
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _syncController(AppMotion.shouldReduceMotion(context));
  }

  @override
  void dispose() {
    _controller?.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final Color baseColor = colors.surfaceSubtle;
    final Color pulseColor = Color.alphaBlend(
      (isDark ? Colors.white : colors.primary).withValues(alpha: isDark ? 0.08 : 0.06),
      baseColor,
    );

    final BoxDecoration staticDecoration = BoxDecoration(
      color: baseColor,
      shape: widget.isCircle ? BoxShape.circle : BoxShape.rectangle,
      borderRadius: widget.isCircle ? null : BorderRadius.circular(widget.borderRadius),
    );

    final controller = _controller;
    if (controller == null || AppMotion.shouldReduceMotion(context)) {
      return ExcludeSemantics(
        child: Container(
          width: widget.isCircle ? widget.height : widget.width,
          height: widget.height,
          decoration: staticDecoration,
        ),
      );
    }

    return ExcludeSemantics(
      child: AnimatedBuilder(
        animation: controller,
        builder: (BuildContext context, Widget? child) {
          final color = Color.lerp(
            baseColor,
            pulseColor,
            Curves.easeInOut.transform(controller.value),
          );
          return Container(
            width: widget.isCircle ? widget.height : widget.width,
            height: widget.height,
            decoration: BoxDecoration(
              color: color,
              shape: widget.isCircle ? BoxShape.circle : BoxShape.rectangle,
              borderRadius: widget.isCircle ? null : BorderRadius.circular(widget.borderRadius),
            ),
          );
        },
      ),
    );
  }
}

/// Realistic opaque dashboard / detail card placeholder.
class VelaCardSkeleton extends StatelessWidget {
  const VelaCardSkeleton({super.key, this.lines = 2, this.showBadge = true});

  final int lines;
  final bool showBadge;

  @override
  Widget build(BuildContext context) {
    final responsive = context.velaResponsive;
    return VelaCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          Row(
            children: <Widget>[
              const Expanded(child: VelaShimmerSkeleton(height: 16, borderRadius: 8)),
              if (showBadge) ...<Widget>[
                const SizedBox(width: AppSpacing.md),
                const VelaShimmerSkeleton(width: 68, height: 24, borderRadius: AppRadius.pill),
              ],
            ],
          ),
          for (var i = 0; i < lines; i++) ...<Widget>[
            SizedBox(height: responsive.spacing(10)),
            VelaShimmerSkeleton(
              width: i.isEven ? double.infinity : 160,
              height: 12,
              borderRadius: 6,
            ),
          ],
        ],
      ),
    );
  }
}

/// Realistic opaque list loading placeholder for invoices, receipts, and product catalogs.
class VelaListSkeleton extends StatelessWidget {
  const VelaListSkeleton({
    super.key,
    this.itemCount = 5,
    this.shrinkWrap = true,
    this.physics = const NeverScrollableScrollPhysics(),
  });

  final int itemCount;
  final bool shrinkWrap;
  final ScrollPhysics physics;

  @override
  Widget build(BuildContext context) {
    final responsive = context.velaResponsive;
    return ListView.separated(
      shrinkWrap: shrinkWrap,
      physics: physics,
      padding: EdgeInsets.zero,
      itemCount: itemCount,
      separatorBuilder: (_, _) => SizedBox(height: responsive.spacing(10)),
      itemBuilder: (BuildContext context, int index) {
        return VelaCard(
          padding: EdgeInsets.all(responsive.cardPadding),
          child: const Row(
            children: <Widget>[
              VelaShimmerSkeleton(height: 40, isCircle: true),
              SizedBox(width: AppSpacing.md),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: <Widget>[
                    VelaShimmerSkeleton(width: 150, height: 14, borderRadius: 7),
                    SizedBox(height: AppSpacing.sm),
                    VelaShimmerSkeleton(width: 104, height: 11, borderRadius: 6),
                  ],
                ),
              ),
              SizedBox(width: AppSpacing.md),
              VelaShimmerSkeleton(width: 72, height: 18, borderRadius: 9),
            ],
          ),
        );
      },
    );
  }
}
