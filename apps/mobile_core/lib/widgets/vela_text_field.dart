import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import '../constants/vela_constants.dart';
import '../format/myanmar_search.dart' as myanmar_search;
import '../responsive/vela_responsive.dart';
import '../theme/app_theme.dart';
import '../theme/app_tokens.dart';

/// Reusable [TextInputFormatter] that converts Unicode Myanmar digits
/// (`U+1040..U+1049`, `၀`–`၉`) live into ASCII `'0'..'9'` while preserving
/// the exact cursor selection and composing range.
class MyanmarDigitTextInputFormatter extends TextInputFormatter {
  const MyanmarDigitTextInputFormatter();

  @override
  TextEditingValue formatEditUpdate(TextEditingValue oldValue, TextEditingValue newValue) {
    final normalized = myanmar_search.normalizeMyanmarDigits(newValue.text);
    if (normalized == newValue.text) {
      return newValue;
    }
    // Myanmar digits (`U+1040..U+1049`) and ASCII digits (`0x30..0x39`) are both
    // single UTF-16 code units, so selection and composing offsets stay exact.
    return newValue.copyWith(text: normalized);
  }
}

/// Tactile form text input inspired by Liquid Mist v3.5.1, built with 100% opaque
/// native Material 3 (`ADR-0023` / `ADR-0027`, zero `BackdropFilter`).
///
/// Features a clean label above a `14 px` rounded container (`>= 48 dp` height),
/// smooth `160 ms` focus halo (`3 px` Royal Indigo, switching to crimson on error),
/// optional [prefixIcon] / [prefixText] pill (e.g. `MMK`), built-in accessible
/// password visibility toggle (`isPassword: true`), stable inline helper/error slot
/// (zero layout jump or focus drop), and optional live Myanmar numeral normalization
/// via [MyanmarDigitTextInputFormatter].
class VelaTextField extends StatefulWidget {
  const VelaTextField({
    super.key,
    this.fieldKey,
    this.label,
    this.hintText,
    this.helperText,
    this.errorText,
    this.controller,
    this.focusNode,
    this.initialValue,
    this.prefixIcon,
    this.prefixText,
    this.prefix,
    this.suffix,
    this.isPassword = false,
    this.normalizeMyanmarDigits = false,
    this.validator,
    this.onSaved,
    this.autovalidateMode,
    this.keyboardType,
    this.textInputAction,
    this.inputFormatters,
    this.autofillHints,
    this.maxLines = 1,
    this.minLines,
    this.maxLength,
    this.autofocus = false,
    this.readOnly = false,
    this.enabled = true,
    this.onChanged,
    this.onSubmitted,
    this.isMyanmar = false,
    this.semanticLabel,
  }) : assert(
         controller == null || initialValue == null,
         'Cannot provide both a controller and an initialValue to VelaTextField.',
       );

  final Key? fieldKey;
  final String? label;
  final String? hintText;
  final String? helperText;
  final String? errorText;
  final TextEditingController? controller;
  final FocusNode? focusNode;
  final String? initialValue;
  final IconData? prefixIcon;
  final String? prefixText;
  final Widget? prefix;
  final Widget? suffix;
  final bool isPassword;
  final bool normalizeMyanmarDigits;
  final FormFieldValidator<String>? validator;
  final FormFieldSetter<String>? onSaved;
  final AutovalidateMode? autovalidateMode;
  final TextInputType? keyboardType;
  final TextInputAction? textInputAction;
  final List<TextInputFormatter>? inputFormatters;
  final Iterable<String>? autofillHints;
  final int maxLines;
  final int? minLines;
  final int? maxLength;
  final bool autofocus;
  final bool readOnly;
  final bool enabled;
  final ValueChanged<String>? onChanged;
  final ValueChanged<String>? onSubmitted;
  final bool isMyanmar;
  final String? semanticLabel;

  @override
  State<VelaTextField> createState() => _VelaTextFieldState();
}

class _VelaTextFieldState extends State<VelaTextField> {
  static const double _fieldRadius = 14;
  static const Color _darkInputFill = Color(0xFF12151E);

