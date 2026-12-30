import 'package:vela_mobile_core/vela_mobile_core.dart';

import '../../../core/network/pos_api_client.dart';
import '../domain/staff_auth_models.dart';
import '../domain/staff_auth_repository.dart';
import 'staff_session_cache.dart';

class RemoteStaffAuthRepository implements StaffAuthRepository {
  RemoteStaffAuthRepository({
    required this._apiClient,
    required this._tokenStorage,
    this._sessionCache,
  });

  final PosApiClient _apiClient;
  final TokenStorage _tokenStorage;
  final StaffSessionCache? _sessionCache;

  bool _hasUsableTokens(StoredTokens? stored) {
    if (stored == null) return false;
    final hasAccess = stored.accessToken.trim().isNotEmpty;
    final hasRefresh = stored.refreshToken?.trim().isNotEmpty ?? false;
    return hasAccess || hasRefresh;
  }

  @override
  Future<StaffSession?> restoreSession() async {
    final stored = await _tokenStorage.readTokens();
    if (!_hasUsableTokens(stored)) {
      await _sessionCache?.clear();
      return null;
    }
    try {
      final response = await _apiClient.get<Map<String, dynamic>>('/api/v1/auth/me');
      final session = StaffSession.fromJson(response.data ?? const <String, dynamic>{});
      if (!session.isStaff) {
        await _tokenStorage.clearTokens();
        await _sessionCache?.clear();
        return null;
      }
      await _sessionCache?.write(session);
      return session;
    } on PosApiException catch (err) {
      if (err.statusCode == 401 || err.statusCode == 403) {
        await _tokenStorage.clearTokens();
        await _sessionCache?.clear();
        return null;
      }
      if (err.isNetworkOffline) {
        final currentTokens = await _tokenStorage.readTokens();
        if (_hasUsableTokens(currentTokens)) {
          final cached = await _sessionCache?.read();
          if (cached != null && cached.isStaff) {
            return cached;
          }
        }
      }
      rethrow;
    }
  }

  @override
  Future<StaffSession> staffLogin({
    required String domainCode,
    required String email,
    required String password,
    String? mfaCode,
  }) async {
    final response = await _apiClient.post<Map<String, dynamic>>(
      '/api/v1/auth/staff/login',
      skipAuth: true,
      data: <String, Object?>{
        'domainCode': domainCode.trim().toUpperCase(),
        'email': email.trim(),
        'password': password,
        'surface': 'staff',
        if (mfaCode != null && mfaCode.trim().isNotEmpty) 'mfaCode': mfaCode.trim(),
      },
    );
    final body = response.data ?? const <String, dynamic>{};
    final session = StaffSession.fromJson(body);
    if (!session.isStaff) {
      await _tokenStorage.clearTokens();
      await _sessionCache?.clear();
      throw const PosApiException(
        message: 'Vela POS is for shop staff accounts only.',
        statusCode: 403,
        code: 'STAFF_ONLY_APP',
      );
    }
    final accessToken = body['accessToken'] as String? ?? '';
    final refreshToken = body['refreshToken'] as String?;
    if (accessToken.isNotEmpty) {
      await _tokenStorage.writeTokens(accessToken: accessToken, refreshToken: refreshToken);
    }
    await _sessionCache?.write(session);
    return session;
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
      // Always wipe local session even when offline.
    } finally {
      await _tokenStorage.clearTokens();
      await _sessionCache?.clear();
    }
  }
}
