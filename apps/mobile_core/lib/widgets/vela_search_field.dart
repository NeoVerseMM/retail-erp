import 'package:material_ui/material_ui.dart';

import '../constants/vela_constants.dart';
import '../responsive/vela_responsive.dart';
import '../theme/app_theme.dart';
import '../theme/app_tokens.dart';

/// Recessed tactile pill search input inspired by Liquid Mist v3.5.1, built with
/// 100% opaque native Material 3 (`ADR-0023` / `ADR-0027`, zero `BackdropFilter`).
///
/// Rests with a recessed cool-mist fill and hairline border, lifting smoothly over
/// `160 ms` (`Duration.zero` under Reduce Motion) into a crisp focused input with
/// a `3 px` Royal Indigo focus halo, animated search icon tint, localized circular
/// clear button, and optional trailing POS barcode/QR scan capsule.
class VelaSearchField extends StatefulWidget {
  const VelaSearchField({
    super.key,
    this.controller,
    this.focusNode,
    this.hintText,
    this.onChanged,
    this.onSubmitted,
    this.onClear,
    this.onScanPressed,
    this.scanLabel,
    this.scanIcon = Icons.qr_code_scanner_rounded,
    this.autofocus = false,
    this.enabled = true,
    this.isMyanmar = false,
    this.semanticLabel,
    this.textInputAction = TextInputAction.search,
    this.fieldKey,
  });

  final TextEditingController? controller;
  final FocusNode? focusNode;
  final String? hintText;
  final ValueChanged<String>? onChanged;
  final ValueChanged<String>? onSubmitted;
  final VoidCallback? onClear;
  final VoidCallback? onScanPressed;
  final String? scanLabel;
  final IconData scanIcon;
  final bool autofocus;
  final bool enabled;
  final bool isMyanmar;
  final String? semanticLabel;
  final TextInputAction textInputAction;
  final Key? fieldKey;

  @override
  State<VelaSearchField> createState() => _VelaSearchFieldState();
}

class _VelaSearchFieldState extends State<VelaSearchField> {
  static const Color _lightRestFill = Color(0xFFF2F4F9);
  static const Color _darkRestFill = Color(0xFF1A1E2B);
  static const Color _darkFocusedFill = Color(0xFF12151E);

  TextEditingController? _internalController;
  FocusNode? _internalFocusNode;

  bool _hasText = false;
  bool _hasMyanmarValue = false;
  bool _isFocused = false;

  TextEditingController get _effectiveController => widget.controller ?? _internalController!;
  FocusNode get _effectiveFocusNode => widget.focusNode ?? _internalFocusNode!;

  @override
  void initState() {
    super.initState();
    if (widget.controller == null) {
      _internalController = TextEditingController();
    }
    if (widget.focusNode == null) {
      _internalFocusNode = FocusNode();
    }
    _effectiveController.addListener(_handleControllerChanged);
    _effectiveFocusNode.addListener(_handleFocusChanged);
    _syncTextState();
    _isFocused = _effectiveFocusNode.hasFocus;
  }

