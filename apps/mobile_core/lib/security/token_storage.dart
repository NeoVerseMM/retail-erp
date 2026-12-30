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

  Future<StoredTokens?> readTokensForShop(String tenantCode);
  Future<void> writeTokensForShop({
    required String tenantCode,
    required String accessToken,
    String? refreshToken,
  });
  Future<void> clearTokensForShop(String tenantCode);
}

String _normalizeShopVaultKey(String tenantCode) =>
    tenantCode.trim().toUpperCase().replaceAll(RegExp(r'[^A-Z0-9_-]'), '');

/// Platform Keychain / EncryptedSharedPreferences token store with strict per-shop isolation.
class SecureTokenStorage implements TokenStorage {
  SecureTokenStorage([FlutterSecureStorage? storage])
    : _storage =
          storage ??
          const FlutterSecureStorage(
            iOptions: IOSOptions(accessibility: KeychainAccessibility.unlocked_this_device),
          );

  static const String _accessKey = 'retail_erp_access_token';
  static const String _refreshKey = 'retail_erp_refresh_token';

  final FlutterSecureStorage _storage;

  String _shopAccessKey(String tenantCode) =>
      'vela_shop_${_normalizeShopVaultKey(tenantCode)}_access';
  String _shopRefreshKey(String tenantCode) =>
      'vela_shop_${_normalizeShopVaultKey(tenantCode)}_refresh';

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

  @override
  Future<StoredTokens?> readTokensForShop(String tenantCode) async {
    final normalized = _normalizeShopVaultKey(tenantCode);
    if (normalized.isEmpty) {
      return null;
    }
    final accessToken = await _storage.read(key: _shopAccessKey(normalized));
    if (accessToken == null || accessToken.isEmpty) {
      return null;
    }
    final refreshToken = await _storage.read(key: _shopRefreshKey(normalized));
    return StoredTokens(
      accessToken: accessToken,
      refreshToken: (refreshToken != null && refreshToken.isNotEmpty) ? refreshToken : null,
    );
  }

  @override
  Future<void> writeTokensForShop({
    required String tenantCode,
    required String accessToken,
    String? refreshToken,
  }) async {
    final normalized = _normalizeShopVaultKey(tenantCode);
    if (normalized.isEmpty) {
      return;
    }
    await _storage.write(key: _shopAccessKey(normalized), value: accessToken);
    if (refreshToken != null && refreshToken.isNotEmpty) {
      await _storage.write(key: _shopRefreshKey(normalized), value: refreshToken);
    } else {
      await _storage.delete(key: _shopRefreshKey(normalized));
    }
  }

  @override
  Future<void> clearTokensForShop(String tenantCode) async {
    final normalized = _normalizeShopVaultKey(tenantCode);
    if (normalized.isEmpty) {
      return;
    }
    await _storage.delete(key: _shopAccessKey(normalized));
    await _storage.delete(key: _shopRefreshKey(normalized));
  }
}

class InMemoryTokenStorage implements TokenStorage {
  StoredTokens? _tokens;
  final Map<String, StoredTokens> _shopVault = <String, StoredTokens>{};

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

  @override
  Future<StoredTokens?> readTokensForShop(String tenantCode) async {
    final normalized = _normalizeShopVaultKey(tenantCode);
    return normalized.isEmpty ? null : _shopVault[normalized];
  }

  @override
  Future<void> writeTokensForShop({
    required String tenantCode,
    required String accessToken,
    String? refreshToken,
  }) async {
    final normalized = _normalizeShopVaultKey(tenantCode);
    if (normalized.isEmpty) {
      return;
    }
    _shopVault[normalized] = StoredTokens(accessToken: accessToken, refreshToken: refreshToken);
  }

  @override
  Future<void> clearTokensForShop(String tenantCode) async {
    final normalized = _normalizeShopVaultKey(tenantCode);
    if (normalized.isNotEmpty) {
      _shopVault.remove(normalized);
    }
  }
}
