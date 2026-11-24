import 'package:material_ui/material_ui.dart';

import '../theme/app_theme.dart';
import '../theme/app_tokens.dart';

/// Shared pill-shaped search field (`DESIGN.md` Global Rounded Geometry)
/// enforcing capsule borders, aligned search icon, comfortable internal padding,
/// circular clear button, and explicit screen-reader semantics.
class AppSearchField extends StatelessWidget {
  const AppSearchField({
    super.key,
    required this.label,
    this.controller,
    this.hintText,
    this.onChanged,
    this.onSubmitted,
    this.onClear,
    this.clearTooltip = 'Clear',
    this.showClearButton = false,
    this.enabled = true,
    this.focusNode,
  });

  final String label;
  final TextEditingController? controller;
  final String? hintText;
  final ValueChanged<String>? onChanged;
  final ValueChanged<String>? onSubmitted;
  final VoidCallback? onClear;
  final String clearTooltip;
  final bool showClearButton;
  final bool enabled;
  final FocusNode? focusNode;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final isMyanmar = context.isMyanmarLocale;
    final pillRadius = BorderRadius.circular(AppRadius.search);
    final outline = OutlineInputBorder(
      borderRadius: pillRadius,
      borderSide: BorderSide(color: colors.border),
    );

    return Semantics(
      textField: true,
      label: label,
      child: TextFormField(
        controller: controller,
        focusNode: focusNode,
        enabled: enabled,
        onChanged: onChanged,
        onFieldSubmitted: onSubmitted,
        textInputAction: TextInputAction.search,
        style: AppTypography.body(colors.textPrimary, myanmar: isMyanmar),
        decoration: InputDecoration(
          hintText: hintText,
          filled: true,
          fillColor: colors.surfaceSubtle,
          contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
          prefixIcon: Icon(Icons.search, size: 18, color: colors.textMuted),
          prefixIconConstraints: const BoxConstraints(
            minWidth: 44,
            minHeight: AppTouchTarget.minSize,
          ),
          suffixIcon: showClearButton && onClear != null
              ? IconButton(
                  tooltip: clearTooltip,
                  onPressed: onClear,
                  constraints: const BoxConstraints(
                    minWidth: AppTouchTarget.minSize,
                    minHeight: AppTouchTarget.minSize,
                  ),
                  icon: Icon(Icons.clear, size: 18, color: colors.textMuted),
                )
              : null,
          border: outline,
          enabledBorder: outline,
          disabledBorder: OutlineInputBorder(
            borderRadius: pillRadius,
            borderSide: BorderSide(color: colors.border.withValues(alpha: 0.5)),
          ),
          focusedBorder: OutlineInputBorder(
            borderRadius: pillRadius,
            borderSide: BorderSide(color: colors.accent, width: 1.5),
          ),
        ),
      ),
    );
  }
}
