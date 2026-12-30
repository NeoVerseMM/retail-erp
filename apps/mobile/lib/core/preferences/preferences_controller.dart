import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../features/auth/domain/auth_models.dart';
import '../../features/auth/presentation/auth_controller.dart';
import '../di/core_providers.dart';
import '../errors/app_failure.dart';
import '../l10n/app_l10n.dart';
import 'preferences_models.dart';

typedef PreferencesStorageFactory = Future<SharedPreferences> Function();

const String customerThemePrefsKey = 'vela_customer_theme_v1';
const String customerLocalePrefsKey = 'vela_customer_locale_v1';
const String customerHideBalancesPrefsKey = 'vela_customer_hide_balances_v1';
const String customerHapticsPrefsKey = 'vela_customer_haptics_v1';

final preferencesStorageFactoryProvider = Provider<PreferencesStorageFactory>(
  (ref) => SharedPreferences.getInstance,
);

/// Device-persisted + server-synced preference controller for Vela Customer App.
///
/// - `themeMode` and `locale` sync with `PATCH /api/v1/portal/me/preferences`
///   when signed in and persist locally in [SharedPreferences] so cold starts,
///   pre-auth screens, and offline launches keep the customer's choices.
/// - `hideBalances` and `hapticsEnabled` persist per device in [SharedPreferences].
class PreferencesController extends Notifier<AppPreferencesState> {
  AppPreferencesState _lastConfirmed = const AppPreferencesState();
  AppThemePreference? _cachedThemeMode;
  AppLocaleCode? _cachedLocale;
  bool _cachedHideBalances = false;
  bool _cachedHapticsEnabled = true;
  bool _hasLoadedLocal = false;

  int _requestSeq = 0;
  int _themeLocaleMutationSeq = 0;
  int _hideBalancesMutationSeq = 0;
  int _hapticsMutationSeq = 0;
  Future<void>? _localHydrationFuture;

  @override
  AppPreferencesState build() {
    final hydration = ref.watch(
      authControllerProvider.select((async) {
        final session = async.asData?.value;
        if (session == null || session.actorType != AppActorType.customer) {
          return null;
        }
        return (
          userId: session.user.id,
          tenantId: session.tenant?.id,
          portalPrefs: session.portalPreferences,
        );
      }),
    );

    final portalPrefs = hydration?.portalPrefs;
    final hasServerPortalPrefs = portalPrefs != null;

    final resolvedTheme = portalPrefs?.themeMode ?? _cachedThemeMode ?? AppThemePreference.system;
    final resolvedLocale = portalPrefs?.locale ?? _cachedLocale ?? AppLocaleCode.en;

    if (hasServerPortalPrefs) {
      _cachedThemeMode = portalPrefs.themeMode;
      _cachedLocale = portalPrefs.locale;
      _themeLocaleMutationSeq++;
    }

    final initial = AppPreferencesState(
      themeMode: resolvedTheme,
      locale: resolvedLocale,
      hideBalances: _cachedHideBalances,
      hapticsEnabled: _cachedHapticsEnabled,
    );
    _lastConfirmed = initial;

    if (!_hasLoadedLocal) {
      final capturedThemeSeq = _themeLocaleMutationSeq;
      final capturedHideSeq = _hideBalancesMutationSeq;
      final capturedHapticsSeq = _hapticsMutationSeq;
      _localHydrationFuture = Future<void>.microtask(
        () => _loadLocalPreferences(
          hasServerPortalPrefs: hasServerPortalPrefs,
          capturedThemeSeq: capturedThemeSeq,
          capturedHideSeq: capturedHideSeq,
          capturedHapticsSeq: capturedHapticsSeq,
        ),
      );
    }

    if (hasServerPortalPrefs) {
      Future<void>.microtask(
        () => _persistThemeAndLocale(portalPrefs.themeMode, portalPrefs.locale),
      );
    }

    return initial;
  }

  /// Awaits the initial [SharedPreferences] hydration pass (useful in tests).
  Future<void> ensureLocalPreferencesLoaded() async {
    final pending = _localHydrationFuture;
    if (pending != null) {
      await pending;
    }
  }

  Future<SharedPreferences?> _tryGetPrefs() async {
    try {
      final factory = ref.read(preferencesStorageFactoryProvider);
      return await factory();
    } catch (_) {
      return null;
    }
  }

