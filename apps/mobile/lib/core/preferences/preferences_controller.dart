import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../features/auth/domain/auth_models.dart';
import '../../features/auth/presentation/auth_controller.dart';
import '../di/core_providers.dart';
import '../errors/app_failure.dart';
import '../l10n/app_l10n.dart';
import 'preferences_models.dart';

/// Server-synced theme & locale state hydrated from [AuthController] and `/api/v1/portal/me`.
class PreferencesController extends Notifier<AppPreferencesState> {
  AppPreferencesState _lastConfirmed = const AppPreferencesState();
  int _requestSeq = 0;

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

    if (hydration == null) {
      _lastConfirmed = const AppPreferencesState();
      return _lastConfirmed;
    }

    final portalPrefs = hydration.portalPrefs;
    final hydrated = portalPrefs != null
        ? AppPreferencesState(themeMode: portalPrefs.themeMode, locale: portalPrefs.locale)
        : const AppPreferencesState();
    _lastConfirmed = hydrated;
    return hydrated;
  }

  /// Hydrates preferences returned by `GET /api/v1/portal/me` without clobbering
  /// an active optimistic update or triggering redundant rebuilds.
  void hydrateFromPortalProfile(PortalPreferences prefs) {
    if (state.isUpdating) {
      return;
    }
    if (state.themeMode == prefs.themeMode && state.locale == prefs.locale) {
      return;
    }
    final next = AppPreferencesState(themeMode: prefs.themeMode, locale: prefs.locale);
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

    final session = ref.read(authControllerProvider).asData?.value;
    if (session == null) {
      final localState = AppPreferencesState(themeMode: nextTheme, locale: nextLocale);
      _lastConfirmed = localState;
      state = localState;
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
      final confirmed = AppPreferencesState(themeMode: updated.themeMode, locale: updated.locale);
      _lastConfirmed = confirmed;
      state = confirmed;
      authNotifier.applySyncedPortalPreferences(updated);
      return true;
    } on AppFailure catch (failure) {
      if (!ref.mounted || seq != _requestSeq) {
        return false;
      }
      final activeL10n = AppL10n.forLocale(_lastConfirmed.locale);
      state = _lastConfirmed.copyWith(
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
      state = _lastConfirmed.copyWith(isUpdating: false, errorMessage: fallback, clearError: false);
      return false;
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
