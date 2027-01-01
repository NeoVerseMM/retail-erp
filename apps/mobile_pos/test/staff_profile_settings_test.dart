import 'package:dio/dio.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart';
import 'package:vela_pos/core/config/pos_app_config.dart';
import 'package:vela_pos/core/network/pos_api_client.dart';
import 'package:vela_pos/core/preferences/pos_preferences_controller.dart';
import 'package:vela_pos/features/auth/domain/staff_auth_models.dart';
import 'package:vela_pos/features/profile/data/remote_staff_profile_repository.dart';
import 'package:vela_pos/features/profile/domain/staff_profile_models.dart';
import 'package:vela_pos/features/profile/domain/staff_profile_repository.dart';
import 'package:vela_pos/features/profile/presentation/staff_profile_settings_sheet.dart';

const StaffSession _sampleSession = StaffSession(
  actorType: 'STAFF',
  audience: 'retail-erp:staff',
  userId: 'user-staff-1',
  fullName: 'U Aung Kyaw',
  email: 'owner@duwunstar.com',
  tenantId: 'tenant-duwunstar',
  domainCode: 'DUWUNSTAR',
  shopName: 'Duwun Star Main',
  defaultCurrency: 'MMK',
  currencyScale: 0,
  branchId: '11111111-1111-4111-8111-111111111111',
  allowedBranchIds: <String>['11111111-1111-4111-8111-111111111111'],
  maxDiscountPercent: '15',
  permissions: <String>['sales.create', 'cash.session.operate'],
);

StaffProfile _sampleProfile({String fullName = 'U Aung Kyaw', String? phone = '09250001001'}) =>
    StaffProfile(
      id: 'user-staff-1',
      email: 'owner@duwunstar.com',
      fullName: fullName,
      phone: phone,
      platformRole: 'NONE',
      isActive: true,
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-12-29T10:00:00Z',
    );

class _FakeStaffProfileRepository implements StaffProfileRepository {
  _FakeStaffProfileRepository({StaffProfile? initialProfile, StaffMfaStatus? initialMfa})
    : profile = initialProfile ?? _sampleProfile(),
      mfaStatus = initialMfa ?? const StaffMfaStatus(enabled: false, required: false);

  StaffProfile profile;
  StaffMfaStatus mfaStatus;

  UpdateStaffProfileRequest? lastUpdateProfile;
  ChangePasswordRequest? lastChangePassword;
  SetPosPinRequest? lastSetPosPin;
  String? lastEnrollPassword;
  ConfirmMfaRequest? lastConfirmMfa;
  DisableMfaRequest? lastDisableMfa;
  int revokeAllCalls = 0;

  PosApiException? setPinError;

  @override
  Future<StaffProfile> getProfile() async => profile;

  @override
  Future<StaffProfile> updateProfile(UpdateStaffProfileRequest request) async {
    lastUpdateProfile = request;
    final body = request.toJson();
    profile = profile.copyWith(
      fullName: body.containsKey('fullName') ? body['fullName'] as String : profile.fullName,
      phone: body.containsKey('phone') ? body['phone'] as String? : profile.phone,
      clearPhone: body.containsKey('phone') && body['phone'] == null,
      updatedAt: '2026-12-29T12:00:00Z',
    );
    return profile;
  }

  @override
  Future<ChangePasswordResult> changePassword(ChangePasswordRequest request) async {
    lastChangePassword = request;
    return const ChangePasswordResult(success: true, revokedOtherSessionsCount: 2);
  }

  @override
  Future<RevokeAllSessionsResult> revokeAllSessions() async {
    revokeAllCalls += 1;
    return const RevokeAllSessionsResult(success: true, revokedSessionsCount: 3);
  }

  @override
  Future<PosPinStatusResult> setMyPosPin(SetPosPinRequest request) async {
    lastSetPosPin = request;
    if (setPinError != null) {
      throw setPinError!;
    }
    return const PosPinStatusResult(
      membershipId: '55555555-5555-4555-8555-555555555555',
      pinSetAt: '2026-12-29T12:30:00Z',
    );
  }

  @override
  Future<StaffMfaStatus> getMfaStatus() async => mfaStatus;

  @override
  Future<MfaEnrollmentChallenge> enrollMfa({required String currentPassword}) async {
    lastEnrollPassword = currentPassword;
    return const MfaEnrollmentChallenge(
      enrollmentToken: 'enroll-jwt-secret-token-1234567890abcdef',
      secret: 'JBSWY3DPEHPK3PXP',
      otpauthUrl:
          'otpauth://totp/DuwunStar:owner%40duwunstar.com?secret=JBSWY3DPEHPK3PXP&issuer=DuwunStar',
      expiresInSeconds: 600,
    );
  }

  @override
  Future<MfaToggleResult> confirmMfa(ConfirmMfaRequest request) async {
    lastConfirmMfa = request;
    mfaStatus = StaffMfaStatus(enabled: true, required: mfaStatus.required);
    return const MfaToggleResult(enabled: true);
  }

  @override
  Future<MfaToggleResult> disableMfa(DisableMfaRequest request) async {
    lastDisableMfa = request;
    mfaStatus = StaffMfaStatus(enabled: false, required: mfaStatus.required);
    return const MfaToggleResult(enabled: false);
  }
}

