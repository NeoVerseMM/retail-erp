import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:vela_mobile_core/logging/vela_api_log_store.dart';

import '../../../core/di/core_providers.dart';
import '../../../core/errors/app_failure.dart';
import '../../../core/l10n/app_l10n.dart';
import '../../../core/logging/app_logger.dart';
import '../../../core/network/network_connectivity.dart';
import '../../../core/preferences/preferences_models.dart';
import '../../../core/security/shop_wallet_store.dart';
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

/// Holds transient non-error notices (e.g., portal access successfully deactivated).
class AuthActionNoticeNotifier extends Notifier<String?> {
  @override
  String? build() => null;

  void setNotice(String? message) {
    state = message;
  }

  void clear() {
    state = null;
  }
}

final authActionNoticeProvider = NotifierProvider<AuthActionNoticeNotifier, String?>(
  AuthActionNoticeNotifier.new,
);

/// Tracks active login/logout/shop-switch transitions without putting [AuthController]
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
      final session = await repo.restoreSession();
      if (session != null && session.actorType == AppActorType.customer && ref.mounted) {
        final fallbackCode = ref.read(appConfigProvider).tenantCode;
        await ref
            .read(shopWalletControllerProvider.notifier)
            .recordSignedInShop(session, fallbackTenantCode: fallbackCode);
      }
      return session;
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
    ref.read(authActionNoticeProvider.notifier).clear();
    state = const AsyncLoading<AuthSession?>();
    final nextState = await AsyncValue.guard(_restoreSessionSafe);
    if (!ref.mounted) {
      return;
    }
    state = nextState;
  }

  Future<bool> portalLogin({
    String? tenantCode,
    required String phone,
    required String passcode,
  }) async {
    final config = ref.read(appConfigProvider);
    final resolvedTenantCode = config.isWhiteLabelLocked
        ? config.effectiveLockedTenantCode
        : (tenantCode != null && tenantCode.trim().isNotEmpty
              ? tenantCode.trim().toUpperCase()
              : config.tenantCode.trim().toUpperCase());

    return _runAuthTransition(() async {
      final session = await ref
          .read(authRepositoryProvider)
          .portalLogin(tenantCode: resolvedTenantCode, phone: phone, passcode: passcode);
      if (session.actorType == AppActorType.customer && ref.mounted) {
        await ref
            .read(shopWalletControllerProvider.notifier)
            .recordSignedInShop(session, fallbackTenantCode: resolvedTenantCode);
      }
      return session;
    });
  }

  /// Switches the active Vela session to another linked shop in the customer's wallet.
  /// Preserves the outgoing shop's tokens in its isolated Keychain slot and clears all
  /// active in-memory session artifacts so no cross-tenant state leaks.
  Future<bool> switchToLinkedShop(String tenantCode) async {
    final targetCode = tenantCode.trim().toUpperCase();
    if (targetCode.isEmpty) {
      return false;
    }
    final config = ref.read(appConfigProvider);
    if (config.isWhiteLabelLocked && targetCode != config.effectiveLockedTenantCode) {
      return false;
    }

    final busyNotifier = ref.read(authBusyProvider.notifier);
    final errorNotifier = ref.read(authActionErrorProvider.notifier);
    final failureNotifier = ref.read(authActionFailureProvider.notifier);
    final noticeNotifier = ref.read(authActionNoticeProvider.notifier);
    final storage = ref.read(tokenStorageProvider);
    final wallet = ref.read(shopWalletControllerProvider);

    busyNotifier.setBusy(true);
    errorNotifier.clear();
    failureNotifier.clear();
    noticeNotifier.clear();

    try {
      // 1. Archive current shop's active tokens under its own secure vault slot.
      final currentSession = state.asData?.value;
      final currentCode = currentSession?.tenant?.domainCode.trim().toUpperCase() ?? '';
      if (currentCode.isNotEmpty) {
        final activeTokens = await storage.readTokens();
        if (activeTokens != null && activeTokens.accessToken.isNotEmpty) {
          await storage.writeTokensForShop(
            tenantCode: currentCode,
            accessToken: activeTokens.accessToken,
            refreshToken: activeTokens.refreshToken,
          );
        }
      }

      // 2. Load target shop's isolated tokens into active slot.
      ref.read(apiClientProvider).invalidateAuth();
      final targetTokens = await storage.readTokensForShop(targetCode);
      final targetShop = wallet.findByCode(targetCode);
      if (targetTokens == null || targetTokens.accessToken.isEmpty) {
        await storage.clearTokens();
        if (ref.mounted) {
          _clearCustomerSessionArtifacts();
          ref
              .read(shopWalletControllerProvider.notifier)
              .setLoginPrefill(tenantCode: targetCode, phone: targetShop?.phone);
          state = const AsyncData<AuthSession?>(null);
        }
        return false;
      }

      await storage.writeTokens(
        accessToken: targetTokens.accessToken,
        refreshToken: targetTokens.refreshToken,
      );

      // 3. Verify live session against the server under the target shop's JWT.
      final restored = await ref.read(authRepositoryProvider).restoreSession();
      if (!ref.mounted) {
        return false;
      }
      _clearCustomerSessionArtifacts();

      if (restored == null || restored.actorType != AppActorType.customer) {
        await storage.clearTokensForShop(targetCode);
        ref
            .read(shopWalletControllerProvider.notifier)
            .setLoginPrefill(tenantCode: targetCode, phone: targetShop?.phone);
        state = const AsyncData<AuthSession?>(null);
        return false;
      }

      await ref
          .read(shopWalletControllerProvider.notifier)
          .recordSignedInShop(restored, fallbackTenantCode: targetCode);
      state = AsyncData<AuthSession?>(restored);
      return true;
    } on AppFailure catch (failure) {
      if (ref.mounted) {
        failureNotifier.setFailure(failure);
        errorNotifier.setError(failure.message);
      }
      return false;
    } finally {
      if (ref.mounted) {
        busyNotifier.setBusy(false);
      }
    }
  }

  /// Opens the Sign-In screen to link another shop without deleting existing linked shop tokens.
  Future<void> openAddShopSignIn() async {
    final storage = ref.read(tokenStorageProvider);
    final currentSession = state.asData?.value;
    final currentCode = currentSession?.tenant?.domainCode.trim().toUpperCase() ?? '';

    ref.read(authBusyProvider.notifier).setBusy(true);
    ref.read(authActionErrorProvider.notifier).clear();
    ref.read(authActionFailureProvider.notifier).clear();
    ref.read(authActionNoticeProvider.notifier).clear();
    try {
      if (currentCode.isNotEmpty) {
        final activeTokens = await storage.readTokens();
        if (activeTokens != null && activeTokens.accessToken.isNotEmpty) {
          await storage.writeTokensForShop(
            tenantCode: currentCode,
            accessToken: activeTokens.accessToken,
            refreshToken: activeTokens.refreshToken,
          );
        }
      }
      ref.read(apiClientProvider).invalidateAuth();
      await storage.clearTokens();
      if (ref.mounted) {
        _clearCustomerSessionArtifacts();
        ref.read(shopWalletControllerProvider.notifier).clearLoginPrefill();
        state = const AsyncData<AuthSession?>(null);
      }
    } finally {
      if (ref.mounted) {
        ref.read(authBusyProvider.notifier).setBusy(false);
      }
    }
  }

  /// Removes a linked shop from the local wallet and clears its secure credentials.
  Future<void> removeLinkedShop(String tenantCode) async {
    final normalized = tenantCode.trim().toUpperCase();
    if (normalized.isEmpty) {
      return;
    }
    final currentCode = state.asData?.value?.tenant?.domainCode.trim().toUpperCase() ?? '';
    await ref.read(tokenStorageProvider).clearTokensForShop(normalized);
    await ref.read(shopWalletControllerProvider.notifier).removeShop(normalized);
    if (currentCode == normalized) {
      await logout();
    }
  }

  /// Self-service deactivation of Customer Portal login access (Apple 5.1.1(v) / Google Play).
  /// Verifies passcode server-side, revokes all refresh tokens, and removes local credentials
  /// while the shop preserves immutable accounting invoices and receipts.
  Future<AppFailure?> deactivateOwnAccess({
    required String passcode,
    String? reason,
    String? successNotice,
  }) async {
    final currentCode = state.asData?.value?.tenant?.domainCode.trim().toUpperCase() ?? '';
    ref.read(authBusyProvider.notifier).setBusy(true);
    try {
      await ref
          .read(portalRepositoryProvider)
          .deactivateOwnAccess(passcode: passcode, reason: reason);
      ref.read(apiClientProvider).invalidateAuth();
      await ref.read(tokenStorageProvider).clearTokens();
      if (currentCode.isNotEmpty) {
        await ref.read(tokenStorageProvider).clearTokensForShop(currentCode);
        await ref.read(shopWalletControllerProvider.notifier).removeShop(currentCode);
      }
      if (ref.mounted) {
        _clearCustomerSessionArtifacts();
        ref.read(authActionErrorProvider.notifier).clear();
        ref.read(authActionFailureProvider.notifier).clear();
        ref.read(authActionNoticeProvider.notifier).setNotice(successNotice);
        state = const AsyncData<AuthSession?>(null);
      }
      return null;
    } on AppFailure catch (failure) {
      return failure;
    } catch (_) {
      return const ServerFailure(message: 'Unable to deactivate portal access right now.');
    } finally {
      if (ref.mounted) {
        ref.read(authBusyProvider.notifier).setBusy(false);
      }
    }
  }

  void _clearCustomerSessionArtifacts() {
    ref.read(appLoggerProvider).clear();
    unawaited(ref.read(velaApiLogStoreProvider).clear());
    ref.read(networkConnectivityProvider.notifier).reset();
    ref.invalidate(portalInvoiceFilterProvider);
  }

  Future<void> logout() async {
    final currentCode = state.asData?.value?.tenant?.domainCode.trim().toUpperCase() ?? '';
    ref.read(authBusyProvider.notifier).setBusy(true);
    ref.read(authActionErrorProvider.notifier).clear();
    ref.read(authActionFailureProvider.notifier).clear();
    ref.read(authActionNoticeProvider.notifier).clear();
    try {
      await ref.read(authRepositoryProvider).logout();
    } finally {
      await ref.read(tokenStorageProvider).clearTokens();
      if (currentCode.isNotEmpty) {
        await ref.read(tokenStorageProvider).clearTokensForShop(currentCode);
      }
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
    final currentCode = current?.tenant?.domainCode.trim().toUpperCase() ?? '';
    if (currentCode.isNotEmpty) {
      unawaited(ref.read(tokenStorageProvider).clearTokensForShop(currentCode));
    }
    _clearCustomerSessionArtifacts();
    ref.read(authActionFailureProvider.notifier).clear();
    ref.read(authActionNoticeProvider.notifier).clear();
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

  void clearNotice() {
    ref.read(authActionNoticeProvider.notifier).clear();
  }

  Future<bool> _runAuthTransition(Future<AuthSession> Function() action) async {
    final busyNotifier = ref.read(authBusyProvider.notifier);
    final errorNotifier = ref.read(authActionErrorProvider.notifier);
    final failureNotifier = ref.read(authActionFailureProvider.notifier);
    final noticeNotifier = ref.read(authActionNoticeProvider.notifier);
    busyNotifier.setBusy(true);
    errorNotifier.clear();
    failureNotifier.clear();
    noticeNotifier.clear();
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
        _clearCustomerSessionArtifacts();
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
