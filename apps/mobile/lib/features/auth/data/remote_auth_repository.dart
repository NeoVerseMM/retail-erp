import '../../../core/errors/app_failure.dart';
import '../../../core/network/api_client.dart';
import '../../../core/security/token_storage.dart';
import '../domain/auth_models.dart';
import '../domain/auth_repository.dart';

class RemoteAuthRepository implements AuthRepository {
  RemoteAuthRepository({required this._apiClient, required this._tokenStorage});

  final ApiClient _apiClient;
  final TokenStorage _tokenStorage;

  @override
  Future<AuthSession?> restoreSession() async {
    final stored = await _tokenStorage.readTokens();
    if (stored == null || stored.accessToken.isEmpty) {
      return null;
    }
    try {
      final response = await _apiClient.get<Map<String, dynamic>>('/api/v1/auth/me');
      final session = AuthSession.fromJson(response.data ?? const <String, dynamic>{});
      if (session.actorType != AppActorType.customer) {
        await _tokenStorage.clearTokens();
        return null;
      }
      return session;
    } on UnauthorizedFailure {
      await _tokenStorage.clearTokens();
      return null;
    } on ForbiddenFailure {
      await _tokenStorage.clearTokens();
      return null;
    } on FormatException {
      await _tokenStorage.clearTokens();
      return null;
    }
  }

  @override
  Future<AuthSession> portalLogin({
    required String tenantCode,
    required String phone,
    required String passcode,
  }) async {
    final response = await _apiClient.post<Map<String, dynamic>>(
      '/api/v1/auth/portal/login',
      skipAuth: true,
      data: <String, Object?>{
        'tenantCode': tenantCode.trim().toUpperCase(),
        'phone': phone.trim(),
        'passcode': passcode.trim(),
      },
    );
    return _persistAndParseSession(response.data ?? const <String, dynamic>{});
  }

  @override
  Future<void> logout() async {
    _apiClient.invalidateAuth();
    final tokens = await _tokenStorage.readTokens();
    try {
      if (tokens?.refreshToken != null) {
        await _apiClient.post<void>(
          '/api/v1/auth/logout',
          skipAuth: true,
          data: <String, Object?>{'refreshToken': tokens!.refreshToken},
        );
      }
    } catch (_) {
      // Clear local credentials unconditionally even if the server is offline.
    } finally {
      await _tokenStorage.clearTokens();
    }
  }

  Future<AuthSession> _persistAndParseSession(Map<String, dynamic> body) async {
    final session = AuthSession.fromJson(body);
    if (session.actorType != AppActorType.customer) {
      await _tokenStorage.clearTokens();
      throw const ForbiddenFailure(
        message: 'This mobile app is for customers only. Staff and administrators must sign in through the web portal.',
        code: 'CUSTOMER_ONLY_MOBILE_APP',
      );
    }
    final accessToken = body['accessToken'] as String? ?? '';
    final refreshToken = body['refreshToken'] as String?;
    if (accessToken.isNotEmpty) {
      await _tokenStorage.writeTokens(accessToken: accessToken, refreshToken: refreshToken);
    }
    return session;
  }
}
