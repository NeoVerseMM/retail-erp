import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';
import 'package:retail_erp_mobile/core/di/core_providers.dart';
import 'package:retail_erp_mobile/core/errors/app_failure.dart';
import 'package:retail_erp_mobile/core/preferences/preferences_controller.dart';
import 'package:retail_erp_mobile/core/preferences/preferences_models.dart';
import 'package:retail_erp_mobile/core/preferences/preferences_repository.dart';
import 'package:retail_erp_mobile/core/security/token_storage.dart';
import 'package:retail_erp_mobile/features/auth/domain/auth_models.dart';
import 'package:retail_erp_mobile/features/auth/domain/auth_repository.dart';
import 'package:retail_erp_mobile/features/auth/presentation/auth_controller.dart';

class MockAuthRepository extends Mock implements AuthRepository {}

class MockPreferencesRepository extends Mock implements PreferencesRepository {}

AuthSession _customerSession({
  AppThemePreference themeMode = AppThemePreference.dark,
  AppLocaleCode locale = AppLocaleCode.my,
}) => AuthSession(
  actorType: AppActorType.customer,
  audience: 'retail-erp:portal',
  requiresTenantSelection: false,
  user: const AuthUser(id: 'cu-1', fullName: 'ဦးကျော်မင်း', phone: '09400000001'),
  tenant: const AuthTenant(
    id: 't-1',
    slug: 'duwun-star-demo',
    name: 'Duwun Star',
    nameSecondary: 'ဓူ၀ံကြယ် လျှပ်စစ်နှင့် အီလက်ထရောနစ် ပစ္စည်းဆိုင်',
    status: 'ACTIVE',
    workspaceMode: AppWorkspaceMode.demo,
    organizationGroupSlug: 'duwun-star',
    defaultCurrency: 'MMK',
    currencyScale: 0,
    timezone: 'Asia/Yangon',
  ),
  customer: const AuthCustomerSummary(
    id: 'c-1',
    code: 'CUST-001',
    name: 'ဦးကျော်မင်း',
    phone: '09400000001',
  ),
  portalPreferences: PortalPreferences(themeMode: themeMode, locale: locale),
);

AuthSession _staffSession({
  AppThemePreference themeMode = AppThemePreference.light,
  AppLocaleCode locale = AppLocaleCode.en,
}) => AuthSession(
  actorType: AppActorType.staff,
  audience: 'retail-erp:staff',
  requiresTenantSelection: false,
  user: const AuthUser(id: 'u-1', fullName: 'Shop Owner', email: 'owner@duwun-star.local'),
  tenant: const AuthTenant(
    id: 't-1',
    slug: 'duwun-star-demo',
    name: 'Duwun Star',
    status: 'ACTIVE',
    workspaceMode: AppWorkspaceMode.demo,
    organizationGroupSlug: 'duwun-star',
    defaultCurrency: 'MMK',
    currencyScale: 0,
    timezone: 'Asia/Yangon',
  ),
  preferences: UserPreferences(themeMode: themeMode, locale: locale),
);

