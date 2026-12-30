import 'dart:async';

import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../enums/vela_enums.dart';
import '../theme/app_tokens.dart';

/// Builds a `go_router` [Page] with calm, modern Vela transitions that collapse
/// immediately to [Duration.zero] when [AppMotion.shouldReduceMotion] is active.
Page<T> buildVelaTransitionPage<T>({
  required BuildContext context,
  required LocalKey key,
  required Widget child,
  VelaTransitionType type = VelaTransitionType.slideFade,
  String? name,
  Object? arguments,
  String? restorationId,
}) {
  final reduceMotion = AppMotion.shouldReduceMotion(context);
  if (type == VelaTransitionType.platform && !reduceMotion) {
    return MaterialPage<T>(
      key: key,
      name: name,
      arguments: arguments,
      restorationId: restorationId,
      child: child,
    );
  }

  return CustomTransitionPage<T>(
    key: key,
    name: name,
    arguments: arguments,
    restorationId: restorationId,
    child: child,
    transitionDuration: AppMotion.duration(context, AppMotion.page),
    reverseTransitionDuration: AppMotion.duration(context, AppMotion.fast),
    transitionsBuilder:
        (
          BuildContext ctx,
          Animation<double> animation,
          Animation<double> secondaryAnimation,
          Widget pageChild,
        ) {
          if (AppMotion.shouldReduceMotion(ctx)) {
            return pageChild;
          }

          final curved = CurvedAnimation(
            parent: animation,
            curve: AppMotion.curveEnter,
            reverseCurve: AppMotion.curveExit,
          );

          return switch (type) {
            VelaTransitionType.slideFade => FadeTransition(
              opacity: curved,
              child: SlideTransition(
                position: Tween<Offset>(
                  begin: const Offset(0.06, 0),
                  end: Offset.zero,
                ).animate(curved),
                child: pageChild,
              ),
            ),
            VelaTransitionType.fadeScale => FadeTransition(
              opacity: curved,
              child: ScaleTransition(
                scale: Tween<double>(begin: AppMotion.scaleEnter, end: 1.0).animate(curved),
                child: pageChild,
              ),
            ),
            VelaTransitionType.sharedAxisY => FadeTransition(
              opacity: curved,
              child: SlideTransition(
                position: Tween<Offset>(
                  begin: const Offset(0, 0.04),
                  end: Offset.zero,
                ).animate(curved),
                child: pageChild,
              ),
            ),
            VelaTransitionType.platform => pageChild,
          };
        },
  );
}

/// Subtle tactile press-scale micro-interaction (`0.985`) that observes pointer
/// events without fighting inner [InkWell] or button gesture arenas, and turns
/// off cleanly under OS Reduce Motion.
class VelaScaleTap extends StatefulWidget {
  const VelaScaleTap({
    super.key,
    required this.child,
    this.enabled = true,
    this.pressedScale = AppMotion.scalePress,
    this.onTap,
  });

  final Widget child;
  final bool enabled;
  final double pressedScale;
  final VoidCallback? onTap;

  @override
  State<VelaScaleTap> createState() => _VelaScaleTapState();
}

class _VelaScaleTapState extends State<VelaScaleTap> {
  bool _pressed = false;

  void _setPressed(bool next) {
    if (_pressed != next && mounted) {
      setState(() => _pressed = next);
    }
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (AppMotion.shouldReduceMotion(context) && _pressed) {
      _pressed = false;
    }
  }

  @override
  void didUpdateWidget(covariant VelaScaleTap oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (!widget.enabled && _pressed) {
      _pressed = false;
    }
  }

  @override
  Widget build(BuildContext context) {
    final reduceMotion = AppMotion.shouldReduceMotion(context);
    final Widget content = widget.onTap != null && widget.enabled
        ? GestureDetector(
            behavior: HitTestBehavior.opaque,
            onTap: widget.onTap,
            child: widget.child,
          )
        : widget.child;

    if (!widget.enabled || reduceMotion) {
      return content;
    }

    return Listener(
      behavior: HitTestBehavior.translucent,
      onPointerDown: (_) => _setPressed(true),
      onPointerUp: (_) => _setPressed(false),
      onPointerCancel: (_) => _setPressed(false),
      child: AnimatedScale(
        scale: _pressed ? widget.pressedScale : 1.0,
        duration: AppMotion.duration(context, AppMotion.micro),
        curve: AppMotion.curve(context, AppMotion.curveStandard),
        child: content,
      ),
    );
  }
}

/// Smooth cross-fade and size transition between loading, empty, error, and
/// data states while respecting OS Reduce Motion.
class VelaAnimatedSwitch extends StatelessWidget {
  const VelaAnimatedSwitch({
    super.key,
    required this.child,
    this.duration = AppMotion.feedback,
    this.alignment = Alignment.topCenter,
  });

  final Widget child;
  final Duration duration;
  final AlignmentGeometry alignment;

  @override
  Widget build(BuildContext context) {
    final effectiveDuration = AppMotion.duration(context, duration);
    if (effectiveDuration == Duration.zero) {
      return child;
    }
    return AnimatedSize(
      duration: AppMotion.duration(context, AppMotion.normal),
      curve: AppMotion.curve(context, AppMotion.curveStandard),
      alignment: alignment,
      child: AnimatedSwitcher(
        duration: effectiveDuration,
        switchInCurve: AppMotion.curve(context, AppMotion.curveEnter),
        switchOutCurve: AppMotion.curve(context, AppMotion.curveExit),
        child: child,
      ),
    );
  }
}

/// Subtle fade + vertical settle entry animation for cards and sections.
/// Renders [child] directly with zero animation overhead when Reduce Motion is enabled.
class VelaFadeSlideIn extends StatefulWidget {
  const VelaFadeSlideIn({
    super.key,
    required this.child,
    this.delay = Duration.zero,
    this.duration = AppMotion.moderate,
    this.beginOffset = const Offset(0, 0.03),
  });

  final Widget child;
  final Duration delay;
  final Duration duration;
  final Offset beginOffset;

  @override
  State<VelaFadeSlideIn> createState() => _VelaFadeSlideInState();
}

class _VelaFadeSlideInState extends State<VelaFadeSlideIn> with SingleTickerProviderStateMixin {
  AnimationController? _controller;
  Animation<double>? _fade;
  Animation<Offset>? _slide;
  Timer? _delayTimer;
  bool _initialized = false;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final reduceMotion = AppMotion.shouldReduceMotion(context);
    if (reduceMotion) {
      _delayTimer?.cancel();
      _delayTimer = null;
      _controller?.value = 1.0;
      _initialized = true;
      return;
    }

    if (!_initialized) {
      _initialized = true;
      final controller = AnimationController(vsync: this, duration: widget.duration);
      final curved = CurvedAnimation(parent: controller, curve: AppMotion.curveEnter);
      _controller = controller;
      _fade = curved;
      _slide = Tween<Offset>(begin: widget.beginOffset, end: Offset.zero).animate(curved);

      if (widget.delay == Duration.zero) {
        unawaited(controller.forward());
      } else {
        _delayTimer = Timer(widget.delay, () {
          if (mounted) {
            unawaited(controller.forward());
          }
        });
      }
    }
  }

  @override
  void dispose() {
    _delayTimer?.cancel();
    _controller?.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (AppMotion.shouldReduceMotion(context) || _fade == null || _slide == null) {
      return widget.child;
    }
    return FadeTransition(
      opacity: _fade!,
      child: SlideTransition(position: _slide!, child: widget.child),
    );
  }
}
