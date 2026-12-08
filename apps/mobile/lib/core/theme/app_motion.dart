import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import 'app_tokens.dart';

/// Calm, performance-first Liquid Mist page transition:
/// - Forward: subtle opacity settle + 4 dp vertical travel over `AppMotion.page` (260 ms)
///   with `AppMotion.curveEnter`.
/// - Reverse: crisp opacity exit over `AppMotion.fast` (160 ms) with `AppMotion.curveExit`.
/// - Interactive iOS swipe-back gestures follow the finger horizontally 1:1.
/// - Collapses immediately to zero transition under platform Reduce Motion
///   (`MediaQuery.disableAnimationsOf(context)`).
class LiquidMistPageTransitionsBuilder extends PageTransitionsBuilder {
  const LiquidMistPageTransitionsBuilder();

  @override
  Widget buildTransitions<T>(
    PageRoute<T> route,
    BuildContext context,
    Animation<double> animation,
    Animation<double> secondaryAnimation,
    Widget child,
  ) {
    if (AppMotion.shouldReduceMotion(context)) {
      return child;
    }
    if (route.popGestureInProgress) {
      final slideAnimation = Tween<Offset>(
        begin: const Offset(1.0, 0.0),
        end: Offset.zero,
      ).animate(animation);
      return SlideTransition(position: slideAnimation, child: child);
    }
    return buildLiquidMistRouteTransition(context: context, animation: animation, child: child);
  }
}

/// Shared compositor-only route transition builder used by both
/// [LiquidMistPageTransitionsBuilder] and `go_router` [CustomTransitionPage] routes.
Widget buildLiquidMistRouteTransition({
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
/// Collapses to a zero-overhead pass-through when disabled or under platform Reduce Motion.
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
        duration: AppMotion.micro,
        curve: AppMotion.curveStandard,
        child: widget.child,
      ),
    );
  }
}

/// Creates a `go_router` [CustomTransitionPage] aligned to Liquid Mist motion
/// durations (`AppMotion.page` enter / `AppMotion.fast` exit) that collapses
/// immediately to `Duration.zero` under platform Reduce Motion.
Page<T> buildLiquidMistPage<T>({
  required BuildContext context,
  required LocalKey key,
  required Widget child,
}) {
  final reduced = AppMotion.shouldReduceMotion(context);
  return CustomTransitionPage<T>(
    key: key,
    child: child,
    transitionDuration: reduced ? AppMotion.instant : AppMotion.page,
    reverseTransitionDuration: reduced ? AppMotion.instant : AppMotion.fast,
    transitionsBuilder:
        (
          BuildContext ctx,
          Animation<double> animation,
          Animation<double> secondaryAnimation,
          Widget pageChild,
        ) {
          return buildLiquidMistRouteTransition(
            context: ctx,
            animation: animation,
            child: pageChild,
          );
        },
  );
}
