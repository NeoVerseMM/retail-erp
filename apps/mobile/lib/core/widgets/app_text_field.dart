import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';

import '../theme/app_theme.dart';
import '../theme/app_tokens.dart';

/// Shared `DESIGN.md` form input with explicit semantic label, optional visible
/// top label, and dense mobile input chrome.
class AppTextField extends StatefulWidget {
  const AppTextField({
    super.key,
    required this.label,
    this.controller,
    this.hintText,
    this.helperText,
    this.errorText,
    this.prefixIcon,
    this.suffixIcon,
    this.obscureText = false,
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
  });

  static final RegExp _myanmarScriptPattern = RegExp(r'[\u1000-\u109F\uAA60-\uAA7F\uA9E0-\uA9FF]');

  final String label;
  final TextEditingController? controller;
  final String? hintText;
  final String? helperText;
  final String? errorText;
  final Widget? prefixIcon;
  final Widget? suffixIcon;
  final bool obscureText;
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

  @override
  State<AppTextField> createState() => _AppTextFieldState();
}

class _AppTextFieldState extends State<AppTextField> {
  String _uncontrolledText = '';
  bool _hasMyanmarValue = false;

  @override
  void initState() {
    super.initState();
    _attachController(widget.controller);
    _syncMyanmarValue();
  }

  @override
  void didUpdateWidget(covariant AppTextField oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.controller != widget.controller) {
      oldWidget.controller?.removeListener(_handleControllerChanged);
      _attachController(widget.controller);
      if (widget.controller != null) {
        _uncontrolledText = '';
      }
      _syncMyanmarValue();
    }
  }

  @override
  void dispose() {
    widget.controller?.removeListener(_handleControllerChanged);
    super.dispose();
  }

  void _attachController(TextEditingController? controller) {
    controller?.addListener(_handleControllerChanged);
  }

  void _handleControllerChanged() {
    final nextMyanmar = AppTextField._myanmarScriptPattern.hasMatch(widget.controller?.text ?? '');
    if (nextMyanmar != _hasMyanmarValue) {
      setState(() {
        _hasMyanmarValue = nextMyanmar;
      });
    }
  }

  void _syncMyanmarValue() {
    final currentText = widget.controller?.text ?? _uncontrolledText;
    _hasMyanmarValue = AppTextField._myanmarScriptPattern.hasMatch(currentText);
  }

  void _handleChanged(String value) {
    if (widget.controller == null) {
      _uncontrolledText = value;
      final nextMyanmar = AppTextField._myanmarScriptPattern.hasMatch(value);
      if (nextMyanmar != _hasMyanmarValue) {
        setState(() {
          _hasMyanmarValue = nextMyanmar;
        });
      }
    }
    widget.onChanged?.call(value);
  }

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final isMyanmar = context.isMyanmarLocale;
    final labelMyanmar = isMyanmar || AppTextField._myanmarScriptPattern.hasMatch(widget.label);
    final valueMyanmar = isMyanmar || _hasMyanmarValue;
    final hintMyanmar =
        widget.hintText != null &&
        (isMyanmar || AppTextField._myanmarScriptPattern.hasMatch(widget.hintText!));
    final helperMyanmar =
        widget.helperText != null &&
        (isMyanmar || AppTextField._myanmarScriptPattern.hasMatch(widget.helperText!));
    final errorMyanmar =
        widget.errorText != null &&
        (isMyanmar || AppTextField._myanmarScriptPattern.hasMatch(widget.errorText!));

    final field = Semantics(
      textField: true,
      label: widget.label,
      child: TextFormField(
        controller: widget.controller,
        focusNode: widget.focusNode,
        autofocus: widget.autofocus,
        obscureText: widget.obscureText,
        enabled: widget.enabled,
        readOnly: widget.readOnly,
        keyboardType: widget.keyboardType,
        textInputAction: widget.textInputAction,
        inputFormatters: widget.inputFormatters,
        validator: widget.validator,
        errorBuilder: widget.errorText != null
            ? null
            : (BuildContext context, String errorMessage) {
                final hasMyanmarError =
                    isMyanmar || AppTextField._myanmarScriptPattern.hasMatch(errorMessage);
                return Text(
                  errorMessage,
                  style: AppTypography.helperText(colors.danger, myanmar: hasMyanmarError),
                  overflow: TextOverflow.ellipsis,
                  maxLines: 3,
                );
              },
        onChanged: _handleChanged,
        onFieldSubmitted: widget.onFieldSubmitted,
        maxLines: widget.obscureText ? 1 : widget.maxLines,
        autofillHints: widget.autofillHints,
        style: AppTypography.body(colors.textPrimary, myanmar: valueMyanmar),
        decoration: InputDecoration(
          hintText: widget.hintText,
          hintStyle: widget.hintText != null
              ? AppTypography.body(colors.textMuted, myanmar: hintMyanmar)
              : null,
          helperText: widget.helperText,
          helperMaxLines: 3,
          helperStyle: widget.helperText != null
              ? AppTypography.helperText(colors.textMuted, myanmar: helperMyanmar)
              : null,
          errorText: widget.errorText,
          errorMaxLines: 3,
          errorStyle: widget.errorText != null
              ? AppTypography.helperText(colors.danger, myanmar: errorMyanmar)
              : null,
          prefixIcon: widget.prefixIcon,
          suffixIcon: widget.suffixIcon,
        ),
      ),
    );

    if (!widget.showVisibleLabel) {
      return field;
    }

    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.start,
      children: <Widget>[
        ExcludeSemantics(
          child: Text(
            widget.label,
            style: AppTypography.label(colors.textSecondary, myanmar: labelMyanmar),
          ),
        ),
        const SizedBox(height: 3),
        field,
      ],
    );
  }
}
