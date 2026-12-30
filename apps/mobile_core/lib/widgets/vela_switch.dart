import 'dart:async';

import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import '../constants/vela_constants.dart';
import '../theme/app_theme.dart';
import '../theme/app_tokens.dart';

/// Tactile Touch-Lens pill switch built with 100% opaque native Material 3
/// (`ADR-0023` / `ADR-0027`, zero `BackdropFilter`).
///
/// Renders a crisp `50 × 28` visual capsule centered inside a guaranteed
/// `>= 48 × 48 dp` accessible tap target. While pressed, the white pill thumb
/// gently elongates horizontally from `20 × 20` to `25 × 20` and glides smoothly
/// across over `180 ms` (`Duration.zero` under Reduce Motion).
class VelaSwitch extends StatefulWidget {
  const VelaSwitch({
    super.key,
    required this.value,
    required this.onChanged,
    this.semanticLabel,
    this.enableHaptics = true,
    this.autofocus = false,
    this.focusNode,
  });

  final bool value;
  final ValueChanged<bool>? onChanged;
  final String? semanticLabel;
  final bool enableHaptics;
  final bool autofocus;
  final FocusNode? focusNode;

  @override
  State<VelaSwitch> createState() => _VelaSwitchState();
}

class _VelaSwitchState extends State<VelaSwitch> {
  static const double _trackWidth = 50;
  static const double _trackHeight = 28;
  static const double _thumbHeight = 20;
  static const double _thumbRestWidth = 20;
  static const double _thumbPressedWidth = 25;

  static const Color _lightOffTrack = Color(0xFFDCE2EE);
  static const Color _darkOffTrack = Color(0xFF2A3042);

  static const LinearGradient _thumbGradient = LinearGradient(
    begin: Alignment.topCenter,
    end: Alignment.bottomCenter,
    colors: <Color>[Color(0xFFFFFFFF), Color(0xFFF4F6FB)],
  );

  FocusNode? _internalFocusNode;
  bool _pressed = false;
  bool _focused = false;

  FocusNode get _effectiveFocusNode => widget.focusNode ?? _internalFocusNode!;

  @override
  void initState() {
    super.initState();
    if (widget.focusNode == null) {
      _internalFocusNode = FocusNode();
    }
  }

  @override
  void didUpdateWidget(covariant VelaSwitch oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.focusNode != widget.focusNode) {
      if (oldWidget.focusNode == null && widget.focusNode != null) {
        _internalFocusNode?.dispose();
        _internalFocusNode = null;
      } else if (oldWidget.focusNode != null && widget.focusNode == null) {
        _internalFocusNode = FocusNode();
      }
    }
    if (widget.onChanged == null && _pressed) {
      _pressed = false;
    }
  }

  @override
  void dispose() {
    _internalFocusNode?.dispose();
    super.dispose();
  }

  void _setPressed(bool next) {
    if (_pressed != next && mounted) {
      setState(() => _pressed = next);
    }
  }

  void _toggle() {
    final handler = widget.onChanged;
    if (handler == null) {
      return;
    }
    if (widget.enableHaptics) {
      unawaited(HapticFeedback.selectionClick());
    }
    handler(!widget.value);
  }

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final highContrast = context.isHighContrast;
    final reduceMotion = AppMotion.shouldReduceMotion(context);
    final enabled = widget.onChanged != null;

    final Duration glideDuration = AppMotion.duration(context, AppMotion.feedback);
    final Duration pressDuration = AppMotion.duration(context, AppMotion.micro);
    final Curve standardCurve = AppMotion.curve(context, AppMotion.curveStandard);

    final Color trackColor = widget.value
        ? colors.primary
        : (isDark ? _darkOffTrack : _lightOffTrack);

    final double borderWidth = highContrast ? 2 : 1;
    final double innerPadding = highContrast ? 2 : 3;
    final Color borderColor = highContrast
        ? (widget.value ? colors.primaryDeep : colors.controlBorder)
        : (widget.value ? colors.primary : (isDark ? colors.neutralBorder : colors.border));

    final bool elongate = _pressed && enabled && !reduceMotion;
    final double thumbWidth = elongate ? _thumbPressedWidth : _thumbRestWidth;

    final List<BoxShadow> focusHalo = _focused && enabled
        ? <BoxShadow>[
            BoxShadow(
              color: colors.accent.withValues(alpha: isDark ? 0.24 : 0.18),
              spreadRadius: 3,
              blurRadius: 0,
            ),
          ]
        : const <BoxShadow>[];

    return Semantics(
      toggled: widget.value,
      enabled: enabled,
      label: widget.semanticLabel,
      onTap: enabled ? _toggle : null,
      child: FocusableActionDetector(
        enabled: enabled,
        focusNode: _effectiveFocusNode,
        autofocus: widget.autofocus,
        onShowFocusHighlight: (bool show) {
          if (_focused != show && mounted) {
            setState(() => _focused = show);
          }
        },
        actions: <Type, Action<Intent>>{
          ActivateIntent: CallbackAction<ActivateIntent>(onInvoke: (_) => _toggle()),
        },
        child: MouseRegion(
          cursor: enabled ? SystemMouseCursors.click : SystemMouseCursors.basic,
          child: GestureDetector(
            behavior: HitTestBehavior.opaque,
            excludeFromSemantics: true,
            onTapDown: enabled ? (_) => _setPressed(true) : null,
            onTapUp: enabled ? (_) => _setPressed(false) : null,
            onTapCancel: enabled ? () => _setPressed(false) : null,
            onTap: enabled ? _toggle : null,
            child: ConstrainedBox(
              constraints: const BoxConstraints(
                minWidth: _trackWidth,
                minHeight: VelaConstants.minTouchTarget,
              ),
              child: Center(
                child: Opacity(
                  opacity: enabled ? 1.0 : 0.45,
                  child: AnimatedContainer(
                    key: const ValueKey<String>('vela_switch_track'),
                    duration: glideDuration,
                    curve: standardCurve,
                    width: _trackWidth,
                    height: _trackHeight,
                    padding: EdgeInsets.all(innerPadding),
                    decoration: BoxDecoration(
                      color: trackColor,
                      borderRadius: BorderRadius.circular(AppRadius.pill),
                      border: Border.all(color: borderColor, width: borderWidth),
                      boxShadow: focusHalo,
                    ),
                    child: AnimatedAlign(
                      duration: glideDuration,
                      curve: standardCurve,
                      alignment: widget.value
                          ? AlignmentDirectional.centerEnd
                          : AlignmentDirectional.centerStart,
                      child: AnimatedContainer(
                        key: const ValueKey<String>('vela_switch_thumb'),
                        duration: pressDuration,
                        curve: standardCurve,
                        width: thumbWidth,
                        height: _thumbHeight,
                        decoration: BoxDecoration(
                          gradient: _thumbGradient,
                          borderRadius: BorderRadius.circular(AppRadius.pill),
                          boxShadow: const <BoxShadow>[
                            BoxShadow(
                              color: Color(0x2E111625),
                              blurRadius: 4,
                              offset: Offset(0, 1.5),
                            ),
                            BoxShadow(
                              color: Color(0x14111625),
                              blurRadius: 1,
                              offset: Offset(0, 0.5),
                            ),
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
      ),
    );
  }
}
