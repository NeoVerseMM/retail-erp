import 'package:flutter/foundation.dart';

import '../../auth/domain/staff_auth_models.dart';

@immutable
class PairedTerminal {
  const PairedTerminal({
    required this.terminalId,
    required this.terminalName,
    required this.branchId,
    required this.cashDrawerId,
    this.cashDrawerName,
    required this.domainCode,
    required this.deviceToken,
  });

  final String terminalId;
  final String terminalName;
  final String branchId;
  final String cashDrawerId;
  final String? cashDrawerName;
  final String domainCode;
  final String deviceToken;

  Map<String, Object?> toJson() => <String, Object?>{
    'terminalId': terminalId,
    'terminalName': terminalName,
    'branchId': branchId,
    'cashDrawerId': cashDrawerId,
    if (cashDrawerName != null && cashDrawerName!.isNotEmpty) 'cashDrawerName': cashDrawerName,
    'domainCode': domainCode.trim().toUpperCase(),
    'deviceToken': deviceToken,
  };

  factory PairedTerminal.fromJson(Map<String, dynamic> json) => PairedTerminal(
    terminalId: json['terminalId'] as String? ?? '',
    terminalName: json['terminalName'] as String? ?? '',
    branchId: json['branchId'] as String? ?? '',
    cashDrawerId: json['cashDrawerId'] as String? ?? '',
    cashDrawerName: json['cashDrawerName'] as String?,
    domainCode: (json['domainCode'] as String? ?? '').trim().toUpperCase(),
    deviceToken: json['deviceToken'] as String? ?? '',
  );

  bool get isValid =>
      terminalId.isNotEmpty &&
      branchId.isNotEmpty &&
      cashDrawerId.isNotEmpty &&
      domainCode.isNotEmpty &&
      deviceToken.isNotEmpty;

  @override
  String toString() =>
      'PairedTerminal(terminalId: $terminalId, terminalName: $terminalName, branchId: $branchId, cashDrawerId: $cashDrawerId, domainCode: $domainCode, deviceToken: [REDACTED])';
}

@immutable
class PosTerminalInfo {
  const PosTerminalInfo({
    required this.id,
    required this.branchId,
    this.branchCode = '',
    this.branchName = '',
    required this.cashDrawerId,
    this.cashDrawerCode = '',
    this.cashDrawerName = '',
    required this.name,
    this.isActive = true,
  });

  final String id;
  final String branchId;
  final String branchCode;
  final String branchName;
  final String cashDrawerId;
  final String cashDrawerCode;
  final String cashDrawerName;
  final String name;
  final bool isActive;

  factory PosTerminalInfo.fromJson(Map<String, dynamic> json) => PosTerminalInfo(
    id: json['id'] as String? ?? '',
    branchId: json['branchId'] as String? ?? '',
    branchCode: json['branchCode'] as String? ?? '',
    branchName: json['branchName'] as String? ?? '',
    cashDrawerId: json['cashDrawerId'] as String? ?? '',
    cashDrawerCode: json['cashDrawerCode'] as String? ?? '',
    cashDrawerName: json['cashDrawerName'] as String? ?? '',
    name: json['name'] as String? ?? '',
    isActive: json['isActive'] != false,
  );
}

@immutable
class RegisterTerminalResult {
  const RegisterTerminalResult({
    required this.terminal,
    required this.deviceToken,
    required this.domainCode,
  });

  final PosTerminalInfo terminal;
  final String deviceToken;
  final String domainCode;

  PairedTerminal toPairedTerminal() => PairedTerminal(
    terminalId: terminal.id,
    terminalName: terminal.name,
    branchId: terminal.branchId,
    cashDrawerId: terminal.cashDrawerId,
    cashDrawerName: terminal.cashDrawerName.isNotEmpty ? terminal.cashDrawerName : null,
    domainCode: domainCode.trim().toUpperCase(),
    deviceToken: deviceToken,
  );

  factory RegisterTerminalResult.fromJson(Map<String, dynamic> json) => RegisterTerminalResult(
    terminal: PosTerminalInfo.fromJson(
      json['terminal'] as Map<String, dynamic>? ?? const <String, dynamic>{},
    ),
    deviceToken: json['deviceToken'] as String? ?? '',
    domainCode: (json['domainCode'] as String? ?? '').trim().toUpperCase(),
  );

  @override
  String toString() =>
      'RegisterTerminalResult(terminalId: ${terminal.id}, domainCode: $domainCode, deviceToken: [REDACTED])';
}

@immutable
class PinRosterMember {
  const PinRosterMember({
    required this.membershipId,
    required this.userId,
    required this.displayName,
  });

  final String membershipId;
  final String userId;
  final String displayName;

  factory PinRosterMember.fromJson(Map<String, dynamic> json) => PinRosterMember(
    membershipId: json['membershipId'] as String? ?? '',
    userId: json['userId'] as String? ?? '',
    displayName: (json['displayName'] as String? ?? '').trim(),
  );
}

@immutable
class PinSwitchAuthResult {
  const PinSwitchAuthResult({
    required this.session,
    required this.accessToken,
    this.refreshToken,
    required this.sessionKind,
    this.terminalId,
    this.cashDrawerId,
  });

  final StaffSession session;
  final String accessToken;
  final String? refreshToken;
  final String sessionKind;
  final String? terminalId;
  final String? cashDrawerId;

  factory PinSwitchAuthResult.fromJson(Map<String, dynamic> json) => PinSwitchAuthResult(
    session: StaffSession.fromJson(json),
    accessToken: json['accessToken'] as String? ?? '',
    refreshToken: json['refreshToken'] as String?,
    sessionKind: (json['sessionKind'] as String? ?? 'POS_PIN').trim().toUpperCase(),
    terminalId: json['terminalId'] as String?,
    cashDrawerId: json['cashDrawerId'] as String?,
  );

  @override
  String toString() =>
      'PinSwitchAuthResult(userId: ${session.userId}, sessionKind: $sessionKind, terminalId: $terminalId, tokens: [REDACTED])';
}
