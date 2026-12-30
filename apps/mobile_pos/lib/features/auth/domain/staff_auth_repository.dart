import 'staff_auth_models.dart';

abstract interface class StaffAuthRepository {
  Future<StaffSession?> restoreSession();

  Future<StaffSession> staffLogin({
    required String domainCode,
    required String email,
    required String password,
    String? mfaCode,
  });

  Future<void> logout();
}
