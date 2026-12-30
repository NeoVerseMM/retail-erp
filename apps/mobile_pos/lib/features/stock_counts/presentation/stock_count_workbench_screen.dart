import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart';

import '../../../core/preferences/pos_preferences_controller.dart';
import '../../../core/router/pos_router.dart';
import '../../auth/presentation/staff_auth_controller.dart';
import '../../scanner/domain/scan_result_parser.dart';
import '../domain/stock_count_models.dart';
import 'stock_counts_view.dart';

/// Optional route `extra` payload when pushing `/pos/stock-counts/:id` via GoRouter.
@immutable
class StockCountWorkbenchRouteExtra {
  const StockCountWorkbenchRouteExtra({this.initialSummary, this.onScanBarcode});

  final StockCountSummary? initialSummary;
  final Future<String?> Function()? onScanBarcode;
}

/// Full-page opaque Material 3 **Stock Count Workbench** screen (`/pos/stock-counts/:id`).
///
/// Hosts blind / normal cycle count entry, barcode scan filtering, submission,
/// recount flagging, and maker-checker-guarded approval inside a full-page `Scaffold`.
class StockCountWorkbenchScreen extends ConsumerWidget {
  const StockCountWorkbenchScreen({
    super.key,
    required this.stockCountId,
    this.initialSummary,
    this.onScanBarcode,
  });

  final String stockCountId;
  final StockCountSummary? initialSummary;
  final Future<String?> Function()? onScanBarcode;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final session = ref.watch(staffAuthControllerProvider).asData?.value;
    final prefs = ref.watch(posPreferencesProvider);
    final isMy = prefs.locale == AppLocaleCode.my;

    if (session == null || !session.isStaff) {
      return const Scaffold(body: Center(child: VelaLoadingIndicator()));
    }

    Future<String?> scanViaRouter() async {
      final router = GoRouter.maybeOf(context);
      if (router == null) return null;
      final intent = await context.push<PosScanIntent>(PosRoutes.scanner);
      return intent?.code;
    }

    return StockCountWorkbenchSheet(
      fullPage: true,
      session: session,
      stockCountId: stockCountId,
      initialSummary: initialSummary,
      isMy: isMy,
      onScanBarcode: onScanBarcode ?? scanViaRouter,
    );
  }
}
