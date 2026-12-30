import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart' hide VelaBrandMark;

/// Shared form text input delegating directly to [VelaTextField] from
/// `vela_mobile_core` (`ADR-0023` & `ADR-0027`, zero `BackdropFilter`).
///
/// Renders a crisp `14 dp` container with `3 px` Royal Indigo / crimson focus
/// halo, stable inline helper/error slot, optional live Myanmar digit
/// normalization (`normalizeMyanmarDigits`), and built-in accessible password
/// visibility toggle (`isPassword`).
class AppTextField extends StatelessWidget {
  const AppTextField({
    super.key,
    required this.label,
    this.fieldKey,
    this.controller,
    this.hintText,
    this.helperText,
    this.errorText,
    this.prefixIcon,
    this.prefixText,
    this.suffixIcon,
    this.obscureText = false,
    this.isPassword = false,
    this.normalizeMyanmarDigits = false,
    this.enabled = true,
    this.readOnly = false,
    this.keyboardType,
    this.textInputAction,
    this.inputFormatters,
    this.validator,
    this.onChanged,
    this.onFieldSubmitted,
    this.maxLines = 1,
    this.autofillHints,
    this.autofocus = false,
    this.focusNode,
    this.showVisibleLabel = true,
    this.semanticLabel,
  });

  final String label;
  final Key? fieldKey;
  final TextEditingController? controller;
  final String? hintText;
  final String? helperText;
  final String? errorText;
  final Widget? prefixIcon;
  final String? prefixText;
  final Widget? suffixIcon;
  final bool obscureText;
  final bool isPassword;
  final bool normalizeMyanmarDigits;
  final bool enabled;
  final bool readOnly;
  final TextInputType? keyboardType;
  final TextInputAction? textInputAction;
  final List<TextInputFormatter>? inputFormatters;
  final String? Function(String?)? validator;
  final ValueChanged<String>? onChanged;
  final ValueChanged<String>? onFieldSubmitted;
  final int maxLines;
  final Iterable<String>? autofillHints;
  final bool autofocus;
  final FocusNode? focusNode;
  final bool showVisibleLabel;
  final String? semanticLabel;

  @override
  Widget build(BuildContext context) {
    final IconData? resolvedPrefixIconData = prefixIcon is Icon ? (prefixIcon! as Icon).icon : null;
    final Widget? customPrefix = resolvedPrefixIconData == null ? prefixIcon : null;
    final bool useBuiltInPasswordToggle = isPassword || (obscureText && suffixIcon == null);

    return VelaTextField(
      fieldKey: fieldKey,
      label: showVisibleLabel ? label : null,
      hintText: hintText ?? label,
      helperText: helperText,
      errorText: errorText,
      controller: controller,
      focusNode: focusNode,
      prefixIcon: resolvedPrefixIconData,
      prefixText: prefixText,
      prefix: customPrefix,
      suffix: useBuiltInPasswordToggle ? null : suffixIcon,
      isPassword: useBuiltInPasswordToggle,
      normalizeMyanmarDigits: normalizeMyanmarDigits,
      validator: validator,
      keyboardType: keyboardType,
      textInputAction: textInputAction,
      inputFormatters: inputFormatters,
      autofillHints: autofillHints,
      maxLines: maxLines,
      autofocus: autofocus,
      readOnly: readOnly,
      enabled: enabled,
      onChanged: onChanged,
      onSubmitted: onFieldSubmitted,
      isMyanmar: context.isMyanmarLocale,
      semanticLabel: semanticLabel,
    );
  }
}
