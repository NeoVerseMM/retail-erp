import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/di/core_providers.dart';
import '../../../core/errors/app_failure.dart';
import '../../../core/l10n/app_l10n.dart';
import '../../../core/preferences/preferences_models.dart';
import '../domain/auth_models.dart';

/// Holds transient inline auth errors so failed sign-ins do not unmount [LoginScreen].
class AuthActionErrorNotifier extends Notifier<String?> {
  @override
  String? build() => null;

  void setError(String? message) {
    state = message;
  }

  void clear() {
    state = null;
  }
}

final authActionErrorProvider = NotifierProvider<AuthActionErrorNotifier, String?>(
  AuthActionErrorNotifier.new,
);

/// Tracks active login/logout transitions without putting [AuthController]
/// back into `AsyncLoading` (which would trigger router splash flickers).
class AuthBusyNotifier extends Notifier<bool> {
  @override
  bool build() => false;

  void setBusy(bool value) {
    state = value;
  }
}

final authBusyProvider = NotifierProvider<AuthBusyNotifier, bool>(AuthBusyNotifier.new);

class AuthController extends AsyncNotifier<AuthSession?> {
  @override
  Future<AuthSession?> build() async {
    final dispatcher = ref.read(sessionExpiredDispatcherProvider);
    dispatcher.setListener(handleSessionExpired);
    ref.onDispose(() {
      dispatcher.setListener(null);
    });
    return _restoreSessionSafe();
  }

  Future<AuthSession?> _restoreSessionSafe() async {
    final repo = ref.read(authRepositoryProvider);
    try {
      return await repo.restoreSession();
    } on AppFailure {
      return null;
    }
  }

  Future<void> retryRestore() async {
    ref.read(authActionErrorProvider.notifier).clear();
    state = const AsyncLoading<AuthSession?>();
    state = AsyncData<AuthSession?>(await _restoreSessionSafe());
  }

  Future<bool> portalLogin({required String phone, required String passcode}) async {
    final tenantCode = ref.read(appConfigProvider).tenantCode;
    return _runAuthTransition(() async {
      final session = await ref
          .read(authRepositoryProvider)
          .portalLogin(tenantCode: tenantCode, phone: phone, passcode: passcode);
      return session;
    });
  }

  Future<void> logout() async {
    ref.read(authBusyProvider.notifier).setBusy(true);
    ref.read(authActionErrorProvider.notifier).clear();
    try {
      await ref.read(authRepositoryProvider).logout();
    } finally {
      state = const AsyncData<AuthSession?>(null);
      ref.read(authBusyProvider.notifier).setBusy(false);
    }
  }

  void handleSessionExpired() {
    final current = state.asData?.value;
    final activeLocale = current?.portalPreferences?.locale ?? AppLocaleCode.en;
    ref
        .read(authActionErrorProvider.notifier)
        .setError(AppL10n.forLocale(activeLocale).sessionExpiredMessage);
    state = const AsyncData<AuthSession?>(null);
  }

  void applySyncedPortalPreferences(PortalPreferences preferences) {
    final current = state.asData?.value;
    if (current == null || current.actorType != AppActorType.customer) {
      return;
    }
    state = AsyncData<AuthSession?>(current.copyWith(portalPreferences: preferences));
  }

  void clearError() {
    ref.read(authActionErrorProvider.notifier).clear();
  }

  Future<bool> _runAuthTransition(Future<AuthSession> Function() action) async {
    final busyNotifier = ref.read(authBusyProvider.notifier);
    final errorNotifier = ref.read(authActionErrorProvider.notifier);
    busyNotifier.setBusy(true);
    errorNotifier.clear();
    try {
      final session = await action();
      if (session.actorType != AppActorType.customer) {
        await ref.read(authRepositoryProvider).logout();
        errorNotifier.setError(
          'This mobile app is for customers only. Staff and administrators must sign in through the web portal.',
        );
        state = const AsyncData<AuthSession?>(null);
        return false;
      }
      state = AsyncData<AuthSession?>(session);
      return true;
    } on AppFailure catch (failure) {
      errorNotifier.setError(failure.message);
      return false;
    } catch (_) {
      errorNotifier.setError('Authentication failed. Please verify your details and try again.');
      return false;
    } finally {
      busyNotifier.setBusy(false);
    }
  }
}

final authControllerProvider = AsyncNotifierProvider<AuthController, AuthSession?>(
  AuthController.new,
);
