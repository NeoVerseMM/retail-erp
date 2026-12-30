import 'package:material_ui/material_ui.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart' hide VelaBrandMark;

/// Shared pill-shaped search field delegating directly to [VelaSearchField]
/// from `vela_mobile_core` (`ADR-0023` & `ADR-0027`, zero `BackdropFilter`).
///
/// Renders a recessed mist pill resting state that lifts into a crisp focused
/// surface with a `3 px` Royal Indigo focus halo, animated search glyph tint,
/// circular Clear (`×`) button, and runtime Myanmar Unicode line-height safety.
class AppSearchField extends StatelessWidget {
  const AppSearchField({
    super.key,
    required this.label,
    this.controller,
    this.hintText,
    this.onChanged,
    this.onSubmitted,
    this.onClear,
    this.clearTooltip,
    this.showClearButton = false,
    this.enabled = true,
    this.focusNode,
    this.semanticLabel,
    this.fieldKey,
  });

  final String label;
  final TextEditingController? controller;
  final String? hintText;
  final ValueChanged<String>? onChanged;
  final ValueChanged<String>? onSubmitted;
  final VoidCallback? onClear;
  final String? clearTooltip;
  final bool showClearButton;
  final bool enabled;
  final FocusNode? focusNode;
  final String? semanticLabel;
  final Key? fieldKey;

  @override
  Widget build(BuildContext context) {
    return VelaSearchField(
      controller: controller,
      focusNode: focusNode,
      hintText: hintText ?? label,
      onChanged: onChanged,
      onSubmitted: onSubmitted,
      onClear: onClear,
      enabled: enabled,
      isMyanmar: context.isMyanmarLocale,
      semanticLabel: semanticLabel,
      fieldKey: fieldKey,
    );
  }
}