Widget _wrapSheet({
  required Widget child,
  required StaffProfileRepository repository,
  AppLogger? logger,
}) {
  return ProviderScope(
    overrides: [
      staffProfileRepositoryProvider.overrideWithValue(repository),
      if (logger != null) appLoggerProvider.overrideWithValue(logger),
    ],
    child: Consumer(
      builder: (context, ref, _) {
        final prefs = ref.watch(posPreferencesProvider);
        return MaterialApp(
          theme: AppTheme.light(locale: prefs.locale),
          darkTheme: AppTheme.dark(locale: prefs.locale),
          themeMode: prefs.themeMode.toThemeMode(),
          home: Scaffold(body: child),
        );
      },
    ),
  );
}

void main() {
  group('Domain models, Myanmar digit normalization & secret redaction', () {
    test('redacts passwords, refresh tokens, PINs, TOTP secrets, and codes in toString()', () {
      const changeReq = ChangePasswordRequest(
        currentPassword: 'CurrentSecretPassword1!',
        newPassword: 'BrandNewSecretPassword2!',
        currentRefreshToken: 'refresh-token-value-1234567890abcdef',
      );
      expect(changeReq.toString(), isNot(contains('CurrentSecretPassword1!')));
      expect(changeReq.toString(), isNot(contains('BrandNewSecretPassword2!')));
      expect(changeReq.toString(), isNot(contains('refresh-token-value-1234567890abcdef')));
      expect(changeReq.toString(), contains('[REDACTED]'));

      const pinReq = SetPosPinRequest(currentPassword: 'CurrentSecretPassword1!', pin: '၄၈၂၉၁၀');
      expect(pinReq.normalizedPin, '482910');
      expect(pinReq.toString(), isNot(contains('CurrentSecretPassword1!')));
      expect(pinReq.toString(), isNot(contains('482910')));
      expect(pinReq.toString(), isNot(contains('၄၈၂၉၁၀')));

      const challenge = MfaEnrollmentChallenge(
        enrollmentToken: 'very-secret-enroll-jwt-1234567890',
        secret: 'JBSWY3DPEHPK3PXP',
        otpauthUrl: 'otpauth://totp/Vela:test?secret=JBSWY3DPEHPK3PXP',
        expiresInSeconds: 600,
      );
      expect(challenge.toString(), isNot(contains('very-secret-enroll-jwt-1234567890')));
      expect(challenge.toString(), isNot(contains('JBSWY3DPEHPK3PXP')));
      expect(challenge.toString(), isNot(contains('otpauth://')));
      expect(challenge.toString(), contains('[REDACTED]'));

      const confirmReq = ConfirmMfaRequest(
        enrollmentToken: 'very-secret-enroll-jwt-1234567890',
        code: '၁၂၃ ၄၅၆',
      );
      expect(confirmReq.normalizedCode, '123456');
      expect(confirmReq.toString(), isNot(contains('very-secret-enroll-jwt-1234567890')));
      expect(confirmReq.toString(), isNot(contains('123456')));

      const disableReq = DisableMfaRequest(
        currentPassword: 'CurrentSecretPassword1!',
        code: '၆၅၄၃၂၁',
      );
      expect(disableReq.normalizedCode, '654321');
      expect(disableReq.toString(), isNot(contains('CurrentSecretPassword1!')));
      expect(disableReq.toString(), isNot(contains('654321')));
    });

    test('ChangePasswordRequest omits currentRefreshToken when null or < 16 chars', () {
      const noToken = ChangePasswordRequest(
        currentPassword: 'OldPassword123!',
        newPassword: 'NewPassword123!',
      );
      expect(noToken.toJson().keys.toSet(), <String>{'currentPassword', 'newPassword'});

      const shortToken = ChangePasswordRequest(
        currentPassword: 'OldPassword123!',
        newPassword: 'NewPassword123!',
        currentRefreshToken: 'too-short',
      );
      expect(shortToken.toJson().keys.toSet(), <String>{'currentPassword', 'newPassword'});

      const validToken = ChangePasswordRequest(
        currentPassword: 'OldPassword123!',
        newPassword: 'NewPassword123!',
        currentRefreshToken: 'valid-refresh-token-1234567890',
      );
      expect(validToken.toJson(), <String, Object?>{
        'currentPassword': 'OldPassword123!',
        'newPassword': 'NewPassword123!',
        'currentRefreshToken': 'valid-refresh-token-1234567890',
      });
    });
  });

  group(
    'RemoteStaffProfileRepository NestJS wire contracts (all 9 /api/v1/users/me/* endpoints)',
    () {
      test(
        'verifies exact HTTP methods, paths, whitelisted DTO keys, and Myanmar digit normalization',
        () async {
          final tokenStorage = InMemoryTokenStorage();
          await tokenStorage.writeTokens(
            accessToken: 'staff-access-jwt',
            refreshToken: 'staff-refresh-token-1234567890abcdef',
          );

          final recordedCalls = <String>[];
          final dio = Dio(BaseOptions(baseUrl: 'http://127.0.0.1:4000'));
          final putDio = Dio(BaseOptions(baseUrl: 'http://127.0.0.1:4000'));

          final apiClient = PosApiClient(
            config: const PosAppConfig(apiBaseUrl: 'http://127.0.0.1:4000'),
            tokenStorage: tokenStorage,
            dio: dio,
          );

          dio.interceptors.add(
            InterceptorsWrapper(
              onRequest: (options, handler) {
                recordedCalls.add('${options.method} ${options.path}');
                expect(options.headers['x-client-platform'], 'mobile');
                expect(options.headers['Authorization'], 'Bearer staff-access-jwt');

                if (options.method == 'GET' && options.path == '/api/v1/users/me/profile') {
                  handler.resolve(
                    Response<Map<String, dynamic>>(
                      requestOptions: options,
                      statusCode: 200,
                      data: <String, dynamic>{
                        'id': 'user-staff-1',
                        'email': 'owner@duwunstar.com',
                        'fullName': 'U Aung Kyaw',
                        'phone': '09250001001',
                        'platformRole': 'NONE',
                        'isActive': true,
                        'createdAt': '2026-01-01T00:00:00Z',
                        'updatedAt': '2026-12-29T10:00:00Z',
                      },
                    ),
                  );
                  return;
                }
                if (options.method == 'PATCH' && options.path == '/api/v1/users/me/profile') {
                  final body = options.data as Map<String, Object?>;
                  expect(body.keys.toSet(), <String>{'fullName', 'phone'});
                  expect(body['fullName'], 'Daw Hla Hla');
                  expect(body['phone'], '09250009999');
                  handler.resolve(
                    Response<Map<String, dynamic>>(
                      requestOptions: options,
                      statusCode: 200,
                      data: <String, dynamic>{
                        'id': 'user-staff-1',
                        'email': 'owner@duwunstar.com',
                        'fullName': 'Daw Hla Hla',
                        'phone': '09250009999',
                        'platformRole': 'NONE',
                        'isActive': true,
                        'createdAt': '2026-01-01T00:00:00Z',
                        'updatedAt': '2026-12-29T11:00:00Z',
                      },
                    ),
                  );
                  return;
                }
                if (options.method == 'POST' &&
                    options.path == '/api/v1/users/me/change-password') {
                  final body = options.data as Map<String, Object?>;
                  expect(body, <String, Object?>{
                    'currentPassword': 'OldPassword123!',
                    'newPassword': 'NewPassword456!',
                    'currentRefreshToken': 'staff-refresh-token-1234567890abcdef',
                  });
                  handler.resolve(
                    Response<Map<String, dynamic>>(
                      requestOptions: options,
                      statusCode: 200,
                      data: <String, dynamic>{'success': true, 'revokedOtherSessionsCount': 1},
                    ),
                  );
                  return;
                }
                if (options.method == 'POST' &&
                    options.path == '/api/v1/users/me/revoke-all-sessions') {
                  expect(options.data, const <String, Object?>{});
                  handler.resolve(
                    Response<Map<String, dynamic>>(
                      requestOptions: options,
                      statusCode: 200,
                      data: <String, dynamic>{'success': true, 'revokedSessionsCount': 4},
                    ),
                  );
                  return;
                }
                if (options.method == 'GET' && options.path == '/api/v1/users/me/mfa') {
                  handler.resolve(
                    Response<Map<String, dynamic>>(
                      requestOptions: options,
                      statusCode: 200,
                      data: <String, dynamic>{'enabled': false, 'required': false},
                    ),
                  );
                  return;
                }
                if (options.method == 'POST' && options.path == '/api/v1/users/me/mfa/enroll') {
                  final body = options.data as Map<String, Object?>;
                  expect(body, <String, Object?>{'currentPassword': 'NewPassword456!'});
                  handler.resolve(
                    Response<Map<String, dynamic>>(
                      requestOptions: options,
                      statusCode: 200,
                      data: <String, dynamic>{
                        'enrollmentToken': 'enroll-token-12345678901234567890',
                        'secret': 'JBSWY3DPEHPK3PXP',
                        'otpauthUrl': 'otpauth://totp/Vela:owner?secret=JBSWY3DPEHPK3PXP',
                        'expiresInSeconds': 600,
                      },
                    ),
                  );
                  return;
                }
                if (options.method == 'POST' && options.path == '/api/v1/users/me/mfa/confirm') {
                  final body = options.data as Map<String, Object?>;
                  expect(body, <String, Object?>{
                    'enrollmentToken': 'enroll-token-12345678901234567890',
                    'code': '123456',
                  });
                  handler.resolve(
                    Response<Map<String, dynamic>>(
                      requestOptions: options,
                      statusCode: 200,
                      data: <String, dynamic>{'enabled': true},
                    ),
                  );
                  return;
                }
                if (options.method == 'POST' && options.path == '/api/v1/users/me/mfa/disable') {
                  final body = options.data as Map<String, Object?>;
                  expect(body, <String, Object?>{
                    'currentPassword': 'NewPassword456!',
                    'code': '654321',
                  });
                  handler.resolve(
                    Response<Map<String, dynamic>>(
                      requestOptions: options,
                      statusCode: 200,
                      data: <String, dynamic>{'enabled': false},
                    ),
                  );
                  return;
                }
                handler.reject(DioException(requestOptions: options, message: 'Unexpected route'));
              },
            ),
          );

          putDio.interceptors.add(
            InterceptorsWrapper(
              onRequest: (options, handler) {
                recordedCalls.add('${options.method} ${options.path}');
                expect(options.method, 'PUT');
                expect(options.path, '/api/v1/users/me/pos-pin');
                expect(options.headers['x-client-platform'], 'mobile');
                expect(options.headers['Authorization'], 'Bearer staff-access-jwt');
                expect(options.data, <String, Object?>{
                  'currentPassword': 'NewPassword456!',
                  'pin': '482910',
                });
                handler.resolve(
                  Response<Map<String, dynamic>>(
                    requestOptions: options,
                    statusCode: 200,
                    data: <String, dynamic>{
                      'membershipId': '55555555-5555-4555-8555-555555555555',
                      'pinSetAt': '2026-12-29T12:00:00Z',
                    },
                  ),
                );
              },
            ),
          );

          final repo = RemoteStaffProfileRepository(
            apiClient: apiClient,
            putDio: putDio,
            tokenStorage: tokenStorage,
          );

          // 1. GET /api/v1/users/me/profile
          final profile = await repo.getProfile();
          expect(profile.fullName, 'U Aung Kyaw');
          expect(profile.phone, '09250001001');

          // 2. PATCH /api/v1/users/me/profile (with Myanmar phone digits)
          final updated = await repo.updateProfile(
            const UpdateStaffProfileRequest(fullName: '  Daw Hla Hla  ', phone: '၀၉၂၅၀၀၀၉၉၉၉'),
          );
          expect(updated.fullName, 'Daw Hla Hla');
          expect(updated.phone, '09250009999');

          // 3. POST /api/v1/users/me/change-password
          final changed = await repo.changePassword(
            const ChangePasswordRequest(
              currentPassword: 'OldPassword123!',
              newPassword: 'NewPassword456!',
              currentRefreshToken: 'staff-refresh-token-1234567890abcdef',
            ),
          );
          expect(changed.success, isTrue);
          expect(changed.revokedOtherSessionsCount, 1);

          // 4. POST /api/v1/users/me/revoke-all-sessions
          final revoked = await repo.revokeAllSessions();
          expect(revoked.success, isTrue);
          expect(revoked.revokedSessionsCount, 4);

          // 5. PUT /api/v1/users/me/pos-pin (with Myanmar PIN digits)
          final pinRes = await repo.setMyPosPin(
            const SetPosPinRequest(currentPassword: 'NewPassword456!', pin: '၄၈၂၉၁၀'),
          );
          expect(pinRes.membershipId, '55555555-5555-4555-8555-555555555555');

          // 6. GET /api/v1/users/me/mfa
          final mfa = await repo.getMfaStatus();
          expect(mfa.enabled, isFalse);
          expect(mfa.required, isFalse);

          // 7. POST /api/v1/users/me/mfa/enroll
          final challenge = await repo.enrollMfa(currentPassword: 'NewPassword456!');
          expect(challenge.secret, 'JBSWY3DPEHPK3PXP');

          // 8. POST /api/v1/users/me/mfa/confirm (with Myanmar TOTP code)
          final confirmed = await repo.confirmMfa(
            ConfirmMfaRequest(enrollmentToken: challenge.enrollmentToken, code: '၁၂၃ ၄၅၆'),
          );
          expect(confirmed.enabled, isTrue);

          // 9. POST /api/v1/users/me/mfa/disable (with Myanmar TOTP code)
          final disabled = await repo.disableMfa(
            const DisableMfaRequest(currentPassword: 'NewPassword456!', code: '၆၅၄၃၂၁'),
          );
          expect(disabled.enabled, isFalse);

          expect(recordedCalls, <String>[
            'GET /api/v1/users/me/profile',
            'PATCH /api/v1/users/me/profile',
            'POST /api/v1/users/me/change-password',
            'POST /api/v1/users/me/revoke-all-sessions',
            'PUT /api/v1/users/me/pos-pin',
            'GET /api/v1/users/me/mfa',
            'POST /api/v1/users/me/mfa/enroll',
            'POST /api/v1/users/me/mfa/confirm',
            'POST /api/v1/users/me/mfa/disable',
          ]);
        },
      );

      test(
        'maps 403 PASSWORD_SESSION_REQUIRED on PUT /api/v1/users/me/pos-pin via putDio',
        () async {
          final tokenStorage = InMemoryTokenStorage();
          await tokenStorage.writeTokens(accessToken: 'pin-session-jwt');

          final putDio = Dio(BaseOptions(baseUrl: 'http://127.0.0.1:4000'));
          putDio.interceptors.add(
            InterceptorsWrapper(
              onRequest: (options, handler) {
                handler.reject(
                  DioException(
                    requestOptions: options,
                    type: DioExceptionType.badResponse,
                    response: Response<Map<String, dynamic>>(
                      requestOptions: options,
                      statusCode: 403,
                      data: <String, dynamic>{
                        'code': 'PASSWORD_SESSION_REQUIRED',
                        'message': 'POS PIN management requires a password-authenticated session.',
                      },
                    ),
                  ),
                );
              },
            ),
          );

          final repo = RemoteStaffProfileRepository(
            apiClient: PosApiClient(
              config: const PosAppConfig(apiBaseUrl: 'http://127.0.0.1:4000'),
              tokenStorage: tokenStorage,
            ),
            putDio: putDio,
            tokenStorage: tokenStorage,
          );

          await expectLater(
            () => repo.setMyPosPin(
              const SetPosPinRequest(currentPassword: 'Password123!', pin: '123456'),
            ),
            throwsA(
              isA<PosApiException>()
                  .having((e) => e.statusCode, 'statusCode', 403)
                  .having((e) => e.code, 'code', 'PASSWORD_SESSION_REQUIRED'),
            ),
          );
        },
      );
    },
  );

  group('StaffProfileSettingsSheet widget & accessibility flows', () {
    testWidgets('Edit Profile saves updated name and normalized Myanmar phone digits', (
      tester,
    ) async {
      final repo = _FakeStaffProfileRepository();
      StaffProfile? callbackProfile;

      await tester.pumpWidget(
        _wrapSheet(
          repository: repo,
          child: StaffProfileSettingsSheet(
            session: _sampleSession,
            activeBranchName: 'Main Shop',
            cachedCatalogCount: 42,
            cachedCustomerCount: 18,
            pendingOutboxCount: 2,
            onProfileUpdated: (updated) => callbackProfile = updated,
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.byType(BackdropFilter), findsNothing);
      expect(find.text('U Aung Kyaw'), findsOneWidget);
      expect(find.text('09250001001'), findsOneWidget);

      await tester.tap(find.byKey(const ValueKey<String>('profile-edit-toggle-button')));
      await tester.pumpAndSettle();

      await tester.enterText(
        find.byKey(const ValueKey<String>('profile-edit-fullname-input')),
        'Daw Mya Mya',
      );
      await tester.enterText(
        find.byKey(const ValueKey<String>('profile-edit-phone-input')),
        '၀၉၂၅၉၉၉၈၈၈၈',
      );

      await tester.tap(find.byKey(const ValueKey<String>('profile-edit-save-button')));
      await tester.pumpAndSettle();

      expect(repo.lastUpdateProfile, isNotNull);
      expect(repo.lastUpdateProfile!.toJson(), <String, Object?>{
        'fullName': 'Daw Mya Mya',
        'phone': '09259998888',
      });
      expect(callbackProfile?.fullName, 'Daw Mya Mya');
      expect(callbackProfile?.phone, '09259998888');
      expect(find.text('Daw Mya Mya'), findsOneWidget);
      expect(find.text('09259998888'), findsOneWidget);
      expect(find.text('Profile updated successfully.'), findsOneWidget);
    });

    testWidgets(
      'Change Password validates min length & mismatch, then submits with refresh token',
      (tester) async {
        final repo = _FakeStaffProfileRepository();

        await tester.pumpWidget(
          _wrapSheet(
            repository: repo,
            child: StaffProfileSettingsSheet(
              session: _sampleSession,
              readCurrentRefreshToken: () async => 'mobile-refresh-token-1234567890abcdef',
            ),
          ),
        );
        await tester.pumpAndSettle();

        final tile = find.byKey(const ValueKey<String>('profile-security-change-password-tile'));
        await tester.scrollUntilVisible(tile, 250, scrollable: find.byType(Scrollable).first);
        await tester.tap(tile);
        await tester.pumpAndSettle();

        // Case 1: New password < 10 chars
        await tester.enterText(
          find.byKey(const ValueKey<String>('change-password-current-input')),
          'OldPassword123!',
        );
        await tester.enterText(
          find.byKey(const ValueKey<String>('change-password-new-input')),
          'short99',
        );
        await tester.enterText(
          find.byKey(const ValueKey<String>('change-password-confirm-input')),
          'short99',
        );
        await tester.tap(find.byKey(const ValueKey<String>('change-password-submit-button')));
        await tester.pumpAndSettle();

        expect(find.text('New password must be at least 10 characters.'), findsOneWidget);
        expect(repo.lastChangePassword, isNull);

        // Case 2: Confirm password mismatch
        await tester.enterText(
          find.byKey(const ValueKey<String>('change-password-new-input')),
          'StrongNewPass123!',
        );
        await tester.enterText(
          find.byKey(const ValueKey<String>('change-password-confirm-input')),
          'DifferentPass123!',
        );
        await tester.tap(find.byKey(const ValueKey<String>('change-password-submit-button')));
        await tester.pumpAndSettle();

        expect(find.text('Confirm password does not match new password.'), findsOneWidget);
        expect(repo.lastChangePassword, isNull);

        // Case 3: Valid submit
        await tester.enterText(
          find.byKey(const ValueKey<String>('change-password-confirm-input')),
          'StrongNewPass123!',
        );
        await tester.tap(find.byKey(const ValueKey<String>('change-password-submit-button')));
        await tester.pumpAndSettle();

        expect(repo.lastChangePassword, isNotNull);
        expect(
          repo.lastChangePassword!.currentRefreshToken,
          'mobile-refresh-token-1234567890abcdef',
        );
        expect(find.text('Password updated. Revoked 2 other active sessions.'), findsOneWidget);
      },
    );

    testWidgets('Set Counter POS PIN normalizes Myanmar digits to ASCII and surfaces 403 note', (
      tester,
    ) async {
      final repo = _FakeStaffProfileRepository();

      await tester.pumpWidget(
        _wrapSheet(
          repository: repo,
          child: const StaffProfileSettingsSheet(session: _sampleSession),
        ),
      );
      await tester.pumpAndSettle();

      final pinTile = find.byKey(const ValueKey<String>('profile-security-pos-pin-tile'));
      await tester.scrollUntilVisible(pinTile, 250, scrollable: find.byType(Scrollable).first);
      await tester.tap(pinTile);
      await tester.pumpAndSettle();

      await tester.enterText(
        find.byKey(const ValueKey<String>('pos-pin-current-password-input')),
        'StrongPass123!',
      );
      await tester.enterText(find.byKey(const ValueKey<String>('pos-pin-new-input')), '၄၈၂၉၁၀');
      await tester.enterText(find.byKey(const ValueKey<String>('pos-pin-confirm-input')), '၄၈၂၉၁၀');
      await tester.tap(find.byKey(const ValueKey<String>('pos-pin-submit-button')));
      await tester.pumpAndSettle();

      expect(repo.lastSetPosPin, isNotNull);
      expect(repo.lastSetPosPin!.normalizedPin, '482910');
      expect(find.text('Counter POS PIN updated successfully.'), findsOneWidget);

      // Now verify 403 PASSWORD_SESSION_REQUIRED shows friendly explanation
      repo.setPinError = const PosApiException(
        message: 'Password session required',
        statusCode: 403,
        code: 'PASSWORD_SESSION_REQUIRED',
      );

      await tester.tap(pinTile);
      await tester.pumpAndSettle();
      await tester.enterText(
        find.byKey(const ValueKey<String>('pos-pin-current-password-input')),
        'StrongPass123!',
      );
      await tester.enterText(find.byKey(const ValueKey<String>('pos-pin-new-input')), '123456');
      await tester.enterText(find.byKey(const ValueKey<String>('pos-pin-confirm-input')), '123456');
      await tester.tap(find.byKey(const ValueKey<String>('pos-pin-submit-button')));
      await tester.pumpAndSettle();

      expect(find.textContaining('requires a password sign-in'), findsOneWidget);
    });

    testWidgets('TOTP MFA enroll -> copy secret -> confirm flow enables 2FA live', (tester) async {
      final repo = _FakeStaffProfileRepository();
      String? copiedClipboardText;

      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(
        SystemChannels.platform,
        (call) async {
          if (call.method == 'Clipboard.setData') {
            final args = call.arguments as Map<dynamic, dynamic>;
            copiedClipboardText = args['text'] as String?;
          }
          return null;
        },
      );
      addTearDown(() {
        TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(
          SystemChannels.platform,
          null,
        );
      });

      await tester.pumpWidget(
        _wrapSheet(
          repository: repo,
          child: const StaffProfileSettingsSheet(session: _sampleSession),
        ),
      );
      await tester.pumpAndSettle();

      final mfaTile = find.byKey(const ValueKey<String>('profile-security-mfa-tile'));
      await tester.scrollUntilVisible(mfaTile, 250, scrollable: find.byType(Scrollable).first);
      expect(find.text('Not Enabled'), findsOneWidget);

      await tester.tap(mfaTile);
      await tester.pumpAndSettle();

      // Step 1: Enter password
      await tester.enterText(
        find.byKey(const ValueKey<String>('mfa-enroll-password-input')),
        'StrongPass123!',
      );
      await tester.tap(find.byKey(const ValueKey<String>('mfa-enroll-start-button')));
      await tester.pumpAndSettle();

      expect(repo.lastEnrollPassword, 'StrongPass123!');
      expect(find.text('JBSWY3DPEHPK3PXP'), findsOneWidget);

      // Step 2: Copy Base32 secret
      await tester.tap(find.byKey(const ValueKey<String>('mfa-enroll-copy-secret-button')));
      await tester.pumpAndSettle();
      expect(copiedClipboardText, 'JBSWY3DPEHPK3PXP');
      expect(find.text('Secret Copied'), findsOneWidget);

      // Step 3: Enter 6-digit Myanmar TOTP code and confirm
      await tester.enterText(find.byKey(const ValueKey<String>('mfa-enroll-code-input')), '၁၂၃၄၅၆');
      await tester.tap(find.byKey(const ValueKey<String>('mfa-enroll-confirm-button')));
      await tester.pumpAndSettle();

      expect(repo.lastConfirmMfa, isNotNull);
      expect(repo.lastConfirmMfa!.normalizedCode, '123456');
      expect(find.text('Enabled'), findsOneWidget);
      expect(find.text('Two-factor authentication (2FA) enabled.'), findsOneWidget);
    });

    testWidgets('Revoke All Sessions confirmation invokes API and triggers onSignOut', (
      tester,
    ) async {
      final repo = _FakeStaffProfileRepository();
      var signOutCount = 0;

      await tester.pumpWidget(
        _wrapSheet(
          repository: repo,
          child: StaffProfileSettingsSheet(
            session: _sampleSession,
            onSignOut: () => signOutCount += 1,
          ),
        ),
      );
      await tester.pumpAndSettle();

      final revokeTile = find.byKey(const ValueKey<String>('profile-security-revoke-all-tile'));
      await tester.scrollUntilVisible(revokeTile, 250, scrollable: find.byType(Scrollable).first);
      await tester.ensureVisible(revokeTile);
      await tester.pumpAndSettle();
      await tester.tap(revokeTile);
      await tester.pumpAndSettle();

      expect(find.text('Sign Out All Devices?'), findsOneWidget);
      await tester.tap(find.byKey(const ValueKey<String>('revoke-all-confirm-button')));
      await tester.pumpAndSettle();

      expect(repo.revokeAllCalls, 1);
      expect(signOutCount, 1);
    });

    testWidgets('Disable 2FA flow succeeds when optional and Preferences switch EN->MY live', (
      tester,
    ) async {
      final repo = _FakeStaffProfileRepository(
        initialMfa: const StaffMfaStatus(enabled: true, required: false),
      );

      await tester.pumpWidget(
        _wrapSheet(
          repository: repo,
          child: StaffProfileSettingsSheet(
            session: _sampleSession,
            isReleaseMode: true,
            onOpenDevServer: () {},
          ),
        ),
      );
      await tester.pumpAndSettle();

      // Release mode must never expose Dev Server URL tile
      expect(find.byKey(const ValueKey<String>('profile-dev-server-tile')), findsNothing);

      // Disable optional 2FA
      final mfaTile = find.byKey(const ValueKey<String>('profile-security-mfa-tile'));
      await tester.scrollUntilVisible(mfaTile, 250, scrollable: find.byType(Scrollable).first);
      await tester.ensureVisible(mfaTile);
      await tester.pumpAndSettle();
      expect(find.text('Enabled'), findsOneWidget);

      await tester.tap(mfaTile);
      await tester.pumpAndSettle();

      await tester.enterText(
        find.byKey(const ValueKey<String>('mfa-disable-password-input')),
        'StrongPass123!',
      );
      await tester.enterText(
        find.byKey(const ValueKey<String>('mfa-disable-code-input')),
        '၆၅၄၃၂၁',
      );
      await tester.tap(find.byKey(const ValueKey<String>('mfa-disable-submit-button')));
      await tester.pumpAndSettle();

      expect(repo.lastDisableMfa, isNotNull);
      expect(repo.lastDisableMfa!.normalizedCode, '654321');
      expect(find.text('Not Enabled'), findsOneWidget);
      expect(find.text('Two-factor authentication (2FA) disabled.'), findsOneWidget);

      // Switch locale to Myanmar and verify live bilingual header update
      final myChip = find.byKey(const ValueKey<String>('profile-pref-locale-my'));
      await tester.scrollUntilVisible(myChip, -250, scrollable: find.byType(Scrollable).first);
      await tester.ensureVisible(myChip);
      await tester.pumpAndSettle();
      await tester.tap(myChip);
      await tester.pumpAndSettle();

      expect(find.text('အကောင့်နှင့် ဆက်တင်များ'), findsOneWidget);
    });

    testWidgets('Diagnostics log viewer renders sanitized AppLogger entries and copies text', (
      tester,
    ) async {
      final repo = _FakeStaffProfileRepository();
      final logger = AppLogger(isReleaseMode: false);
      logger.error(
        tag: 'HTTP',
        message: 'Checkout retry failed with Authorization: Bearer secret.jwt.token',
        method: 'POST',
        statusCode: 503,
        requestId: 'req-pos-diag-999',
      );
      addTearDown(logger.dispose);

      String? copiedDiagnostics;
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(
        SystemChannels.platform,
        (call) async {
          if (call.method == 'Clipboard.setData') {
            final args = call.arguments as Map<dynamic, dynamic>;
            copiedDiagnostics = args['text'] as String?;
          }
          return null;
        },
      );
      addTearDown(() {
        TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(
          SystemChannels.platform,
          null,
        );
      });

      await tester.pumpWidget(
        _wrapSheet(
          repository: repo,
          logger: logger,
          child: const StaffProfileSettingsSheet(
            session: _sampleSession,
            cachedCatalogCount: 120,
            cachedCustomerCount: 35,
            pendingOutboxCount: 1,
            activeServerUrl: 'http://192.168.1.50:4000',
            appVersion: '1.2.3+4',
            isReleaseMode: false,
          ),
        ),
      );
      await tester.pumpAndSettle();

      final diagTile = find.byKey(const ValueKey<String>('profile-diagnostics-tile'));
      await tester.scrollUntilVisible(diagTile, 300, scrollable: find.byType(Scrollable).first);
      expect(find.text('120'), findsOneWidget);
      expect(find.text('35'), findsOneWidget);
      expect(find.text('Unsynced offline sales are always preserved.'), findsOneWidget);

      await tester.tap(diagTile);
      await tester.pumpAndSettle();

      expect(find.textContaining('req-pos-diag-999'), findsWidgets);
      expect(find.textContaining('secret.jwt.token'), findsNothing);
      expect(find.textContaining('[REDACTED]'), findsOneWidget);

      await tester.tap(find.byKey(const ValueKey<String>('diagnostics-copy-button')));
      await tester.pumpAndSettle();

      expect(copiedDiagnostics, isNotNull);
      expect(copiedDiagnostics, contains('req-pos-diag-999'));
      expect(copiedDiagnostics, isNot(contains('secret.jwt.token')));
      expect(find.text('Sanitized diagnostics copied to clipboard.'), findsOneWidget);
    });

    testWidgets('meets Android and iOS tap target guidelines across the settings hub', (
      tester,
    ) async {
      final repo = _FakeStaffProfileRepository();
      final semanticsHandle = tester.ensureSemantics();

      await tester.pumpWidget(
        _wrapSheet(
          repository: repo,
          child: StaffProfileSettingsSheet(
            session: _sampleSession,
            activeBranchName: 'Main Shop',
            activeServerUrl: 'http://localhost:4000',
            isReleaseMode: false,
            onOpenDevServer: () {},
            onOpenShift: () {},
            onOpenPinSwitch: () {},
            onSignOut: () {},
            onForceResync: () async {},
            onClearLocalCache: () async {},
          ),
        ),
      );
      await tester.pumpAndSettle();

      await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
      await expectLater(tester, meetsGuideline(iOSTapTargetGuideline));

      // Scroll down to verify bottom sections (Security, Offline Storage, Diagnostics, Sign Out)
      await tester.drag(
        find.byKey(const ValueKey<String>('staff-profile-scroll-list')),
        const Offset(0, -600),
      );
      await tester.pumpAndSettle();

      await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
      await expectLater(tester, meetsGuideline(iOSTapTargetGuideline));

      semanticsHandle.dispose();
    });

    testWidgets(
      'StaffSettingsSectionMode.profileOnly and securityOnly isolate sections cleanly and satisfy tap target guidelines',
      (tester) async {
        final repo = _FakeStaffProfileRepository();
        final semanticsHandle = tester.ensureSemantics();

        // 1. profileOnly mode -> Manage Profile ONLY
        await tester.pumpWidget(
          _wrapSheet(
            repository: repo,
            child: StaffProfileSettingsSheet(
              session: _sampleSession,
              fullPage: true,
              mode: StaffSettingsSectionMode.profileOnly,
              activeBranchName: 'Main Shop',
              onOpenShift: () {},
              onOpenPinSwitch: () {},
              onSignOut: () {},
              onForceResync: () async {},
            ),
          ),
        );
        await tester.pumpAndSettle();

        expect(find.byKey(const ValueKey<String>('pos-profile-settings-screen')), findsOneWidget);
        expect(find.text('Manage Profile'), findsOneWidget);
        expect(find.byKey(const ValueKey<String>('profile-edit-toggle-button')), findsOneWidget);
        expect(find.byKey(const ValueKey<String>('profile-open-shift-tile')), findsNothing);
        expect(find.byKey(const ValueKey<String>('profile-pref-theme-segmented')), findsNothing);
        expect(
          find.byKey(const ValueKey<String>('profile-security-change-password-tile')),
          findsNothing,
        );
        expect(find.byKey(const ValueKey<String>('profile-diagnostics-tile')), findsNothing);
        expect(find.byKey(const ValueKey<String>('profile-sign-out-button')), findsNothing);
        expect(find.byType(BackdropFilter), findsNothing);
        await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
        await expectLater(tester, meetsGuideline(iOSTapTargetGuideline));

        // 2. securityOnly mode -> Security & Counter Access ONLY + AppBar refresh reloads 2FA
        await tester.pumpWidget(
          _wrapSheet(
            repository: repo,
            child: StaffProfileSettingsSheet(
              session: _sampleSession,
              fullPage: true,
              mode: StaffSettingsSectionMode.securityOnly,
              onSignOut: () {},
            ),
          ),
        );
        await tester.pumpAndSettle();

        expect(find.byKey(const ValueKey<String>('pos-security-settings-screen')), findsOneWidget);
        expect(find.text('Security & Counter Access'), findsOneWidget);
        expect(find.byKey(const ValueKey<String>('profile-edit-toggle-button')), findsNothing);
        expect(
          find.byKey(const ValueKey<String>('profile-security-change-password-tile')),
          findsOneWidget,
        );
        expect(find.byKey(const ValueKey<String>('profile-security-pos-pin-tile')), findsOneWidget);
        expect(find.byKey(const ValueKey<String>('profile-security-mfa-tile')), findsOneWidget);
        expect(
          find.byKey(const ValueKey<String>('profile-security-revoke-all-tile')),
          findsOneWidget,
        );
        expect(find.byKey(const ValueKey<String>('profile-sign-out-button')), findsNothing);
        expect(find.byKey(const ValueKey<String>('staff-profile-refresh-button')), findsOneWidget);
        expect(find.byType(BackdropFilter), findsNothing);
        await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
        await expectLater(tester, meetsGuideline(iOSTapTargetGuideline));

        semanticsHandle.dispose();
      },
    );
  });
}
