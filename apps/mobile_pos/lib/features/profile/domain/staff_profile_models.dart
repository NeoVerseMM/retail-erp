import 'package:flutter/foundation.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart';

/// Pure validation & Myanmar-digit normalization helpers matching NestJS
/// `/api/v1/users/me/*` DTO contracts (`forbidNonWhitelisted: true`).
abstract final class StaffProfileValidation {
  static const int maxFullNameLength = 160;
  static const int maxPhoneLength = 32;
  static const int minPasswordLength = 10;
  static const int maxPasswordLength = 128;
  static const int minRefreshTokenLength = 16;
  static const int maxRefreshTokenLength = 512;

  static final RegExp posPinPattern = RegExp(r'^\d{6,8}$');
  static final RegExp totpCodePattern = RegExp(r'^\d{6}$');

  static String normalizePhone(String raw) => normalizeMyanmarDigits(raw).trim();

  static String normalizePosPin(String raw) => normalizeMyanmarDigits(raw).trim();

  static String normalizeTotpCode(String raw) =>
      normalizeMyanmarDigits(raw).replaceAll(RegExp(r'\s+'), '');

  static bool isValidFullName(String value) {
    final trimmed = value.trim();
    return trimmed.isNotEmpty && trimmed.length <= maxFullNameLength;
  }

  static bool isValidPhone(String value) => normalizePhone(value).length <= maxPhoneLength;

  static bool isValidCurrentPassword(String value) =>
      value.isNotEmpty && value.length <= maxPasswordLength;

  static bool isValidNewPassword(String value) =>
      value.length >= minPasswordLength && value.length <= maxPasswordLength;

  static bool isValidPosPin(String raw) => posPinPattern.hasMatch(normalizePosPin(raw));

  static bool isValidTotpCode(String raw) => totpCodePattern.hasMatch(normalizeTotpCode(raw));
}

/// Authenticated staff user profile returned by `GET` and `PATCH /api/v1/users/me/profile`.
@immutable
class StaffProfile {
  const StaffProfile({
    required this.id,
    required this.email,
    required this.fullName,
    this.phone,
    required this.platformRole,
    required this.isActive,
    required this.createdAt,
    required this.updatedAt,
  });

  final String id;
  final String email;
  final String fullName;
  final String? phone;
  final String platformRole;
  final bool isActive;
  final String createdAt;
  final String updatedAt;

  factory StaffProfile.fromJson(Map<String, dynamic> json) {
    final rawPhone = json['phone'] as String?;
    final cleanedPhone = rawPhone?.trim();
    return StaffProfile(
      id: (json['id'] as String? ?? '').trim(),
      email: (json['email'] as String? ?? '').trim(),
      fullName: (json['fullName'] as String? ?? '').trim(),
      phone: (cleanedPhone != null && cleanedPhone.isNotEmpty) ? cleanedPhone : null,
      platformRole: (json['platformRole'] as String? ?? 'NONE').trim().toUpperCase(),
      isActive: json['isActive'] as bool? ?? true,
      createdAt: (json['createdAt'] as String? ?? '').trim(),
      updatedAt: (json['updatedAt'] as String? ?? '').trim(),
    );
  }

  StaffProfile copyWith({
    String? id,
    String? email,
    String? fullName,
    String? phone,
    bool clearPhone = false,
    String? platformRole,
    bool? isActive,
    String? createdAt,
    String? updatedAt,
  }) {
    return StaffProfile(
      id: id ?? this.id,
      email: email ?? this.email,
      fullName: fullName ?? this.fullName,
      phone: clearPhone ? null : (phone ?? this.phone),
      platformRole: platformRole ?? this.platformRole,
      isActive: isActive ?? this.isActive,
      createdAt: createdAt ?? this.createdAt,
      updatedAt: updatedAt ?? this.updatedAt,
    );
  }

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is StaffProfile &&
          runtimeType == other.runtimeType &&
          id == other.id &&
          email == other.email &&
          fullName == other.fullName &&
          phone == other.phone &&
          platformRole == other.platformRole &&
          isActive == other.isActive &&
          createdAt == other.createdAt &&
          updatedAt == other.updatedAt;

  @override
  int get hashCode =>
      Object.hash(id, email, fullName, phone, platformRole, isActive, createdAt, updatedAt);

  @override
  String toString() =>
      'StaffProfile(id: $id, fullName: $fullName, platformRole: $platformRole, isActive: $isActive)';
}

