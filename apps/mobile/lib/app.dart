import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import 'core/l10n/app_l10n.dart';
import 'core/preferences/preferences_controller.dart';
import 'core/router/app_router.dart';
import 'core/theme/app_theme.dart';
import 'core/theme/app_tokens.dart';

class RetailErpApp extends ConsumerWidget {
  const RetailErpApp({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final router = ref.watch(appRouterProvider);
    final prefs = ref.watch(preferencesControllerProvider);
    final reduceMotion =
        MediaQuery.maybeDisableAnimationsOf(context) ??
        View.maybeOf(context)?.platformDispatcher.accessibilityFeatures.disableAnimations ??
        false;

    return MaterialApp.router(
      onGenerateTitle: (ctx) => ctx.l10n.appTitle,
      debugShowCheckedModeBanner: false,
      theme: AppTheme.light(locale: prefs.locale),
      darkTheme: AppTheme.dark(locale: prefs.locale),
      highContrastTheme: AppTheme.highContrastLight(locale: prefs.locale),
      highContrastDarkTheme: AppTheme.highContrastDark(locale: prefs.locale),
      themeMode: prefs.themeMode.toThemeMode(),
      themeAnimationDuration: reduceMotion ? Duration.zero : AppMotion.normal,
      themeAnimationCurve: AppMotion.curveStandard,
      locale: prefs.locale.toLocale(),
      supportedLocales: const <Locale>[Locale('en'), Locale('my')],
      localizationsDelegates: const <LocalizationsDelegate<dynamic>>[
        AppL10n.delegate,
        ...GlobalMaterialLocalizations.delegates,
      ],
      builder: (context, child) => AppLifecyclePrivacyVeil(child: child ?? const SizedBox.shrink()),
      routerConfig: router,
    );
  }
}

/// Masks sensitive customer balances, invoices, and passcodes whenever the app
/// enters `inactive` / `hidden` / `paused` OS app-switcher states.
class AppLifecyclePrivacyVeil extends StatefulWidget {
  const AppLifecyclePrivacyVeil({super.key, required this.child});

  static const ValueKey<String> veilKey = ValueKey<String>('app-privacy-veil');

  final Widget child;

  @override
  State<AppLifecyclePrivacyVeil> createState() => _AppLifecyclePrivacyVeilState();
}

class _AppLifecyclePrivacyVeilState extends State<AppLifecyclePrivacyVeil>
    with WidgetsBindingObserver {
  bool _obscure = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    final shouldObscure = switch (state) {
      AppLifecycleState.resumed => false,
      AppLifecycleState.inactive ||
      AppLifecycleState.hidden ||
      AppLifecycleState.paused ||
      AppLifecycleState.detached => true,
    };
    if (_obscure != shouldObscure && mounted) {
      setState(() {
        _obscure = shouldObscure;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    if (!_obscure) {
      return widget.child;
    }
    final colors = context.appColors;
    return Stack(
      fit: StackFit.expand,
      children: <Widget>[
        ExcludeSemantics(child: widget.child),
        Positioned.fill(
          child: BlockSemantics(
            child: ExcludeSemantics(
              child: ColoredBox(
                key: AppLifecyclePrivacyVeil.veilKey,
                color: colors.canvas,
                child: Center(child: Icon(Icons.lock_outline, size: 36, color: colors.textMuted)),
              ),
            ),
          ),
        ),
      ],
    );
  }
}
