import 'dart:io' show Platform;

import 'package:flutter/foundation.dart' show kIsWeb, kReleaseMode;

/// Runtime configuration sourced from `--dart-define=API_BASE_URL=...` and `--dart-define=TENANT_CODE=...`.
class AppConfig {
  const AppConfig({
    required this.apiBaseUrl,
    this.tenantCode = defaultDevTenantCode,
    this.appVersion = defaultAppVersion,
    this.connectTimeout = const Duration(seconds: 10),
    this.sendTimeout = const Duration(seconds: 15),
    this.receiveTimeout = const Duration(seconds: 20),
  });

  static const String defaultDevTenantCode = 'DUWUNSTAR';
  static const String defaultAppVersion = '0.1.0+1';

  final String apiBaseUrl;
  final String tenantCode;
  final String appVersion;
  final Duration connectTimeout;
  final Duration sendTimeout;
  final Duration receiveTimeout;

  AppConfig copyWith({
    String? apiBaseUrl,
    String? tenantCode,
    String? appVersion,
    Duration? connectTimeout,
    Duration? sendTimeout,
    Duration? receiveTimeout,
  }) {
    return AppConfig(
      apiBaseUrl: apiBaseUrl ?? this.apiBaseUrl,
      tenantCode: tenantCode ?? this.tenantCode,
      appVersion: appVersion ?? this.appVersion,
      connectTimeout: connectTimeout ?? this.connectTimeout,
      sendTimeout: sendTimeout ?? this.sendTimeout,
      receiveTimeout: receiveTimeout ?? this.receiveTimeout,
    );
  }

  factory AppConfig.fromEnvironment() {
    const definedBaseUrl = String.fromEnvironment('API_BASE_URL');
    const definedTenantCode = String.fromEnvironment('TENANT_CODE');
    const definedAppVersion = String.fromEnvironment(
      'APP_VERSION',
      defaultValue: defaultAppVersion,
    );
    final normalizedTenantCode = definedTenantCode.trim().toUpperCase();
    final appVersion = definedAppVersion.trim().isNotEmpty
        ? definedAppVersion.trim()
        : defaultAppVersion;

    if (kReleaseMode && normalizedTenantCode.isEmpty) {
      throw StateError('TENANT_CODE (--dart-define) is required in release builds.');
    }
    final tenantCode = normalizedTenantCode.isNotEmpty
        ? normalizedTenantCode
        : defaultDevTenantCode;

    if (definedBaseUrl.trim().isNotEmpty) {
      final cleaned = definedBaseUrl.trim().replaceAll(RegExp(r'/+$'), '');
      if (kReleaseMode && !cleaned.startsWith('https://')) {
        throw StateError('API_BASE_URL must use https:// in release builds.');
      }
      return AppConfig(apiBaseUrl: cleaned, tenantCode: tenantCode, appVersion: appVersion);
    }

    if (kReleaseMode) {
      throw StateError('API_BASE_URL (--dart-define) with https:// is required in release builds.');
    }

    if (!kIsWeb && Platform.isAndroid) {
      return AppConfig(
        apiBaseUrl: 'http://10.0.2.2:4000',
        tenantCode: tenantCode,
        appVersion: appVersion,
      );
    }
    return AppConfig(
      apiBaseUrl: 'http://localhost:4000',
      tenantCode: tenantCode,
      appVersion: appVersion,
    );
  }
}
