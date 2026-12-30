import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart';

import '../../../core/preferences/pos_preferences_controller.dart';
import '../../auth/presentation/staff_auth_controller.dart';
import '../../pos/presentation/pos_controller.dart';
import 'held_carts_sheet.dart';

/// Optional route `extra` payload when pushing `/pos/held-carts` via GoRouter.
@immutable
class HeldCartsRouteExtra {
  const HeldCartsRouteExtra({this.branchId});

  final String? branchId;
}

/// Full-page opaque Material 3 **Held / Parked Carts** screen (`/pos/held-carts`).
///
/// Returns the selected [HeldSaleRecord] via `context.pop(draft)` when the cashier
/// taps **Resume Cart**.
class HeldCartsScreen extends ConsumerWidget {
  const HeldCartsScreen({super.key, this.branchId});

  final String? branchId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final session = ref.watch(staffAuthControllerProvider).asData?.value;
    final workspace = ref.watch(posWorkspaceControllerProvider);
    final prefs = ref.watch(posPreferencesProvider);
    final isMy = prefs.locale == AppLocaleCode.my;

    if (session == null || !session.isStaff) {
      return const Scaffold(body: Center(child: VelaLoadingIndicator()));
    }

    final resolvedBranchId = (branchId ?? '').trim().isNotEmpty
        ? branchId!.trim()
        : (workspace.activeBranchId.trim().isNotEmpty
              ? workspace.activeBranchId.trim()
              : session.branchId);

    return HeldCartsSheet(
      fullPage: true,
      branchId: resolvedBranchId,
      currency: session.defaultCurrency,
      currencyScale: session.currencyScale,
      isMyanmar: isMy,
    );
  }
}
