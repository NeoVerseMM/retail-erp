import 'pin_switch_models.dart';

/// Secure persistence boundary for paired counter POS terminal credentials.
/// Production implementations MUST use `FlutterSecureStorage` — never `SharedPreferences`.
abstract interface class PinTerminalStorage {
  Future<PairedTerminal?> readPairedTerminal();

  Future<void> writePairedTerminal(PairedTerminal terminal);

  Future<void> clearPairedTerminal();
}
