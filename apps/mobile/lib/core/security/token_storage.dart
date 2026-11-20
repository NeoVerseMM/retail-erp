import 'package:flutter_secure_storage/flutter_secure_storage.dart';

class StoredTokens {
  const StoredTokens({required this.accessToken, required this.refreshToken});

  final String accessToken;
  final String? refreshToken;
}

abstract interface class TokenStorage {
  Future<StoredTokens?> readTokens();
  Future<void> writeTokens({required String accessToken, String? refreshToken});
  Future<void> clearTokens();
}

/// Platform Keychain / EncryptedSharedPreferences token store.
class SecureTokenStorage implements TokenStorage {
  SecureTokenStorage([FlutterSecureStorage? storage])
    : _storage =
          storage ??
          const FlutterSecureStorage(
            iOptions: IOSOptions(accessibility: KeychainAccessibility.first_unlock_this_device),
          );

  static const String _accessKey = 'retail_erp_access_token';
  static const String _refreshKey = 'retail_erp_refresh_token';

  final FlutterSecureStorage _storage;

  @override
  Future<StoredTokens?> readTokens() async {
    final accessToken = await _storage.read(key: _accessKey);
    if (accessToken == null || accessToken.isEmpty) {
      return null;
    }
    final refreshToken = await _storage.read(key: _refreshKey);
    return StoredTokens(
      accessToken: accessToken,
      refreshToken: (refreshToken != null && refreshToken.isNotEmpty) ? refreshToken : null,
    );
  }

  @override
  Future<void> writeTokens({required String accessToken, String? refreshToken}) async {
    await _storage.write(key: _accessKey, value: accessToken);
    if (refreshToken != null && refreshToken.isNotEmpty) {
      await _storage.write(key: _refreshKey, value: refreshToken);
    } else {
      await _storage.delete(key: _refreshKey);
    }
  }

  @override
  Future<void> clearTokens() async {
    await _storage.delete(key: _accessKey);
    await _storage.delete(key: _refreshKey);
  }
}

class InMemoryTokenStorage implements TokenStorage {
  StoredTokens? _tokens;

  @override
  Future<StoredTokens?> readTokens() async => _tokens;

  @override
  Future<void> writeTokens({required String accessToken, String? refreshToken}) async {
    _tokens = StoredTokens(accessToken: accessToken, refreshToken: refreshToken);
  }

  @override
  Future<void> clearTokens() async {
    _tokens = null;
  }
}
