import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart';

import '../../features/auth/domain/staff_auth_models.dart';
import '../../features/auth/presentation/staff_auth_controller.dart';
import '../network/pos_api_client.dart';

/// Combined server-synced staff UI preferences (`GET/PATCH /api/v1/users/me/preferences`)
/// and device-local POS terminal operational preferences persisted in [SharedPreferences].
@immutable
class PosPreferencesState extends AppPreferencesState {
  const PosPreferencesState({
    super.themeMode = AppThemePreference.system,
    super.locale = AppLocaleCode.en,
    this.compactDensity = false,
    this.hapticsEnabled = true,
    this.scanBeepEnabled = true,
    this.autoPrintReceipts = true,
    this.hardwareScannerEnabled = true,
    bool isSyncing = false,
    this.hasPendingServerSync = false,
    this.lastSyncedAtIso,
    super.errorMessage,
    super.errorRequestId,
  }) : super(isUpdating: isSyncing);

  /// Server-synced table/list density mapped to `tableDensity` (`COMPACT` | `COMFORTABLE`).
  final bool compactDensity;

  /// Device-local POS operational toggle: haptic feedback on counter actions.
  final bool hapticsEnabled;

  /// Device-local POS operational toggle: audible scan beep feedback.
  final bool scanBeepEnabled;

  /// Device-local POS operational toggle: automatically print thermal receipt after checkout.
  final bool autoPrintReceipts;

  /// Device-local POS operational toggle: USB-OTG / Bluetooth HID barcode scanner listener.
  final bool hardwareScannerEnabled;

  /// True while a `GET` or `PATCH /api/v1/users/me/preferences` request is in flight.
  bool get isSyncing => isUpdating;

  /// True when offline theme/locale/density edits still need to be pushed to the server.
  final bool hasPendingServerSync;

  /// ISO-8601 timestamp returned by the server for the last confirmed sync.
  final String? lastSyncedAtIso;

  String get tableDensityApiValue => compactDensity
      ? StaffServerPreferences.compactDensity
      : StaffServerPreferences.comfortableDensity;

  @override
  PosPreferencesState copyWith({
    AppThemePreference? themeMode,
    AppLocaleCode? locale,
    bool? compactDensity,
    bool? hapticsEnabled,
    bool? scanBeepEnabled,
    bool? autoPrintReceipts,
    bool? hardwareScannerEnabled,
    bool? isUpdating,
    bool? isSyncing,
    bool? hasPendingServerSync,
    String? lastSyncedAtIso,
    bool clearLastSyncedAt = false,
    String? errorMessage,
    String? errorRequestId,
    bool clearError = false,
  }) {
    return PosPreferencesState(
      themeMode: themeMode ?? this.themeMode,
      locale: locale ?? this.locale,
      compactDensity: compactDensity ?? this.compactDensity,
      hapticsEnabled: hapticsEnabled ?? this.hapticsEnabled,
      scanBeepEnabled: scanBeepEnabled ?? this.scanBeepEnabled,
      autoPrintReceipts: autoPrintReceipts ?? this.autoPrintReceipts,
      hardwareScannerEnabled: hardwareScannerEnabled ?? this.hardwareScannerEnabled,
      isSyncing: isSyncing ?? isUpdating ?? this.isSyncing,
      hasPendingServerSync: hasPendingServerSync ?? this.hasPendingServerSync,
      lastSyncedAtIso: clearLastSyncedAt ? null : (lastSyncedAtIso ?? this.lastSyncedAtIso),
      errorMessage: clearError ? null : (errorMessage ?? this.errorMessage),
      errorRequestId: clearError ? null : (errorRequestId ?? this.errorRequestId),
    );
  }

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is PosPreferencesState &&
          runtimeType == other.runtimeType &&
          themeMode == other.themeMode &&
          locale == other.locale &&
          compactDensity == other.compactDensity &&
          hapticsEnabled == other.hapticsEnabled &&
          scanBeepEnabled == other.scanBeepEnabled &&
          autoPrintReceipts == other.autoPrintReceipts &&
          hardwareScannerEnabled == other.hardwareScannerEnabled &&
          isSyncing == other.isSyncing &&
          hasPendingServerSync == other.hasPendingServerSync &&
          lastSyncedAtIso == other.lastSyncedAtIso &&
          errorMessage == other.errorMessage &&
          errorRequestId == other.errorRequestId;

