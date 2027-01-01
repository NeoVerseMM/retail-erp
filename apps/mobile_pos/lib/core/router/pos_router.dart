import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart';

import '../../features/auth/domain/staff_auth_models.dart';
import '../../features/auth/presentation/staff_auth_controller.dart';
import '../../features/auth/presentation/staff_login_screen.dart';
import '../../features/held_carts/presentation/held_carts_screen.dart';
import '../../features/pos/presentation/pos_outbox_screen.dart';
import '../../features/pos/presentation/pos_settings_screens.dart';
import '../../features/pos/presentation/pos_shell_screen.dart';
import '../../features/profile/presentation/staff_profile_settings_screen.dart';
import '../../features/sales_history/presentation/invoice_detail_screen.dart';
import '../../features/sales_history/presentation/sales_history_screens.dart';
import '../../features/scanner/presentation/barcode_scanner_screen.dart';
import '../../features/shifts/presentation/cash_shift_screen.dart';
import '../../features/stock_counts/presentation/stock_count_workbench_screen.dart';
import '../preferences/pos_preferences_controller.dart';
import '../widgets/pos_brand_mark.dart';

/// Canonical route paths for **Vela POS** declarative [GoRouter] navigation.
abstract final class PosRoutes {
  static const String boot = '/boot';
  static const String login = '/login';
  static const String pos = '/pos';
  static const String apiLogs = '/pos/api-logs';
  static const String invoices = '/pos/invoices';
  static const String returns = '/pos/returns';
  static const String outbox = '/pos/outbox';
  static const String settings = '/pos/settings';
  static const String printerSettings = '/pos/settings/printer';
  static const String displayPreferences = '/pos/settings/preferences';
  static const String securitySettings = '/pos/settings/security';
  static const String syncData = '/pos/settings/sync';
  static const String shift = '/pos/shift';
  static const String heldCarts = '/pos/held-carts';
  static const String scanner = '/pos/scanner';
  static const String stockCountWorkbenchPattern = '/pos/stock-counts/:id';
  static const String invoiceDetailPattern = '/pos/invoices/:id';
  static const String invoiceReturnPattern = '/pos/invoices/:id/return';

  static String stockCountWorkbench(String id) => '/pos/stock-counts/${Uri.encodeComponent(id)}';

  static String invoiceDetail(String id) => '/pos/invoices/${Uri.encodeComponent(id)}';

  static String invoiceReturn(String id) => '/pos/invoices/${Uri.encodeComponent(id)}/return';
}

/// Pure, deterministic authentication redirect guard for [posRouterProvider].
///
/// Guarantees:
/// - While staff session restoration is loading → `/boot`.
/// - On auth error, signed-out state, or non-staff session → `/login`
///   (NEVER permits unauthenticated access to `/pos` or any `/pos/*` route).
/// - Authenticated staff visiting `/`, `/boot`, or `/login` → `/pos`.
/// - Authenticated staff visiting `/pos` or any `/pos/*` sub-route → `null`.
String? redirectForPosAuthState(AsyncValue<StaffSession?> authState, String location) {
  final normalizedLocation = location.trim().isEmpty ? '/' : location.trim();

  if (authState.isLoading) {
    return normalizedLocation == PosRoutes.boot ? null : PosRoutes.boot;
  }

  final session = authState.asData?.value;
  final isAuthenticatedStaff = !authState.hasError && session != null && session.isStaff;

  if (!isAuthenticatedStaff) {
    return normalizedLocation == PosRoutes.login ? null : PosRoutes.login;
  }

  if (normalizedLocation == '/' ||
      normalizedLocation == PosRoutes.boot ||
      normalizedLocation == PosRoutes.login) {
    return PosRoutes.pos;
  }

  if (normalizedLocation == PosRoutes.pos || normalizedLocation.startsWith('${PosRoutes.pos}/')) {
    return null;
  }

  return PosRoutes.pos;
}

