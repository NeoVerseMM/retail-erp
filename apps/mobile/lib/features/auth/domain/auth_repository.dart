import 'auth_models.dart';

abstract interface class AuthRepository {
  Future<AuthSession?> restoreSession();

  Future<AuthSession> portalLogin({
    required String tenantCode,
    required String phone,
    required String passcode,
  });

  Future<void> logout();
}
