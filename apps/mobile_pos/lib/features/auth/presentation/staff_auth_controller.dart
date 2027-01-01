import 'dart:async';
import 'dart:io' show Platform;

import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart';

import '../../../core/config/pos_app_config.dart';
import '../../../core/config/pos_server_url_controller.dart';
import '../../../core/network/pos_api_client.dart';
import '../../pin_switch/data/remote_pin_switch_repository.dart';
import '../../pin_switch/domain/pin_switch_models.dart';
import '../../pos/data/pos_local_store.dart';
import '../../pos/data/remote_pos_repository.dart';
import '../../pos/data/sqlite_pos_local_store.dart';
import '../data/remote_staff_auth_repository.dart';
import '../data/staff_session_cache.dart';
import '../domain/staff_auth_models.dart';
import '../domain/staff_auth_repository.dart';

class PosSessionExpiredBridge {
  VoidCallback? _listener;
  void setListener(VoidCallback? listener) => _listener = listener;
  void notify() => _listener?.call();
}

final posAppConfigProvider = Provider<PosAppConfig>((ref) {
  final base = PosAppConfig.fromEnvironment();
  final activeUrl = ref.watch(posServerUrlControllerProvider.select((s) => s.activeUrl));
  if (activeUrl == base.apiBaseUrl) {
    return base;
  }
  return PosAppConfig(
    apiBaseUrl: activeUrl,
    defaultDomainCode: base.defaultDomainCode,
    appVersion: base.appVersion,
    connectTimeout: base.connectTimeout,
    sendTimeout: base.sendTimeout,
    receiveTimeout: base.receiveTimeout,
  );
});
final posTokenStorageProvider = Provider<TokenStorage>((ref) => SecureTokenStorage());
final posLocalStoreProvider = Provider<PosLocalStore>((ref) {
  final store = SqlitePosLocalStore();
  ref.onDispose(() {
    store.close();
  });
  return store;
});
final posPrinterTransportProvider = Provider<ThermalPrinterTransport>(
  (ref) => const CompositeThermalPrinterTransport(),
);
final posAutoSyncEnabledProvider = Provider<bool>(
  (ref) => !kIsWeb && !Platform.environment.containsKey('FLUTTER_TEST'),
);
final posSessionExpiredBridgeProvider = Provider<PosSessionExpiredBridge>(
  (ref) => PosSessionExpiredBridge(),
);

final posApiClientProvider = Provider<PosApiClient>((ref) {
  return PosApiClient(
    config: ref.watch(posAppConfigProvider),
    tokenStorage: ref.watch(posTokenStorageProvider),
    connectivityTracker: ref.watch(networkConnectivityTrackerProvider),
    onSessionExpired: ref.watch(posSessionExpiredBridgeProvider).notify,
    logger: ref.watch(appLoggerProvider),
    apiLogStore: ref.watch(velaApiLogStoreProvider),
    appName: 'vela_pos',
  );
});

final staffAuthRepositoryProvider = Provider<StaffAuthRepository>((ref) {
  return RemoteStaffAuthRepository(
    apiClient: ref.watch(posApiClientProvider),
    tokenStorage: ref.watch(posTokenStorageProvider),
    sessionCache: ref.watch(staffSessionCacheProvider),
  );
});

final posRemoteRepositoryProvider = Provider<PosRemoteRepository>((ref) {
  return RemotePosRepository(apiClient: ref.watch(posApiClientProvider));
});

class StaffAuthErrorNotifier extends Notifier<String?> {
  @override
  String? build() => null;
  void setError(String? message) => state = message;
  void clear() => state = null;
}

final staffAuthErrorProvider = NotifierProvider<StaffAuthErrorNotifier, String?>(
  StaffAuthErrorNotifier.new,
);

class StaffAuthBusyNotifier extends Notifier<bool> {
  @override
  bool build() => false;
  void setBusy(bool value) => state = value;
}

final staffAuthBusyProvider = NotifierProvider<StaffAuthBusyNotifier, bool>(
  StaffAuthBusyNotifier.new,
);