class _PosRouterRefreshNotifier extends ChangeNotifier {
  void refresh() => notifyListeners();
}

/// Declarative [GoRouter] provider for Vela POS synced reactively with
/// [staffAuthControllerProvider].
final posRouterProvider = Provider<GoRouter>((ref) {
  final refreshNotifier = _PosRouterRefreshNotifier();
  ref.listen<AsyncValue<StaffSession?>>(staffAuthControllerProvider, (_, _) {
    refreshNotifier.refresh();
  });

  final router = GoRouter(
    initialLocation: PosRoutes.boot,
    refreshListenable: refreshNotifier,
    redirect: (BuildContext context, GoRouterState state) {
      final authState = ref.read(staffAuthControllerProvider);
      return redirectForPosAuthState(authState, state.uri.path);
    },
    routes: <RouteBase>[
      GoRoute(
        path: PosRoutes.boot,
        name: 'pos_boot',
        pageBuilder: (BuildContext context, GoRouterState state) => buildVelaTransitionPage<void>(
          context: context,
          key: state.pageKey,
          type: VelaTransitionType.fadeScale,
          name: PosRoutes.boot,
          child: const PosBootScreen(),
        ),
      ),
      GoRoute(
        path: PosRoutes.login,
        name: 'pos_login',
        pageBuilder: (BuildContext context, GoRouterState state) => buildVelaTransitionPage<void>(
          context: context,
          key: state.pageKey,
          type: VelaTransitionType.fadeScale,
          name: PosRoutes.login,
          child: const StaffLoginScreen(),
        ),
      ),
      GoRoute(
        path: PosRoutes.pos,
        name: 'pos_shell',
        pageBuilder: (BuildContext context, GoRouterState state) => buildVelaTransitionPage<void>(
          context: context,
          key: state.pageKey,
          type: VelaTransitionType.fadeScale,
          name: PosRoutes.pos,
          child: const _PosShellRouteView(),
        ),
        routes: <RouteBase>[
          GoRoute(
            path: 'api-logs',
            name: 'pos_api_logs',
            pageBuilder: (BuildContext context, GoRouterState state) =>
                buildVelaTransitionPage<void>(
                  context: context,
                  key: state.pageKey,
                  type: VelaTransitionType.slideFade,
                  name: PosRoutes.apiLogs,
                  child: const _PosApiLogsRouteView(),
                ),
          ),
          GoRoute(
            path: 'invoices',
            name: 'pos_invoices',
            pageBuilder: (BuildContext context, GoRouterState state) =>
                buildVelaTransitionPage<void>(
                  context: context,
                  key: state.pageKey,
                  type: VelaTransitionType.slideFade,
                  name: PosRoutes.invoices,
                  child: const PosSalesInvoicesScreen(),
                ),
          ),
          GoRoute(
            path: 'returns',
            name: 'pos_returns',
            pageBuilder: (BuildContext context, GoRouterState state) =>
                buildVelaTransitionPage<void>(
                  context: context,
                  key: state.pageKey,
                  type: VelaTransitionType.slideFade,
                  name: PosRoutes.returns,
                  child: const PosSalesReturnsScreen(),
                ),
          ),
          GoRoute(
            path: 'outbox',
            name: 'pos_outbox',
            pageBuilder: (BuildContext context, GoRouterState state) =>
                buildVelaTransitionPage<void>(
                  context: context,
                  key: state.pageKey,
                  type: VelaTransitionType.slideFade,
                  name: PosRoutes.outbox,
                  child: const PosOfflineOutboxScreen(),
                ),
          ),
          GoRoute(
            path: 'settings',
            name: 'pos_settings',
            pageBuilder: (BuildContext context, GoRouterState state) =>
                buildVelaTransitionPage<void>(
                  context: context,
                  key: state.pageKey,
                  type: VelaTransitionType.slideFade,
                  name: PosRoutes.settings,
                  child: const StaffProfileSettingsScreen(),
                ),
            routes: <RouteBase>[
              GoRoute(
                path: 'printer',
                name: 'pos_printer_settings',
                pageBuilder: (BuildContext context, GoRouterState state) =>
                    buildVelaTransitionPage<void>(
                      context: context,
                      key: state.pageKey,
                      type: VelaTransitionType.slideFade,
                      name: PosRoutes.printerSettings,
                      child: const PosPrinterSettingsScreen(),
                    ),
              ),
              GoRoute(
                path: 'preferences',
                name: 'pos_display_preferences',
                pageBuilder: (BuildContext context, GoRouterState state) =>
                    buildVelaTransitionPage<void>(
                      context: context,
                      key: state.pageKey,
                      type: VelaTransitionType.slideFade,
                      name: PosRoutes.displayPreferences,
                      child: const PosDisplayPreferencesScreen(),
                    ),
              ),
              GoRoute(
                path: 'security',
                name: 'pos_security_settings',
                pageBuilder: (BuildContext context, GoRouterState state) =>
                    buildVelaTransitionPage<void>(
                      context: context,
                      key: state.pageKey,
                      type: VelaTransitionType.slideFade,
                      name: PosRoutes.securitySettings,
                      child: const PosSecuritySettingsScreen(),
                    ),
              ),
              GoRoute(
                path: 'sync',
                name: 'pos_sync_data',
                pageBuilder: (BuildContext context, GoRouterState state) =>
                    buildVelaTransitionPage<void>(
                      context: context,
                      key: state.pageKey,
                      type: VelaTransitionType.slideFade,
                      name: PosRoutes.syncData,
                      child: const PosSyncDataSettingsScreen(),
                    ),
              ),
            ],
          ),
          GoRoute(
            path: 'shift',
            name: 'pos_shift',
            pageBuilder: (BuildContext context, GoRouterState state) {
              final extra = state.extra is CashShiftRouteExtra
                  ? state.extra! as CashShiftRouteExtra
                  : null;
              return buildVelaTransitionPage<void>(
                context: context,
                key: state.pageKey,
                type: VelaTransitionType.slideFade,
                name: PosRoutes.shift,
                child: CashShiftScreen(
                  branchId: extra?.branchId,
                  boundCashDrawerId: extra?.boundCashDrawerId,
                ),
              );
            },
          ),
          GoRoute(
            path: 'held-carts',
            name: 'pos_held_carts',
            pageBuilder: (BuildContext context, GoRouterState state) {
              final extra = state.extra is HeldCartsRouteExtra
                  ? state.extra! as HeldCartsRouteExtra
                  : null;
              return buildVelaTransitionPage<dynamic>(
                context: context,
                key: state.pageKey,
                type: VelaTransitionType.slideFade,
                name: PosRoutes.heldCarts,
                child: HeldCartsScreen(branchId: extra?.branchId),
              );
            },
          ),
          GoRoute(
            path: 'scanner',
            name: 'pos_scanner',
            pageBuilder: (BuildContext context, GoRouterState state) {
              final extra = state.extra is BarcodeScannerRouteExtra
                  ? state.extra! as BarcodeScannerRouteExtra
                  : null;
              return buildVelaTransitionPage<dynamic>(
                context: context,
                key: state.pageKey,
                type: VelaTransitionType.slideFade,
                name: PosRoutes.scanner,
                child: BarcodeScannerScreen(
                  scannerViewBuilder: extra?.scannerViewBuilder,
                  isMyanmar: extra?.isMyanmar,
                ),
              );
            },
          ),
          GoRoute(
            path: 'stock-counts/:id',
            name: 'pos_stock_count_workbench',
            pageBuilder: (BuildContext context, GoRouterState state) {
              final stockCountId = state.pathParameters['id'] ?? '';
              final extra = state.extra is StockCountWorkbenchRouteExtra
                  ? state.extra! as StockCountWorkbenchRouteExtra
                  : null;
              return buildVelaTransitionPage<void>(
                context: context,
                key: state.pageKey,
                type: VelaTransitionType.slideFade,
                name: PosRoutes.stockCountWorkbenchPattern,
                child: StockCountWorkbenchScreen(
                  stockCountId: stockCountId,
                  initialSummary: extra?.initialSummary,
                  onScanBarcode: extra?.onScanBarcode,
                ),
              );
            },
          ),
          GoRoute(
            path: 'invoices/:id',
            name: 'pos_invoice_detail',
            pageBuilder: (BuildContext context, GoRouterState state) {
              final invoiceId = state.pathParameters['id'] ?? '';
              final extra = state.extra is InvoiceDetailRouteExtra
                  ? state.extra! as InvoiceDetailRouteExtra
                  : null;
              return buildVelaTransitionPage<void>(
                context: context,
                key: state.pageKey,
                type: VelaTransitionType.slideFade,
                name: PosRoutes.invoiceDetailPattern,
                child: InvoiceDetailScreen(
                  invoiceId: invoiceId,
                  initialDetail: extra?.initialDetail,
                  defaultPaperWidthMm: extra?.defaultPaperWidthMm,
                  onRequestApprovalToken: extra?.onRequestApprovalToken,
                  onPrintInvoice: extra?.onPrintInvoice,
                ),
              );
            },
            routes: <RouteBase>[
              GoRoute(
                path: 'return',
                name: 'pos_invoice_return',
                pageBuilder: (BuildContext context, GoRouterState state) {
                  final invoiceId = state.pathParameters['id'] ?? '';
                  final extra = state.extra is CreateSalesReturnRouteExtra
                      ? state.extra! as CreateSalesReturnRouteExtra
                      : null;
                  return buildVelaTransitionPage<dynamic>(
                    context: context,
                    key: state.pageKey,
                    type: VelaTransitionType.slideFade,
                    name: PosRoutes.invoiceReturnPattern,
                    child: CreateSalesReturnScreen(
                      invoiceId: invoiceId,
                      initialInvoice: extra?.invoice,
                      onRequestApprovalToken: extra?.onRequestApprovalToken,
                    ),
                  );
                },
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

class _PosShellRouteView extends ConsumerWidget {
  const _PosShellRouteView();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final session = ref.watch(staffAuthControllerProvider).asData?.value;
    if (session == null || !session.isStaff) {
      return const PosBootScreen();
    }
    return PosShellScreen(session: session);
  }
}

class _PosApiLogsRouteView extends ConsumerWidget {
  const _PosApiLogsRouteView();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final store = ref.watch(velaApiLogStoreProvider);
    final config = ref.watch(posAppConfigProvider);
    final isMy = ref.watch(posPreferencesProvider).locale == AppLocaleCode.my;
    return VelaApiLogsScreen(
      key: const ValueKey<String>('pos-api-logs-screen'),
      store: store,
      activeServerUrl: config.apiBaseUrl,
      isMyanmar: isMy,
    );
  }
}

/// Opaque cold-start boot screen displayed while [StaffAuthController] restores
/// staff session state from secure storage or offline session cache.
class PosBootScreen extends StatelessWidget {
  const PosBootScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final responsive = context.velaResponsive;
    return Scaffold(
      key: const ValueKey<String>('pos-boot-screen'),
      backgroundColor: colors.canvas,
      body: Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            PosBrandMark(size: responsive.isCompactPhone ? 64 : 72),
            const SizedBox(height: AppSpacing.lg),
            Text(
              'Vela POS',
              style: AppTypography.pageTitle(colors.textPrimary)
                  .copyWith(fontSize: responsive.fontSize(22, min: 19, max: 26)),
            ),
            const SizedBox(height: AppSpacing.lg),
            const VelaLoadingIndicator(),
          ],
        ),
      ),
    );
  }
}
