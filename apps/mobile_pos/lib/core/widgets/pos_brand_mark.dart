import 'package:material_ui/material_ui.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart';

/// Authentic 3D Liquid Glass Vela POS brand mark rendering the bundled master
/// icon (`assets/brand/vela_pos_icon.png`) inside a soft-rimmed squircle plate
/// matching the home screen and launch splash across Light and Dark themes.
class PosBrandMark extends StatelessWidget {
  const PosBrandMark({super.key, this.size = 56, this.elevated = true});

  static const String _assetPath = 'assets/brand/vela_pos_icon.png';

  final double size;
  final bool elevated;

  @override
  Widget build(BuildContext context) {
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
                    color: colors.primary.withValues(alpha: isDark ? 0.42 : 0.28),
                    blurRadius: size * 0.36,
                    offset: Offset(0, size * 0.12),
                  ),
                ]
              : null,
        ),
        child: ClipRRect(
          borderRadius: BorderRadius.circular(radius),
          child: Image.asset(
            _assetPath,
            width: size,
            height: size,
            fit: BoxFit.cover,
            filterQuality: FilterQuality.high,
            errorBuilder: (_, _, _) =>
                VelaBrandMark(size: size, elevated: false, variant: VelaMarkVariant.pos),
          ),
        ),
      ),
    );
  }
}
