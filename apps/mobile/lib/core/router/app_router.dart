import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../features/auth/domain/auth_models.dart';
import '../../features/auth/presentation/auth_controller.dart';
import '../../features/auth/presentation/login_screen.dart';
import '../../features/auth/presentation/tenant_select_screen.dart';
import '../../features/portal/presentation/portal_invoices_screen.dart';
import '../../features/portal/presentation/portal_loyalty_screen.dart';
import '../../features/portal/presentation/portal_overview_screen.dart';
import '../../features/portal/presentation/portal_receipts_screen.dart';
import '../../features/portal/presentation/portal_shell_screen.dart';
import '../../features/staff/presentation/staff_inventory_screen.dart';
import '../../features/staff/presentation/staff_invoices_screen.dart';
import '../../features/staff/presentation/staff_pos_screen.dart';
import '../../features/staff/presentation/staff_receipts_screen.dart';
import '../../features/staff/presentation/staff_shell_screen.dart';
import '../l10n/app_l10n.dart';
import '../widgets/app_widgets.dart';

class _RouterRefreshNotifier extends ChangeNotifier {
  void refresh() {
    notifyListeners();
  }
}

/// Pure audience and session state router redirect evaluator.
String? redirectForAuthState(AsyncValue<AuthSession?> authState, String location) {
  if (authState.isLoading && !authState.hasValue) {
    return location == '/splash' ? null : '/splash';
  }
  final session = authState.asData?.value;
  if (session == null) {
    return location == '/login' ? null : '/login';
  }
  if (session.actorType == AppActorType.preTenantStaff || session.requiresTenantSelection) {
    return location == '/select-tenant' ? null : '/select-tenant';
  }
  if (session.actorType == AppActorType.customer) {
    if (location.startsWith('/portal')) {
      return null;
    }
    return '/portal';
  }
  if (session.actorType == AppActorType.staff) {
    if (location == '/select-tenant' && session.memberships.length > 1) {
      return null;
    }
    if (location.startsWith('/staff')) {
      return null;
    }
    return '/staff/pos';
  }
  return '/login';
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
      GoRoute(path: '/splash', builder: (context, state) => const _SplashScreen()),
      GoRoute(path: '/login', builder: (context, state) => const LoginScreen()),
      GoRoute(path: '/select-tenant', builder: (context, state) => const TenantSelectScreen()),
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
                    builder: (context, state) =>
                        PortalInvoiceDetailScreen(invoiceId: state.pathParameters['id'] ?? ''),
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
                    builder: (context, state) =>
                        PortalReceiptDetailScreen(receiptId: state.pathParameters['id'] ?? ''),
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
      StatefulShellRoute.indexedStack(
        builder: (context, state, navigationShell) {
          return StaffShellScreen(navigationShell: navigationShell);
        },
        branches: [
          StatefulShellBranch(
            routes: [
              GoRoute(path: '/staff/pos', builder: (context, state) => const StaffPosScreen()),
            ],
          ),
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: '/staff/inventory',
                builder: (context, state) => const StaffInventoryScreen(),
              ),
            ],
          ),
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: '/staff/invoices',
                builder: (context, state) => const StaffInvoicesScreen(),
                routes: [
                  GoRoute(
                    path: ':id',
                    parentNavigatorKey: rootKey,
                    builder: (context, state) =>
                        StaffInvoiceDetailScreen(invoiceId: state.pathParameters['id'] ?? ''),
                  ),
                ],
              ),
            ],
          ),
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: '/staff/receipts',
                builder: (context, state) => const StaffReceiptsScreen(),
                routes: [
                  GoRoute(
                    path: ':id',
                    parentNavigatorKey: rootKey,
                    builder: (context, state) =>
                        StaffReceiptDetailScreen(receiptId: state.pathParameters['id'] ?? ''),
                  ),
                ],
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

class _SplashScreen extends StatelessWidget {
  const _SplashScreen();

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: SafeArea(
        child: Center(child: AppLoadingState(message: context.l10n.restoringSession)),
      ),
    );
  }
}