  Future<void> _loadLocalPreferences({
    required bool hasServerPortalPrefs,
    required int capturedThemeSeq,
    required int capturedHideSeq,
    required int capturedHapticsSeq,
  }) async {
    final prefs = await _tryGetPrefs();
    if (!ref.mounted) {
      return;
    }
    _hasLoadedLocal = true;
    if (prefs == null) {
      return;
    }

    final storedThemeRaw = prefs.getString(customerThemePrefsKey);
    final storedLocaleRaw = prefs.getString(customerLocalePrefsKey);
    final storedHideBalances = prefs.getBool(customerHideBalancesPrefsKey);
    final storedHaptics = prefs.getBool(customerHapticsPrefsKey);

    var nextTheme = state.themeMode;
    var nextLocale = state.locale;
    var nextHideBalances = state.hideBalances;
    var nextHaptics = state.hapticsEnabled;

    final canApplyThemeLocale =
        !hasServerPortalPrefs && !state.isUpdating && capturedThemeSeq == _themeLocaleMutationSeq;
    if (canApplyThemeLocale) {
      if (storedThemeRaw != null && storedThemeRaw.trim().isNotEmpty) {
        nextTheme = AppThemePreference.fromApi(storedThemeRaw);
        _cachedThemeMode = nextTheme;
      }
      if (storedLocaleRaw != null && storedLocaleRaw.trim().isNotEmpty) {
        nextLocale = AppLocaleCode.fromApi(storedLocaleRaw);
        _cachedLocale = nextLocale;
      }
    }

    if (capturedHideSeq == _hideBalancesMutationSeq && storedHideBalances != null) {
      nextHideBalances = storedHideBalances;
      _cachedHideBalances = storedHideBalances;
    }

    if (capturedHapticsSeq == _hapticsMutationSeq && storedHaptics != null) {
      nextHaptics = storedHaptics;
      _cachedHapticsEnabled = storedHaptics;
    }

    final updated = state.copyWith(
      themeMode: nextTheme,
      locale: nextLocale,
      hideBalances: nextHideBalances,
      hapticsEnabled: nextHaptics,
    );
    _lastConfirmed = _lastConfirmed.copyWith(
      themeMode: canApplyThemeLocale ? nextTheme : _lastConfirmed.themeMode,
      locale: canApplyThemeLocale ? nextLocale : _lastConfirmed.locale,
      hideBalances: nextHideBalances,
      hapticsEnabled: nextHaptics,
    );

    if (updated != state) {
      state = updated;
    }
  }

  Future<void> _persistThemeAndLocale(AppThemePreference themeMode, AppLocaleCode locale) async {
    final prefs = await _tryGetPrefs();
    if (prefs == null) {
      return;
    }
    try {
      await prefs.setString(customerThemePrefsKey, themeMode.apiValue);
      await prefs.setString(customerLocalePrefsKey, locale.apiValue);
    } catch (_) {
      // Best-effort local cache; server state remains authoritative.
    }
  }

  /// Hydrates preferences returned by `GET /api/v1/portal/me` without clobbering
  /// an active optimistic update or resetting device-only preferences.
  void hydrateFromPortalProfile(PortalPreferences prefs) {
    if (state.isUpdating) {
      return;
    }
    _cachedThemeMode = prefs.themeMode;
    _cachedLocale = prefs.locale;
    _themeLocaleMutationSeq++;
    Future<void>.microtask(() => _persistThemeAndLocale(prefs.themeMode, prefs.locale));

    if (state.themeMode == prefs.themeMode && state.locale == prefs.locale) {
      return;
    }
    final next = state.copyWith(
      themeMode: prefs.themeMode,
      locale: prefs.locale,
      isUpdating: false,
      clearError: true,
    );
    _lastConfirmed = next;
    state = next;
    ref.read(authControllerProvider.notifier).applySyncedPortalPreferences(prefs);
  }

