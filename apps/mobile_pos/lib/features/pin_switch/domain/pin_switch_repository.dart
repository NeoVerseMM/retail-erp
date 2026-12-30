import 'pin_switch_models.dart';

abstract interface class PinSwitchRepository {
  Future<RegisterTerminalResult> registerTerminal({
    required String name,
    required String branchId,
    required String cashDrawerId,
  });

  Future<List<PinRosterMember>> fetchPinRoster({
    required String domainCode,
    required String terminalId,
    required String deviceToken,
  });

  Future<PinSwitchAuthResult> pinLogin({
    required String domainCode,
    required String terminalId,
    required String deviceToken,
    required String membershipId,
    required String pin,
  });

  Future<void> revokeTerminal({required String terminalId, String? reason});
}
