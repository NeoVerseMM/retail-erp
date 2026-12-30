import 'dart:io' show Platform;

import 'package:flutter/foundation.dart' show kIsWeb, kReleaseMode;

/// Runtime configuration sourced from `--dart-define`:
/// - `API_BASE_URL` (required with `https://` in release builds)
/// - `LOCKED_TENANT_CODE` (optional; when set, locks Vela to a single Enterprise white-label shop)
/// - `TENANT_CODE` (optional default dev/prefill shop code; omitted in standard multi-shop release builds)
/// - `PRIVACY_POLICY_URL`, `SUPPORT_URL`, `ACCOUNT_DELETION_URL` (optional store compliance links)
/// - `APP_VERSION` (optional override; defaults to `1.0.0+1`)
class AppConfig {
  const AppConfig({
    required this.apiBaseUrl,
    this.tenantCode = defaultDevTenantCode,
    this.lockedTenantCode = '',
    this.appVersion = defaultAppVersion,
    this.privacyPolicyUrl = '',
    this.supportUrl = '',
    this.accountDeletionUrl = '',
    this.connectTimeout = const Duration(seconds: 10),
    this.sendTimeout = const Duration(seconds: 15),
    this.receiveTimeout = const Duration(seconds: 20),
  });

  static const String defaultDevTenantCode = 'DUWUNSTAR';
  static const String defaultAppVersion = '1.0.0+1';

  final String apiBaseUrl;
  final String tenantCode;
  final String lockedTenantCode;
  final String appVersion;
  final String privacyPolicyUrl;
  final String supportUrl;
  final String accountDeletionUrl;
  final Duration connectTimeout;
  final Duration sendTimeout;
  final Duration receiveTimeout;

  /// True only when built as a single-shop Enterprise white-label binary.
  bool get isWhiteLabelLocked => lockedTenantCode.trim().isNotEmpty;

  /// Normalized shop code locked by white-label build, or empty in multi-shop SaaS mode.
  String get effectiveLockedTenantCode => lockedTenantCode.trim().toUpperCase();

  AppConfig copyWith({
    String? apiBaseUrl,
    String? tenantCode,
    String? lockedTenantCode,
    String? appVersion,
    String? privacyPolicyUrl,
    String? supportUrl,
    String? accountDeletionUrl,
    Duration? connectTimeout,
    Duration? sendTimeout,
    Duration? receiveTimeout,
  }) {
    return AppConfig(
      apiBaseUrl: apiBaseUrl ?? this.apiBaseUrl,
      tenantCode: tenantCode ?? this.tenantCode,
      lockedTenantCode: lockedTenantCode ?? this.lockedTenantCode,
      appVersion: appVersion ?? this.appVersion,
      privacyPolicyUrl: privacyPolicyUrl ?? this.privacyPolicyUrl,
      supportUrl: supportUrl ?? this.supportUrl,
      accountDeletionUrl: accountDeletionUrl ?? this.accountDeletionUrl,
      connectTimeout: connectTimeout ?? this.connectTimeout,
      sendTimeout: sendTimeout ?? this.sendTimeout,
      receiveTimeout: receiveTimeout ?? this.receiveTimeout,
    );
  }

  factory AppConfig.fromEnvironment() {
    const definedBaseUrl = String.fromEnvironment('API_BASE_URL');
    const definedTenantCode = String.fromEnvironment('TENANT_CODE');
    const definedLockedTenantCode = String.fromEnvironment('LOCKED_TENANT_CODE');
    const definedPrivacyUrl = String.fromEnvironment('PRIVACY_POLICY_URL');
    const definedSupportUrl = String.fromEnvironment('SUPPORT_URL');
    const definedAccountDeletionUrl = String.fromEnvironment('ACCOUNT_DELETION_URL');
    const definedAppVersion = String.fromEnvironment(
      'APP_VERSION',
      defaultValue: defaultAppVersion,
    );

    final normalizedLockedCode = definedLockedTenantCode.trim().toUpperCase();
    final normalizedTenantCode = definedTenantCode.trim().toUpperCase();
    final appVersion = definedAppVersion.trim().isNotEmpty
        ? definedAppVersion.trim()
        : defaultAppVersion;

    final effectiveTenantCode = normalizedLockedCode.isNotEmpty
        ? normalizedLockedCode
        : (normalizedTenantCode.isNotEmpty
              ? normalizedTenantCode
              : (kReleaseMode ? '' : defaultDevTenantCode));

    if (definedBaseUrl.trim().isNotEmpty) {
      final cleaned = definedBaseUrl.trim().replaceAll(RegExp(r'/+$'), '');
      if (kReleaseMode && !cleaned.startsWith('https://')) {
        throw StateError('API_BASE_URL must use https:// in release builds.');
      }
      return AppConfig(
        apiBaseUrl: cleaned,
        tenantCode: effectiveTenantCode,
        lockedTenantCode: normalizedLockedCode,
        appVersion: appVersion,
        privacyPolicyUrl: definedPrivacyUrl.trim(),
        supportUrl: definedSupportUrl.trim(),
        accountDeletionUrl: definedAccountDeletionUrl.trim(),
      );
    }

    if (kReleaseMode) {
      throw StateError('API_BASE_URL (--dart-define) with https:// is required in release builds.');
    }

    final fallbackBaseUrl = (!kIsWeb && Platform.isAndroid)
        ? 'http://10.0.2.2:4000'
        : 'http://localhost:4000';
    return AppConfig(
      apiBaseUrl: fallbackBaseUrl,
      tenantCode: effectiveTenantCode,
      lockedTenantCode: normalizedLockedCode,
      appVersion: appVersion,
      privacyPolicyUrl: definedPrivacyUrl.trim(),
      supportUrl: definedSupportUrl.trim(),
      accountDeletionUrl: definedAccountDeletionUrl.trim(),
    );
  }
}
