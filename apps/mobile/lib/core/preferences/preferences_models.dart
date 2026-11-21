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

enum AppWorkspaceMode {
  live('LIVE'),
  uat('UAT'),
  demo('DEMO');

  const AppWorkspaceMode(this.apiValue);

  final String apiValue;

  static AppWorkspaceMode fromApi(String? raw) => switch (raw?.toUpperCase()) {
    'UAT' => AppWorkspaceMode.uat,
    'DEMO' => AppWorkspaceMode.demo,
    _ => AppWorkspaceMode.live,
  };
}

@immutable
class UserPreferences {
  const UserPreferences({
    this.navigationLayout = 'DRAWER',
    this.themeMode = AppThemePreference.system,
    this.locale = AppLocaleCode.en,
    this.tableDensity = 'COMFORTABLE',
    this.defaultWorkspaceMode = AppWorkspaceMode.live,
    this.sidebarCollapsed = false,
    this.updatedAt,
  });

  final String navigationLayout;
  final AppThemePreference themeMode;
  final AppLocaleCode locale;
  final String tableDensity;
  final AppWorkspaceMode defaultWorkspaceMode;
  final bool sidebarCollapsed;
  final String? updatedAt;

  factory UserPreferences.fromJson(Map<String, dynamic> json) => UserPreferences(
    navigationLayout: json['navigationLayout'] as String? ?? 'DRAWER',
    themeMode: AppThemePreference.fromApi(json['themeMode'] as String?),
    locale: AppLocaleCode.fromApi(json['locale'] as String?),
    tableDensity: json['tableDensity'] as String? ?? 'COMFORTABLE',
    defaultWorkspaceMode: AppWorkspaceMode.fromApi(json['defaultWorkspaceMode'] as String?),
    sidebarCollapsed: json['sidebarCollapsed'] as bool? ?? false,
    updatedAt: json['updatedAt'] as String?,
  );

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is UserPreferences &&
          runtimeType == other.runtimeType &&
          navigationLayout == other.navigationLayout &&
          themeMode == other.themeMode &&
          locale == other.locale &&
          tableDensity == other.tableDensity &&
          defaultWorkspaceMode == other.defaultWorkspaceMode &&
          sidebarCollapsed == other.sidebarCollapsed &&
          updatedAt == other.updatedAt;

  @override
  int get hashCode => Object.hash(
    navigationLayout,
    themeMode,
    locale,
    tableDensity,
    defaultWorkspaceMode,
    sidebarCollapsed,
    updatedAt,
  );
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
  });

  final AppThemePreference themeMode;
  final AppLocaleCode locale;
  final bool isUpdating;
  final String? errorMessage;

  AppPreferencesState copyWith({
    AppThemePreference? themeMode,
    AppLocaleCode? locale,
    bool? isUpdating,
    String? errorMessage,
    bool clearError = false,
  }) => AppPreferencesState(
    themeMode: themeMode ?? this.themeMode,
    locale: locale ?? this.locale,
    isUpdating: isUpdating ?? this.isUpdating,
    errorMessage: clearError ? null : (errorMessage ?? this.errorMessage),
  );

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is AppPreferencesState &&
          runtimeType == other.runtimeType &&
          themeMode == other.themeMode &&
          locale == other.locale &&
          isUpdating == other.isUpdating &&
          errorMessage == other.errorMessage;

  @override
  int get hashCode => Object.hash(themeMode, locale, isUpdating, errorMessage);
}
