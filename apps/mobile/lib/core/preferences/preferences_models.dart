import 'package:material_ui/material_ui.dart';
import 'package:vela_mobile_core/preferences/preferences_models.dart'
    show AppLocaleCode, AppThemePreference;

export 'package:vela_mobile_core/preferences/preferences_models.dart'
    show AppLocaleCode, AppThemePreference, PortalPreferences;

/// Combined server-synced (`themeMode`, `locale`) and per-device
/// (`hideBalances`, `hapticsEnabled`) preference state for Vela Customer App.
@immutable
class AppPreferencesState {
  const AppPreferencesState({
    this.themeMode = AppThemePreference.system,
    this.locale = AppLocaleCode.en,
    this.hideBalances = false,
    this.hapticsEnabled = true,
    this.isUpdating = false,
    this.errorMessage,
    this.errorRequestId,
  });

  final AppThemePreference themeMode;
  final AppLocaleCode locale;
  final bool hideBalances;
  final bool hapticsEnabled;
  final bool isUpdating;
  final String? errorMessage;
  final String? errorRequestId;

  AppPreferencesState copyWith({
    AppThemePreference? themeMode,
    AppLocaleCode? locale,
    bool? hideBalances,
    bool? hapticsEnabled,
    bool? isUpdating,
    String? errorMessage,
    String? errorRequestId,
    bool clearError = false,
  }) => AppPreferencesState(
    themeMode: themeMode ?? this.themeMode,
    locale: locale ?? this.locale,
    hideBalances: hideBalances ?? this.hideBalances,
    hapticsEnabled: hapticsEnabled ?? this.hapticsEnabled,
    isUpdating: isUpdating ?? this.isUpdating,
    errorMessage: clearError ? null : (errorMessage ?? this.errorMessage),
    errorRequestId: clearError ? null : (errorRequestId ?? this.errorRequestId),
  );

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is AppPreferencesState &&
          runtimeType == other.runtimeType &&
          themeMode == other.themeMode &&
          locale == other.locale &&
          hideBalances == other.hideBalances &&
          hapticsEnabled == other.hapticsEnabled &&
          isUpdating == other.isUpdating &&
          errorMessage == other.errorMessage &&
          errorRequestId == other.errorRequestId;

  @override
  int get hashCode => Object.hash(
    themeMode,
    locale,
    hideBalances,
    hapticsEnabled,
    isUpdating,
    errorMessage,
    errorRequestId,
  );
}
