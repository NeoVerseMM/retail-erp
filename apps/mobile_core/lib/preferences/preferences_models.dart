import 'package:material_ui/material_ui.dart';

enum AppThemePreference {
  light('LIGHT'),
  dark('DARK'),
  system('SYSTEM');

  const AppThemePreference(this.apiValue);

  final String apiValue;

  ThemeMode toThemeMode() => switch (this) {
    AppThemePreference.light => ThemeMode.light,
    AppThemePreference.dark => ThemeMode.dark,
    AppThemePreference.system => ThemeMode.system,
  };

  static AppThemePreference fromApi(String? raw) => switch (raw?.toUpperCase()) {
    'LIGHT' => AppThemePreference.light,
    'DARK' => AppThemePreference.dark,
    'SYSTEM' => AppThemePreference.system,
    _ => AppThemePreference.system,
  };
}

enum AppLocaleCode {
  en('EN', Locale('en')),
  my('MY', Locale('my'));

  const AppLocaleCode(this.apiValue, this.locale);

  final String apiValue;
  final Locale locale;

  Locale toLocale() => locale;

  static AppLocaleCode fromApi(String? raw) => switch (raw?.toUpperCase()) {
    'MY' => AppLocaleCode.my,
    _ => AppLocaleCode.en,
  };
}

@immutable
class PortalPreferences {
  const PortalPreferences({
    this.themeMode = AppThemePreference.system,
    this.locale = AppLocaleCode.en,
    this.updatedAt,
  });

  final AppThemePreference themeMode;
  final AppLocaleCode locale;
  final String? updatedAt;

  factory PortalPreferences.fromJson(Map<String, dynamic> json) => PortalPreferences(
    themeMode: AppThemePreference.fromApi(json['themeMode'] as String?),
    locale: AppLocaleCode.fromApi(json['locale'] as String?),
    updatedAt: json['updatedAt'] as String?,
  );

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is PortalPreferences &&
          runtimeType == other.runtimeType &&
          themeMode == other.themeMode &&
          locale == other.locale &&
          updatedAt == other.updatedAt;

  @override
  int get hashCode => Object.hash(themeMode, locale, updatedAt);
}

@immutable
class AppPreferencesState {
  const AppPreferencesState({
    this.themeMode = AppThemePreference.system,
    this.locale = AppLocaleCode.en,
    this.isUpdating = false,
    this.errorMessage,
    this.errorRequestId,
  });

  final AppThemePreference themeMode;
  final AppLocaleCode locale;
  final bool isUpdating;
  final String? errorMessage;
  final String? errorRequestId;

  AppPreferencesState copyWith({
    AppThemePreference? themeMode,
    AppLocaleCode? locale,
    bool? isUpdating,
    String? errorMessage,
    String? errorRequestId,
    bool clearError = false,
  }) => AppPreferencesState(
    themeMode: themeMode ?? this.themeMode,
    locale: locale ?? this.locale,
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
          isUpdating == other.isUpdating &&
          errorMessage == other.errorMessage &&
          errorRequestId == other.errorRequestId;

  @override
  int get hashCode => Object.hash(themeMode, locale, isUpdating, errorMessage, errorRequestId);
}
