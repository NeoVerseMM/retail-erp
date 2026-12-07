import 'package:material_ui/material_ui.dart';

import '../theme/app_theme.dart';
import 'app_glass_surface.dart';

/// Wave 3B Liquid Glass top bar (`ADR-0021`) wrapping Material [AppBar] with
/// `AppGlassTier.chrome` (`sigma: 10`), crisp `1 dp` bottom hairline, and
/// automatic opaque fallback under Reduce Motion, High Contrast, or modal cover.
class AppGlassAppBar extends StatelessWidget implements PreferredSizeWidget {
  const AppGlassAppBar({
    super.key,
    required this.title,
    this.toolbarHeight,
    this.actions,
    this.leading,
    this.automaticallyImplyLeading = true,
    this.bottom,
  });

  final Widget title;
  final double? toolbarHeight;
  final List<Widget>? actions;
  final Widget? leading;
  final bool automaticallyImplyLeading;
  final PreferredSizeWidget? bottom;

  @override
  Size get preferredSize =>
      Size.fromHeight((toolbarHeight ?? kToolbarHeight) + (bottom?.preferredSize.height ?? 0.0));

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final materials = context.appMaterials;
    final highContrast = materials.reduceTransparency || MediaQuery.highContrastOf(context);

    return AppBar(
      title: MediaQuery.withClampedTextScaling(maxScaleFactor: 1.34, child: title),
      toolbarHeight: toolbarHeight,
      actions: actions,
      leading: leading,
      automaticallyImplyLeading: automaticallyImplyLeading,
      bottom: bottom,
      backgroundColor: Colors.transparent,
      foregroundColor: colors.textPrimary,
      surfaceTintColor: Colors.transparent,
      elevation: 0,
      scrolledUnderElevation: 0,
      shape: const Border(),
      flexibleSpace: ExcludeSemantics(
        child: GestureDetector(
          behavior: HitTestBehavior.opaque,
          excludeFromSemantics: true,
          onTap: () {},
          child: AppGlassSurface(
            tier: AppGlassTier.chrome,
            borderRadius: BorderRadius.zero,
            showTopSpecular: false,
            border: Border(
              bottom: BorderSide(
                color: highContrast ? colors.controlBorder : materials.chromeBorder,
                width: 1,
              ),
            ),
            child: const SizedBox.expand(),
          ),
        ),
      ),
    );
  }
}
