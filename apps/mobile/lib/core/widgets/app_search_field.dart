import 'package:material_ui/material_ui.dart';

import '../l10n/app_l10n.dart';
import '../theme/app_theme.dart';
import '../theme/app_tokens.dart';

/// Shared Indigo Ledger pill-shaped search field (`DESIGN.md`) using a calm
/// borderless `surfaceSubtle` fill (upgrading automatically to `controlBorder`
/// under High Contrast), aligned search glyph, circular clear button, runtime
/// `EN <-> MY` script detection, and explicit screen-reader semantics.
class AppSearchField extends StatefulWidget {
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
  });

  static final RegExp _myanmarScriptPattern = RegExp(r'[\u1000-\u109F\uAA60-\uAA7F\uA9E0-\uA9FF]');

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

  @override
  State<AppSearchField> createState() => _AppSearchFieldState();
}

class _AppSearchFieldState extends State<AppSearchField> {
  String _uncontrolledText = '';
  bool _hasMyanmarValue = false;

  @override
  void initState() {
    super.initState();
    _attachController(widget.controller);
    _syncMyanmarValue();
  }

  @override
  void didUpdateWidget(covariant AppSearchField oldWidget) {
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
    final nextMyanmar = AppSearchField._myanmarScriptPattern.hasMatch(
      widget.controller?.text ?? '',
    );
    if (nextMyanmar != _hasMyanmarValue) {
      setState(() {
        _hasMyanmarValue = nextMyanmar;
      });
    }
  }

  void _syncMyanmarValue() {
    final currentText = widget.controller?.text ?? _uncontrolledText;
    _hasMyanmarValue = AppSearchField._myanmarScriptPattern.hasMatch(currentText);
  }

  void _handleChanged(String value) {
    if (widget.controller == null) {
      _uncontrolledText = value;
      final nextMyanmar = AppSearchField._myanmarScriptPattern.hasMatch(value);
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
    final highContrast = context.isHighContrast;
    final isMyanmar = context.isMyanmarLocale;
    final textMyanmar = isMyanmar || _hasMyanmarValue;
    final effectiveHintText = widget.hintText ?? widget.label;
    final hintMyanmar =
        isMyanmar || AppSearchField._myanmarScriptPattern.hasMatch(effectiveHintText);
    final effectiveClearTooltip = widget.clearTooltip ?? context.l10n.clearSearchTooltip;
    final pillRadius = BorderRadius.circular(AppRadius.search);
    final BorderSide restingSide = highContrast
        ? BorderSide(color: colors.controlBorder, width: 1)
        : BorderSide.none;
    final outline = OutlineInputBorder(borderRadius: pillRadius, borderSide: restingSide);

    return TextFormField(
      controller: widget.controller,
      focusNode: widget.focusNode,
      enabled: widget.enabled,
      onChanged: _handleChanged,
      onFieldSubmitted: widget.onSubmitted,
      textInputAction: TextInputAction.search,
      style: AppTypography.body(colors.textPrimary, myanmar: textMyanmar),
      decoration: InputDecoration(
        hintText: effectiveHintText,
        hintStyle: AppTypography.body(colors.textMuted, myanmar: hintMyanmar),
        filled: true,
        fillColor: colors.surfaceSubtle,
        constraints: const BoxConstraints(minHeight: AppTouchTarget.minSize),
        contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
        prefixIcon: Icon(Icons.search_rounded, size: 20, color: colors.textMuted),
        prefixIconConstraints: const BoxConstraints(
          minWidth: AppTouchTarget.minSize,
          minHeight: AppTouchTarget.minSize,
        ),
        suffixIcon: widget.onClear != null
            ? AnimatedSwitcher(
                duration: AppMotion.duration(context, AppMotion.micro),
                switchInCurve: AppMotion.curve(context, AppMotion.curveEnter),
                switchOutCurve: AppMotion.curve(context, AppMotion.curveExit),
                child: widget.showClearButton
                    ? IconButton(
                        key: const ValueKey<String>('clear-button'),
                        tooltip: effectiveClearTooltip,
                        onPressed: widget.onClear,
                        constraints: const BoxConstraints(
                          minWidth: AppTouchTarget.minSize,
                          minHeight: AppTouchTarget.minSize,
                        ),
                        icon: Icon(Icons.clear, size: 18, color: colors.textMuted),
                      )
                    : const SizedBox.shrink(key: ValueKey<String>('clear-empty')),
              )
            : null,
        border: outline,
        enabledBorder: outline,
        disabledBorder: OutlineInputBorder(
          borderRadius: pillRadius,
          borderSide: highContrast
              ? BorderSide(color: colors.controlBorder.withValues(alpha: 0.5))
              : BorderSide.none,
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: pillRadius,
          borderSide: BorderSide(color: colors.accent, width: 1.5),
        ),
      ),
    );
  }
}