  Future<bool> updatePreferences({AppThemePreference? themeMode, AppLocaleCode? locale}) async {
    if (themeMode == null && locale == null) {
      return true;
    }
    final nextTheme = themeMode ?? state.themeMode;
    final nextLocale = locale ?? state.locale;
    if (nextTheme == state.themeMode && nextLocale == state.locale && state.errorMessage == null) {
      return true;
    }

    _themeLocaleMutationSeq++;

    final session = ref.read(authControllerProvider).asData?.value;
    if (session == null) {
      _cachedThemeMode = nextTheme;
      _cachedLocale = nextLocale;
      final localState = state.copyWith(
        themeMode: nextTheme,
        locale: nextLocale,
        isUpdating: false,
        clearError: true,
      );
      _lastConfirmed = localState;
      state = localState;
      await _persistThemeAndLocale(nextTheme, nextLocale);
      return true;
    }

    final seq = ++_requestSeq;
    final repo = ref.read(preferencesRepositoryProvider);
    final authNotifier = ref.read(authControllerProvider.notifier);

    state = state.copyWith(
      themeMode: nextTheme,
      locale: nextLocale,
      isUpdating: true,
      clearError: true,
    );

    try {
      final updated = await repo.updatePortalPreferences(themeMode: themeMode, locale: locale);
      if (!ref.mounted || seq != _requestSeq) {
        return false;
      }
      _cachedThemeMode = updated.themeMode;
      _cachedLocale = updated.locale;
      final confirmed = state.copyWith(
        themeMode: updated.themeMode,
        locale: updated.locale,
        isUpdating: false,
        clearError: true,
      );
      _lastConfirmed = confirmed;
      state = confirmed;
      authNotifier.applySyncedPortalPreferences(updated);
      await _persistThemeAndLocale(updated.themeMode, updated.locale);
      return true;
    } on AppFailure catch (failure) {
      if (!ref.mounted || seq != _requestSeq) {
        return false;
      }
      final activeL10n = AppL10n.forLocale(_lastConfirmed.locale);
      state = state.copyWith(
        themeMode: _lastConfirmed.themeMode,
        locale: _lastConfirmed.locale,
        isUpdating: false,
        errorMessage: failure.localizedMessage(
          activeL10n,
          fallback: activeL10n.preferencesSaveErrorFallback,
        ),
        errorRequestId: extractErrorRequestId(failure),
      );
      return false;
    } catch (_) {
      if (!ref.mounted || seq != _requestSeq) {
        return false;
      }
      final fallback = AppL10n.forLocale(_lastConfirmed.locale).preferencesSaveErrorFallback;
      state = state.copyWith(
        themeMode: _lastConfirmed.themeMode,
        locale: _lastConfirmed.locale,
        isUpdating: false,
        errorMessage: fallback,
        clearError: false,
      );
      return false;
    }
  }

  /// Toggles device-local balance masking on Overview and persists to [SharedPreferences].
  Future<void> toggleHideBalances() => setHideBalances(!state.hideBalances);

  /// Sets device-local balance masking on Overview and persists to [SharedPreferences].
  Future<void> setHideBalances(bool hidden) async {
    _hideBalancesMutationSeq++;
    _cachedHideBalances = hidden;
    _lastConfirmed = _lastConfirmed.copyWith(hideBalances: hidden);
    state = state.copyWith(hideBalances: hidden);

    final prefs = await _tryGetPrefs();
    if (prefs == null) {
      return;
    }
    try {
      await prefs.setBool(customerHideBalancesPrefsKey, hidden);
    } catch (_) {
      // Best-effort local persistence.
    }
  }

  /// Sets device-local haptic feedback preference and persists to [SharedPreferences].
  Future<void> setHapticsEnabled(bool enabled) async {
    _hapticsMutationSeq++;
    _cachedHapticsEnabled = enabled;
    _lastConfirmed = _lastConfirmed.copyWith(hapticsEnabled: enabled);
    state = state.copyWith(hapticsEnabled: enabled);

    final prefs = await _tryGetPrefs();
    if (prefs == null) {
      return;
    }
    try {
      await prefs.setBool(customerHapticsPrefsKey, enabled);
    } catch (_) {
      // Best-effort local persistence.
    }
  }

  void clearError() {
    if (state.errorMessage == null) {
      return;
    }
    state = state.copyWith(clearError: true);
  }
}

final preferencesControllerProvider = NotifierProvider<PreferencesController, AppPreferencesState>(
  PreferencesController.new,
);
