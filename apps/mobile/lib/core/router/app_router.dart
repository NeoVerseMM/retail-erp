import 'package:flutter/foundation.dart' show kReleaseMode;
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart' hide VelaBrandMark;

import '../../features/auth/domain/auth_models.dart';
import '../../features/auth/presentation/auth_controller.dart';
import '../../features/auth/presentation/login_screen.dart';
import '../../features/portal/presentation/portal_invoices_screen.dart';
import '../../features/portal/presentation/portal_loyalty_screen.dart';
import '../../features/portal/presentation/portal_overview_screen.dart';
import '../../features/portal/presentation/portal_receipts_screen.dart';
import '../../features/portal/presentation/portal_shell_screen.dart';
import '../../features/settings/presentation/customer_diagnostics_screen.dart';
import '../../features/settings/presentation/customer_legal_screen.dart';
import '../../features/settings/presentation/customer_profile_screen.dart';
import '../../features/settings/presentation/customer_settings_screen.dart';
import '../errors/app_failure.dart';
import '../l10n/app_l10n.dart';
import '../preferences/preferences_controller.dart';
import '../widgets/app_widgets.dart';

class _RouterRefreshNotifier extends ChangeNotifier {
  void refresh() {
    notifyListeners();
  }
}

bool _isPublicUtilityRoute(String location) =>
    location == '/settings' || location == '/diagnostics' || location == '/legal';

bool _resolveReleaseMode(Object? extra) => kReleaseMode || (extra is bool ? extra : false);

/// Pure audience and session state router redirect evaluator.
///
/// Public utility screens (`/settings`, `/diagnostics`, `/legal`) are accessible
/// both pre-auth (from Login or Splash offline recovery) and post-auth, whereas
/// every `/portal*` route (including `/portal/profile`) is strictly restricted
/// to authenticated customers.
String? redirectForAuthState(AsyncValue<AuthSession?> authState, String location) {
  if (authState.isLoading) {
    return location == '/splash' ? null : '/splash';
  }
  final session = authState.asData?.value;
  if (authState.hasError && session == null) {
    if (_isPublicUtilityRoute(location)) {
      return null;
    }
    return location == '/splash' ? null : '/splash';
  }
  if (session == null || session.actorType != AppActorType.customer) {
    if (_isPublicUtilityRoute(location)) {
      return null;
    }
    return location == '/login' ? null : '/login';
  }
  if (location.startsWith('/portal') || _isPublicUtilityRoute(location)) {
    return null;
  }
  return '/portal';
}

