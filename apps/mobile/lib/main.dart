import 'dart:ui';

import 'package:flutter/foundation.dart' show kReleaseMode;
import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'app.dart';
import 'core/config/server_url_controller.dart';
import 'core/logging/app_logger.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  final logger = AppLogger();

  final previousOnError = FlutterError.onError;
  FlutterError.onError = (FlutterErrorDetails details) {
    logger.error(
      tag: 'FLUTTER',
      message: details.exceptionAsString(),
      errorType: details.exception.runtimeType.toString(),
      errorDetail: details.stack?.toString() ?? details.summary.toString(),
    );
    if (previousOnError != null) {
      previousOnError(details);
    } else {
      FlutterError.presentError(details);
    }
  };

  PlatformDispatcher.instance.onError = (Object error, StackTrace stack) {
    logger.error(
      tag: 'PLATFORM',
      message: error.toString(),
      errorType: error.runtimeType.toString(),
      errorDetail: stack.toString(),
    );
    return false;
  };

  String? preloadedServerUrl;
  if (!kReleaseMode) {
    try {
      final prefs = await SharedPreferences.getInstance();
      preloadedServerUrl = prefs.getString(devApiBaseUrlPrefsKey);
    } catch (err) {
      logger.warn(
        tag: 'CONFIG',
        message: 'Unable to preload dev API base URL on startup',
        errorType: err.runtimeType.toString(),
        errorDetail: err.toString(),
      );
    }
  }

  runApp(
    ProviderScope(
      overrides: [
        appLoggerProvider.overrideWithValue(logger),
        if (!kReleaseMode) preloadedServerUrlProvider.overrideWithValue(preloadedServerUrl),
      ],
      child: const RetailErpApp(),
    ),
  );
}
