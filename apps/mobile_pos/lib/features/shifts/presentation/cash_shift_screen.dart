import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart';

import '../../../core/preferences/pos_preferences_controller.dart';
import '../../auth/presentation/staff_auth_controller.dart';
import '../../pos/presentation/pos_controller.dart';
import 'cash_shift_sheet.dart';

/// Optional route `extra` payload when pushing `/pos/shift` via GoRouter.
@immutable
class CashShiftRouteExtra {
  const CashShiftRouteExtra({this.branchId, this.boundCashDrawerId});

  final String? branchId;
  final String? boundCashDrawerId;
}

/// Full-page opaque Material 3 **Cashier Shift Management** screen (`/pos/shift`).
///
/// Hosts open shift, cash in/out movements (including Manager PIN drops),
/// and close shift Z-summary with live variance in a full-page `Scaffold`.
class CashShiftScreen extends ConsumerWidget {
  const CashShiftScreen({super.key, this.branchId, this.boundCashDrawerId});

  final String? branchId;
  final String? boundCashDrawerId;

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

    return CashShiftSheet(
      fullPage: true,
      session: session,
      branchId: resolvedBranchId,
      boundCashDrawerId: boundCashDrawerId ?? session.cashDrawerId,
      isMyanmar: isMy,
    );
  }
}
