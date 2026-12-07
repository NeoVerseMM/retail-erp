import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/di/core_providers.dart';
import '../../../core/errors/app_failure.dart';
import '../../../core/l10n/app_l10n.dart';
import '../../../core/logging/app_logger.dart';
import '../../../core/network/network_connectivity.dart';
import '../../../core/preferences/preferences_models.dart';
import '../../portal/presentation/portal_invoice_filter.dart';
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

/// Holds the structured [AppFailure] for the latest inline auth action so
/// [LoginScreen] can localize messages dynamically across `EN` / `MY` and surface `requestId`.
class AuthActionFailureNotifier extends Notifier<AppFailure?> {
  @override
  AppFailure? build() => null;

  void setFailure(AppFailure? failure) {
    state = failure;
  }

  void clear() {
    state = null;
  }
}

final authActionFailureProvider = NotifierProvider<AuthActionFailureNotifier, AppFailure?>(
  AuthActionFailureNotifier.new,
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
    } on UnauthorizedFailure {
      await ref.read(tokenStorageProvider).clearTokens();
      return null;
    } on ForbiddenFailure {
      await ref.read(tokenStorageProvider).clearTokens();
      return null;
    }
  }

  Future<void> retryRestore() async {
    ref.read(authActionErrorProvider.notifier).clear();
    ref.read(authActionFailureProvider.notifier).clear();
    state = const AsyncLoading<AuthSession?>();
    final nextState = await AsyncValue.guard(_restoreSessionSafe);
    if (!ref.mounted) {
      return;
    }
    state = nextState;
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

  void _clearCustomerSessionArtifacts() {
    ref.read(appLoggerProvider).clear();
    ref.read(networkConnectivityProvider.notifier).reset();
    ref.invalidate(portalInvoiceFilterProvider);
  }

  Future<void> logout() async {
    ref.read(authBusyProvider.notifier).setBusy(true);
    ref.read(authActionErrorProvider.notifier).clear();
    ref.read(authActionFailureProvider.notifier).clear();
    try {
      await ref.read(authRepositoryProvider).logout();
    } finally {
      await ref.read(tokenStorageProvider).clearTokens();
      if (ref.mounted) {
        _clearCustomerSessionArtifacts();
        state = const AsyncData<AuthSession?>(null);
        ref.read(authBusyProvider.notifier).setBusy(false);
      }
    }
  }

  void handleSessionExpired() {
    final current = state.asData?.value;
    final activeLocale = current?.portalPreferences?.locale ?? AppLocaleCode.en;
    _clearCustomerSessionArtifacts();
    ref.read(authActionFailureProvider.notifier).clear();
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
    ref.read(authActionFailureProvider.notifier).clear();
  }

  Future<bool> _runAuthTransition(Future<AuthSession> Function() action) async {
    final busyNotifier = ref.read(authBusyProvider.notifier);
    final errorNotifier = ref.read(authActionErrorProvider.notifier);
    final failureNotifier = ref.read(authActionFailureProvider.notifier);
    busyNotifier.setBusy(true);
    errorNotifier.clear();
    failureNotifier.clear();
    try {
      final session = await action();
      if (session.actorType != AppActorType.customer) {
        await ref.read(authRepositoryProvider).logout();
        await ref.read(tokenStorageProvider).clearTokens();
        if (ref.mounted) {
          const staffForbidden = ForbiddenFailure(
            message: 'This mobile app is for customers only. Staff and administrators must sign in through the web portal.',
            code: 'CUSTOMER_ONLY_MOBILE_APP',
            errorCode: 'CUSTOMER_ONLY_MOBILE_APP',
          );
          failureNotifier.setFailure(staffForbidden);
          errorNotifier.setError(staffForbidden.message);
          state = const AsyncData<AuthSession?>(null);
        }
        return false;
      }
      if (ref.mounted) {
        state = AsyncData<AuthSession?>(session);
      }
      return true;
    } on AppFailure catch (failure) {
      if (ref.mounted) {
        failureNotifier.setFailure(failure);
        errorNotifier.setError(failure.message);
      }
      return false;
    } catch (_) {
      if (ref.mounted) {
        errorNotifier.setError(AppL10n.en.authFailedFallback);
      }
      return false;
    } finally {
      if (ref.mounted) {
        busyNotifier.setBusy(false);
      }
    }
  }
}

final authControllerProvider = AsyncNotifierProvider<AuthController, AuthSession?>(
  AuthController.new,
  retry: (_, _) => null,
);
