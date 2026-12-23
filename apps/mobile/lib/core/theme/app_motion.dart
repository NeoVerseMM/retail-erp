import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import 'app_tokens.dart';

/// Calm, performance-first native Material 3 page transition:
/// - Forward: subtle opacity settle + 4 dp vertical travel over `AppMotion.page` (260 ms)
///   with `AppMotion.curveEnter`.
/// - Reverse: crisp opacity exit over `AppMotion.fast` (160 ms) with `AppMotion.curveExit`.
/// - Reduced Motion (`AppMotion.shouldReduceMotion`): skips opacity/translate motion cleanly.
/// - Interactive iOS swipe-back gestures follow the finger horizontally 1:1.
class AppPageTransitionsBuilder extends PageTransitionsBuilder {
  const AppPageTransitionsBuilder();

  @override
  Widget buildTransitions<T>(
    PageRoute<T> route,
    BuildContext context,
    Animation<double> animation,
    Animation<double> secondaryAnimation,
    Widget child,
  ) {
    if (route.popGestureInProgress) {
      final slideAnimation = Tween<Offset>(
        begin: const Offset(1.0, 0.0),
        end: Offset.zero,
      ).animate(animation);
      return SlideTransition(position: slideAnimation, child: child);
    }
    return buildAppRouteTransition(context: context, animation: animation, child: child);
  }
}

/// Shared compositor-only route transition builder used by both
/// [AppPageTransitionsBuilder] and `go_router` [CustomTransitionPage] routes.
Widget buildAppRouteTransition({
  required BuildContext context,
  required Animation<double> animation,
  required Widget child,
}) {
  if (AppMotion.shouldReduceMotion(context) || animation.status == AnimationStatus.completed) {
    return child;
  }

  final curved = CurvedAnimation(
    parent: animation,
    curve: AppMotion.curveEnter,
    reverseCurve: AppMotion.curveExit,
  );

  return AnimatedBuilder(
    animation: curved,
    child: child,
    builder: (BuildContext context, Widget? animatedChild) {
      final t = curved.value;
      final opacity = (0.4 + 0.6 * t).clamp(0.0, 1.0);
      final dy = AppMotion.distanceSm * (1.0 - t);
      return Opacity(
        opacity: opacity,
        child: Transform.translate(offset: Offset(0, dy), child: animatedChild),
      );
    },
  );
}

/// Passive tactile press-scale wrapper (`AppMotion.scalePress` over `AppMotion.micro`)
/// that observes raw pointer events via [Listener] without competing in the gesture arena.
class AppPressScale extends StatefulWidget {
  const AppPressScale({super.key, required this.enabled, required this.child});

  final bool enabled;
  final Widget child;

  @override
  State<AppPressScale> createState() => _AppPressScaleState();
}

class _AppPressScaleState extends State<AppPressScale> {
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
  void didUpdateWidget(covariant AppPressScale oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (!widget.enabled && _pressed) {
      _pressed = false;
    }
  }

  @override
  Widget build(BuildContext context) {
    if (!widget.enabled || AppMotion.shouldReduceMotion(context)) {
      return widget.child;
    }
    return Listener(
      behavior: HitTestBehavior.translucent,
      onPointerDown: (_) => _setPressed(true),
      onPointerUp: (_) => _setPressed(false),
      onPointerCancel: (_) => _setPressed(false),
      child: AnimatedScale(
        scale: _pressed ? AppMotion.scalePress : 1.0,
        duration: AppMotion.duration(context, AppMotion.micro),
        curve: AppMotion.curve(context, AppMotion.curveStandard),
        child: widget.child,
      ),
    );
  }
}

/// Creates a `go_router` [CustomTransitionPage] aligned to mobile motion durations
/// (`AppMotion.page` enter / `AppMotion.fast` exit, collapsing to `Duration.zero`
/// under `AppMotion.shouldReduceMotion`).
Page<T> buildAppPage<T>({
  required BuildContext context,
  required LocalKey key,
  required Widget child,
}) {
  return CustomTransitionPage<T>(
    key: key,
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
          return buildAppRouteTransition(context: ctx, animation: animation, child: pageChild);
        },
  );
}