/// Request payload for `PATCH /api/v1/users/me/profile`.
/// Strictly whitelisted to `{ fullName?, phone? }`.
@immutable
class UpdateStaffProfileRequest {
  const UpdateStaffProfileRequest({this.fullName, this.phone, this.clearPhone = false});

  final String? fullName;
  final String? phone;
  final bool clearPhone;

  Map<String, Object?> toJson() {
    final payload = <String, Object?>{};
    if (fullName != null) {
      payload['fullName'] = fullName!.trim();
    }
    if (clearPhone) {
      payload['phone'] = null;
    } else if (phone != null) {
      final normalized = StaffProfileValidation.normalizePhone(phone!);
      payload['phone'] = normalized.isEmpty ? null : normalized;
    }
    return payload;
  }
}

/// Request payload for `POST /api/v1/users/me/change-password`.
/// Strictly whitelisted to `{ currentPassword, newPassword, currentRefreshToken? }`.
@immutable
class ChangePasswordRequest {
  const ChangePasswordRequest({
    required this.currentPassword,
    required this.newPassword,
    this.currentRefreshToken,
  });

  final String currentPassword;
  final String newPassword;
  final String? currentRefreshToken;

  Map<String, Object?> toJson() {
    final trimmedRefresh = currentRefreshToken?.trim();
    final hasValidRefresh =
        trimmedRefresh != null &&
        trimmedRefresh.length >= StaffProfileValidation.minRefreshTokenLength &&
        trimmedRefresh.length <= StaffProfileValidation.maxRefreshTokenLength;
    return <String, Object?>{
      'currentPassword': currentPassword,
      'newPassword': newPassword,
      if (hasValidRefresh) 'currentRefreshToken': trimmedRefresh,
    };
  }

  @override
  String toString() =>
      'ChangePasswordRequest(currentPassword: [REDACTED], newPassword: [REDACTED], '
      'currentRefreshToken: ${currentRefreshToken != null && currentRefreshToken!.trim().isNotEmpty ? '[REDACTED]' : 'null'})';
}

/// Response payload for `POST /api/v1/users/me/change-password`.
@immutable
class ChangePasswordResult {
  const ChangePasswordResult({required this.success, required this.revokedOtherSessionsCount});

  final bool success;
  final int revokedOtherSessionsCount;

  factory ChangePasswordResult.fromJson(Map<String, dynamic> json) => ChangePasswordResult(
    success: json['success'] as bool? ?? false,
    revokedOtherSessionsCount: (json['revokedOtherSessionsCount'] as num?)?.toInt() ?? 0,
  );

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is ChangePasswordResult &&
          runtimeType == other.runtimeType &&
          success == other.success &&
          revokedOtherSessionsCount == other.revokedOtherSessionsCount;

  @override
  int get hashCode => Object.hash(success, revokedOtherSessionsCount);
}

/// Response payload for `POST /api/v1/users/me/revoke-all-sessions`.
@immutable
class RevokeAllSessionsResult {
  const RevokeAllSessionsResult({required this.success, required this.revokedSessionsCount});

  final bool success;
  final int revokedSessionsCount;

  factory RevokeAllSessionsResult.fromJson(Map<String, dynamic> json) => RevokeAllSessionsResult(
    success: json['success'] as bool? ?? false,
    revokedSessionsCount: (json['revokedSessionsCount'] as num?)?.toInt() ?? 0,
  );

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is RevokeAllSessionsResult &&
          runtimeType == other.runtimeType &&
          success == other.success &&
          revokedSessionsCount == other.revokedSessionsCount;

  @override
  int get hashCode => Object.hash(success, revokedSessionsCount);
}

/// Request payload for `PUT /api/v1/users/me/pos-pin`.
/// Normalizes Myanmar digits on [pin] to ASCII `0-9` and strictly whitelists
/// `{ currentPassword, pin }`.
@immutable
class SetPosPinRequest {
  const SetPosPinRequest({required this.currentPassword, required this.pin});

  final String currentPassword;
  final String pin;

  String get normalizedPin => StaffProfileValidation.normalizePosPin(pin);

  Map<String, Object?> toJson() => <String, Object?>{
    'currentPassword': currentPassword,
    'pin': normalizedPin,
  };

  @override
  String toString() => 'SetPosPinRequest(currentPassword: [REDACTED], pin: [REDACTED])';
}

/// Response payload for `PUT /api/v1/users/me/pos-pin`.
@immutable
class PosPinStatusResult {
  const PosPinStatusResult({required this.membershipId, required this.pinSetAt});

  final String membershipId;
  final String pinSetAt;