  @override
  int get hashCode => Object.hash(
    themeMode,
    locale,
    compactDensity,
    hapticsEnabled,
    scanBeepEnabled,
    autoPrintReceipts,
    hardwareScannerEnabled,
    isSyncing,
    hasPendingServerSync,
    lastSyncedAtIso,
    errorMessage,
    errorRequestId,
  );
}

/// Synchronously preloaded local preferences populated in `main()` before `runApp`
/// to prevent theme/locale flicker on cold start.
final preloadedPosPreferencesProvider = Provider<PosPreferencesState?>((ref) => null);

class PosPreferencesController extends Notifier<PosPreferencesState> {
  static const String themeKey = 'velapos_theme_mode_v1';
  static const String localeKey = 'velapos_locale_v1';
  static const String compactDensityKey = 'velapos_compact_density_v1';
  static const String hapticsEnabledKey = 'velapos_haptics_enabled_v1';
  static const String scanBeepEnabledKey = 'velapos_scan_beep_enabled_v1';
  static const String autoPrintReceiptsKey = 'velapos_auto_print_receipts_v1';
  static const String hardwareScannerEnabledKey = 'velapos_hardware_scanner_enabled_v1';
  static const String pendingSyncKey = 'velapos_prefs_pending_sync_v1';
  static const String lastSyncedAtKey = 'velapos_prefs_last_synced_at_v1';

  int _syncSeq = 0;
  String? _activeSessionUserId;
  bool _touchedTheme = false;
  bool _touchedLocale = false;
  bool _touchedDensity = false;
  bool _touchedHaptics = false;
  bool _touchedScanBeep = false;
  bool _touchedAutoPrint = false;
  bool _touchedHardwareScanner = false;

  /// Reads all persisted Vela POS preferences from [SharedPreferences] synchronously
  /// once an instance is obtained (used by `main()` before `runApp`).
  static PosPreferencesState readFromSharedPreferences(SharedPreferences prefs) {
    final rawSyncedAt = prefs.getString(lastSyncedAtKey)?.trim();
    return PosPreferencesState(
      themeMode: AppThemePreference.fromApi(prefs.getString(themeKey)),
      locale: AppLocaleCode.fromApi(prefs.getString(localeKey)),
      compactDensity: prefs.getBool(compactDensityKey) ?? false,
      hapticsEnabled: prefs.getBool(hapticsEnabledKey) ?? true,
      scanBeepEnabled: prefs.getBool(scanBeepEnabledKey) ?? true,
      autoPrintReceipts: prefs.getBool(autoPrintReceiptsKey) ?? true,
      hardwareScannerEnabled: prefs.getBool(hardwareScannerEnabledKey) ?? true,
      hasPendingServerSync: prefs.getBool(pendingSyncKey) ?? false,
      lastSyncedAtIso: (rawSyncedAt != null && rawSyncedAt.isNotEmpty) ? rawSyncedAt : null,
    );
  }

  @override
  PosPreferencesState build() {
    _syncSeq = 0;
    _activeSessionUserId = null;
    _touchedTheme = false;
    _touchedLocale = false;
    _touchedDensity = false;
    _touchedHaptics = false;
    _touchedScanBeep = false;
    _touchedAutoPrint = false;
    _touchedHardwareScanner = false;

    final preloaded = ref.watch(preloadedPosPreferencesProvider);
    var initial = preloaded ?? const PosPreferencesState();

    ref.listen<AsyncValue<StaffSession?>>(staffAuthControllerProvider, _onAuthStateChanged);

    final currentSession = ref.read(staffAuthControllerProvider).asData?.value;
    if (currentSession != null && currentSession.isStaff) {
      _activeSessionUserId = currentSession.userId;
      if (initial.hasPendingServerSync) {
        Future<void>.microtask(_flushPendingServerSync);
      } else if (currentSession.preferences != null) {
        initial = _mergeServerPreferences(initial, currentSession.preferences!);
        if (preloaded != null) {
          final mergedToPersist = initial;
          Future<void>.microtask(() => _persistSyncedFields(mergedToPersist));
        }
      }
    }

    if (preloaded == null) {
      Future<void>.microtask(_hydrateLocalAndReconcile);
    }

    return initial;
  }