  final GlobalKey<FormFieldState<String>> _formFieldKey = GlobalKey<FormFieldState<String>>();

  TextEditingController? _internalController;
  FocusNode? _internalFocusNode;

  bool _isFocused = false;
  bool _obscureText = false;
  bool _hasMyanmarValue = false;

  TextEditingController get _effectiveController => widget.controller ?? _internalController!;
  FocusNode get _effectiveFocusNode => widget.focusNode ?? _internalFocusNode!;

  @override
  void initState() {
    super.initState();
    _obscureText = widget.isPassword;
    if (widget.controller == null) {
      _internalController = TextEditingController(text: widget.initialValue ?? '');
    }
    if (widget.focusNode == null) {
      _internalFocusNode = FocusNode();
    }
    _effectiveController.addListener(_handleControllerChanged);
    _effectiveFocusNode.addListener(_handleFocusChanged);
    _hasMyanmarValue = VelaConstants.containsMyanmar(_effectiveController.text);
    _isFocused = _effectiveFocusNode.hasFocus;
  }

  @override
  void didUpdateWidget(covariant VelaTextField oldWidget) {
    super.didUpdateWidget(oldWidget);

    if (oldWidget.isPassword != widget.isPassword) {
      _obscureText = widget.isPassword;
    }

    if (oldWidget.controller != widget.controller) {
      final oldController = oldWidget.controller ?? _internalController;
      oldController?.removeListener(_handleControllerChanged);
      if (oldWidget.controller == null && widget.controller != null) {
        _internalController?.dispose();
        _internalController = null;
      } else if (oldWidget.controller != null && widget.controller == null) {
        _internalController = TextEditingController(text: widget.initialValue ?? '');
      }
      _effectiveController.addListener(_handleControllerChanged);
      _hasMyanmarValue = VelaConstants.containsMyanmar(_effectiveController.text);
      _syncFormFieldValue(_effectiveController.text);
    }

    if (oldWidget.focusNode != widget.focusNode) {
      final oldFocus = oldWidget.focusNode ?? _internalFocusNode;
      oldFocus?.removeListener(_handleFocusChanged);
      if (oldWidget.focusNode == null && widget.focusNode != null) {
        _internalFocusNode?.dispose();
        _internalFocusNode = null;
      } else if (oldWidget.focusNode != null && widget.focusNode == null) {
        _internalFocusNode = FocusNode();
      }
      _effectiveFocusNode.addListener(_handleFocusChanged);
      _isFocused = _effectiveFocusNode.hasFocus;
    }

    if (!widget.enabled && _isFocused) {
      _isFocused = false;
    }
  }

  @override
  void dispose() {
    _effectiveController.removeListener(_handleControllerChanged);
    _effectiveFocusNode.removeListener(_handleFocusChanged);
    _internalController?.dispose();
    _internalFocusNode?.dispose();
    super.dispose();
  }

  void _syncFormFieldValue(String value) {
    final formState = _formFieldKey.currentState;
    if (formState != null && formState.value != value) {
      formState.didChange(value);
    }
  }

  void _handleControllerChanged() {
    final text = _effectiveController.text;
    final nextMyanmar = VelaConstants.containsMyanmar(text);
    if (nextMyanmar != _hasMyanmarValue) {
      setState(() => _hasMyanmarValue = nextMyanmar);
    }
    _syncFormFieldValue(text);
  }

  void _handleFocusChanged() {
    final nextFocused = _effectiveFocusNode.hasFocus && widget.enabled;
    if (nextFocused != _isFocused) {
      setState(() => _isFocused = nextFocused);
    }
  }

  List<TextInputFormatter>? _resolveFormatters() {
    final custom = widget.inputFormatters;
    if (!widget.normalizeMyanmarDigits) {
      return custom;
    }
    return <TextInputFormatter>[const MyanmarDigitTextInputFormatter(), ...?custom];
  }

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final responsive = context.velaResponsive;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final highContrast = context.isHighContrast;
    final myLocale = widget.isMyanmar || context.isMyanmarLocale;
    final focused = _isFocused && widget.enabled;
    final isMultiline = !widget.isPassword && widget.maxLines > 1;

