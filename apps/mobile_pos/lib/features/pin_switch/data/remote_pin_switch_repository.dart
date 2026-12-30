import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart';

import '../../../core/network/pos_api_client.dart';
import '../../auth/presentation/staff_auth_controller.dart';
import '../domain/pin_switch_models.dart';
import '../domain/pin_switch_repository.dart';
import '../domain/pin_terminal_storage.dart';
import 'secure_pin_terminal_storage.dart';

class RemotePinSwitchRepository implements PinSwitchRepository {
  const RemotePinSwitchRepository({required this._apiClient});

  final PosApiClient _apiClient;

  @override
  Future<RegisterTerminalResult> registerTerminal({
    required String name,
    required String branchId,
    required String cashDrawerId,
  }) async {
    final response = await _apiClient.post<Map<String, dynamic>>(
      '/api/v1/pos/terminals',
      data: <String, Object?>{
        'name': name.trim(),
        'branchId': branchId.trim(),
        'cashDrawerId': cashDrawerId.trim(),
      },
    );
    return RegisterTerminalResult.fromJson(response.data ?? const <String, dynamic>{});
  }

  @override
  Future<List<PinRosterMember>> fetchPinRoster({
    required String domainCode,
    required String terminalId,
    required String deviceToken,
  }) async {
    final response = await _apiClient.post<List<dynamic>>(
      '/api/v1/auth/staff/pin-roster',
      skipAuth: true,
      data: <String, Object?>{
        'domainCode': domainCode.trim().toUpperCase(),
        'terminalId': terminalId.trim(),
        'deviceToken': deviceToken.trim(),
      },
    );
    final raw = response.data ?? const <dynamic>[];
    return raw
        .whereType<Map<String, dynamic>>()
        .map(PinRosterMember.fromJson)
        .where((member) => member.membershipId.isNotEmpty)
        .toList(growable: false);
  }

  @override
  Future<PinSwitchAuthResult> pinLogin({
    required String domainCode,
    required String terminalId,
    required String deviceToken,
    required String membershipId,
    required String pin,
  }) async {
    final normalizedPin = normalizeMyanmarDigits(pin).trim();
    final response = await _apiClient.post<Map<String, dynamic>>(
      '/api/v1/auth/staff/pin-login',
      skipAuth: true,
      data: <String, Object?>{
        'domainCode': domainCode.trim().toUpperCase(),
        'terminalId': terminalId.trim(),
        'deviceToken': deviceToken.trim(),
        'membershipId': membershipId.trim(),
        'pin': normalizedPin,
      },
    );
    return PinSwitchAuthResult.fromJson(response.data ?? const <String, dynamic>{});
  }

  @override
  Future<void> revokeTerminal({required String terminalId, String? reason}) async {
    final cleanReason = reason?.trim();
    await _apiClient.post<Map<String, dynamic>>(
      '/api/v1/pos/terminals/${terminalId.trim()}/revoke',
      data: <String, Object?>{
        if (cleanReason != null && cleanReason.isNotEmpty) 'reason': cleanReason,
      },
    );
  }
}

final pinTerminalStorageProvider = Provider<PinTerminalStorage>(
  (ref) => SecurePinTerminalStorage(),
);

final pinSwitchRepositoryProvider = Provider<PinSwitchRepository>((ref) {
  return RemotePinSwitchRepository(apiClient: ref.watch(posApiClientProvider));
});
