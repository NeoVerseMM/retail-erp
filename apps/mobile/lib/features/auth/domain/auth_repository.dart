import 'auth_models.dart';

abstract interface class AuthRepository {
  Future<AuthSession?> restoreSession();

  Future<AuthSession> portalLogin({
    required String tenantSlug,
    required String phone,
    required String passcode,
  });

  Future<AuthSession> staffLogin({
    required String email,
    required String password,
    String? tenantSlug,
  });

  Future<AuthSession> switchTenant(String tenantId);

  Future<void> logout();
}
