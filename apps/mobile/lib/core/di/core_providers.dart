import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../features/auth/data/remote_auth_repository.dart';
import '../../features/auth/domain/auth_repository.dart';
import '../../features/portal/data/remote_portal_repository.dart';
import '../../features/portal/domain/portal_repository.dart';
import '../../features/staff/data/remote_staff_repository.dart';
import '../../features/staff/domain/staff_repository.dart';
import '../config/app_config.dart';
import '../config/server_url_controller.dart';
import '../logging/app_logger.dart';
import '../network/api_client.dart';
import '../offline/offline_checkout_queue.dart';
import '../preferences/preferences_repository.dart';
import '../security/token_storage.dart';

/// Mutable callback bridge so [ApiClient] can notify [AuthController] on refresh expiry
/// without introducing a circular Riverpod provider dependency.
class SessionExpiredDispatcher {
  VoidCallback? _listener;

  void setListener(VoidCallback? listener) {
    _listener = listener;
  }

  void notify() {
    _listener?.call();
  }
}

final appConfigProvider = Provider<AppConfig>((ref) {
  final defaults = AppConfig.fromEnvironment();
  if (kReleaseMode) {
    return defaults;
  }
  final activeUrl = ref.watch(serverUrlControllerProvider.select((s) => s.activeUrl));
  return AppConfig(
    apiBaseUrl: activeUrl,
    connectTimeout: defaults.connectTimeout,
    receiveTimeout: defaults.receiveTimeout,
  );
});

final tokenStorageProvider = Provider<TokenStorage>((ref) {
  return SecureTokenStorage();
});

final sessionExpiredDispatcherProvider = Provider<SessionExpiredDispatcher>((ref) {
  return SessionExpiredDispatcher();
});

final apiClientProvider = Provider<ApiClient>((ref) {
  final config = ref.watch(appConfigProvider);
  final tokenStorage = ref.watch(tokenStorageProvider);
  final dispatcher = ref.watch(sessionExpiredDispatcherProvider);
  final logger = ref.watch(appLoggerProvider);

  return ApiClient(
    config: config,
    tokenStorage: tokenStorage,
    logger: logger,
    onSessionExpired: dispatcher.notify,
  );
});

final offlineQueueProvider = Provider<OfflineCheckoutQueue>((ref) {
  return OfflineCheckoutQueue(prefsFactory: SharedPreferences.getInstance);
});

final authRepositoryProvider = Provider<AuthRepository>((ref) {
  final apiClient = ref.watch(apiClientProvider);
  final tokenStorage = ref.watch(tokenStorageProvider);
  return RemoteAuthRepository(apiClient: apiClient, tokenStorage: tokenStorage);
});

final portalRepositoryProvider = Provider<PortalRepository>((ref) {
  final apiClient = ref.watch(apiClientProvider);
  return RemotePortalRepository(apiClient: apiClient);
});

final staffRepositoryProvider = Provider<StaffRepository>((ref) {
  final apiClient = ref.watch(apiClientProvider);
  return RemoteStaffRepository(apiClient: apiClient);
});

final preferencesRepositoryProvider = Provider<PreferencesRepository>((ref) {
  final apiClient = ref.watch(apiClientProvider);
  return RemotePreferencesRepository(apiClient: apiClient);
});