final appRouterProvider = Provider<GoRouter>((ref) {
  final rootKey = GlobalKey<NavigatorState>(debugLabel: 'root');
  final refreshNotifier = _RouterRefreshNotifier();

  ref.listen<AsyncValue<AuthSession?>>(authControllerProvider, (_, _) => refreshNotifier.refresh());

  final router = GoRouter(
    navigatorKey: rootKey,
    initialLocation: '/splash',
    refreshListenable: refreshNotifier,
    redirect: (context, state) {
      final authState = ref.read(authControllerProvider);
      return redirectForAuthState(authState, state.matchedLocation);
    },
    routes: [
      GoRoute(path: '/splash', builder: (context, state) => const SplashScreen()),
      GoRoute(path: '/login', builder: (context, state) => const LoginScreen()),
      GoRoute(
        path: '/settings',
        pageBuilder: (context, state) => buildVelaTransitionPage<void>(
          context: context,
          key: state.pageKey,
          type: VelaTransitionType.slideFade,
          child: CustomerSettingsScreen(isReleaseMode: _resolveReleaseMode(state.extra)),
        ),
      ),
      GoRoute(
        path: '/diagnostics',
        pageBuilder: (context, state) => buildVelaTransitionPage<void>(
          context: context,
          key: state.pageKey,
          type: VelaTransitionType.slideFade,
          child: CustomerDiagnosticsScreen(isReleaseMode: _resolveReleaseMode(state.extra)),
        ),
      ),
      GoRoute(
        path: '/legal',
        pageBuilder: (context, state) => buildVelaTransitionPage<void>(
          context: context,
          key: state.pageKey,
          type: VelaTransitionType.slideFade,
          child: const CustomerLegalScreen(),
        ),
      ),
      GoRoute(
        path: '/portal/settings',
        pageBuilder: (context, state) => buildVelaTransitionPage<void>(
          context: context,
          key: state.pageKey,
          type: VelaTransitionType.slideFade,
          child: CustomerSettingsScreen(isReleaseMode: _resolveReleaseMode(state.extra)),
        ),
      ),
      GoRoute(
        path: '/portal/profile',
        pageBuilder: (context, state) => buildVelaTransitionPage<void>(
          context: context,
          key: state.pageKey,
          type: VelaTransitionType.slideFade,
          child: const CustomerProfileScreen(),
        ),
      ),
      GoRoute(
        path: '/portal/diagnostics',
        pageBuilder: (context, state) => buildVelaTransitionPage<void>(
          context: context,
          key: state.pageKey,
          type: VelaTransitionType.slideFade,
          child: CustomerDiagnosticsScreen(isReleaseMode: _resolveReleaseMode(state.extra)),
        ),
      ),
      GoRoute(
        path: '/portal/legal',
        pageBuilder: (context, state) => buildVelaTransitionPage<void>(
          context: context,
          key: state.pageKey,
          type: VelaTransitionType.slideFade,
          child: const CustomerLegalScreen(),
        ),
      ),
      StatefulShellRoute.indexedStack(
        builder: (context, state, navigationShell) {
          return PortalShellScreen(navigationShell: navigationShell);
        },
        branches: [
          StatefulShellBranch(
            routes: [
              GoRoute(path: '/portal', builder: (context, state) => const PortalOverviewScreen()),
            ],
          ),
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: '/portal/invoices',
                builder: (context, state) => const PortalInvoicesScreen(),
                routes: [
                  GoRoute(
                    path: ':id',
                    parentNavigatorKey: rootKey,
                    pageBuilder: (context, state) => buildVelaTransitionPage<void>(
                      context: context,
                      key: state.pageKey,
                      type: VelaTransitionType.slideFade,
                      child: PortalInvoiceDetailScreen(invoiceId: state.pathParameters['id'] ?? ''),
                    ),
                  ),
                ],
              ),
            ],
          ),
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: '/portal/receipts',
                builder: (context, state) => const PortalReceiptsScreen(),
                routes: [
                  GoRoute(
                    path: ':id',
                    parentNavigatorKey: rootKey,
                    pageBuilder: (context, state) => buildVelaTransitionPage<void>(
                      context: context,
                      key: state.pageKey,
                      type: VelaTransitionType.slideFade,
                      child: PortalReceiptDetailScreen(receiptId: state.pathParameters['id'] ?? ''),
                    ),
                  ),
                ],
              ),
            ],
          ),
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: '/portal/loyalty',
                builder: (context, state) => const PortalLoyaltyScreen(),
              ),
            ],
          ),
        ],
      ),
    ],
  );

  ref.onDispose(() {
    router.dispose();
    refreshNotifier.dispose();
  });

  return router;
});

class SplashScreen extends ConsumerWidget {
  const SplashScreen({super.key});

