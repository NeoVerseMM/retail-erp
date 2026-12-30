import 'dart:async';
import 'dart:convert';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

import '../domain/staff_auth_models.dart';

/// Persists non-secret [StaffSession] metadata locally so Vela POS can survive
/// offline cold restarts without forcing the cashier back to the login screen.
abstract interface class StaffSessionCache {
  Future<StaffSession?> read();
  Future<void> write(StaffSession session);
  Future<void> clear();
}

/// Keychain / EncryptedSharedPreferences cache for non-secret [StaffSession]
/// metadata. Never stores tokens, passwords, or PINs; applies a strict timeout
/// guard so headless widget tests without platform plugin mocks never hang.
class SecureStaffSessionCache implements StaffSessionCache {
  SecureStaffSessionCache([FlutterSecureStorage? storage, Duration timeout = defaultTimeout])
    : _storage =
          storage ??
          const FlutterSecureStorage(
            iOptions: IOSOptions(accessibility: KeychainAccessibility.unlocked_this_device),
          ),
      _timeout = timeout;

  static const String storageKey = 'vela_pos_cached_staff_session_v1';
  static const Duration defaultTimeout = Duration(seconds: 2);

  final FlutterSecureStorage _storage;
  final Duration _timeout;

  @override
  Future<StaffSession?> read() async {
    try {
      final raw = await _storage.read(key: storageKey).timeout(_timeout);
      if (raw == null || raw.trim().isEmpty) {
        return null;
      }
      final decoded = jsonDecode(raw);
      if (decoded is! Map<String, dynamic>) {
        return null;
      }
      final session = StaffSession.fromJson(decoded);
      if (!session.isStaff || session.userId.isEmpty || session.tenantId.isEmpty) {
        return null;
      }
      return session;
    } catch (_) {
      return null;
    }
  }

  @override
  Future<void> write(StaffSession session) async {
    if (!session.isStaff || session.userId.isEmpty || session.tenantId.isEmpty) {
      await clear();
      return;
    }
    try {
      await _storage.write(key: storageKey, value: jsonEncode(session.toJson())).timeout(_timeout);
    } catch (_) {
      // Never block auth state transitions if platform keystore is unavailable.
    }
  }

  @override
  Future<void> clear() async {
    try {
      await _storage.delete(key: storageKey).timeout(_timeout);
    } catch (_) {
      // Ignore platform keystore errors during cleanup.
    }
  }
}

/// Deterministic in-memory [StaffSessionCache] for unit and widget tests.
class InMemoryStaffSessionCache implements StaffSessionCache {
  InMemoryStaffSessionCache([this._session]);

  StaffSession? _session;

  @override
  Future<StaffSession?> read() async => _session;

  @override
  Future<void> write(StaffSession session) async {
    if (!session.isStaff || session.userId.isEmpty || session.tenantId.isEmpty) {
      _session = null;
      return;
    }
    _session = session;
  }

  @override
  Future<void> clear() async {
    _session = null;
  }
}

final staffSessionCacheProvider = Provider<StaffSessionCache>((ref) => SecureStaffSessionCache());
