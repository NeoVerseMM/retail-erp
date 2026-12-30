import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart';

import 'core/preferences/pos_preferences_controller.dart';
import 'core/router/pos_router.dart';

class VelaPosApp extends ConsumerWidget {
  const VelaPosApp({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final prefs = ref.watch(posPreferencesProvider);
    final router = ref.watch(posRouterProvider);

    return MaterialApp.router(
      title: 'Vela POS',
      debugShowCheckedModeBanner: false,
      routerConfig: router,
      theme: AppTheme.light(locale: prefs.locale),
      darkTheme: AppTheme.dark(locale: prefs.locale),
      highContrastTheme: AppTheme.highContrastLight(locale: prefs.locale),
      highContrastDarkTheme: AppTheme.highContrastDark(locale: prefs.locale),
      themeMode: prefs.themeMode.toThemeMode(),
      themeAnimationDuration: AppMotion.normal,
      themeAnimationCurve: AppMotion.curveStandard,
      locale: prefs.locale.toLocale(),
      supportedLocales: const <Locale>[Locale('en'), Locale('my')],
      localizationsDelegates: GlobalMaterialLocalizations.delegates,
      builder: (context, child) => PosLifecyclePrivacyVeil(child: child ?? const SizedBox.shrink()),
    );
  }
}

class PosLifecyclePrivacyVeil extends StatefulWidget {
  const PosLifecyclePrivacyVeil({super.key, required this.child});

  final Widget child;

  @override
  State<PosLifecyclePrivacyVeil> createState() => _PosLifecyclePrivacyVeilState();
}

class _PosLifecyclePrivacyVeilState extends State<PosLifecyclePrivacyVeil>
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
      setState(() => _obscure = shouldObscure);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (!_obscure) return widget.child;
    final colors = context.appColors;
    return Stack(
      fit: StackFit.expand,
      children: <Widget>[
        ExcludeSemantics(child: widget.child),
        Positioned.fill(
          child: BlockSemantics(
            child: ExcludeSemantics(
              child: ColoredBox(
                color: colors.canvas,
                child: Center(
                  child: Icon(Icons.lock_outline_rounded, size: 36, color: colors.textMuted),
                ),
              ),
            ),
          ),
        ),
      ],
    );
  }
}