  factory PosPinStatusResult.fromJson(Map<String, dynamic> json) => PosPinStatusResult(
    membershipId: (json['membershipId'] as String? ?? '').trim(),
    pinSetAt: (json['pinSetAt'] as String? ?? '').trim(),
  );

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is PosPinStatusResult &&
          runtimeType == other.runtimeType &&
          membershipId == other.membershipId &&
          pinSetAt == other.pinSetAt;

  @override
  int get hashCode => Object.hash(membershipId, pinSetAt);
}

/// Response payload for `GET /api/v1/users/me/mfa`.
@immutable
class StaffMfaStatus {
  const StaffMfaStatus({required this.enabled, required this.required});

  final bool enabled;
  final bool required;

  factory StaffMfaStatus.fromJson(Map<String, dynamic> json) => StaffMfaStatus(
    enabled: json['enabled'] as bool? ?? false,
    required: json['required'] as bool? ?? false,
  );

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is StaffMfaStatus &&
          runtimeType == other.runtimeType &&
          enabled == other.enabled &&
          required == other.required;

  @override
  int get hashCode => Object.hash(enabled, required);
}

/// Response payload for `POST /api/v1/users/me/mfa/enroll`.
/// All sensitive credentials ([enrollmentToken], [secret], [otpauthUrl]) are
/// strictly redacted in [toString].
@immutable
class MfaEnrollmentChallenge {
  const MfaEnrollmentChallenge({
    required this.enrollmentToken,
    required this.secret,
    required this.otpauthUrl,
    required this.expiresInSeconds,
  });

  final String enrollmentToken;
  final String secret;
  final String otpauthUrl;
  final int expiresInSeconds;

  factory MfaEnrollmentChallenge.fromJson(Map<String, dynamic> json) => MfaEnrollmentChallenge(
    enrollmentToken: (json['enrollmentToken'] as String? ?? '').trim(),
    secret: (json['secret'] as String? ?? '').trim(),
    otpauthUrl: (json['otpauthUrl'] as String? ?? '').trim(),
    expiresInSeconds: (json['expiresInSeconds'] as num?)?.toInt() ?? 600,
  );

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is MfaEnrollmentChallenge &&
          runtimeType == other.runtimeType &&
          enrollmentToken == other.enrollmentToken &&
          secret == other.secret &&
          otpauthUrl == other.otpauthUrl &&
          expiresInSeconds == other.expiresInSeconds;

  @override
  int get hashCode => Object.hash(enrollmentToken, secret, otpauthUrl, expiresInSeconds);

  @override
  String toString() =>
      'MfaEnrollmentChallenge(enrollmentToken: [REDACTED], secret: [REDACTED], '
      'otpauthUrl: [REDACTED], expiresInSeconds: $expiresInSeconds)';
}

/// Request payload for `POST /api/v1/users/me/mfa/confirm`.
@immutable
class ConfirmMfaRequest {
  const ConfirmMfaRequest({required this.enrollmentToken, required this.code});

  final String enrollmentToken;
  final String code;

  String get normalizedCode => StaffProfileValidation.normalizeTotpCode(code);

  Map<String, Object?> toJson() => <String, Object?>{
    'enrollmentToken': enrollmentToken.trim(),
    'code': normalizedCode,
  };

  @override
  String toString() => 'ConfirmMfaRequest(enrollmentToken: [REDACTED], code: [REDACTED])';
}

/// Request payload for `POST /api/v1/users/me/mfa/disable`.
@immutable
class DisableMfaRequest {
  const DisableMfaRequest({required this.currentPassword, required this.code});

  final String currentPassword;
  final String code;

  String get normalizedCode => StaffProfileValidation.normalizeTotpCode(code);

  Map<String, Object?> toJson() => <String, Object?>{
    'currentPassword': currentPassword,
    'code': normalizedCode,
  };

  @override
  String toString() => 'DisableMfaRequest(currentPassword: [REDACTED], code: [REDACTED])';
}

/// Response payload for `POST /api/v1/users/me/mfa/confirm` and `POST /api/v1/users/me/mfa/disable`.
@immutable
class MfaToggleResult {
  const MfaToggleResult({required this.enabled});

  final bool enabled;

  factory MfaToggleResult.fromJson(Map<String, dynamic> json) =>
      MfaToggleResult(enabled: json['enabled'] as bool? ?? false);

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is MfaToggleResult && runtimeType == other.runtimeType && enabled == other.enabled;

  @override
  int get hashCode => enabled.hashCode;
}
