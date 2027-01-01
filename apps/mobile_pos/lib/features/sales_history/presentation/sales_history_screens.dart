import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart';

import '../../../core/preferences/pos_preferences_controller.dart';
import '../../approvals/data/remote_approval_repository.dart';
import '../../approvals/domain/approval_models.dart';
import '../../approvals/presentation/manager_approval_sheets.dart';
import '../../auth/presentation/staff_auth_controller.dart';
import '../../pos/presentation/pos_controller.dart';
import '../domain/sales_history_models.dart';
import 'sales_history_controller.dart';
import 'sales_history_view.dart';

SalesHistoryApprovalCallback _buildSalesHistoryApprovalCallback(
  BuildContext context,
  WidgetRef ref, {
  required String branchId,
  required bool isMy,
}) {
  return ({
    required String action,
    required Map<String, String> binding,
    required String reason,
  }) async {
    if (!context.mounted) return null;
    final result = await showManagerPinApprovalSheet(
      context: context,
      repository: ref.read(approvalRepositoryProvider),
      branchId: branchId,
      action: ManagerApprovalAction.fromApi(action),
      binding: binding,
      initialReason: reason,
      isMyanmar: isMy,
    );
    return result?.approvalToken;
  };
}

/// Full-page opaque Material 3 **Sales Invoices** screen (`/pos/invoices`).
///
/// Reuses [SalesHistoryView] locked to [SalesHistoryViewMode.invoices] with a
/// clean [AppBar] and explicit manual Refresh button.
class PosSalesInvoicesScreen extends ConsumerWidget {
  const PosSalesInvoicesScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return const _PosSalesHistoryModeScreen(
      screenKey: ValueKey<String>('pos-invoices-screen'),
      refreshButtonKey: ValueKey<String>('pos-invoices-refresh-button'),
      mode: SalesHistoryViewMode.invoices,
      titleEn: 'Sales Invoices',
      titleMy: 'ဘောက်ချာများ',
    );
  }
}

/// Full-page opaque Material 3 **Sales Returns** screen (`/pos/returns`).
///
/// Reuses [SalesHistoryView] locked to [SalesHistoryViewMode.returns] with a
/// clean [AppBar] and explicit manual Refresh button.
class PosSalesReturnsScreen extends ConsumerWidget {
  const PosSalesReturnsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return const _PosSalesHistoryModeScreen(
      screenKey: ValueKey<String>('pos-returns-screen'),
      refreshButtonKey: ValueKey<String>('pos-returns-refresh-button'),
      mode: SalesHistoryViewMode.returns,
      titleEn: 'Sales Returns',
      titleMy: 'ပြန်အမ်းမှတ်တမ်း',
    );
  }
}

class _PosSalesHistoryModeScreen extends ConsumerWidget {
  const _PosSalesHistoryModeScreen({
    required this.screenKey,
    required this.refreshButtonKey,
    required this.mode,
    required this.titleEn,
    required this.titleMy,
  });

  final Key screenKey;
  final Key refreshButtonKey;
  final SalesHistoryViewMode mode;
  final String titleEn;
  final String titleMy;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final colors = context.appColors;
    final session = ref.watch(staffAuthControllerProvider).asData?.value;
    final workspace = ref.watch(posWorkspaceControllerProvider);
    final prefs = ref.watch(posPreferencesProvider);
    final historyState = ref.watch(salesHistoryControllerProvider);
    final isMy = prefs.locale == AppLocaleCode.my;

    if (session == null || !session.isStaff) {
      return Scaffold(
        key: screenKey,
        backgroundColor: colors.canvas,
        body: const Center(child: VelaLoadingIndicator()),
      );
    }

    final resolvedBranchId = workspace.activeBranchId.trim().isNotEmpty
        ? workspace.activeBranchId.trim()
        : session.branchId;

    Future<void> printInvoice(Map<String, dynamic> rawPrintData) async {
      final printData = InvoicePrintData.fromJson(rawPrintData);
      final doc = printData.toEscPosReceiptDocument();
      final res = await ref.read(posWorkspaceControllerProvider.notifier).printEscPosDocument(doc);
      if (context.mounted) {
        VelaSnackBar.show(
          context,
          message: res.message,
          tone: res.ok ? VelaStatusTone.success : VelaStatusTone.warning,
          isMyanmar: isMy,
        );
      }
    }

    return Scaffold(
      key: screenKey,
      backgroundColor: colors.canvas,
      appBar: AppBar(
        toolbarHeight: isMy ? 54 : 50,
        title: Text(
          isMy ? titleMy : titleEn,
          style: AppTypography.sectionTitle(colors.textPrimary, myanmar: isMy),
        ),
        actions: <Widget>[
          IconButton(
            key: refreshButtonKey,
            tooltip: isMy ? 'ပြန်လည်ဖတ်မည်' : 'Refresh',
            constraints: const BoxConstraints(
              minWidth: AppTouchTarget.minSize,
              minHeight: AppTouchTarget.minSize,
            ),
            onPressed: historyState.isLoading
                ? null
                : () => unawaited(
                    ref
                        .read(salesHistoryControllerProvider.notifier)
                        .load(branchId: resolvedBranchId, viewMode: mode),
                  ),
            icon: historyState.isLoading
                ? SizedBox(
                    width: 18,
                    height: 18,
                    child: CircularProgressIndicator(strokeWidth: 2, color: colors.accent),
                  )
                : Icon(Icons.refresh_rounded, color: colors.textPrimary),
          ),
          const SizedBox(width: AppSpacing.xs),
        ],
      ),
      body: SafeArea(
        top: false,
        child: SalesHistoryView(
          session: session,
          activeBranchId: resolvedBranchId.isNotEmpty ? resolvedBranchId : null,
          isMy: isMy,
          defaultPaperWidthMm: workspace.printerConfig.paperWidthMm,
          initialMode: mode,
          lockMode: true,
          showRefreshButton: false,
          onRequestApprovalToken: _buildSalesHistoryApprovalCallback(
            context,
            ref,
            branchId: resolvedBranchId,
            isMy: isMy,
          ),
          onPrintInvoice: printInvoice,
        ),
      ),
    );
  }
}
