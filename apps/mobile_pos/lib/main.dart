import 'dart:ui';

import 'package:flutter/foundation.dart' show kReleaseMode;
import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart';

import 'app.dart';
import 'core/config/pos_server_url_controller.dart';
import 'core/preferences/pos_preferences_controller.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  final logger = AppLogger();

  final previousOnError = FlutterError.onError;
  FlutterError.onError = (FlutterErrorDetails details) {
    logger.recordCrash(details.exception, details.stack ?? StackTrace.current, source: 'FLUTTER');
    if (!kReleaseMode) {
      if (previousOnError != null) {
        previousOnError(details);
      } else {
        FlutterError.presentError(details);
      }
    }
  };

  PlatformDispatcher.instance.onError = (Object error, StackTrace stack) {
    logger.recordCrash(error, stack, source: 'PLATFORM');
    return kReleaseMode;
  };

  String? preloadedServerUrl;
  PosPreferencesState? preloadedPreferences;
  try {
    final prefs = await SharedPreferences.getInstance();
    if (!kReleaseMode) {
      preloadedServerUrl = prefs.getString(posDevServerUrlPrefsKey);
    }
    preloadedPreferences = PosPreferencesController.readFromSharedPreferences(prefs);
  } catch (err) {
    logger.warn(
      tag: 'CONFIG',
      message: 'Unable to preload local POS configuration on startup',
      errorType: err.runtimeType.toString(),
      errorDetail: err.toString(),
    );
  }

  runApp(
    ProviderScope(
      overrides: [
        appLoggerProvider.overrideWithValue(logger),
        if (!kReleaseMode) preloadedPosServerUrlProvider.overrideWithValue(preloadedServerUrl),
        if (preloadedPreferences != null)
          preloadedPosPreferencesProvider.overrideWithValue(preloadedPreferences),
      ],
      child: const VelaPosApp(),
    ),
  );
}