    final Duration focusDuration = AppMotion.duration(context, AppMotion.fast);
    final Curve standardCurve = AppMotion.curve(context, AppMotion.curveStandard);

    final String? trimmedLabel = widget.label?.trim();
    final bool hasLabel = trimmedLabel != null && trimmedLabel.isNotEmpty;
    final bool labelMyanmar = hasLabel && (myLocale || VelaConstants.containsMyanmar(trimmedLabel));
    final bool valueMyanmar = myLocale || _hasMyanmarValue;
    final bool hintMyanmar =
        widget.hintText != null && (myLocale || VelaConstants.containsMyanmar(widget.hintText!));

    final String toggleTooltip = _obscureText
        ? (myLocale ? 'စကားဝှက် ပြမည်' : 'Show password')
        : (myLocale ? 'စကားဝှက် ဖျောက်မည်' : 'Hide password');

    return FormField<String>(
      key: _formFieldKey,
      initialValue: _effectiveController.text,
      validator: widget.validator,
      onSaved: widget.onSaved,
      enabled: widget.enabled,
      autovalidateMode: widget.autovalidateMode,
      builder: (FormFieldState<String> field) {
        final String? effectiveError = widget.errorText ?? field.errorText;
        final bool hasError = effectiveError != null && effectiveError.trim().isNotEmpty;
        final bool hasHelper = widget.helperText != null && widget.helperText!.trim().isNotEmpty;
        final bool reserveSlot = hasError || hasHelper || widget.validator != null;

        final Color fillColor = !widget.enabled
            ? colors.surfaceSubtle
            : (isDark ? _darkInputFill : colors.surface);

        final Color borderColor = hasError
            ? colors.danger
            : (focused ? colors.accent : (highContrast ? colors.controlBorder : colors.border));

        final double borderWidth = hasError
            ? (focused || highContrast
                  ? VelaConstants.borderWidthFocus
                  : VelaConstants.borderWidthHighContrast)
            : (focused
                  ? VelaConstants.borderWidthFocus
                  : (highContrast
                        ? VelaConstants.borderWidthHighContrast
                        : VelaConstants.borderWidthHairline));

        final Color haloColor = hasError ? colors.danger : colors.accent;
        final List<BoxShadow> focusHalo = focused
            ? <BoxShadow>[
                BoxShadow(
                  color: haloColor.withValues(alpha: isDark ? 0.22 : 0.16),
                  spreadRadius: 3,
                  blurRadius: 0,
                ),
              ]
            : const <BoxShadow>[];

        final Color prefixIconColor = hasError
            ? colors.danger
            : (focused ? colors.accent : colors.textMuted);

        final bool hasPrefix =
            widget.prefix != null ||
            widget.prefixIcon != null ||
            (widget.prefixText != null && widget.prefixText!.trim().isNotEmpty);
        final bool hasTrailing = widget.suffix != null || widget.isPassword;

        Widget inputBox = GestureDetector(
          behavior: HitTestBehavior.translucent,
          excludeFromSemantics: true,
          onTap: widget.enabled ? () => _effectiveFocusNode.requestFocus() : null,
          child: AnimatedContainer(
            key: const ValueKey<String>('vela_text_field_container'),
            duration: focusDuration,
            curve: standardCurve,
            constraints: const BoxConstraints(minHeight: VelaConstants.minTouchTarget),
            decoration: BoxDecoration(
              color: fillColor,
              borderRadius: BorderRadius.circular(_fieldRadius),
              border: Border.all(color: borderColor, width: borderWidth),
              boxShadow: focusHalo,
            ),
            child: Row(
              crossAxisAlignment: isMultiline
                  ? CrossAxisAlignment.start
                  : CrossAxisAlignment.center,
              children: <Widget>[
                if (widget.prefixIcon != null)
                  Padding(
                    padding: EdgeInsets.only(left: 14, top: isMultiline ? 14 : 0, right: 6),
                    child: TweenAnimationBuilder<Color?>(
                      duration: focusDuration,
                      curve: standardCurve,
                      tween: ColorTween(end: prefixIconColor),
                      builder: (BuildContext context, Color? animatedColor, Widget? _) {
                        return Icon(
                          widget.prefixIcon,
                          size: responsive.iconSize(VelaConstants.iconMd, min: 18, max: 22),
                          color: animatedColor ?? prefixIconColor,
                        );
                      },
                    ),
                  ),
                if (widget.prefixText != null && widget.prefixText!.trim().isNotEmpty)
                  Padding(
                    padding: EdgeInsets.only(
                      left: widget.prefixIcon != null ? 2 : 10,
                      top: isMultiline ? 11 : 0,
                      right: 8,
                    ),
                    child: _VelaPrefixBadge(text: widget.prefixText!.trim(), isMyanmar: myLocale),
                  ),
                if (widget.prefix != null)
                  Padding(
                    padding: EdgeInsets.only(
                      left: (widget.prefixIcon != null || widget.prefixText != null) ? 4 : 12,
                      top: isMultiline ? 10 : 0,
                      right: 8,
                    ),
                    child: widget.prefix!,
                  ),
                Expanded(
                  child: TextField(
                    key: widget.fieldKey,
                    controller: _effectiveController,
                    focusNode: _effectiveFocusNode,
                    autofocus: widget.autofocus,
                    obscureText: widget.isPassword ? _obscureText : false,
                    autocorrect: !widget.isPassword,
                    enableSuggestions: !widget.isPassword,
                    enabled: widget.enabled,
                    readOnly: widget.readOnly,
                    keyboardType: widget.keyboardType,
                    textInputAction: widget.textInputAction,
                    inputFormatters: _resolveFormatters(),
                    autofillHints: widget.autofillHints,
                    maxLines: widget.isPassword ? 1 : widget.maxLines,
                    minLines: widget.isPassword ? 1 : widget.minLines,
                    maxLength: widget.maxLength,
                    buildCounter: widget.maxLength != null
                        ? (
                            BuildContext _, {
                            required int currentLength,
                            required bool isFocused,
                            required int? maxLength,
                          }) => null
                        : null,
                    onChanged: (String value) {
                      field.didChange(value);
                      widget.onChanged?.call(value);
                    },
                    onSubmitted: widget.onSubmitted,
                    style: AppTypography.withMyanmarSafety(
                      AppTypography.body(
                        widget.enabled ? colors.textPrimary : colors.textMuted,
                        myanmar: valueMyanmar,
                      ).copyWith(fontSize: responsive.fontSize(14.5, min: 13, max: 17)),
                      forceLineHeight: valueMyanmar,
                    ),
                    decoration: InputDecoration(
                      hintText: widget.hintText,
                      hintStyle: AppTypography.withMyanmarSafety(
                        AppTypography.body(
                          colors.textMuted,
                          myanmar: hintMyanmar,
                        ).copyWith(fontSize: responsive.fontSize(14.5, min: 13, max: 17)),
                        forceLineHeight: hintMyanmar,
                      ),
                      filled: false,
                      fillColor: Colors.transparent,
                      isDense: true,
                      constraints: const BoxConstraints(minHeight: VelaConstants.minTouchTarget),
                      contentPadding: EdgeInsets.only(
                        left: hasPrefix ? 4 : 14,
                        right: hasTrailing ? 4 : 14,
                        top: 12,
                        bottom: 12,
                      ),
                      border: InputBorder.none,
                      enabledBorder: InputBorder.none,
                      focusedBorder: InputBorder.none,
                      disabledBorder: InputBorder.none,
                      errorBorder: InputBorder.none,
                      focusedErrorBorder: InputBorder.none,
                    ),
                  ),
                ),
                if (widget.suffix != null)
                  Padding(
                    padding: EdgeInsets.only(
                      left: 4,
                      top: isMultiline ? 10 : 0,
                      right: widget.isPassword ? 0 : 10,
                    ),
                    child: widget.suffix!,
                  ),
                if (widget.isPassword)
                  IconButton(
                    key: const ValueKey<String>('vela_text_field_password_toggle'),
                    tooltip: toggleTooltip,
                    onPressed: widget.enabled
                        ? () => setState(() => _obscureText = !_obscureText)
                        : null,
                    padding: EdgeInsets.zero,
                    constraints: const BoxConstraints(
                      minWidth: VelaConstants.minTouchTarget,
                      minHeight: VelaConstants.minTouchTarget,
                    ),
                    icon: Icon(
                      _obscureText ? Icons.visibility_outlined : Icons.visibility_off_outlined,
                      size: responsive.iconSize(VelaConstants.iconMd, min: 18, max: 22),
                      color: _obscureText ? colors.textMuted : colors.accent,
                    ),
                  ),
              ],
            ),
          ),
        );

        if (widget.semanticLabel != null) {
          inputBox = Semantics(label: widget.semanticLabel, child: inputBox);
        }

        final bool errorMyanmar =
            hasError && (myLocale || VelaConstants.containsMyanmar(effectiveError));
        final bool helperMyanmar =
            hasHelper && (myLocale || VelaConstants.containsMyanmar(widget.helperText!));

        return Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: <Widget>[
            if (hasLabel) ...<Widget>[
              Text(
                trimmedLabel,
                style: AppTypography.withMyanmarSafety(
                  AppTypography.label(
                    hasError ? colors.danger : colors.textSecondary,
                    myanmar: labelMyanmar,
                  ).copyWith(fontSize: responsive.fontSize(12.5, min: 11.5, max: 15)),
                  forceLineHeight: labelMyanmar,
                ),
              ),
              const SizedBox(height: 6),
            ],
            inputBox,
            if (reserveSlot)
              Padding(
                padding: const EdgeInsets.only(top: 6, left: 2, right: 2),
                child: ConstrainedBox(
                  constraints: const BoxConstraints(minHeight: 18),
                  child: hasError
                      ? Semantics(
                          liveRegion: true,
                          child: Row(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: <Widget>[
                              Padding(
                                padding: const EdgeInsets.only(top: 2, right: 5),
                                child: Icon(
                                  Icons.error_outline_rounded,
                                  size: 14,
                                  color: colors.danger,
                                ),
                              ),
                              Expanded(
                                child: Text(
                                  effectiveError,
                                  maxLines: 3,
                                  overflow: TextOverflow.ellipsis,
                                  style: AppTypography.withMyanmarSafety(
                                    AppTypography.helperText(
                                      colors.danger,
                                      myanmar: errorMyanmar,
                                    ).copyWith(fontSize: responsive.fontSize(12, min: 11, max: 14)),
                                    forceLineHeight: errorMyanmar,
                                  ),
                                ),
                              ),
                            ],
                          ),
                        )
                      : hasHelper
                      ? Text(
                          widget.helperText!,
                          maxLines: 3,
                          overflow: TextOverflow.ellipsis,
                          style: AppTypography.withMyanmarSafety(
                            AppTypography.helperText(
                              colors.textMuted,
                              myanmar: helperMyanmar,
                            ).copyWith(fontSize: responsive.fontSize(12, min: 11, max: 14)),
                            forceLineHeight: helperMyanmar,
                          ),
                        )
                      : const SizedBox(height: 18),
                ),
              ),
          ],
        );
      },
    );
  }
}

class _VelaPrefixBadge extends StatelessWidget {
  const _VelaPrefixBadge({required this.text, required this.isMyanmar});

  final String text;
  final bool isMyanmar;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final responsive = context.velaResponsive;
    final highContrast = context.isHighContrast;
    final textMyanmar = isMyanmar || VelaConstants.containsMyanmar(text);

    return DecoratedBox(
      decoration: BoxDecoration(
        color: colors.surfaceSubtle,
        borderRadius: BorderRadius.circular(8),
        border: Border.all(
          color: highContrast ? colors.controlBorder : colors.border,
          width: VelaConstants.borderWidthHairline,
        ),
      ),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
        child: Text(
          text,
          style: AppTypography.withMyanmarSafety(
            AppTypography.label(colors.textSecondary, myanmar: textMyanmar).copyWith(
              fontSize: responsive.fontSize(12, min: 11, max: 14),
              fontFeatures: AppTypography.tabularFeatures,
            ),
            forceLineHeight: textMyanmar,
          ),
        ),
      ),
    );
  }
}
