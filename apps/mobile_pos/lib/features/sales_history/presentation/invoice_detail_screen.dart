import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart';

import '../../../core/network/pos_api_client.dart';
import '../../../core/preferences/pos_preferences_controller.dart';
import '../../approvals/data/remote_approval_repository.dart';
import '../../approvals/domain/approval_models.dart';
import '../../approvals/presentation/manager_approval_sheets.dart';
import '../../auth/presentation/staff_auth_controller.dart';
import '../../pos/presentation/pos_controller.dart';
import '../domain/sales_history_models.dart';
import 'sales_history_controller.dart';
import 'sales_history_view.dart';

/// Optional route `extra` payload when pushing `/pos/invoices/:id` via GoRouter.
@immutable
class InvoiceDetailRouteExtra {
  const InvoiceDetailRouteExtra({
    this.initialDetail,
    this.defaultPaperWidthMm,
    this.onRequestApprovalToken,
    this.onPrintInvoice,
  });

  final InvoiceDetail? initialDetail;
  final int? defaultPaperWidthMm;
  final SalesHistoryApprovalCallback? onRequestApprovalToken;
  final SalesHistoryPrintCallback? onPrintInvoice;
}

/// Optional route `extra` payload when pushing `/pos/invoices/:id/return` via GoRouter.
@immutable
class CreateSalesReturnRouteExtra {
  const CreateSalesReturnRouteExtra({this.invoice, this.onRequestApprovalToken});

  final InvoiceDetail? invoice;
  final SalesHistoryApprovalCallback? onRequestApprovalToken;
}

SalesHistoryApprovalCallback _defaultApprovalCallback(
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

/// Full-page opaque Material 3 **Invoice Detail** screen (`/pos/invoices/:id`).
///
/// Hosts itemized invoice summary, Reprint Receipt, Void Invoice (with Manager
/// PIN escalation on 403), and navigation to `/pos/invoices/:id/return`.
class InvoiceDetailScreen extends ConsumerWidget {
  const InvoiceDetailScreen({
    super.key,
    required this.invoiceId,
    this.initialDetail,
    this.defaultPaperWidthMm,
    this.onRequestApprovalToken,
    this.onPrintInvoice,
  });

  final String invoiceId;
  final InvoiceDetail? initialDetail;
  final int? defaultPaperWidthMm;
  final SalesHistoryApprovalCallback? onRequestApprovalToken;
  final SalesHistoryPrintCallback? onPrintInvoice;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final session = ref.watch(staffAuthControllerProvider).asData?.value;
    final workspace = ref.watch(posWorkspaceControllerProvider);
    final prefs = ref.watch(posPreferencesProvider);
    final isMy = prefs.locale == AppLocaleCode.my;

    if (session == null || !session.isStaff) {
      return const Scaffold(body: Center(child: VelaLoadingIndicator()));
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

    return InvoiceDetailSheet(
      fullPage: true,
      session: session,
      invoiceId: invoiceId,
      initialDetail: initialDetail,
      isMy: isMy,
      defaultPaperWidthMm: defaultPaperWidthMm ?? workspace.printerConfig.paperWidthMm,
      onRequestApprovalToken:
          onRequestApprovalToken ??
          _defaultApprovalCallback(context, ref, branchId: resolvedBranchId, isMy: isMy),
      onPrintInvoice: onPrintInvoice ?? printInvoice,
    );
  }
}

/// Full-page opaque Material 3 **Process Sales Return** screen (`/pos/invoices/:id/return`).
///
/// Returns the created [SalesReturnRecord] via `context.pop(record)` on success.
class CreateSalesReturnScreen extends ConsumerStatefulWidget {
  const CreateSalesReturnScreen({
    super.key,
    required this.invoiceId,
    this.initialInvoice,
    this.onRequestApprovalToken,
  });

  final String invoiceId;
  final InvoiceDetail? initialInvoice;
  final SalesHistoryApprovalCallback? onRequestApprovalToken;

  @override
  ConsumerState<CreateSalesReturnScreen> createState() => _CreateSalesReturnScreenState();
}

class _CreateSalesReturnScreenState extends ConsumerState<CreateSalesReturnScreen> {
  InvoiceDetail? _invoice;
  bool _isLoading = false;
  String? _errorMessage;

  @override
  void initState() {
    super.initState();
    _invoice = widget.initialInvoice;
    if (_invoice == null) {
      Future<void>.microtask(_loadInvoice);
    }
  }

  Future<void> _loadInvoice() async {
    setState(() {
      _isLoading = true;
      _errorMessage = null;
    });
    try {
      final fetched = await ref
          .read(salesHistoryRepositoryProvider)
          .getInvoiceDetail(widget.invoiceId);
      if (!mounted) return;
      setState(() {
        _invoice = fetched;
        _isLoading = false;
      });
    } on PosApiException catch (err) {
      if (!mounted) return;
      setState(() {
        _isLoading = false;
        _errorMessage = err.message;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _isLoading = false;
        _errorMessage = 'Unable to load invoice for return.';
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final session = ref.watch(staffAuthControllerProvider).asData?.value;
    final workspace = ref.watch(posWorkspaceControllerProvider);
    final prefs = ref.watch(posPreferencesProvider);
    final isMy = prefs.locale == AppLocaleCode.my;

    if (session == null || !session.isStaff) {
      return const Scaffold(body: Center(child: VelaLoadingIndicator()));
    }

    final invoice = _invoice;
    if (invoice == null) {
      return Scaffold(
        key: const ValueKey<String>('pos-create-sales-return-screen'),
        backgroundColor: colors.canvas,
        appBar: AppBar(
          title: Text(
            isMy ? 'ကုန်ပစ္စည်း ပြန်သွင်းမည်' : 'Process Sales Return',
            style: AppTypography.sectionTitle(colors.textPrimary, myanmar: isMy),
          ),
        ),
        body: _isLoading
            ? const VelaResponsiveContainer(
                maxWidth: VelaConstants.maxDetailWidth,
                child: VelaListSkeleton(itemCount: 3),
              )
            : VelaErrorState(
                title: isMy ? 'ဘောက်ချာ မတွေ့ပါ' : 'Unable to Load Invoice',
                message: _errorMessage ?? (isMy ? 'ပြန်လည်ကြိုးစားပါ။' : 'Please try again.'),
                onRetry: _loadInvoice,
                isMyanmar: isMy,
              ),
      );
    }

    final resolvedBranchId = workspace.activeBranchId.trim().isNotEmpty
        ? workspace.activeBranchId.trim()
        : session.branchId;

    return CreateSalesReturnSheet(
      fullPage: true,
      session: session,
      invoice: invoice,
      isMy: isMy,
      onRequestApprovalToken:
          widget.onRequestApprovalToken ??
          _defaultApprovalCallback(context, ref, branchId: resolvedBranchId, isMy: isMy),
    );
  }
}
