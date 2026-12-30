import 'package:material_ui/material_ui.dart';
import 'package:vela_mobile_core/widgets/vela_brand_mark.dart' as core;

import '../theme/app_theme.dart';

export 'package:vela_mobile_core/widgets/vela_brand_mark.dart' show VelaMarkVariant;

/// Authentic 3D Liquid Glass Vela brand mark rendering the bundled master icon
/// (`assets/brand/vela_icon.png`) inside a soft-rimmed squircle plate that matches
/// the home screen & launch splash seamlessly across Light and Dark appearances.
class VelaBrandMark extends StatelessWidget {
  const VelaBrandMark({
    super.key,
    this.size = 56,
    this.elevated = true,
    this.variant = core.VelaMarkVariant.customer,
  });

  static const String _customerAssetPath = 'assets/brand/vela_icon.png';

  final double size;
  final bool elevated;
  final core.VelaMarkVariant variant;

  @override
  Widget build(BuildContext context) {
    if (variant == core.VelaMarkVariant.pos) {
      return core.VelaBrandMark(size: size, elevated: elevated, variant: variant);
    }

    final isDark = Theme.of(context).brightness == Brightness.dark;
    final colors = context.appColors;
    final radius = size * 0.23;

    return ExcludeSemantics(
      child: Container(
        width: size,
        height: size,
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(radius),
          boxShadow: elevated
              ? <BoxShadow>[
                  BoxShadow(
                    color: colors.primary.withValues(alpha: isDark ? 0.34 : 0.16),
                    blurRadius: size * 0.34,
                    offset: Offset(0, size * 0.12),
                  ),
                ]
              : null,
        ),
        child: ClipRRect(
          borderRadius: BorderRadius.circular(radius),
          child: Image.asset(
            _customerAssetPath,
            width: size,
            height: size,
            fit: BoxFit.cover,
            filterQuality: FilterQuality.high,
            errorBuilder: (_, _, _) =>
                core.VelaBrandMark(size: size, elevated: false, variant: variant),
          ),
        ),
      ),
    );
  }
}