  String _recoveryMessageFor(Object? error, AppL10n l10n) {
    if (error is NetworkFailure) {
      if (error.kind == NetworkErrorKind.offline || error.kind == NetworkErrorKind.unknown) {
        return l10n.sessionRestoreOfflineMessage;
      }
      return error.localizedMessage(l10n, fallback: l10n.sessionRestoreOfflineMessage);
    }
    if (error is ServiceUnavailableFailure || error is ServerFailure) {
      return l10n.sessionRestoreUnavailableMessage;
    }
    if (error is AppFailure) {
      return error.localizedMessage(l10n, fallback: l10n.sessionRestoreUnavailableMessage);
    }
    return l10n.sessionRestoreUnavailableMessage;
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final authState = ref.watch(authControllerProvider);
    final isBusy = ref.watch(authBusyProvider);
    final l10n = context.l10n;
    final colors = context.appColors;

    if (authState.isLoading || isBusy || !authState.hasError) {
      return Scaffold(
        body: SafeArea(
          child: Center(
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(AppSpacing.lg),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: <Widget>[
                  const VelaBrandMark(size: 56),
                  const SizedBox(height: AppSpacing.md),
                  AppLoadingState(message: l10n.restoringSession),
                ],
              ),
            ),
          ),
        ),
      );
    }

    final isMyanmar = context.isMyanmarLocale;
    final activeLocale = ref.watch(preferencesControllerProvider.select((s) => s.locale));
    final horizontalPadding = AppBreakpoints.isTabletOrWider(MediaQuery.sizeOf(context).width)
        ? AppSpacing.xxl
        : AppSpacing.md;
    final recoveryMessage = _recoveryMessageFor(authState.error, l10n);

    return Scaffold(
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: EdgeInsets.symmetric(horizontal: horizontalPadding, vertical: AppSpacing.lg),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 440),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: <Widget>[
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.center,
                    children: <Widget>[
                      Expanded(
                        child: Wrap(
                          spacing: AppSpacing.sm,
                          runSpacing: AppSpacing.xs,
                          children: <Widget>[
                            ChoiceChip(
                              tooltip: l10n.languageEnglish,
                              label: Text(
                                'EN',
                                style: AppTypography.withMyanmarSafety(
                                  AppTypography.label(
                                    activeLocale == AppLocaleCode.en
                                        ? colors.accent
                                        : colors.textPrimary,
                                    myanmar: true,
                                  ),
                                ),
                              ),
                              selected: activeLocale == AppLocaleCode.en,
                              showCheckmark: false,
                              padding: const EdgeInsets.symmetric(
                                horizontal: AppSpacing.md,
                                vertical: 6,
                              ),
                              materialTapTargetSize: MaterialTapTargetSize.padded,
                              onSelected: (_) => ref
                                  .read(preferencesControllerProvider.notifier)
                                  .updatePreferences(locale: AppLocaleCode.en),
                            ),
                            ChoiceChip(
                              tooltip: isMyanmar ? null : 'Myanmar (မြန်မာ)',
                              label: Text(
                                'မြန်မာ',
                                style: AppTypography.withMyanmarSafety(
                                  AppTypography.label(
                                    activeLocale == AppLocaleCode.my
                                        ? colors.accent
                                        : colors.textPrimary,
                                    myanmar: true,
                                  ),
                                ),
                              ),
                              selected: activeLocale == AppLocaleCode.my,
                              showCheckmark: false,
                              padding: const EdgeInsets.symmetric(
                                horizontal: AppSpacing.md,
                                vertical: 6,
                              ),
                              materialTapTargetSize: MaterialTapTargetSize.padded,
                              onSelected: (_) => ref
                                  .read(preferencesControllerProvider.notifier)
                                  .updatePreferences(locale: AppLocaleCode.my),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(width: AppSpacing.sm),
                      const PreferencesAppBarButton(),
                    ],
                  ),
                  const SizedBox(height: AppSpacing.lg),
                  AppCard(
                    padding: const EdgeInsets.all(AppSpacing.lg),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: <Widget>[
                        const Center(child: VelaBrandMark(size: 56)),
                        const SizedBox(height: AppSpacing.md),
                        Semantics(
                          header: true,
                          child: Text(
                            l10n.appTitle,
                            textAlign: TextAlign.center,
                            style: AppTypography.withMyanmarSafety(
                              AppTypography.pageTitle(colors.textPrimary, myanmar: isMyanmar),
                            ),
                          ),
                        ),
                        const SizedBox(height: AppSpacing.xs),
                        Text(
                          l10n.sessionRestoreFailedTitle,
                          textAlign: TextAlign.center,
                          style: AppTypography.withMyanmarSafety(
                            AppTypography.subsectionTitle(colors.textSecondary, myanmar: isMyanmar),
                          ),
                        ),
                        const SizedBox(height: AppSpacing.md),
                        AppErrorBanner(
                          message: recoveryMessage,
                          requestId: extractErrorRequestId(authState.error),
                        ),
                        const SizedBox(height: AppSpacing.lg),
                        AppButton(
                          label: l10n.retryLabel,
                          icon: Icons.refresh_rounded,
                          variant: AppButtonVariant.primary,
                          fullWidth: true,
                          onPressed: () => ref.read(authControllerProvider.notifier).retryRestore(),
                        ),
                        const SizedBox(height: AppSpacing.sm),
                        AppButton(
                          label: l10n.backToSignInLabel,
                          variant: AppButtonVariant.secondary,
                          fullWidth: true,
                          onPressed: () => ref.read(authControllerProvider.notifier).logout(),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
