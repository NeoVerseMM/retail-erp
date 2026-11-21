import '../network/api_client.dart';
import 'preferences_models.dart';

abstract interface class PreferencesRepository {
  Future<UserPreferences> getUserPreferences();

  Future<UserPreferences> updateUserPreferences({
    AppThemePreference? themeMode,
    AppLocaleCode? locale,
  });

  Future<PortalPreferences> updatePortalPreferences({
    AppThemePreference? themeMode,
    AppLocaleCode? locale,
  });
}

class RemotePreferencesRepository implements PreferencesRepository {
  RemotePreferencesRepository({required this._apiClient});

  final ApiClient _apiClient;

  @override
  Future<UserPreferences> getUserPreferences() async {
    final response = await _apiClient.get<Map<String, dynamic>>('/api/v1/users/me/preferences');
    return UserPreferences.fromJson(response.data ?? const <String, dynamic>{});
  }

  @override
  Future<UserPreferences> updateUserPreferences({
    AppThemePreference? themeMode,
    AppLocaleCode? locale,
  }) async {
    final response = await _apiClient.patch<Map<String, dynamic>>(
      '/api/v1/users/me/preferences',
      data: <String, Object?>{
        if (themeMode != null) 'themeMode': themeMode.apiValue,
        if (locale != null) 'locale': locale.apiValue,
      },
    );
    return UserPreferences.fromJson(response.data ?? const <String, dynamic>{});
  }

  @override
  Future<PortalPreferences> updatePortalPreferences({
    AppThemePreference? themeMode,
    AppLocaleCode? locale,
  }) async {
    final response = await _apiClient.patch<Map<String, dynamic>>(
      '/api/v1/portal/me/preferences',
      data: <String, Object?>{
        if (themeMode != null) 'themeMode': themeMode.apiValue,
        if (locale != null) 'locale': locale.apiValue,
      },
    );
    return PortalPreferences.fromJson(response.data ?? const <String, dynamic>{});
  }
}
