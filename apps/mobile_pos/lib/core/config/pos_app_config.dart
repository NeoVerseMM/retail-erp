import 'dart:io' show Platform;

import 'package:flutter/foundation.dart' show kIsWeb, kReleaseMode;

class PosAppConfig {
  const PosAppConfig({
    required this.apiBaseUrl,
    this.defaultDomainCode = defaultDevDomainCode,
    this.appVersion = defaultAppVersion,
    this.connectTimeout = const Duration(seconds: 10),
    this.sendTimeout = const Duration(seconds: 15),
    this.receiveTimeout = const Duration(seconds: 20),
  });

  static const String defaultDevDomainCode = 'DUWUNSTAR';
  static const String defaultAppVersion = '1.0.0+1';

  final String apiBaseUrl;
  final String defaultDomainCode;
  final String appVersion;
  final Duration connectTimeout;
  final Duration sendTimeout;
  final Duration receiveTimeout;

  factory PosAppConfig.fromEnvironment() {
    const definedBaseUrl = String.fromEnvironment('API_BASE_URL');
    const definedDomainCode = String.fromEnvironment('DEFAULT_DOMAIN_CODE');
    const definedAppVersion = String.fromEnvironment(
      'APP_VERSION',
      defaultValue: defaultAppVersion,
    );

    final domainCode = definedDomainCode.trim().isNotEmpty
        ? definedDomainCode.trim().toUpperCase()
        : (kReleaseMode ? '' : defaultDevDomainCode);
    final version = definedAppVersion.trim().isNotEmpty
        ? definedAppVersion.trim()
        : defaultAppVersion;

    if (definedBaseUrl.trim().isNotEmpty) {
      final cleaned = definedBaseUrl.trim().replaceAll(RegExp(r'/+$'), '');
      if (kReleaseMode && !cleaned.startsWith('https://')) {
        throw StateError('API_BASE_URL must use https:// in release builds.');
      }
      return PosAppConfig(apiBaseUrl: cleaned, defaultDomainCode: domainCode, appVersion: version);
    }

    if (kReleaseMode) {
      throw StateError('API_BASE_URL (--dart-define) with https:// is required in release builds.');
    }

    final fallbackUrl = (!kIsWeb && Platform.isAndroid)
        ? 'http://10.0.2.2:4000'
        : 'http://localhost:4000';
    return PosAppConfig(
      apiBaseUrl: fallbackUrl,
      defaultDomainCode: domainCode,
      appVersion: version,
    );
  }
}