class StaffAuthController extends AsyncNotifier<StaffSession?> {
  @override
  Future<StaffSession?> build() async {
    final bridge = ref.read(posSessionExpiredBridgeProvider);
    bridge.setListener(_handleExpired);
    ref.onDispose(() => bridge.setListener(null));
    try {
      final restored = await ref.read(staffAuthRepositoryProvider).restoreSession();
      if (restored != null && restored.isStaff) {
        final lastActiveTenantId = await _readLastActiveTenantIdSafely();
        if (lastActiveTenantId != null &&
            lastActiveTenantId.isNotEmpty &&
            lastActiveTenantId != restored.tenantId) {
          await _purgeOtherTenantsSafely(restored.tenantId);
          await _clearApiLogsForTenantSwitch();
        }
        await _writeLastActiveTenantIdSafely(restored.tenantId);
      } else if (restored == null && !await _hasStoredTokens()) {
        await _clearSqliteOperationalCache();
        await _clearApiLogsForTenantSwitch();
      }
      return restored;
    } catch (_) {
      return null;
    }
  }

  Future<bool> _hasStoredTokens() async {
    try {
      final tokens = await ref
          .read(posTokenStorageProvider)
          .readTokens()
          .timeout(const Duration(seconds: 2));
      if (tokens == null) return false;
      return tokens.accessToken.trim().isNotEmpty ||
          (tokens.refreshToken?.trim().isNotEmpty ?? false);
    } catch (_) {
      return false;
    }
  }

  Future<StaffSession?> _readCachedSessionSafely() async {
    try {
      return await ref.read(staffSessionCacheProvider).read();
    } catch (_) {
      return null;
    }
  }

  Future<void> _writeCachedSessionSafely(StaffSession session) async {
    try {
      await ref.read(staffSessionCacheProvider).write(session);
    } catch (_) {
      // Never block auth state transitions on cache persistence errors.
    }
  }

  Future<void> _clearCachedSessionSafely() async {
    try {
      await ref.read(staffSessionCacheProvider).clear();
    } catch (_) {
      // Never block auth state transitions on cache cleanup errors.
    }
  }

  Future<void> _clearSqliteOperationalCache({bool includeOutbox = false}) async {
    try {
      final local = ref.read(posLocalStoreProvider);
      if (local is SqlitePosLocalStore) {
        await local.clearAllCache(includeOutbox: includeOutbox);
      }
    } catch (_) {
      // Never block auth state transitions on local cache cleanup.
    }
  }

  Future<String?> _readLastActiveTenantIdSafely() async {
    try {
      return await ref.read(posLocalStoreProvider).readLastActiveTenantId();
    } catch (_) {
      return null;
    }
  }

  Future<void> _writeLastActiveTenantIdSafely(String tenantId) async {
    try {
      await ref.read(posLocalStoreProvider).writeLastActiveTenantId(tenantId);
    } catch (_) {
      // Never block auth state transitions on tenant marker persistence.
    }
  }

  Future<void> _purgeOtherTenantsSafely(String activeTenantId) async {
    try {
      await ref.read(posLocalStoreProvider).purgeOtherTenantsData(activeTenantId: activeTenantId);
    } catch (_) {
      // Never block auth state transitions on cross-tenant purge errors.
    }
  }

