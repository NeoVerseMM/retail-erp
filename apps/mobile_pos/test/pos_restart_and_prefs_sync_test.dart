import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sqflite_common_ffi/sqflite_ffi.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart';
import 'package:vela_pos/core/config/pos_app_config.dart';
import 'package:vela_pos/core/config/pos_server_url_controller.dart';
import 'package:vela_pos/core/network/pos_api_client.dart';
import 'package:vela_pos/core/preferences/pos_preferences_controller.dart';
import 'package:vela_pos/features/auth/data/remote_staff_auth_repository.dart';
import 'package:vela_pos/features/auth/data/staff_session_cache.dart';
import 'package:vela_pos/features/auth/domain/staff_auth_models.dart';
import 'package:vela_pos/features/auth/presentation/staff_auth_controller.dart';
import 'package:vela_pos/features/pin_switch/data/remote_pin_switch_repository.dart';
import 'package:vela_pos/features/pin_switch/data/secure_pin_terminal_storage.dart';
import 'package:vela_pos/features/pin_switch/domain/pin_switch_models.dart';
import 'package:vela_pos/features/pos/data/sqlite_pos_local_store.dart';

class _MockFlutterSecureStorage extends Mock implements FlutterSecureStorage {}

class _FakeHttpClientAdapter implements HttpClientAdapter {
  _FakeHttpClientAdapter(this._handler);

  final Future<ResponseBody> Function(RequestOptions options) _handler;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) => _handler(options);

  @override
  void close({bool force = false}) {}
}

ResponseBody _jsonResponse(int statusCode, Map<String, Object?> payload) {
  return ResponseBody.fromString(
    jsonEncode(payload),
    statusCode,
    headers: const <String, List<String>>{
      Headers.contentTypeHeader: <String>[Headers.jsonContentType],
    },
  );
}

class _SpySqlitePosLocalStore extends SqlitePosLocalStore {
  _SpySqlitePosLocalStore() : super(dbFactory: databaseFactoryFfi, enableLegacyMigration: false);

  int clearAllCacheCalls = 0;

  @override
  Future<void> clearAllCache({
    bool includeOutbox = false,
    bool includePrinterConfig = false,
  }) async {
    clearAllCacheCalls += 1;
  }

  @override
  Future<void> close() async {}
}

Map<String, dynamic> _staffMePayload({
  String userId = 'user-cashier-1',
  String fullName = 'Su Su Cashier',
  String email = 'cashier@duwunstar.com',
  String? phone = '09250001122',
  String tenantId = 'tenant-duwunstar',
  String domainCode = 'DUWUNSTAR',
  String shopName = 'Duwun Star Main',
  String sessionKind = 'PASSWORD',
  String? terminalId,
  String? cashDrawerId,
  Map<String, dynamic>? preferences,
}) {
  return <String, dynamic>{
    'actorType': 'STAFF',
    'audience': 'retail-erp:staff',
    'user': <String, dynamic>{'id': userId, 'fullName': fullName, 'email': email, 'phone': ?phone},
    'tenant': <String, dynamic>{
      'id': tenantId,
      'domainCode': domainCode,
      'name': shopName,
      'nameSecondary': 'ဒူဝံကြယ်',
      'defaultCurrency': 'MMK',
      'currencyScale': 0,
    },
    'branchId': 'branch-main',
    'allowedBranchIds': const <String>['branch-main', 'branch-north'],
    'maxDiscountPercent': '10',
    'permissions': const <String>['sales.create', 'inventory.read'],
    'sessionKind': sessionKind,
    'terminalId': ?terminalId,
    'cashDrawerId': ?cashDrawerId,
    'preferences': ?preferences,
  };
}