void main() {
  group('PreferencesController', () {
    test(
      'hydrates from customer session and persists optimistic update via portal PATCH',
      () async {
        final authRepo = MockAuthRepository();
        final prefsRepo = MockPreferencesRepository();
        when(() => authRepo.restoreSession()).thenAnswer((_) async => _customerSession());

        final completer = Completer<PortalPreferences>();
        when(
          () =>
              prefsRepo.updatePortalPreferences(themeMode: AppThemePreference.light, locale: null),
        ).thenAnswer((_) => completer.future);

        final container = ProviderContainer(
          overrides: [
            authRepositoryProvider.overrideWithValue(authRepo),
            preferencesRepositoryProvider.overrideWithValue(prefsRepo),
            tokenStorageProvider.overrideWithValue(InMemoryTokenStorage()),
          ],
        );
        addTearDown(container.dispose);

        await container.read(authControllerProvider.future);
        final initial = container.read(preferencesControllerProvider);
        expect(initial.themeMode, AppThemePreference.dark);
        expect(initial.locale, AppLocaleCode.my);
        expect(initial.isUpdating, isFalse);

        final future = container
            .read(preferencesControllerProvider.notifier)
            .updatePreferences(themeMode: AppThemePreference.light);

        // Optimistic state updates immediately while request is in flight.
        final optimistic = container.read(preferencesControllerProvider);
        expect(optimistic.themeMode, AppThemePreference.light);
        expect(optimistic.locale, AppLocaleCode.my);
        expect(optimistic.isUpdating, isTrue);

        completer.complete(
          const PortalPreferences(
            themeMode: AppThemePreference.light,
            locale: AppLocaleCode.my,
            updatedAt: '2026-11-21T12:00:00.000Z',
          ),
        );
        expect(await future, isTrue);

        final settled = container.read(preferencesControllerProvider);
        expect(settled.themeMode, AppThemePreference.light);
        expect(settled.locale, AppLocaleCode.my);
        expect(settled.isUpdating, isFalse);
        expect(settled.errorMessage, isNull);
        expect(
          container.read(authControllerProvider).asData?.value?.portalPreferences?.themeMode,
          AppThemePreference.light,
        );
        verify(
          () =>
              prefsRepo.updatePortalPreferences(themeMode: AppThemePreference.light, locale: null),
        ).called(1);
      },
    );

    test('rolls back cleanly and surfaces errorMessage when PATCH fails', () async {
      final authRepo = MockAuthRepository();
      final prefsRepo = MockPreferencesRepository();
      when(() => authRepo.restoreSession()).thenAnswer(
        (_) async =>
            _customerSession(themeMode: AppThemePreference.light, locale: AppLocaleCode.en),
      );
      when(() => prefsRepo.updatePortalPreferences(themeMode: null, locale: AppLocaleCode.my))
          .thenThrow(const NetworkFailure(message: 'Unable to reach server.'));

      final container = ProviderContainer(
        overrides: [
          authRepositoryProvider.overrideWithValue(authRepo),
          preferencesRepositoryProvider.overrideWithValue(prefsRepo),
          tokenStorageProvider.overrideWithValue(InMemoryTokenStorage()),
        ],
      );
      addTearDown(container.dispose);

      await container.read(authControllerProvider.future);
      final ok = await container
          .read(preferencesControllerProvider.notifier)
          .updatePreferences(locale: AppLocaleCode.my);

      expect(ok, isFalse);
      final rolledBack = container.read(preferencesControllerProvider);
      expect(rolledBack.themeMode, AppThemePreference.light);
      expect(rolledBack.locale, AppLocaleCode.en);
      expect(rolledBack.isUpdating, isFalse);
      expect(rolledBack.errorMessage, 'Unable to reach server.');

      container.read(preferencesControllerProvider.notifier).clearError();
      expect(container.read(preferencesControllerProvider).errorMessage, isNull);
    });

    test('hydrates from staff session and persists via /users/me/preferences PATCH', () async {
      final authRepo = MockAuthRepository();
      final prefsRepo = MockPreferencesRepository();
      when(() => authRepo.restoreSession()).thenAnswer((_) async => _staffSession());
      when(
        () => prefsRepo.updateUserPreferences(
          themeMode: AppThemePreference.dark,
          locale: AppLocaleCode.my,
        ),
      ).thenAnswer(
        (_) async => const UserPreferences(
          themeMode: AppThemePreference.dark,
          locale: AppLocaleCode.my,
          updatedAt: '2026-11-21T12:00:00.000Z',
        ),
      );

      final container = ProviderContainer(
        overrides: [
          authRepositoryProvider.overrideWithValue(authRepo),
          preferencesRepositoryProvider.overrideWithValue(prefsRepo),
          tokenStorageProvider.overrideWithValue(InMemoryTokenStorage()),
        ],
      );
      addTearDown(container.dispose);

      await container.read(authControllerProvider.future);
      expect(container.read(preferencesControllerProvider).themeMode, AppThemePreference.light);
      expect(container.read(preferencesControllerProvider).locale, AppLocaleCode.en);

      final ok = await container
          .read(preferencesControllerProvider.notifier)
          .updatePreferences(themeMode: AppThemePreference.dark, locale: AppLocaleCode.my);
      expect(ok, isTrue);
      expect(container.read(preferencesControllerProvider).themeMode, AppThemePreference.dark);
      expect(container.read(preferencesControllerProvider).locale, AppLocaleCode.my);
      verify(
        () => prefsRepo.updateUserPreferences(
          themeMode: AppThemePreference.dark,
          locale: AppLocaleCode.my,
        ),
      ).called(1);
    });

    test('allows pre-login local preference toggle without server PATCH', () async {
      final authRepo = MockAuthRepository();
      final prefsRepo = MockPreferencesRepository();
      when(() => authRepo.restoreSession()).thenAnswer((_) async => null);

      final container = ProviderContainer(
        overrides: [
          authRepositoryProvider.overrideWithValue(authRepo),
          preferencesRepositoryProvider.overrideWithValue(prefsRepo),
          tokenStorageProvider.overrideWithValue(InMemoryTokenStorage()),
        ],
      );
      addTearDown(container.dispose);

      await container.read(authControllerProvider.future);
      final ok = await container
          .read(preferencesControllerProvider.notifier)
          .updatePreferences(locale: AppLocaleCode.my, themeMode: AppThemePreference.dark);
      expect(ok, isTrue);
      expect(container.read(preferencesControllerProvider).locale, AppLocaleCode.my);
      expect(container.read(preferencesControllerProvider).themeMode, AppThemePreference.dark);
      verifyNever(
        () => prefsRepo.updatePortalPreferences(
          themeMode: any(named: 'themeMode'),
          locale: any(named: 'locale'),
        ),
      );
      verifyNever(
        () => prefsRepo.updateUserPreferences(
          themeMode: any(named: 'themeMode'),
          locale: any(named: 'locale'),
        ),
      );
    });
  });
}
