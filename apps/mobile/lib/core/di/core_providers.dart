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
  return AppConfig.fromEnvironment();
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

  return ApiClient(config: config, tokenStorage: tokenStorage, onSessionExpired: dispatcher.notify);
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