StaffSession _sampleStaffSession({
  String userId = 'user-cashier-1',
  String fullName = 'Su Su Cashier',
  String? phone = '09250001122',
  String tenantId = 'tenant-duwunstar',
  String domainCode = 'DUWUNSTAR',
  String sessionKind = 'PASSWORD',
  String? terminalId,
  String? cashDrawerId,
  StaffServerPreferences? preferences,
}) {
  return StaffSession(
    actorType: 'STAFF',
    audience: 'retail-erp:staff',
    userId: userId,
    fullName: fullName,
    email: 'cashier@duwunstar.com',
    phone: phone,
    tenantId: tenantId,
    domainCode: domainCode,
    shopName: 'Duwun Star Main',
    shopNameSecondary: 'ဒူဝံကြယ်',
    defaultCurrency: 'MMK',
    currencyScale: 0,
    branchId: 'branch-main',
    allowedBranchIds: const <String>['branch-main', 'branch-north'],
    maxDiscountPercent: '10',
    permissions: const <String>['sales.create', 'inventory.read'],
    sessionKind: sessionKind,
    terminalId: terminalId,
    cashDrawerId: cashDrawerId,
    preferences: preferences,
  );
}

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues(<String, Object>{});
  });

  group('Root Cause #1 — Synchronous Preloaded Dev Server URL on Frame 0', () {
    test('PosServerUrlController hydrates preloaded LAN URL synchronously before StaffAuthController restores session', () async {
      final tokenStorage = InMemoryTokenStorage();
      await tokenStorage.writeTokens(accessToken: 'valid-jwt', refreshToken: 'valid-refresh');
      final sessionCache = InMemoryStaffSessionCache();
      String? observedRestoreBaseUrl;

      final container = ProviderContainer(
        overrides: [
          preloadedPosServerUrlProvider.overrideWithValue('http://192.168.100.23:4000/'),
          posTokenStorageProvider.overrideWithValue(tokenStorage),
          staffSessionCacheProvider.overrideWithValue(sessionCache),
          posApiClientProvider.overrideWith((Ref ref) {
            final config = ref.watch(posAppConfigProvider);
            final dio = Dio(BaseOptions(baseUrl: config.apiBaseUrl));
            dio.interceptors.add(
              InterceptorsWrapper(
                onRequest: (RequestOptions options, RequestInterceptorHandler handler) {
                  if (options.path == '/api/v1/auth/me') {
                    observedRestoreBaseUrl = options.baseUrl;
                    handler.resolve(
                      Response<Map<String, dynamic>>(
                        requestOptions: options,
                        statusCode: 200,
                        data: _staffMePayload(),
                      ),
                    );
                    return;
                  }
                  handler.reject(DioException(requestOptions: options));
                },
              ),
            );
            return PosApiClient(
              config: config,
              tokenStorage: ref.watch(posTokenStorageProvider),
              connectivityTracker: ref.watch(networkConnectivityTrackerProvider),
              onSessionExpired: ref.watch(posSessionExpiredBridgeProvider).notify,
              dio: dio,
            );
          }),
        ],
      );
      addTearDown(container.dispose);

      // Frame 0 synchronous checks (before any microtask or async gap)
      final serverState = container.read(posServerUrlControllerProvider);
      expect(serverState.activeUrl, 'http://192.168.100.23:4000');
      expect(serverState.isOverridden, isTrue);
      expect(serverState.isLoaded, isTrue);
      expect(container.read(posAppConfigProvider).apiBaseUrl, 'http://192.168.100.23:4000');

      // Cold-start session restore immediately hits the preloaded LAN URL
      final restored = await container.read(staffAuthControllerProvider.future);
      expect(observedRestoreBaseUrl, 'http://192.168.100.23:4000');
      expect(restored, isNotNull);
      expect(restored!.userId, 'user-cashier-1');
    });

    test('release mode strictly locks effective server URL to compile-time default', () {
      expect(
        resolveEffectivePosServerUrl(
          defaultUrl: 'https://api.duwunstar.com',
          savedOverrideUrl: 'http://192.168.100.23:4000',
          isReleaseMode: true,
        ),
        'https://api.duwunstar.com',
      );
      expect(
        resolveEffectivePosServerUrl(
          defaultUrl: 'http://localhost:4000',
          savedOverrideUrl: 'http://192.168.100.23:4000/',
          isReleaseMode: false,
        ),
        'http://192.168.100.23:4000',
      );
    });

    test('falls back to async SharedPreferences hydration when not preloaded', () async {
      SharedPreferences.setMockInitialValues(<String, Object>{
        posDevServerUrlPrefsKey: 'http://192.168.50.10:4000/',
      });
      final container = ProviderContainer();
      addTearDown(container.dispose);

      // Initial build schedules _hydrate microtask
      container.read(posServerUrlControllerProvider);
      await Future<void>.delayed(Duration.zero);
      await Future<void>.delayed(Duration.zero);

      final hydrated = container.read(posServerUrlControllerProvider);
      expect(hydrated.activeUrl, 'http://192.168.50.10:4000');
      expect(hydrated.isOverridden, isTrue);
      expect(hydrated.isLoaded, isTrue);
    });
  });

  group('Root Cause #2 — Online Refresh, Offline Cold Restart & Session Cache Security', () {
    test('online cold restart transparently refreshes expired accessToken via /api/v1/auth/refresh and restores full StaffSession', () async {
      final tokenStorage = InMemoryTokenStorage();
      await tokenStorage.writeTokens(
        accessToken: 'expired-access-jwt',
        refreshToken: 'valid-refresh-token',
      );
      final sessionCache = InMemoryStaffSessionCache();
      final spySqlite = _SpySqlitePosLocalStore();

      var meAttempts = 0;
      var refreshCalls = 0;

      final dio = Dio(BaseOptions(baseUrl: 'http://192.168.100.23:4000'))
        ..httpClientAdapter = _FakeHttpClientAdapter((RequestOptions options) async {
          if (options.path == '/api/v1/auth/me') {
            meAttempts += 1;
            final auth = options.headers['Authorization']?.toString();
            if (auth == 'Bearer expired-access-jwt') {
              return _jsonResponse(401, const <String, Object?>{'message': 'Token expired'});
            }
            if (auth == 'Bearer fresh-access-jwt') {
              return _jsonResponse(
                200,
                _staffMePayload(
                  phone: '09777888999',
                  sessionKind: 'POS_PIN',
                  terminalId: 'term-01',
                  cashDrawerId: 'drawer-01',
                  preferences: const <String, dynamic>{
                    'navigationLayout': 'DRAWER',
                    'themeMode': 'DARK',
                    'locale': 'MY',
                    'tableDensity': 'COMPACT',
                    'sidebarCollapsed': false,
                    'updatedAt': '2026-12-29T15:00:00.000Z',
                  },
                ),
              );
            }
          }
          return _jsonResponse(404, const <String, Object?>{'message': 'Not found'});
        });

      final refreshDio = Dio(BaseOptions(baseUrl: 'http://192.168.100.23:4000'))
        ..httpClientAdapter = _FakeHttpClientAdapter((RequestOptions options) async {
          if (options.path == '/api/v1/auth/refresh') {
            refreshCalls += 1;
            final body = options.data as Map<String, Object?>;
            expect(body['refreshToken'], 'valid-refresh-token');
            return _jsonResponse(200, const <String, Object?>{
              'accessToken': 'fresh-access-jwt',
              'refreshToken': 'rotated-refresh-token',
            });
          }
          return _jsonResponse(404, const <String, Object?>{'message': 'Not found'});
        });

      final container = ProviderContainer(
        overrides: [
          posTokenStorageProvider.overrideWithValue(tokenStorage),
          staffSessionCacheProvider.overrideWithValue(sessionCache),
          posLocalStoreProvider.overrideWithValue(spySqlite),
          posApiClientProvider.overrideWith(
            (Ref ref) => PosApiClient(
              config: const PosAppConfig(apiBaseUrl: 'http://192.168.100.23:4000'),
              tokenStorage: tokenStorage,
              connectivityTracker: ref.watch(networkConnectivityTrackerProvider),
              onSessionExpired: ref.watch(posSessionExpiredBridgeProvider).notify,
              dio: dio,
              refreshDio: refreshDio,
            ),
          ),
        ],
      );
      addTearDown(container.dispose);

      final restored = await container.read(staffAuthControllerProvider.future);
      expect(meAttempts, 2);
      expect(refreshCalls, 1);
      expect(restored, isNotNull);
      expect(restored!.phone, '09777888999');
      expect(restored.sessionKind, 'POS_PIN');
      expect(restored.terminalId, 'term-01');
      expect(restored.cashDrawerId, 'drawer-01');
      expect(restored.preferences?.themeMode, AppThemePreference.dark);
      expect(restored.preferences?.locale, AppLocaleCode.my);
      expect(restored.preferences?.tableDensity, 'COMPACT');
      expect(spySqlite.clearAllCacheCalls, 0);

      final rotatedTokens = await tokenStorage.readTokens();
      expect(rotatedTokens?.accessToken, 'fresh-access-jwt');
      expect(rotatedTokens?.refreshToken, 'rotated-refresh-token');

      final cached = await sessionCache.read();
      expect(cached, equals(restored));
      // Security invariant: StaffSession.toJson() never includes secrets/tokens
      final serialized = jsonEncode(restored.toJson());
      expect(serialized, isNot(contains('accessToken')));
      expect(serialized, isNot(contains('refreshToken')));
      expect(serialized, isNot(contains('fresh-access-jwt')));
      expect(serialized, isNot(contains('rotated-refresh-token')));
    });

    test('offline cold restart restores cached StaffSession when tokens exist and /api/v1/auth/me fails offline without clearing SQLite cache', () async {
      final tokenStorage = InMemoryTokenStorage();
      await tokenStorage.writeTokens(
        accessToken: 'cached-access-jwt',
        refreshToken: 'cached-refresh-token',
      );
      final cachedSession = _sampleStaffSession(
        phone: '09251112233',
        sessionKind: 'POS_PIN',
        terminalId: 'term-counter-1',
        cashDrawerId: 'drawer-counter-1',
        preferences: const StaffServerPreferences(
          themeMode: AppThemePreference.dark,
          locale: AppLocaleCode.my,
          tableDensity: 'COMPACT',
          updatedAt: '2026-12-29T14:00:00.000Z',
        ),
      );
      final sessionCache = InMemoryStaffSessionCache(cachedSession);
      final spySqlite = _SpySqlitePosLocalStore();

      final dio = Dio(BaseOptions(baseUrl: 'http://192.168.100.23:4000'));
      dio.interceptors.add(
        InterceptorsWrapper(
          onRequest: (RequestOptions options, RequestInterceptorHandler handler) {
            handler.reject(
              DioException(
                requestOptions: options,
                type: DioExceptionType.connectionError,
                message: 'Network unreachable',
              ),
            );
          },
        ),
      );

      final container = ProviderContainer(
        overrides: [
          posTokenStorageProvider.overrideWithValue(tokenStorage),
          staffSessionCacheProvider.overrideWithValue(sessionCache),
          posLocalStoreProvider.overrideWithValue(spySqlite),
          posApiClientProvider.overrideWith(
            (Ref ref) => PosApiClient(
              config: const PosAppConfig(apiBaseUrl: 'http://192.168.100.23:4000'),
              tokenStorage: tokenStorage,
              connectivityTracker: ref.watch(networkConnectivityTrackerProvider),
              onSessionExpired: ref.watch(posSessionExpiredBridgeProvider).notify,
              dio: dio,
            ),
          ),
        ],
      );
      addTearDown(container.dispose);

      final restored = await container.read(staffAuthControllerProvider.future);
      expect(restored, equals(cachedSession));
      expect(spySqlite.clearAllCacheCalls, 0);
      expect((await tokenStorage.readTokens())?.accessToken, 'cached-access-jwt');
      expect(await sessionCache.read(), equals(cachedSession));
    });

    test('real 401 on /api/v1/auth/me (and rejected refresh) clears tokens, cached session, and SQLite cache', () async {
      final tokenStorage = InMemoryTokenStorage();
      await tokenStorage.writeTokens(
        accessToken: 'revoked-access-jwt',
        refreshToken: 'revoked-refresh-token',
      );
      final sessionCache = InMemoryStaffSessionCache(_sampleStaffSession());
      final spySqlite = _SpySqlitePosLocalStore();

      var refreshAttempts = 0;
      final dio = Dio(BaseOptions(baseUrl: 'http://192.168.100.23:4000'))
        ..httpClientAdapter = _FakeHttpClientAdapter((RequestOptions options) async {
          return _jsonResponse(401, const <String, Object?>{'message': 'Unauthorized'});
        });
      final refreshDio = Dio(BaseOptions(baseUrl: 'http://192.168.100.23:4000'))
        ..httpClientAdapter = _FakeHttpClientAdapter((RequestOptions options) async {
          refreshAttempts += 1;
          return _jsonResponse(401, const <String, Object?>{'message': 'Refresh token revoked'});
        });

      final container = ProviderContainer(
        overrides: [
          posTokenStorageProvider.overrideWithValue(tokenStorage),
          staffSessionCacheProvider.overrideWithValue(sessionCache),
          posLocalStoreProvider.overrideWithValue(spySqlite),
          posApiClientProvider.overrideWith(
            (Ref ref) => PosApiClient(
              config: const PosAppConfig(apiBaseUrl: 'http://192.168.100.23:4000'),
              tokenStorage: tokenStorage,
              connectivityTracker: ref.watch(networkConnectivityTrackerProvider),
              onSessionExpired: ref.watch(posSessionExpiredBridgeProvider).notify,
              dio: dio,
              refreshDio: refreshDio,
            ),
          ),
        ],
      );
      addTearDown(container.dispose);

      final restored = await container.read(staffAuthControllerProvider.future);
      expect(refreshAttempts, 1);
      expect(restored, isNull);
      expect(await tokenStorage.readTokens(), isNull);
      expect(await sessionCache.read(), isNull);
      expect(spySqlite.clearAllCacheCalls, greaterThanOrEqualTo(1));
    });

    test('adoptPinSession, updateCurrentSessionProfile, applySyncedPreferences, cross-tenant login, and expiry maintain StaffSessionCache integrity', () async {
      final tokenStorage = InMemoryTokenStorage();
      await tokenStorage.writeTokens(accessToken: 'initial-jwt', refreshToken: 'initial-refresh');
      final initialSession = _sampleStaffSession(userId: 'user-manager-1', fullName: 'Manager A');
      final sessionCache = InMemoryStaffSessionCache(initialSession);
      final spySqlite = _SpySqlitePosLocalStore();

      final dio = Dio(BaseOptions(baseUrl: 'http://192.168.100.23:4000'));
      dio.interceptors.add(
        InterceptorsWrapper(
          onRequest: (RequestOptions options, RequestInterceptorHandler handler) {
            if (options.path == '/api/v1/auth/me') {
              handler.resolve(
                Response<Map<String, dynamic>>(
                  requestOptions: options,
                  statusCode: 200,
                  data: _staffMePayload(userId: 'user-manager-1', fullName: 'Manager A'),
                ),
              );
              return;
            }
            if (options.path == '/api/v1/auth/logout') {
              handler.resolve(Response<void>(requestOptions: options, statusCode: 204));
              return;
            }
            if (options.path == '/api/v1/auth/staff/login') {
              handler.resolve(
                Response<Map<String, dynamic>>(
                  requestOptions: options,
                  statusCode: 200,
                  data: <String, dynamic>{
                    ..._staffMePayload(
                      userId: 'user-other-1',
                      fullName: 'Other Tenant Manager',
                      tenantId: 'tenant-other',
                      domainCode: 'OTHERSHOP',
                      shopName: 'Other Shop',
                    ),
                    'accessToken': 'other-access',
                    'refreshToken': 'other-refresh',
                  },
                ),
              );
              return;
            }
            handler.reject(DioException(requestOptions: options));
          },
        ),
      );

      final container = ProviderContainer(
        overrides: [
          posTokenStorageProvider.overrideWithValue(tokenStorage),
          staffSessionCacheProvider.overrideWithValue(sessionCache),
          posLocalStoreProvider.overrideWithValue(spySqlite),
          pinTerminalStorageProvider.overrideWithValue(InMemoryPinTerminalStorage()),
          posApiClientProvider.overrideWith(
            (Ref ref) => PosApiClient(
              config: const PosAppConfig(apiBaseUrl: 'http://192.168.100.23:4000'),
              tokenStorage: tokenStorage,
              connectivityTracker: ref.watch(networkConnectivityTrackerProvider),
              onSessionExpired: ref.watch(posSessionExpiredBridgeProvider).notify,
              dio: dio,
            ),
          ),
        ],
      );
      addTearDown(container.dispose);

      await container.read(staffAuthControllerProvider.future);
      final controller = container.read(staffAuthControllerProvider.notifier);

      // 1. adoptPinSession updates StaffSessionCache with switched cashier session
      final pinSession = _sampleStaffSession(
        userId: 'user-cashier-2',
        fullName: 'Aye Chan Cashier',
        sessionKind: 'POS_PIN',
        terminalId: 'term-01',
        cashDrawerId: 'drawer-01',
      );
      await controller.adoptPinSession(
        PinSwitchAuthResult(
          session: pinSession,
          accessToken: 'pin-access-jwt',
          refreshToken: 'pin-refresh-jwt',
          sessionKind: 'POS_PIN',
          terminalId: 'term-01',
          cashDrawerId: 'drawer-01',
        ),
      );
      expect((await sessionCache.read())?.userId, 'user-cashier-2');
      expect((await sessionCache.read())?.sessionKind, 'POS_PIN');

      // 2. updateCurrentSessionProfile updates active session & cache immediately
      controller.updateCurrentSessionProfile(fullName: 'Aye Chan Senior', phone: '09999888777');
      await Future<void>.delayed(Duration.zero);
      expect(
        container.read(staffAuthControllerProvider).asData?.value?.fullName,
        'Aye Chan Senior',
      );
      expect(container.read(staffAuthControllerProvider).asData?.value?.phone, '09999888777');
      expect((await sessionCache.read())?.fullName, 'Aye Chan Senior');
      expect((await sessionCache.read())?.phone, '09999888777');

      // 3. applySyncedPreferences updates active session & cache immediately
      const syncedPrefs = StaffServerPreferences(
        themeMode: AppThemePreference.dark,
        locale: AppLocaleCode.my,
        tableDensity: 'COMPACT',
        updatedAt: '2026-12-29T16:00:00.000Z',
      );
      controller.applySyncedPreferences(syncedPrefs);
      await Future<void>.delayed(Duration.zero);
      expect(container.read(staffAuthControllerProvider).asData?.value?.preferences, syncedPrefs);
      expect((await sessionCache.read())?.preferences, syncedPrefs);

      // 4. Cross-tenant login clears old cache & SQLite operational cache, then writes new tenant
      final loggedIn = await controller.login(
        domainCode: 'OTHERSHOP',
        email: 'owner@other.com',
        password: 'Password123!',
      );
      expect(loggedIn, isTrue);
      expect(spySqlite.clearAllCacheCalls, greaterThanOrEqualTo(1));
      expect((await sessionCache.read())?.domainCode, 'OTHERSHOP');

      // 5. Session expiration clears StaffSessionCache
      container.read(posSessionExpiredBridgeProvider).notify();
      await Future<void>.delayed(Duration.zero);
      expect(container.read(staffAuthControllerProvider).asData?.value, isNull);
      expect(await sessionCache.read(), isNull);
    });

    test('SecureStaffSessionCache guards against hung/failing keystore without hanging', () async {
      final mockStorage = _MockFlutterSecureStorage();
      when(() => mockStorage.read(key: SecureStaffSessionCache.storageKey)).thenAnswer(
        (_) => Completer<String?>().future, // never completes
      );
      when(
        () => mockStorage.write(
          key: SecureStaffSessionCache.storageKey,
          value: any(named: 'value'),
        ),
      ).thenThrow(Exception('Keychain locked'));
      when(() => mockStorage.delete(key: SecureStaffSessionCache.storageKey))
          .thenThrow(Exception('Keychain locked'));

      final cache = SecureStaffSessionCache(mockStorage, const Duration(milliseconds: 25));
      expect(await cache.read(), isNull);
      await cache.write(_sampleStaffSession());
      await cache.clear();
    });

    test('restoreSession clears stale StaffSessionCache when no tokens exist', () async {
      final tokenStorage = InMemoryTokenStorage();
      final sessionCache = InMemoryStaffSessionCache(_sampleStaffSession());
      final repo = RemoteStaffAuthRepository(
        apiClient: PosApiClient(
          config: const PosAppConfig(apiBaseUrl: 'http://127.0.0.1:4000'),
          tokenStorage: tokenStorage,
        ),
        tokenStorage: tokenStorage,
        sessionCache: sessionCache,
      );

      expect(await repo.restoreSession(), isNull);
      expect(await sessionCache.read(), isNull);
    });
  });

  group('PosPreferencesController — Server Sync, Offline Queue & Device-Local POS Toggles', () {
    test('hydrates StaffSession.preferences, sends strictly whitelisted PATCH payloads, handles offline pending sync, and persists local POS toggles', () async {
      final tokenStorage = InMemoryTokenStorage();
      await tokenStorage.writeTokens(accessToken: 'staff-jwt', refreshToken: 'staff-refresh');
      final sessionCache = InMemoryStaffSessionCache();

      var isOffline = false;
      var returnServerError = false;
      final recordedPatches = <Map<String, Object?>>[];
      var getPreferencesCalls = 0;

      var serverTheme = 'DARK';
      var serverLocale = 'MY';
      var serverDensity = 'COMPACT';
      var serverUpdatedAt = '2026-12-29T15:30:00.000Z';

      final dio = Dio(BaseOptions(baseUrl: 'http://192.168.100.23:4000'));
      dio.interceptors.add(
        InterceptorsWrapper(
          onRequest: (RequestOptions options, RequestInterceptorHandler handler) {
            if (options.path == '/api/v1/auth/me') {
              handler.resolve(
                Response<Map<String, dynamic>>(
                  requestOptions: options,
                  statusCode: 200,
                  data: _staffMePayload(
                    preferences: <String, dynamic>{
                      'navigationLayout': 'DRAWER',
                      'themeMode': serverTheme,
                      'locale': serverLocale,
                      'tableDensity': serverDensity,
                      'sidebarCollapsed': false,
                      'updatedAt': serverUpdatedAt,
                    },
                  ),
                ),
              );
              return;
            }
            if (options.path == '/api/v1/users/me/preferences') {
              if (isOffline) {
                handler.reject(
                  DioException(
                    requestOptions: options,
                    type: DioExceptionType.connectionError,
                    message: 'Offline',
                  ),
                );
                return;
              }
              if (returnServerError) {
                handler.reject(
                  DioException(
                    requestOptions: options,
                    type: DioExceptionType.badResponse,
                    response: Response<Map<String, dynamic>>(
                      requestOptions: options,
                      statusCode: 500,
                      data: const <String, dynamic>{'message': 'Preferences service unavailable'},
                    ),
                  ),
                );
                return;
              }
              if (options.method.toUpperCase() == 'GET') {
                getPreferencesCalls += 1;
                handler.resolve(
                  Response<Map<String, dynamic>>(
                    requestOptions: options,
                    statusCode: 200,
                    data: <String, dynamic>{
                      'navigationLayout': 'DRAWER',
                      'themeMode': serverTheme,
                      'locale': serverLocale,
                      'tableDensity': serverDensity,
                      'sidebarCollapsed': false,
                      'updatedAt': serverUpdatedAt,
                    },
                  ),
                );
                return;
              }
              if (options.method.toUpperCase() == 'PATCH') {
                final rawBody = (options.data as Map<dynamic, dynamic>).map(
                  (Object? k, Object? v) => MapEntry<String, Object?>(k.toString(), v),
                );
                // NestJS forbidNonWhitelisted contract check
                const allowedKeys = <String>{'themeMode', 'locale', 'tableDensity'};
                expect(
                  rawBody.keys.every(allowedKeys.contains),
                  isTrue,
                  reason: 'PATCH sent non-whitelisted keys: ${rawBody.keys}',
                );
                recordedPatches.add(rawBody);
                if (rawBody.containsKey('themeMode')) {
                  serverTheme = rawBody['themeMode']! as String;
                }
                if (rawBody.containsKey('locale')) {
                  serverLocale = rawBody['locale']! as String;
                }
                if (rawBody.containsKey('tableDensity')) {
                  serverDensity = rawBody['tableDensity']! as String;
                }
                serverUpdatedAt = '2026-12-29T16:05:00.000Z';
                handler.resolve(
                  Response<Map<String, dynamic>>(
                    requestOptions: options,
                    statusCode: 200,
                    data: <String, dynamic>{
                      'navigationLayout': 'DRAWER',
                      'themeMode': serverTheme,
                      'locale': serverLocale,
                      'tableDensity': serverDensity,
                      'sidebarCollapsed': false,
                      'updatedAt': serverUpdatedAt,
                    },
                  ),
                );
                return;
              }
            }
            handler.reject(DioException(requestOptions: options));
          },
        ),
      );

      final container = ProviderContainer(
        overrides: [
          posTokenStorageProvider.overrideWithValue(tokenStorage),
          staffSessionCacheProvider.overrideWithValue(sessionCache),
          posApiClientProvider.overrideWith(
            (Ref ref) => PosApiClient(
              config: const PosAppConfig(apiBaseUrl: 'http://192.168.100.23:4000'),
              tokenStorage: tokenStorage,
              connectivityTracker: ref.watch(networkConnectivityTrackerProvider),
              onSessionExpired: ref.watch(posSessionExpiredBridgeProvider).notify,
              dio: dio,
            ),
          ),
        ],
      );
      addTearDown(container.dispose);

      await container.read(staffAuthControllerProvider.future);
      final prefs = container.read(posPreferencesProvider);

      // Compatibility with AppPreferencesState consumers (app.dart, pos_shell_screen, profile sheet)
      expect(prefs, isA<AppPreferencesState>());
      expect(prefs.themeMode, AppThemePreference.dark);
      expect(prefs.locale, AppLocaleCode.my);
      expect(prefs.compactDensity, isTrue);
      expect(prefs.tableDensityApiValue, 'COMPACT');
      expect(prefs.lastSyncedAtIso, '2026-12-29T15:30:00.000Z');
      expect(prefs.hapticsEnabled, isTrue);
      expect(prefs.scanBeepEnabled, isTrue);
      expect(prefs.autoPrintReceipts, isTrue);

      final controller = container.read(posPreferencesProvider.notifier);

      // Online PATCH updates send exact whitelisted fields & mirror into StaffSession
      await controller.setThemeMode(AppThemePreference.light);
      expect(recordedPatches.last, <String, Object?>{'themeMode': 'LIGHT'});
      expect(container.read(posPreferencesProvider).themeMode, AppThemePreference.light);
      expect(container.read(posPreferencesProvider).hasPendingServerSync, isFalse);
      expect(container.read(posPreferencesProvider).lastSyncedAtIso, '2026-12-29T16:05:00.000Z');
      expect(
        container.read(staffAuthControllerProvider).asData?.value?.preferences?.themeMode,
        AppThemePreference.light,
      );

      await controller.setLocale(AppLocaleCode.en);
      expect(recordedPatches.last, <String, Object?>{'locale': 'EN'});

      await controller.setCompactDensity(false);
      expect(recordedPatches.last, <String, Object?>{'tableDensity': 'COMFORTABLE'});
      expect(container.read(posPreferencesProvider).compactDensity, isFalse);

      // Offline update applies optimistically, persists locally, and sets hasPendingServerSync
      isOffline = true;
      await controller.setCompactDensity(true);
      final offlineState = container.read(posPreferencesProvider);
      expect(offlineState.compactDensity, isTrue);
      expect(offlineState.hasPendingServerSync, isTrue);
      expect(offlineState.errorMessage, isNull);

      // Reconnect + syncPreferencesFromServer flushes pending offline edits with full whitelisted payload
      isOffline = false;
      await controller.syncPreferencesFromServer();
      expect(recordedPatches.last, <String, Object?>{
        'themeMode': 'LIGHT',
        'locale': 'EN',
        'tableDensity': 'COMPACT',
      });
      expect(container.read(posPreferencesProvider).hasPendingServerSync, isFalse);

      // When no pending edits exist, syncPreferencesFromServer pulls GET /api/v1/users/me/preferences
      serverTheme = 'DARK';
      serverLocale = 'MY';
      serverDensity = 'COMFORTABLE';
      serverUpdatedAt = '2026-12-29T16:10:00.000Z';
      await controller.syncPreferencesFromServer();
      expect(getPreferencesCalls, 1);
      final pulled = container.read(posPreferencesProvider);
      expect(pulled.themeMode, AppThemePreference.dark);
      expect(pulled.locale, AppLocaleCode.my);
      expect(pulled.compactDensity, isFalse);
      expect(pulled.lastSyncedAtIso, '2026-12-29T16:10:00.000Z');

      // Online non-offline server error surfaces errorMessage cleanly without crashing
      returnServerError = true;
      await controller.setThemeMode(AppThemePreference.system);
      expect(
        container.read(posPreferencesProvider).errorMessage,
        'Preferences service unavailable',
      );
      controller.clearError();
      expect(container.read(posPreferencesProvider).errorMessage, isNull);
      returnServerError = false;

      // Device-local POS operational toggles persist in SharedPreferences with zero API traffic
      final patchCountBeforeLocal = recordedPatches.length;
      await controller.setHapticsEnabled(false);
      await controller.setScanBeepEnabled(false);
      await controller.setAutoPrintReceipts(false);
      expect(recordedPatches.length, patchCountBeforeLocal);

      final localState = container.read(posPreferencesProvider);
      expect(localState.hapticsEnabled, isFalse);
      expect(localState.scanBeepEnabled, isFalse);
      expect(localState.autoPrintReceipts, isFalse);

      // Verify SharedPreferences cold-start preload reads back all persisted values accurately
      final rawPrefs = await SharedPreferences.getInstance();
      final preloaded = PosPreferencesController.readFromSharedPreferences(rawPrefs);
      expect(preloaded.hapticsEnabled, isFalse);
      expect(preloaded.scanBeepEnabled, isFalse);
      expect(preloaded.autoPrintReceipts, isFalse);
      expect(preloaded.themeMode, AppThemePreference.system);
    });

    test('preloaded pending offline preferences flush to server when staff session hydrates on cold start instead of being overwritten by stale server values', () async {
      final tokenStorage = InMemoryTokenStorage();
      await tokenStorage.writeTokens(accessToken: 'staff-jwt', refreshToken: 'staff-refresh');
      final recordedPatches = <Map<String, Object?>>[];

      final dio = Dio(BaseOptions(baseUrl: 'http://192.168.100.23:4000'));
      dio.interceptors.add(
        InterceptorsWrapper(
          onRequest: (RequestOptions options, RequestInterceptorHandler handler) {
            if (options.path == '/api/v1/auth/me') {
              handler.resolve(
                Response<Map<String, dynamic>>(
                  requestOptions: options,
                  statusCode: 200,
                  data: _staffMePayload(
                    preferences: const <String, dynamic>{
                      'navigationLayout': 'DRAWER',
                      'themeMode': 'LIGHT',
                      'locale': 'EN',
                      'tableDensity': 'COMFORTABLE',
                      'sidebarCollapsed': false,
                      'updatedAt': '2026-12-29T10:00:00.000Z',
                    },
                  ),
                ),
              );
              return;
            }
            if (options.path == '/api/v1/users/me/preferences' &&
                options.method.toUpperCase() == 'PATCH') {
              final body = (options.data as Map<dynamic, dynamic>).map(
                (Object? k, Object? v) => MapEntry<String, Object?>(k.toString(), v),
              );
              recordedPatches.add(body);
              handler.resolve(
                Response<Map<String, dynamic>>(
                  requestOptions: options,
                  statusCode: 200,
                  data: <String, dynamic>{
                    'navigationLayout': 'DRAWER',
                    'themeMode': body['themeMode'],
                    'locale': body['locale'],
                    'tableDensity': body['tableDensity'],
                    'sidebarCollapsed': false,
                    'updatedAt': '2026-12-29T16:20:00.000Z',
                  },
                ),
              );
              return;
            }
            handler.reject(DioException(requestOptions: options));
          },
        ),
      );

      final container = ProviderContainer(
        overrides: [
          preloadedPosPreferencesProvider.overrideWithValue(
            const PosPreferencesState(
              themeMode: AppThemePreference.dark,
              locale: AppLocaleCode.my,
              compactDensity: true,
              hapticsEnabled: false,
              hasPendingServerSync: true,
            ),
          ),
          posTokenStorageProvider.overrideWithValue(tokenStorage),
          staffSessionCacheProvider.overrideWithValue(InMemoryStaffSessionCache()),
          posApiClientProvider.overrideWith(
            (Ref ref) => PosApiClient(
              config: const PosAppConfig(apiBaseUrl: 'http://192.168.100.23:4000'),
              tokenStorage: tokenStorage,
              connectivityTracker: ref.watch(networkConnectivityTrackerProvider),
              onSessionExpired: ref.watch(posSessionExpiredBridgeProvider).notify,
              dio: dio,
            ),
          ),
        ],
      );
      addTearDown(container.dispose);

      // Watch preferences before auth completes (matching VelaPosApp's root ref.watch on frame 0)
      final sub = container.listen(posPreferencesProvider, (_, _) {});
      addTearDown(sub.close);
      final frame0 = sub.read();
      expect(frame0.themeMode, AppThemePreference.dark);
      expect(frame0.locale, AppLocaleCode.my);
      expect(frame0.compactDensity, isTrue);
      expect(frame0.hapticsEnabled, isFalse);
      expect(frame0.hasPendingServerSync, isTrue);

      await container.read(staffAuthControllerProvider.future);
      await Future<void>.delayed(const Duration(milliseconds: 20));

      expect(recordedPatches.length, 1);
      expect(recordedPatches.single, <String, Object?>{
        'themeMode': 'DARK',
        'locale': 'MY',
        'tableDensity': 'COMPACT',
      });
      final afterFlush = container.read(posPreferencesProvider);
      expect(afterFlush.themeMode, AppThemePreference.dark);
      expect(afterFlush.locale, AppLocaleCode.my);
      expect(afterFlush.compactDensity, isTrue);
      expect(afterFlush.hapticsEnabled, isFalse);
      expect(afterFlush.hasPendingServerSync, isFalse);
      expect(afterFlush.lastSyncedAtIso, '2026-12-29T16:20:00.000Z');
    });
  });
}