  @override
  void didUpdateWidget(covariant VelaSearchField oldWidget) {
    super.didUpdateWidget(oldWidget);

    if (oldWidget.controller != widget.controller) {
      final oldController = oldWidget.controller ?? _internalController;
      oldController?.removeListener(_handleControllerChanged);
      if (oldWidget.controller == null && widget.controller != null) {
        _internalController?.dispose();
        _internalController = null;
      } else if (oldWidget.controller != null && widget.controller == null) {
        _internalController = TextEditingController();
      }
      _effectiveController.addListener(_handleControllerChanged);
      _syncTextState();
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

  void _syncTextState() {
    final text = _effectiveController.text;
    _hasText = text.isNotEmpty;
    _hasMyanmarValue = VelaConstants.containsMyanmar(text);
  }

  void _handleControllerChanged() {
    final text = _effectiveController.text;
    final nextHasText = text.isNotEmpty;
    final nextHasMyanmar = VelaConstants.containsMyanmar(text);
    if (nextHasText != _hasText || nextHasMyanmar != _hasMyanmarValue) {
      setState(() {
        _hasText = nextHasText;
        _hasMyanmarValue = nextHasMyanmar;
      });
    }
  }

  void _handleFocusChanged() {
    final nextFocused = _effectiveFocusNode.hasFocus && widget.enabled;
    if (nextFocused != _isFocused) {
      setState(() => _isFocused = nextFocused);
    }
  }

  void _handleClear() {
    _effectiveController.clear();
    widget.onChanged?.call('');
    widget.onClear?.call();
  }

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final responsive = context.velaResponsive;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final highContrast = context.isHighContrast;
    final myLocale = widget.isMyanmar || context.isMyanmarLocale;
    final focused = _isFocused && widget.enabled;

    final effectiveHint = widget.hintText ?? (myLocale ? 'ရှာဖွေရန်...' : 'Search...');
    final hintMyanmar = myLocale || VelaConstants.containsMyanmar(effectiveHint);
    final valueMyanmar = myLocale || _hasMyanmarValue;
    final clearSemanticLabel = myLocale ? 'ရှာဖွေမှု ဖျက်မည်' : 'Clear search';

    final Duration focusDuration = AppMotion.duration(context, AppMotion.fast);
    final Duration microDuration = AppMotion.duration(context, AppMotion.micro);
    final Curve standardCurve = AppMotion.curve(context, AppMotion.curveStandard);

    final Color restFill = highContrast
        ? colors.surface
        : (isDark ? _darkRestFill : _lightRestFill);
    final Color focusedFill = isDark ? _darkFocusedFill : colors.surface;
    final Color fillColor = !widget.enabled
        ? colors.surfaceSubtle
        : (focused ? focusedFill : restFill);

    final Color borderColor = focused
        ? colors.accent
        : (highContrast ? colors.controlBorder : colors.border);
    final double borderWidth = focused
        ? VelaConstants.borderWidthFocus
        : (highContrast
              ? VelaConstants.borderWidthHighContrast
              : VelaConstants.borderWidthHairline);

    final List<BoxShadow> focusHalo = focused
        ? <BoxShadow>[
            BoxShadow(
              color: colors.accent.withValues(alpha: isDark ? 0.22 : 0.16),
              spreadRadius: 3,
              blurRadius: 0,
            ),
          ]
        : const <BoxShadow>[];

    final Color iconTargetColor = focused ? colors.accent : colors.textMuted;
    final double searchIconSize = responsive.iconSize(17.5, min: 16, max: 20);
    final bool hasScanButton = widget.onScanPressed != null;

    Widget pill = GestureDetector(
      behavior: HitTestBehavior.translucent,
      excludeFromSemantics: true,
      onTap: widget.enabled ? () => _effectiveFocusNode.requestFocus() : null,
      child: ConstrainedBox(
        constraints: const BoxConstraints(minHeight: VelaConstants.minTouchTarget),
        child: Stack(
          alignment: Alignment.center,
          children: <Widget>[
            Positioned.fill(
              child: Center(
                child: AnimatedContainer(
                  duration: focusDuration,
                  curve: standardCurve,
                  height: 40,
                  width: double.infinity,
                  decoration: BoxDecoration(
                    color: fillColor,
                    borderRadius: BorderRadius.circular(AppRadius.pill),
                    border: Border.all(color: borderColor, width: borderWidth),
                    boxShadow: focusHalo,
                  ),
                ),
              ),
            ),
            Row(
              crossAxisAlignment: CrossAxisAlignment.center,
              children: <Widget>[
                Padding(
                  padding: const EdgeInsets.only(left: 12, right: 6),
                  child: TweenAnimationBuilder<Color?>(
                    duration: focusDuration,
                    curve: standardCurve,
                    tween: ColorTween(end: iconTargetColor),
                    builder: (BuildContext context, Color? animatedColor, Widget? _) {
                      return Icon(
                        Icons.search_rounded,
                        size: searchIconSize,
                        color: animatedColor ?? iconTargetColor,
                      );
                    },
                  ),
                ),
                Expanded(
                  child: TextField(
                    key: widget.fieldKey,
                    controller: _effectiveController,
                    focusNode: _effectiveFocusNode,
                    autofocus: widget.autofocus,
                    enabled: widget.enabled,
                    textInputAction: widget.textInputAction,
                    maxLines: 1,
                    onChanged: widget.onChanged,
                    onSubmitted: widget.onSubmitted,
                    style: AppTypography.withMyanmarSafety(
                      AppTypography.body(
                        widget.enabled ? colors.textPrimary : colors.textMuted,
                        myanmar: valueMyanmar,
                      ).copyWith(fontSize: responsive.fontSize(13.5, min: 12.5, max: 15.5)),
                      forceLineHeight: valueMyanmar,
                    ),
                    decoration: InputDecoration(
                      hintText: effectiveHint,
                      hintStyle: AppTypography.withMyanmarSafety(
                        AppTypography.body(
                          colors.textMuted,
                          myanmar: hintMyanmar,
                        ).copyWith(fontSize: responsive.fontSize(13.5, min: 12.5, max: 15.5)),
                        forceLineHeight: hintMyanmar,
                      ),
                      filled: false,
                      fillColor: Colors.transparent,
                      isDense: true,
                      constraints: const BoxConstraints(minHeight: VelaConstants.minTouchTarget),
                      contentPadding: EdgeInsets.only(
                        top: 13,
                        bottom: 13,
                        right: (_hasText || hasScanButton) ? 4 : 12,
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
                AnimatedSwitcher(
                  duration: microDuration,
                  switchInCurve: AppMotion.curve(context, AppMotion.curveEnter),
                  switchOutCurve: AppMotion.curve(context, AppMotion.curveExit),
                  child: _hasText && widget.enabled
                      ? IconButton(
                          key: const ValueKey<String>('vela_search_clear_button'),
                          tooltip: clearSemanticLabel,
                          onPressed: _handleClear,
                          padding: EdgeInsets.zero,
                          constraints: const BoxConstraints(
                            minWidth: VelaConstants.minTouchTarget,
                            minHeight: VelaConstants.minTouchTarget,
                          ),
                          icon: Container(
                            width: 22,
                            height: 22,
                            decoration: BoxDecoration(
                              color: isDark ? colors.surfaceElevated : colors.border,
                              shape: BoxShape.circle,
                            ),
                            alignment: Alignment.center,
                            child: Icon(Icons.close_rounded, size: 14, color: colors.textSecondary),
                          ),
                        )
                      : const SizedBox.shrink(key: ValueKey<String>('vela_search_clear_empty')),
                ),
                if (hasScanButton)
                  _VelaSearchScanPill(
                    onPressed: widget.enabled ? widget.onScanPressed : null,
                    label: widget.scanLabel,
                    icon: widget.scanIcon,
                    isMyanmar: myLocale,
                  ),
              ],
            ),
          ],
        ),
      ),
    );

    if (widget.semanticLabel != null) {
      pill = Semantics(label: widget.semanticLabel, child: pill);
    }

    return pill;
  }
}

class _VelaSearchScanPill extends StatelessWidget {
  const _VelaSearchScanPill({
    required this.onPressed,
    required this.label,
    required this.icon,
    required this.isMyanmar,
  });

  final VoidCallback? onPressed;
  final String? label;
  final IconData icon;
  final bool isMyanmar;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final responsive = context.velaResponsive;
    final highContrast = context.isHighContrast;
    final enabled = onPressed != null;

    final String? trimmedLabel = label?.trim();
    final bool hasVisibleLabel = trimmedLabel != null && trimmedLabel.isNotEmpty;
    final String semanticLabel = hasVisibleLabel
        ? trimmedLabel
        : (isMyanmar ? 'စကန်ဖတ်မည်' : 'Scan');
    final bool labelMyanmar =
        isMyanmar || (hasVisibleLabel && VelaConstants.containsMyanmar(trimmedLabel));

    return MergeSemantics(
      child: Semantics(
        button: true,
        enabled: enabled,
        label: hasVisibleLabel ? null : semanticLabel,
        child: Material(
          color: Colors.transparent,
          child: InkWell(
            key: const ValueKey<String>('vela_search_scan_button'),
            onTap: onPressed,
            borderRadius: BorderRadius.circular(AppRadius.pill),
            child: ConstrainedBox(
              constraints: const BoxConstraints(
                minWidth: VelaConstants.minTouchTarget,
                minHeight: VelaConstants.minTouchTarget,
              ),
              child: Padding(
                padding: const EdgeInsets.fromLTRB(4, 6, 6, 6),
                child: Opacity(
                  opacity: enabled ? 1.0 : 0.45,
                  child: DecoratedBox(
                    decoration: BoxDecoration(
                      color: colors.accentSoft,
                      borderRadius: BorderRadius.circular(AppRadius.pill),
                      border: Border.all(
                        color: highContrast ? colors.accent : colors.accentSoftBorder,
                        width: highContrast
                            ? VelaConstants.borderWidthHighContrast
                            : VelaConstants.borderWidthHairline,
                      ),
                    ),
                    child: Padding(
                      padding: EdgeInsets.symmetric(
                        horizontal: hasVisibleLabel ? 9 : 8,
                        vertical: 4,
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: <Widget>[
                          Icon(
                            icon,
                            size: responsive.iconSize(15, min: 14, max: 18),
                            color: colors.accent,
                          ),
                          if (hasVisibleLabel) ...<Widget>[
                            const SizedBox(width: 4),
                            Text(
                              trimmedLabel,
                              style: AppTypography.withMyanmarSafety(
                                AppTypography.label(
                                  colors.accent,
                                  myanmar: labelMyanmar,
                                ).copyWith(fontSize: responsive.fontSize(11.5, min: 11, max: 14)),
                                forceLineHeight: labelMyanmar,
                              ),
                            ),
                          ],
                        ],
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
