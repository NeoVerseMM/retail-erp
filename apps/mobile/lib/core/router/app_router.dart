import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../features/auth/domain/auth_models.dart';
import '../../features/auth/presentation/auth_controller.dart';
import '../../features/auth/presentation/login_screen.dart';
import '../../features/portal/presentation/portal_invoices_screen.dart';
import '../../features/portal/presentation/portal_loyalty_screen.dart';
import '../../features/portal/presentation/portal_overview_screen.dart';
import '../../features/portal/presentation/portal_receipts_screen.dart';
import '../../features/portal/presentation/portal_shell_screen.dart';
import '../errors/app_failure.dart';
import '../l10n/app_l10n.dart';
import '../preferences/preferences_controller.dart';
import '../preferences/preferences_models.dart';
import '../theme/app_motion.dart';
import '../theme/app_theme.dart';
import '../theme/app_tokens.dart';
import '../widgets/app_widgets.dart';

class _RouterRefreshNotifier extends ChangeNotifier {
  void refresh() {
    notifyListeners();
  }
}

/// Pure audience and session state router redirect evaluator.
String? redirectForAuthState(AsyncValue<AuthSession?> authState, String location) {
  if (authState.isLoading) {
    return location == '/splash' ? null : '/splash';
  }
  final session = authState.asData?.value;
  if (authState.hasError && session == null) {
    return location == '/splash' ? null : '/splash';
  }
  if (session == null || session.actorType != AppActorType.customer) {
    return location == '/login' ? null : '/login';
  }
  if (location.startsWith('/portal')) {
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
                    pageBuilder: (context, state) => buildLiquidMistPage<void>(
                      context: context,
                      key: state.pageKey,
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
                    pageBuilder: (context, state) => buildLiquidMistPage<void>(
                      context: context,
                      key: state.pageKey,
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
                  ExcludeSemantics(
                    child: Container(
                      width: 48,
                      height: 48,
                      decoration: BoxDecoration(
                        color: colors.accentSoft,
                        border: Border.all(color: colors.accentSoftBorder, width: 1),
                        borderRadius: BorderRadius.circular(AppRadius.lg),
                      ),
                      child: Icon(Icons.storefront_rounded, color: colors.accent, size: 24),
                    ),
                  ),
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
                        Center(
                          child: ExcludeSemantics(
                            child: Container(
                              width: 48,
                              height: 48,
                              decoration: BoxDecoration(
                                color: colors.accentSoft,
                                border: Border.all(color: colors.accentSoftBorder, width: 1),
                                borderRadius: BorderRadius.circular(AppRadius.lg),
                              ),
                              child: Icon(Icons.storefront_rounded, color: colors.accent, size: 24),
                            ),
                          ),
                        ),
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