  Future<bool> login({
    required String domainCode,
    required String email,
    required String password,
    String? mfaCode,
  }) async {
    ref.read(staffAuthBusyProvider.notifier).setBusy(true);
    ref.read(staffAuthErrorProvider.notifier).clear();
    final normalizedDomain = domainCode.trim().toUpperCase();
    final previousSession = state.asData?.value ?? await _readCachedSessionSafely();
    final lastActiveTenantId = await _readLastActiveTenantIdSafely();
    if (previousSession != null &&
        previousSession.domainCode.trim().toUpperCase() != normalizedDomain) {
      await _clearCachedSessionSafely();
      await _clearSqliteOperationalCache(includeOutbox: true);
      await _clearApiLogsForTenantSwitch();
      _clearSessionDiagnostics();
    }

    try {
      final session = await ref
          .read(staffAuthRepositoryProvider)
          .staffLogin(domainCode: domainCode, email: email, password: password, mfaCode: mfaCode);
      final switchedFromPreviousSession =
          previousSession != null &&
          (previousSession.tenantId != session.tenantId ||
              previousSession.domainCode.trim().toUpperCase() !=
                  session.domainCode.trim().toUpperCase());
      final switchedFromLastTenant =
          lastActiveTenantId != null &&
          lastActiveTenantId.isNotEmpty &&
          lastActiveTenantId != session.tenantId;
      if (switchedFromPreviousSession || switchedFromLastTenant) {
        await _clearCachedSessionSafely();
        await _clearSqliteOperationalCache(includeOutbox: true);
        await _clearApiLogsForTenantSwitch();
        _clearSessionDiagnostics();
      }
      try {
        final terminalStorage = ref.read(pinTerminalStorageProvider);
        final paired = await terminalStorage.readPairedTerminal().timeout(
          const Duration(seconds: 2),
        );
        if (paired != null &&
            paired.domainCode.trim().toUpperCase() != session.domainCode.trim().toUpperCase()) {
          await terminalStorage.clearPairedTerminal();
          await _clearCachedSessionSafely();
          await _clearSqliteOperationalCache(includeOutbox: true);
          await _clearApiLogsForTenantSwitch();
        }
      } catch (_) {
        // Ignore platform keystore lookup errors during login.
      }
      await _purgeOtherTenantsSafely(session.tenantId);
      await _writeLastActiveTenantIdSafely(session.tenantId);
      await _writeCachedSessionSafely(session);
      if (ref.mounted) {
        state = AsyncData<StaffSession?>(session);
      }
      return true;
    } on PosApiException catch (err) {
      if (ref.mounted) {
        ref.read(staffAuthErrorProvider.notifier).setError(err.message);
      }
      return false;
    } catch (_) {
      if (ref.mounted) {
        ref.read(staffAuthErrorProvider.notifier).setError('Sign-in failed. Please try again.');
      }
      return false;
    } finally {
      if (ref.mounted) {
        ref.read(staffAuthBusyProvider.notifier).setBusy(false);
      }
    }
  }

  Future<void> adoptPinSession(PinSwitchAuthResult result) async {
    final current = state.asData?.value;
    final lastActiveTenantId = await _readLastActiveTenantIdSafely();
    final crossTenantCurrent =
        current != null &&
        (current.tenantId != result.session.tenantId ||
            current.domainCode.trim().toUpperCase() !=
                result.session.domainCode.trim().toUpperCase());
    final crossTenantPersisted =
        lastActiveTenantId != null &&
        lastActiveTenantId.isNotEmpty &&
        lastActiveTenantId != result.session.tenantId;
    if (crossTenantCurrent || crossTenantPersisted) {
      throw const PosApiException(
        message: 'Cross-tenant PIN switch is not permitted.',
        statusCode: 403,
        code: 'CROSS_TENANT_PIN_SWITCH_FORBIDDEN',
      );
    }

    final adoptedSession = result.session.copyWith(
      sessionKind: result.sessionKind.trim().isNotEmpty
          ? result.sessionKind.trim().toUpperCase()
          : result.session.sessionKind,
      terminalId: result.terminalId ?? result.session.terminalId,
      cashDrawerId: result.cashDrawerId ?? result.session.cashDrawerId,
    );

    final tokenStorage = ref.read(posTokenStorageProvider);
    final outgoingTokens = await tokenStorage.readTokens();
    final outgoingRefresh = outgoingTokens?.refreshToken?.trim();

    ref.read(posApiClientProvider).invalidateAuth();
    await tokenStorage.writeTokens(
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
    );
    await _writeLastActiveTenantIdSafely(adoptedSession.tenantId);
    await _writeCachedSessionSafely(adoptedSession);

    // Best-effort server-side revocation of the outgoing operator's refresh token
    // so an elevated Manager PASSWORD token does not linger after cashier handoff.
    if (outgoingRefresh != null &&
        outgoingRefresh.isNotEmpty &&
        outgoingRefresh != result.refreshToken) {
      try {
        await ref
            .read(posApiClientProvider)
            .post<void>(
              '/api/v1/auth/logout',
              skipAuth: true,
              data: <String, Object?>{'refreshToken': outgoingRefresh},
            );
      } catch (_) {
        // Resilient counter handoff even on transient network hiccups.
      }
    }

    if (ref.mounted) {
      ref.read(staffAuthErrorProvider.notifier).clear();
      state = AsyncData<StaffSession?>(adoptedSession);
    }
  }