  PosPreferencesState _mergeServerPreferences(
    PosPreferencesState base,
    StaffServerPreferences serverPrefs,
  ) {
    return base.copyWith(
      themeMode: serverPrefs.themeMode,
      locale: serverPrefs.locale,
      compactDensity: serverPrefs.isCompact,
      isSyncing: false,
      hasPendingServerSync: false,
      lastSyncedAtIso: serverPrefs.updatedAt ?? base.lastSyncedAtIso,
      clearError: true,
    );
  }

  void _onAuthStateChanged(AsyncValue<StaffSession?>? previous, AsyncValue<StaffSession?> next) {
    final prevSession = previous?.asData?.value;
    final nextSession = next.asData?.value;

    if (nextSession == null || !nextSession.isStaff) {
      if (prevSession != null) {
        _activeSessionUserId = null;
        if (state.hasPendingServerSync || state.isSyncing || state.errorMessage != null) {
          state = state.copyWith(isSyncing: false, hasPendingServerSync: false, clearError: true);
          unawaited(_persistPendingSyncFlag(false));
        }
      }
      return;
    }

    final switchedUser = _activeSessionUserId != null && _activeSessionUserId != nextSession.userId;
    _activeSessionUserId = nextSession.userId;

    if (switchedUser && state.hasPendingServerSync) {
      state = state.copyWith(hasPendingServerSync: false, clearError: true);
      unawaited(_persistPendingSyncFlag(false));
    }

    if (!switchedUser && state.hasPendingServerSync) {
      unawaited(_flushPendingServerSync());
      return;
    }

    final serverPrefs = nextSession.preferences;
    if (serverPrefs != null && !state.isSyncing) {
      final merged = _mergeServerPreferences(state, serverPrefs);
      if (merged != state) {
        state = merged;
        unawaited(_persistSyncedFields(merged));
      }
    }
  }

  Future<void> _hydrateLocalAndReconcile() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      if (!ref.mounted) return;
      final local = readFromSharedPreferences(prefs);
      final currentSession = ref.read(staffAuthControllerProvider).asData?.value;
      final hasStaffSession = currentSession != null && currentSession.isStaff;

      var next = state.copyWith(
        hapticsEnabled: _touchedHaptics ? state.hapticsEnabled : local.hapticsEnabled,
        scanBeepEnabled: _touchedScanBeep ? state.scanBeepEnabled : local.scanBeepEnabled,
        autoPrintReceipts: _touchedAutoPrint ? state.autoPrintReceipts : local.autoPrintReceipts,
        hardwareScannerEnabled: _touchedHardwareScanner
            ? state.hardwareScannerEnabled
            : local.hardwareScannerEnabled,
        lastSyncedAtIso: state.lastSyncedAtIso ?? local.lastSyncedAtIso,
      );

      final userEditedSyncedField = _touchedTheme || _touchedLocale || _touchedDensity;
      if (local.hasPendingServerSync && !userEditedSyncedField) {
        next = next.copyWith(
          themeMode: local.themeMode,
          locale: local.locale,
          compactDensity: local.compactDensity,
          hasPendingServerSync: true,
        );
        state = next;
        if (hasStaffSession) {
          await _flushPendingServerSync();
        }
        return;
      }

      if (hasStaffSession && currentSession.preferences != null && !userEditedSyncedField) {
        next = _mergeServerPreferences(next, currentSession.preferences!);
        state = next;
        await _persistSyncedFields(next);
        return;
      }

