import 'staff_profile_models.dart';

/// Domain repository contract for Vela POS Staff self-service profile, password,
/// Counter POS PIN, TOTP MFA, and session security operations backed by
/// `/api/v1/users/me/*`.
abstract interface class StaffProfileRepository {
  Future<StaffProfile> getProfile();

  Future<StaffProfile> updateProfile(UpdateStaffProfileRequest request);

  Future<ChangePasswordResult> changePassword(ChangePasswordRequest request);

  Future<RevokeAllSessionsResult> revokeAllSessions();

  Future<PosPinStatusResult> setMyPosPin(SetPosPinRequest request);

  Future<StaffMfaStatus> getMfaStatus();

  Future<MfaEnrollmentChallenge> enrollMfa({required String currentPassword});

  Future<MfaToggleResult> confirmMfa(ConfirmMfaRequest request);

  Future<MfaToggleResult> disableMfa(DisableMfaRequest request);
}
