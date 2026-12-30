import 'package:material_ui/material_ui.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart' hide VelaBrandMark;

enum AppButtonVariant { primary, secondary, tertiary, destructive, ghost, onHero, softDanger }

/// Shared sculpted 100% opaque Material 3 capsule button delegating directly to
/// [VelaButton] from `vela_mobile_core` (`ADR-0023` & `ADR-0027`).
///
/// Enforces `>= 48 dp` accessible tap targets, sculpted capsule gradients with
/// top specular rim highlight, `0.982` tactile bounce, WCAG 2.1 AA contrast,
/// Myanmar Unicode safety, and OS Reduce Motion parity with zero `BackdropFilter`.
class AppButton extends StatelessWidget {
  const AppButton({
    super.key,
    required this.label,
    required this.onPressed,
    this.variant = AppButtonVariant.primary,
    this.icon,
    this.trailingIcon,
    this.isLoading = false,
    this.fullWidth = false,
    this.compact = false,
    this.semanticLabel,
  });

  final String label;
  final VoidCallback? onPressed;
  final AppButtonVariant variant;
  final IconData? icon;
  final IconData? trailingIcon;
  final bool isLoading;
  final bool fullWidth;
  final bool compact;
  final String? semanticLabel;

  VelaButtonVariant get _velaVariant => switch (variant) {
    AppButtonVariant.primary => VelaButtonVariant.primary,
    AppButtonVariant.secondary => VelaButtonVariant.secondary,
    AppButtonVariant.tertiary => VelaButtonVariant.tonal,
    AppButtonVariant.destructive => VelaButtonVariant.danger,
    AppButtonVariant.softDanger => VelaButtonVariant.softDanger,
    AppButtonVariant.ghost => VelaButtonVariant.ghost,
    AppButtonVariant.onHero => VelaButtonVariant.secondary,
  };

  @override
  Widget build(BuildContext context) {
    final velaButton = VelaButton(
      label: label,
      onPressed: onPressed,
      variant: _velaVariant,
      size: compact ? VelaButtonSize.compact : VelaButtonSize.standard,
      icon: icon,
      trailingIcon: trailingIcon,
      isLoading: isLoading,
      fullWidth: fullWidth,
      semanticLabel: semanticLabel,
      isMyanmar: context.isMyanmarLocale,
    );

    if (variant != AppButtonVariant.onHero) {
      return MergeSemantics(child: velaButton);
    }

    // Hero CTA sits on Royal Indigo (#2D43D6 -> #1E2FA3) in both Light and Dark
    // modes; override to a crisp sculpted porcelain-white surface with Royal
    // Indigo foreground while reusing VelaButton's exact geometry & motion.
    final theme = Theme.of(context);
    final colors = context.appColors;
    final heroColors = colors.copyWith(
      surface: colors.onPrimary,
      surfaceSubtle: colors.onPrimary,
      textPrimary: colors.primaryDeep,
      accent: colors.primaryDeep,
      border: colors.onPrimary.withValues(alpha: 0.35),
      controlBorder: colors.primaryDeep,
    );
    final updatedExtensions = Map<Object, ThemeExtension<dynamic>>.of(theme.extensions)
      ..[AppSemanticColors] = heroColors;

    return MergeSemantics(
      child: Theme(
        data: theme.copyWith(brightness: Brightness.light, extensions: updatedExtensions.values),
        child: velaButton,
      ),
    );
  }
}