  /// Updates the active staff session's profile fields immediately without requiring re-login
  /// and mirrors the updated metadata into [StaffSessionCache].
  void updateCurrentSessionProfile({String? fullName, String? phone, bool clearPhone = false}) {
    final current = state.asData?.value;
    if (current == null || !current.isStaff) {
      return;
    }
    final trimmedName = fullName?.trim();
    final nextFullName = (trimmedName != null && trimmedName.isNotEmpty)
        ? trimmedName
        : current.fullName;
    final trimmedPhone = phone?.trim();
    final shouldClearPhone = clearPhone || (phone != null && trimmedPhone!.isEmpty);
    final nextPhone = (trimmedPhone != null && trimmedPhone.isNotEmpty) ? trimmedPhone : null;

    final updated = current.copyWith(
      fullName: nextFullName,
      phone: nextPhone,
      clearPhone: shouldClearPhone,
    );
    if (updated == current) {
      return;
    }
    state = AsyncData<StaffSession?>(updated);
    unawaited(_writeCachedSessionSafely(updated));
  }

  /// Applies server-confirmed preferences onto the active [StaffSession] and refreshes
  /// [StaffSessionCache] so subsequent offline cold restarts retain the latest settings.
  void applySyncedPreferences(StaffServerPreferences prefs) {
    final current = state.asData?.value;
    if (current == null || !current.isStaff) {
      return;
    }
    if (current.preferences == prefs) {
      return;
    }
    final updated = current.copyWith(preferences: prefs);
    state = AsyncData<StaffSession?>(updated);
    unawaited(_writeCachedSessionSafely(updated));
  }

  Future<void> logout() async {
    ref.read(staffAuthBusyProvider.notifier).setBusy(true);
    try {
      await ref.read(staffAuthRepositoryProvider).logout();
    } finally {
      await _clearCachedSessionSafely();
      await _clearSqliteOperationalCache(includeOutbox: true);
      await _clearApiLogsForTenantSwitch();
      _clearSessionDiagnostics();
      if (ref.mounted) {
        state = const AsyncData<StaffSession?>(null);
        ref.read(staffAuthBusyProvider.notifier).setBusy(false);
      }
    }
  }

  void _handleExpired() {
    ref
        .read(staffAuthErrorProvider.notifier)
        .setError('Your staff session expired. Please sign in again.');
    state = const AsyncData<StaffSession?>(null);
    Future<void>.microtask(_clearExpiredSessionArtifacts);
  }

  Future<void> _clearExpiredSessionArtifacts() async {
    await _clearCachedSessionSafely();
    await _clearSqliteOperationalCache(includeOutbox: false);
    await _clearApiLogsForTenantSwitch();
    _clearSessionDiagnostics();
  }

  Future<void> _clearApiLogsForTenantSwitch() async {
    try {
      await ref.read(velaApiLogStoreProvider).clear();
    } catch (_) {
      // Never block tenant switch on local diagnostic DB cleanup.
    }
  }

  void _clearSessionDiagnostics() {
    if (!ref.mounted) return;
    ref.read(appLoggerProvider).clear();
    ref.read(networkConnectivityProvider.notifier).reset();
  }
}

final staffAuthControllerProvider = AsyncNotifierProvider<StaffAuthController, StaffSession?>(
  StaffAuthController.new,
  retry: (_, _) => null,
);
