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

    return MaterialApp.router(
      onGenerateTitle: (ctx) => ctx.l10n.appTitle,
      debugShowCheckedModeBanner: false,
      theme: AppTheme.light(locale: prefs.locale),
      darkTheme: AppTheme.dark(locale: prefs.locale),
      highContrastTheme: AppTheme.highContrastLight(locale: prefs.locale),
      highContrastDarkTheme: AppTheme.highContrastDark(locale: prefs.locale),
      themeMode: prefs.themeMode.toThemeMode(),
      themeAnimationDuration: AppMotion.normal,
      themeAnimationCurve: AppMotion.curveStandard,
      locale: prefs.locale.toLocale(),
      supportedLocales: const <Locale>[Locale('en'), Locale('my')],
      localizationsDelegates: const <LocalizationsDelegate<dynamic>>[
        AppL10n.delegate,
        ...GlobalMaterialLocalizations.delegates,
      ],
      routerConfig: router,
    );
  }
}