      next = next.copyWith(
        themeMode: _touchedTheme ? state.themeMode : local.themeMode,
        locale: _touchedLocale ? state.locale : local.locale,
        compactDensity: _touchedDensity ? state.compactDensity : local.compactDensity,
      );
      if (next != state) {
        state = next;
      }
    } catch (_) {
      // Keep safe defaults when SharedPreferences is unavailable in headless widget tests.
    }
  }

  Future<void> setThemeMode(AppThemePreference mode) async {
    _touchedTheme = true;
    final sendFull = state.hasPendingServerSync || state.isSyncing;
    final next = state.copyWith(themeMode: mode, clearError: true);
    state = next;
    await _persistValue((SharedPreferences prefs) => prefs.setString(themeKey, mode.apiValue));
    await _syncPatchIfAuthenticated(
      patch: sendFull ? _fullSyncedPayload(next) : <String, Object?>{'themeMode': mode.apiValue},
    );
  }

  Future<void> setLocale(AppLocaleCode locale) async {
    _touchedLocale = true;
    final sendFull = state.hasPendingServerSync || state.isSyncing;
    final next = state.copyWith(locale: locale, clearError: true);
    state = next;
    await _persistValue((SharedPreferences prefs) => prefs.setString(localeKey, locale.apiValue));
    await _syncPatchIfAuthenticated(
      patch: sendFull ? _fullSyncedPayload(next) : <String, Object?>{'locale': locale.apiValue},
    );
  }

  Future<void> setCompactDensity(bool compact) async {
    _touchedDensity = true;
    final sendFull = state.hasPendingServerSync || state.isSyncing;
    final next = state.copyWith(compactDensity: compact, clearError: true);
    state = next;
    await _persistValue((SharedPreferences prefs) => prefs.setBool(compactDensityKey, compact));
    await _syncPatchIfAuthenticated(
      patch: sendFull
          ? _fullSyncedPayload(next)
          : <String, Object?>{'tableDensity': next.tableDensityApiValue},
    );
  }

  Future<void> setHapticsEnabled(bool enabled) async {
    _touchedHaptics = true;
    state = state.copyWith(hapticsEnabled: enabled);
    await _persistValue((SharedPreferences prefs) => prefs.setBool(hapticsEnabledKey, enabled));
  }

  Future<void> setScanBeepEnabled(bool enabled) async {
    _touchedScanBeep = true;
    state = state.copyWith(scanBeepEnabled: enabled);
    await _persistValue((SharedPreferences prefs) => prefs.setBool(scanBeepEnabledKey, enabled));
  }

  Future<void> setAutoPrintReceipts(bool enabled) async {
    _touchedAutoPrint = true;
    state = state.copyWith(autoPrintReceipts: enabled);
    await _persistValue((SharedPreferences prefs) => prefs.setBool(autoPrintReceiptsKey, enabled));
  }

  Future<void> setHardwareScannerEnabled(bool enabled) async {
    _touchedHardwareScanner = true;
    state = state.copyWith(hardwareScannerEnabled: enabled);
    await _persistValue(
      (SharedPreferences prefs) => prefs.setBool(hardwareScannerEnabledKey, enabled),
    );
  }

  /// Pulls server-persisted preferences from `GET /api/v1/users/me/preferences`,
  /// or flushes pending offline edits via `PATCH /api/v1/users/me/preferences` first
  /// when [PosPreferencesState.hasPendingServerSync] is true.
  Future<void> syncPreferencesFromServer() async {
    final session = ref.read(staffAuthControllerProvider).asData?.value;
    if (session == null || !session.isStaff) {
      return;
    }
    if (state.hasPendingServerSync) {
      await _flushPendingServerSync();
      return;
    }

    final seq = ++_syncSeq;
    state = state.copyWith(isSyncing: true, clearError: true);
    try {
      final response = await ref
          .read(posApiClientProvider)
          .get<Map<String, dynamic>>('/api/v1/users/me/preferences');
      if (!ref.mounted || seq != _syncSeq) return;
      final serverPrefs = StaffServerPreferences.fromJson(
        response.data ?? const <String, dynamic>{},
      );
      final merged = _mergeServerPreferences(state, serverPrefs);
      state = merged;
      await _persistSyncedFields(merged);
      if (ref.mounted) {
        ref.read(staffAuthControllerProvider.notifier).applySyncedPreferences(serverPrefs);
      }
    } on PosApiException catch (err) {
      if (!ref.mounted || seq != _syncSeq) return;
      state = state.copyWith(
        isSyncing: false,
        errorMessage: err.isNetworkOffline ? null : err.message,
        clearError: err.isNetworkOffline,
      );
    } catch (_) {
      if (!ref.mounted || seq != _syncSeq) return;
      state = state.copyWith(
        isSyncing: false,
        errorMessage: 'Unable to sync preferences right now.',
      );
    }
  }

  void clearError() {
    if (state.errorMessage == null) return;
    state = state.copyWith(clearError: true);
  }

  Map<String, Object?> _fullSyncedPayload(PosPreferencesState source) => <String, Object?>{
    'themeMode': source.themeMode.apiValue,
    'locale': source.locale.apiValue,
    'tableDensity': source.tableDensityApiValue,
  };

  Future<void> _flushPendingServerSync() async {
    if (!ref.mounted || !state.hasPendingServerSync) return;
    await _syncPatchIfAuthenticated(patch: _fullSyncedPayload(state));
  }

  Future<void> _syncPatchIfAuthenticated({required Map<String, Object?> patch}) async {
    final session = ref.read(staffAuthControllerProvider).asData?.value;
    if (session == null || !session.isStaff) {
      return;
    }

    final seq = ++_syncSeq;
    state = state.copyWith(isSyncing: true, clearError: true);

    try {
      final response = await ref
          .read(posApiClientProvider)
          .patch<Map<String, dynamic>>('/api/v1/users/me/preferences', data: patch);
      if (!ref.mounted || seq != _syncSeq) return;
      final serverPrefs = StaffServerPreferences.fromJson(
        response.data ?? const <String, dynamic>{},
      );
      final merged = _mergeServerPreferences(state, serverPrefs);
      state = merged;
      await _persistSyncedFields(merged);
      if (ref.mounted) {
        ref.read(staffAuthControllerProvider.notifier).applySyncedPreferences(serverPrefs);
      }
    } on PosApiException catch (err) {
      if (!ref.mounted || seq != _syncSeq) return;
      if (err.isNetworkOffline) {
        state = state.copyWith(isSyncing: false, hasPendingServerSync: true, clearError: true);
        await _persistPendingSyncFlag(true);
      } else {
        state = state.copyWith(isSyncing: false, errorMessage: err.message);
      }
    } catch (_) {
      if (!ref.mounted || seq != _syncSeq) return;
      state = state.copyWith(
        isSyncing: false,
        errorMessage: 'Unable to save preferences to server.',
      );
    }
  }

  Future<void> _persistValue(Future<bool> Function(SharedPreferences prefs) writer) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      await writer(prefs);
    } catch (_) {
      // Non-fatal local persistence error.
    }
  }

  Future<void> _persistPendingSyncFlag(bool pending) async {
    await _persistValue((SharedPreferences prefs) => prefs.setBool(pendingSyncKey, pending));
  }

  Future<void> _persistSyncedFields(PosPreferencesState value) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString(themeKey, value.themeMode.apiValue);
      await prefs.setString(localeKey, value.locale.apiValue);
      await prefs.setBool(compactDensityKey, value.compactDensity);
      await prefs.setBool(pendingSyncKey, value.hasPendingServerSync);
      if (value.lastSyncedAtIso != null && value.lastSyncedAtIso!.isNotEmpty) {
        await prefs.setString(lastSyncedAtKey, value.lastSyncedAtIso!);
      }
    } catch (_) {
      // Non-fatal local persistence error.
    }
  }
}

final posPreferencesProvider = NotifierProvider<PosPreferencesController, PosPreferencesState>(
  PosPreferencesController.new,
);
