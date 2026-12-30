import 'dart:convert';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';

import '../domain/pin_switch_models.dart';
import '../domain/pin_terminal_storage.dart';

/// Keychain / EncryptedSharedPreferences store for counter POS terminal pairing
/// (`terminalId`, `terminalName`, `branchId`, `cashDrawerId`, `domainCode`, `deviceToken`).
class SecurePinTerminalStorage implements PinTerminalStorage {
  SecurePinTerminalStorage([FlutterSecureStorage? storage])
    : _storage =
          storage ??
          const FlutterSecureStorage(
            iOptions: IOSOptions(accessibility: KeychainAccessibility.unlocked_this_device),
          );

  static const String storageKey = 'vela_pos_paired_terminal_v1';

  final FlutterSecureStorage _storage;

  @override
  Future<PairedTerminal?> readPairedTerminal() async {
    final raw = await _storage.read(key: storageKey);
    if (raw == null || raw.trim().isEmpty) {
      return null;
    }
    try {
      final decoded = jsonDecode(raw);
      if (decoded is! Map<String, dynamic>) {
        return null;
      }
      final terminal = PairedTerminal.fromJson(decoded);
      return terminal.isValid ? terminal : null;
    } catch (_) {
      return null;
    }
  }

  @override
  Future<void> writePairedTerminal(PairedTerminal terminal) async {
    await _storage.write(key: storageKey, value: jsonEncode(terminal.toJson()));
  }

  @override
  Future<void> clearPairedTerminal() async {
    await _storage.delete(key: storageKey);
  }
}

/// Deterministic in-memory [PinTerminalStorage] for unit and widget tests.
class InMemoryPinTerminalStorage implements PinTerminalStorage {
  InMemoryPinTerminalStorage([this._terminal]);

  PairedTerminal? _terminal;

  @override
  Future<PairedTerminal?> readPairedTerminal() async => _terminal;

  @override
  Future<void> writePairedTerminal(PairedTerminal terminal) async {
    _terminal = terminal;
  }

  @override
  Future<void> clearPairedTerminal() async {
    _terminal = null;
  }
}
