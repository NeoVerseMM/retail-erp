import 'dart:async';

import 'package:decimal/decimal.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:uuid/uuid.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart';

import '../../../core/network/pos_api_client.dart';
import '../../../core/router/pos_router.dart';
import '../../auth/domain/staff_auth_models.dart';
import '../domain/sales_history_models.dart';
import 'invoice_detail_screen.dart';
import 'sales_history_controller.dart';

/// Embeddable Sales History, Void, Reprint & Sales Returns view for `PosShellScreen`.
class SalesHistoryView extends ConsumerStatefulWidget {
  const SalesHistoryView({
    super.key,
    required this.session,
    this.activeBranchId,
    this.isMy = false,
    this.defaultPaperWidthMm = 80,
    this.onRequestApprovalToken,
    this.onPrintInvoice,
  });

  final StaffSession session;
  final String? activeBranchId;
  final bool isMy;
  final int defaultPaperWidthMm;
  final SalesHistoryApprovalCallback? onRequestApprovalToken;
  final SalesHistoryPrintCallback? onPrintInvoice;

  @override
  ConsumerState<SalesHistoryView> createState() => _SalesHistoryViewState();
}

class _SalesHistoryViewState extends ConsumerState<SalesHistoryView> {
  final _searchController = TextEditingController();

  @override
  void initState() {
    super.initState();
    Future<void>.microtask(_load);
  }

  @override
  void didUpdateWidget(covariant SalesHistoryView oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.activeBranchId != widget.activeBranchId) {
      unawaited(_load());
    }
  }

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    final branchId = (widget.activeBranchId ?? '').trim().isNotEmpty
        ? widget.activeBranchId
        : widget.session.branchId;
    await ref.read(salesHistoryControllerProvider.notifier).load(branchId: branchId);
  }

  Future<void> _openInvoiceDetail(InvoiceSummary inv) async {
    if (GoRouter.maybeOf(context) != null) {
      await context.push<void>(
        PosRoutes.invoiceDetail(inv.id),
        extra: InvoiceDetailRouteExtra(
          defaultPaperWidthMm: widget.defaultPaperWidthMm,
          onRequestApprovalToken: widget.onRequestApprovalToken,
          onPrintInvoice: widget.onPrintInvoice,
        ),
      );
      return;
    }
    await showInvoiceDetailSheet(
      context,
      session: widget.session,
      invoiceId: inv.id,
      isMy: widget.isMy,
      defaultPaperWidthMm: widget.defaultPaperWidthMm,
      onRequestApprovalToken: widget.onRequestApprovalToken,
      onPrintInvoice: widget.onPrintInvoice,
    );
  }

  List<VelaDropdownOption<SalesHistoryFilter>> _filterOptions(bool isMy) =>
      <VelaDropdownOption<SalesHistoryFilter>>[
        VelaDropdownOption<SalesHistoryFilter>(
          value: SalesHistoryFilter.all,
          label: isMy ? 'အားလုံး' : SalesHistoryFilter.all.label,
          icon: Icons.receipt_long_outlined,
        ),
        VelaDropdownOption<SalesHistoryFilter>(
          value: SalesHistoryFilter.finalized,
          label: isMy ? 'အတည်ပြုပြီး' : SalesHistoryFilter.finalized.label,
          icon: Icons.check_circle_outline_rounded,
        ),
        VelaDropdownOption<SalesHistoryFilter>(
          value: SalesHistoryFilter.unpaid,
          label: isMy ? 'ငွေကျန်ရှိ' : SalesHistoryFilter.unpaid.label,
          icon: Icons.schedule_rounded,
        ),
        VelaDropdownOption<SalesHistoryFilter>(
          value: SalesHistoryFilter.voided,
          label: isMy ? 'ပယ်ဖျက်ပြီး' : SalesHistoryFilter.voided.label,
          icon: Icons.cancel_outlined,
        ),
      ];

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final responsive = context.velaResponsive;
    final state = ref.watch(salesHistoryControllerProvider);
    final controller = ref.read(salesHistoryControllerProvider.notifier);
    final isMy = widget.isMy;
    final currency = widget.session.defaultCurrency;
    final scale = widget.session.currencyScale;

    final searchField = TextField(
      key: const ValueKey<String>('sales-history-search-field'),
      controller: _searchController,
      textInputAction: TextInputAction.search,
      onSubmitted: controller.setSearchQuery,
      decoration: InputDecoration(
        hintText: isMy ? 'ဘောက်ချာနံပါတ် သို့မဟုတ် ဝယ်သူအမည်' : 'Search invoice # or customer',
        prefixIcon: Icon(Icons.search_rounded, size: responsive.iconSize(20)),
        suffixIcon: _searchController.text.isNotEmpty
            ? IconButton(
                onPressed: () {
                  _searchController.clear();
                  setState(() {});
                  unawaited(controller.setSearchQuery(''));
                },
                icon: const Icon(Icons.clear_rounded),
              )
            : null,
      ),
      onChanged: (_) => setState(() {}),
    );

    final statusDropdown = VelaDropdownFilter<SalesHistoryFilter>(
      key: const ValueKey<String>('sales-history-status-dropdown'),
      options: _filterOptions(isMy),
      selectedValue: state.filter,
      label: isMy ? 'အခြေအနေ' : 'Status',
      isMyanmar: isMy,
      expanded: !responsive.isTabletUp,
      onChanged: (next) => unawaited(controller.setFilter(next)),
    );

    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: EdgeInsets.zero,
        children: <Widget>[
          VelaResponsiveContainer(
            maxWidth: VelaConstants.maxShellContentWidth,
            padding: EdgeInsets.fromLTRB(
              responsive.pagePadding,
              AppSpacing.md,
              responsive.pagePadding,
              AppSpacing.xxl,
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: <Widget>[
                SegmentedButton<SalesHistoryViewMode>(
                  key: const ValueKey<String>('sales-history-mode-toggle'),
                  segments: <ButtonSegment<SalesHistoryViewMode>>[
                    ButtonSegment<SalesHistoryViewMode>(
                      value: SalesHistoryViewMode.invoices,
                      icon: Icon(Icons.receipt_long_outlined, size: responsive.iconSize(18)),
                      label: Text(isMy ? 'ဘောက်ချာများ' : 'Invoices'),
                    ),
                    ButtonSegment<SalesHistoryViewMode>(
                      value: SalesHistoryViewMode.returns,
                      icon: Icon(Icons.assignment_return_outlined, size: responsive.iconSize(18)),
                      label: Text(isMy ? 'ပြန်အမ်းမှတ်တမ်း' : 'Sales Returns'),
                    ),
                  ],
                  selected: <SalesHistoryViewMode>{state.viewMode},
                  onSelectionChanged: (set) => controller.setViewMode(set.first),
                ),
                if (state.viewMode == SalesHistoryViewMode.invoices) ...<Widget>[
                  const SizedBox(height: AppSpacing.md),
                  if (responsive.isTabletUp)
                    Row(
                      crossAxisAlignment: CrossAxisAlignment.center,
                      children: <Widget>[
                        Expanded(child: searchField),
                        const SizedBox(width: AppSpacing.sm),
                        ConstrainedBox(
                          constraints: const BoxConstraints(minWidth: 196, maxWidth: 260),
                          child: statusDropdown,
                        ),
                      ],
                    )
                  else ...<Widget>[
                    searchField,
                    const SizedBox(height: AppSpacing.sm),
                    statusDropdown,
                  ],
                ],
                const SizedBox(height: AppSpacing.md),
                if (state.errorMessage != null && state.errorMessage!.isNotEmpty) ...<Widget>[
                  _SalesHistoryBanner(
                    icon: Icons.error_outline_rounded,
                    message: state.errorMessage!,
                    fg: colors.danger,
                    bg: colors.dangerSoft,
                    border: colors.dangerBorder,
                    isMy: isMy,
                  ),
                  const SizedBox(height: AppSpacing.md),
                ],
                if (state.isLoading &&
                    (state.viewMode == SalesHistoryViewMode.invoices
                        ? state.invoices.isEmpty
                        : state.returns.isEmpty))
                  const VelaListSkeleton(
                    key: ValueKey<String>('sales-history-loading-skeleton'),
                    itemCount: 5,
                  )
                else if (state.viewMode == SalesHistoryViewMode.invoices) ...<Widget>[
                  if (state.invoices.isEmpty)
                    _SalesHistoryEmptyCard(
                      icon: Icons.receipt_long_outlined,
                      title: isMy ? 'ဘောက်ချာ မှတ်တမ်း မတွေ့ပါ' : 'No invoices found',
                      subtitle: isMy
                          ? 'ရှာဖွေမှုစာသား သို့မဟုတ် အခြေအနေ စစ်ထုတ်မှုကို ပြောင်းကြည့်ပါ။'
                          : 'Try clearing the search query or switching status filter.',
                      isMy: isMy,
                    )
                  else
                    for (final inv in state.invoices) ...<Widget>[
                      _InvoiceListCard(
                        invoice: inv,
                        currency: currency,
                        scale: scale,
                        isMy: isMy,
                        onTap: () => _openInvoiceDetail(inv),
                      ),
                      const SizedBox(height: AppSpacing.sm + 2),
                    ],
                ] else ...<Widget>[
                  if (state.returns.isEmpty)
                    _SalesHistoryEmptyCard(
                      icon: Icons.assignment_return_outlined,
                      title: isMy
                          ? 'ကုန်ပစ္စည်း ပြန်သွင်းမှတ်တမ်း မရှိပါ'
                          : 'No sales returns found',
                      subtitle: isMy
                          ? 'ပြန်အမ်းငွေနှင့် Credit Note မှတ်တမ်းများ ဤနေရာတွင် ပေါ်လာပါမည်။'
                          : 'Processed cash refunds and credit notes will appear here.',
                      isMy: isMy,
                    )
                  else
                    for (final ret in state.returns) ...<Widget>[
                      _SalesReturnCard(record: ret, currency: currency, scale: scale, isMy: isMy),
                      const SizedBox(height: AppSpacing.sm + 2),
                    ],
                ],
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _InvoiceListCard extends StatelessWidget {
  const _InvoiceListCard({
    required this.invoice,
    required this.currency,
    required this.scale,
    required this.isMy,
    required this.onTap,
  });

  final InvoiceSummary invoice;
  final String currency;
  final int scale;
  final bool isMy;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final hasDue = MoneyFormatter.isGreaterThanZero(invoice.outstandingAmount);
    final (statusFg, statusBg, statusIcon) = _invoiceStatusColors(colors, invoice.status, hasDue);

    return _SalesSurfaceCard(
      padding: EdgeInsets.zero,
      child: InkWell(
        key: ValueKey<String>('invoice-row-${invoice.id}'),
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(AppSpacing.lg),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              Row(
                children: <Widget>[
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: <Widget>[
                        Text(
                          invoice.displayNumber,
                          style: AppTypography.bodyStrong(colors.textPrimary),
                        ),
                        Text(
                          '${invoice.customerName} (${invoice.customerCode})',
                          style: AppTypography.caption(colors.textSecondary, myanmar: isMy),
                        ),
                      ],
                    ),
                  ),
                  _SalesStatusPill(
                    label: invoice.status == InvoiceStatusValue.finalized && hasDue
                        ? 'Unpaid'
                        : invoice.status.label,
                    icon: statusIcon,
                    fg: statusFg,
                    bg: statusBg,
                  ),
                ],
              ),
              const SizedBox(height: AppSpacing.sm),
              Row(
                children: <Widget>[
                  Expanded(
                    child: Text(
                      '${DateFormatter.formatDateTime(invoice.issuedAt)} · ${invoice.branchName}',
                      style: AppTypography.helperText(colors.textMuted, myanmar: isMy),
                    ),
                  ),
                  Column(
                    crossAxisAlignment: CrossAxisAlignment.end,
                    children: <Widget>[
                      Text(
                        MoneyFormatter.formatMoney(
                          invoice.grandTotal,
                          scale: scale,
                          currency: currency,
                        ),
                        style: AppTypography.financialAmount(colors.textPrimary)
                            .copyWith(fontFeatures: AppTypography.tabularFeatures),
                      ),
                      if (hasDue)
                        Text(
                          '${isMy ? 'ကျန်ငွေ' : 'Due'}: ${MoneyFormatter.formatMoney(invoice.outstandingAmount, scale: scale, currency: currency)}',
                          style: AppTypography.helperText(colors.warning)
                              .copyWith(fontFeatures: AppTypography.tabularFeatures),
                        ),
                    ],
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _SalesReturnCard extends StatelessWidget {
  const _SalesReturnCard({
    required this.record,
    required this.currency,
    required this.scale,
    required this.isMy,
  });

  final SalesReturnRecord record;
  final String currency;
  final int scale;
  final bool isMy;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final isCash = record.settlementType == ReturnSettlementType.cashRefund;

    return _SalesSurfaceCard(
      key: ValueKey<String>('sales-return-row-${record.id}'),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Row(
            children: <Widget>[
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: <Widget>[
                    Text(record.returnNumber, style: AppTypography.bodyStrong(colors.textPrimary)),
                    Text(
                      '${record.invoiceNumber ?? record.invoiceId} · ${record.customerName}',
                      style: AppTypography.caption(colors.textSecondary, myanmar: isMy),
                    ),
                  ],
                ),
              ),
              _SalesStatusPill(
                label: isCash ? (record.refundPaymentMethod ?? 'Cash Refund') : 'Credit Note',
                icon: isCash ? Icons.payments_outlined : Icons.credit_score_outlined,
                fg: isCash ? colors.warning : colors.accent,
                bg: isCash ? colors.warningSoft : colors.accentSoft,
              ),
            ],
          ),
          const SizedBox(height: AppSpacing.xs + 2),
          Text(record.reason, style: AppTypography.caption(colors.textPrimary, myanmar: isMy)),
          const SizedBox(height: AppSpacing.sm),
          Row(
            children: <Widget>[
              Expanded(
                child: Text(
                  '${record.items.length} ${isMy ? 'မျိုး' : 'item(s)'} · ${DateFormatter.formatDateTime(record.createdAt)}',
                  style: AppTypography.helperText(colors.textMuted),
                ),
              ),
              Text(
                MoneyFormatter.formatMoney(
                  record.totalRefundAmount,
                  scale: scale,
                  currency: currency,
                ),
                style: AppTypography.financialAmount(colors.danger)
                    .copyWith(fontFeatures: AppTypography.tabularFeatures),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

/// Opens the full Invoice Detail sheet with Reprint, Void, and Process Return workflows.
Future<void> showInvoiceDetailSheet(
  BuildContext context, {
  required StaffSession session,
  required String invoiceId,
  InvoiceDetail? initialDetail,
  bool isMy = false,
  int defaultPaperWidthMm = 80,
  SalesHistoryApprovalCallback? onRequestApprovalToken,
  SalesHistoryPrintCallback? onPrintInvoice,
}) {
  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    sheetAnimationStyle: AppMotion.sheetAnimationStyle(context),
    builder: (sheetCtx) => SizedBox(
      height: MediaQuery.sizeOf(sheetCtx).height * 0.92,
      child: InvoiceDetailSheet(
        session: session,
        invoiceId: invoiceId,
        initialDetail: initialDetail,
        isMy: isMy,
        defaultPaperWidthMm: defaultPaperWidthMm,
        onRequestApprovalToken: onRequestApprovalToken,
        onPrintInvoice: onPrintInvoice,
      ),
    ),
  );
}

class InvoiceDetailSheet extends ConsumerStatefulWidget {
  const InvoiceDetailSheet({
    super.key,
    required this.session,
    required this.invoiceId,
    this.initialDetail,
    this.isMy = false,
    this.defaultPaperWidthMm = 80,
    this.onRequestApprovalToken,
    this.onPrintInvoice,
    this.fullPage = false,
  });

  final StaffSession session;
  final String invoiceId;
  final InvoiceDetail? initialDetail;
  final bool isMy;
  final int defaultPaperWidthMm;
  final SalesHistoryApprovalCallback? onRequestApprovalToken;
  final SalesHistoryPrintCallback? onPrintInvoice;
  final bool fullPage;

  @override
  ConsumerState<InvoiceDetailSheet> createState() => _InvoiceDetailSheetState();
}

class _InvoiceDetailSheetState extends ConsumerState<InvoiceDetailSheet> {
  static const Uuid _uuid = Uuid();

  InvoiceDetail? _detail;
  bool _isLoading = false;
  bool _isActionBusy = false;
  String? _errorMessage;
  String? _statusMessage;

  @override
  void initState() {
    super.initState();
    _detail = widget.initialDetail;
    Future<void>.microtask(_loadDetail);
  }

  Future<void> _loadDetail() async {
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
        _detail = fetched;
        _isLoading = false;
      });
      ref.read(salesHistoryControllerProvider.notifier).updateInvoiceSummary(fetched);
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
        _errorMessage = 'Unable to load invoice detail.';
      });
    }
  }

  Future<void> _reprintInvoice(InvoiceDetail detail) async {
    if (_isActionBusy) return;
    setState(() {
      _isActionBusy = true;
      _errorMessage = null;
      _statusMessage = null;
    });
    try {
      final repo = ref.read(salesHistoryRepositoryProvider);
      final printData = await repo.getInvoicePrintData(detail.id);
      PrintLogEntry logEntry;
      try {
        logEntry = await repo.recordPrintLog(
          branchId: detail.branchId,
          documentType: 'INVOICE',
          documentId: detail.id,
          paperWidthMm: widget.defaultPaperWidthMm,
          reason: printData.printCount > 0 ? 'Customer reprint request' : null,
        );
      } on PosApiException catch (err) {
        if (err.statusCode == 403 && widget.onRequestApprovalToken != null) {
          final token = await widget.onRequestApprovalToken!(
            action: 'RECEIPT_REPRINT',
            binding: <String, String>{'documentType': 'INVOICE', 'documentId': detail.id},
            reason: 'Reprint invoice ${detail.displayNumber}',
          );
          if (token == null || token.trim().isEmpty) {
            if (mounted) {
              setState(() {
                _isActionBusy = false;
                _errorMessage = 'Manager approval cancelled for reprint.';
              });
            }
            return;
          }
          logEntry = await repo.recordPrintLog(
            branchId: detail.branchId,
            documentType: 'INVOICE',
            documentId: detail.id,
            paperWidthMm: widget.defaultPaperWidthMm,
            reason: 'Manager-approved reprint',
            approvalToken: token.trim(),
          );
        } else {
          rethrow;
        }
      }

      if (widget.onPrintInvoice != null) {
        await widget.onPrintInvoice!(printData.toRawMap());
      }
      if (!mounted) return;
      setState(() {
        _isActionBusy = false;
        _statusMessage =
            'Logged print #${logEntry.printNumber}${logEntry.isReprint ? ' (Reprint)' : ''} for ${detail.displayNumber}.';
      });
    } on PosApiException catch (err) {
      if (!mounted) return;
      setState(() {
        _isActionBusy = false;
        _errorMessage = err.message;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _isActionBusy = false;
        _errorMessage = 'Unable to reprint invoice.';
      });
    }
  }

  Future<void> _voidInvoice(InvoiceDetail detail) async {
    if (_isActionBusy) return;
    final reason = await showDialog<String>(
      context: context,
      builder: (dialogCtx) =>
          _VoidInvoiceDialog(invoiceNumber: detail.displayNumber, isMy: widget.isMy),
    );
    if (reason == null || reason.length < 3 || !mounted) return;

    setState(() {
      _isActionBusy = true;
      _errorMessage = null;
      _statusMessage = null;
    });

    final idempotencyKey = _uuid.v4();
    try {
      final repo = ref.read(salesHistoryRepositoryProvider);
      InvoiceDetail voided;
      try {
        voided = await repo.voidInvoice(
          invoiceId: detail.id,
          idempotencyKey: idempotencyKey,
          reason: reason,
        );
      } on PosApiException catch (err) {
        if (err.statusCode == 403 && widget.onRequestApprovalToken != null) {
          final token = await widget.onRequestApprovalToken!(
            action: 'SALE_VOID',
            binding: <String, String>{'invoiceId': detail.id},
            reason: reason,
          );
          if (token == null || token.trim().isEmpty) {
            if (mounted) {
              setState(() {
                _isActionBusy = false;
                _errorMessage = 'Manager approval cancelled for void.';
              });
            }
            return;
          }
          voided = await repo.voidInvoice(
            invoiceId: detail.id,
            idempotencyKey: idempotencyKey,
            reason: reason,
            approvalToken: token.trim(),
          );
        } else {
          rethrow;
        }
      }

      if (!mounted) return;
      setState(() {
        _detail = voided;
        _isActionBusy = false;
        _statusMessage = 'Invoice ${voided.displayNumber} has been voided.';
      });
      ref.read(salesHistoryControllerProvider.notifier).updateInvoiceSummary(voided);
    } on PosApiException catch (err) {
      if (!mounted) return;
      setState(() {
        _isActionBusy = false;
        _errorMessage = err.message;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _isActionBusy = false;
        _errorMessage = 'Unable to void invoice.';
      });
    }
  }

  Future<void> _openCreateReturn(InvoiceDetail detail) async {
    SalesReturnRecord? created;
    if (GoRouter.maybeOf(context) != null) {
      created = await context.push<SalesReturnRecord>(
        PosRoutes.invoiceReturn(detail.id),
        extra: CreateSalesReturnRouteExtra(
          invoice: detail,
          onRequestApprovalToken: widget.onRequestApprovalToken,
        ),
      );
    } else {
      created = await showCreateSalesReturnSheet(
        context,
        session: widget.session,
        invoice: detail,
        isMy: widget.isMy,
        onRequestApprovalToken: widget.onRequestApprovalToken,
      );
    }
    if (created != null && mounted) {
      ref.read(salesHistoryControllerProvider.notifier).prependReturn(created);
      setState(() {
        _statusMessage = 'Processed sales return ${created!.returnNumber}.';
      });
      await _loadDetail();
    }
  }

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final detail = _detail;
    final isMy = widget.isMy;
    final currency = widget.session.defaultCurrency;
    final scale = widget.session.currencyScale;
    String fmt(String raw) => MoneyFormatter.formatMoney(raw, scale: scale, currency: currency);

    final contentColumn = Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        if (!widget.fullPage)
          Padding(
            padding: const EdgeInsets.fromLTRB(
              AppSpacing.lg,
              AppSpacing.md,
              AppSpacing.sm,
              AppSpacing.xs,
            ),
            child: Row(
              children: <Widget>[
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: <Widget>[
                      Text(
                        detail?.displayNumber ?? (isMy ? 'ဘောက်ချာ အသေးစိတ်' : 'Invoice Detail'),
                        style: AppTypography.pageTitle(colors.textPrimary, myanmar: isMy),
                      ),
                      if (detail != null)
                        Text(
                          '${detail.customerName} · ${detail.branchName}',
                          style: AppTypography.caption(colors.textSecondary, myanmar: isMy),
                        ),
                    ],
                  ),
                ),
                IconButton(
                  tooltip: 'Close',
                  constraints: const BoxConstraints(
                    minWidth: AppTouchTarget.minSize,
                    minHeight: AppTouchTarget.minSize,
                  ),
                  onPressed: () => Navigator.of(context).pop(),
                  icon: const Icon(Icons.close_rounded),
                ),
              ],
            ),
          )
        else
          const SizedBox(height: AppSpacing.xs),
        if (_errorMessage != null && _errorMessage!.isNotEmpty)
          Padding(
            padding: const EdgeInsets.fromLTRB(AppSpacing.lg, 0, AppSpacing.lg, AppSpacing.sm),
            child: _SalesHistoryBanner(
              icon: Icons.error_outline_rounded,
              message: _errorMessage!,
              fg: colors.danger,
              bg: colors.dangerSoft,
              border: colors.dangerBorder,
              isMy: isMy,
            ),
          ),
        if (_statusMessage != null && _statusMessage!.isNotEmpty)
          Padding(
            padding: const EdgeInsets.fromLTRB(AppSpacing.lg, 0, AppSpacing.lg, AppSpacing.sm),
            child: _SalesHistoryBanner(
              icon: Icons.check_circle_outline_rounded,
              message: _statusMessage!,
              fg: colors.success,
              bg: colors.successSoft,
              border: colors.successBorder,
              isMy: isMy,
            ),
          ),
        Expanded(
          child: _isLoading && detail == null
              ? const Padding(
                  padding: EdgeInsets.all(AppSpacing.lg),
                  child: Column(
                    children: <Widget>[
                      VelaCardSkeleton(lines: 3),
                      SizedBox(height: AppSpacing.md),
                      VelaListSkeleton(itemCount: 3),
                    ],
                  ),
                )
              : detail == null
              ? Center(
                  child: Text(
                    isMy ? 'ဘောက်ချာ မတွေ့ပါ' : 'Invoice could not be loaded.',
                    style: AppTypography.body(colors.textSecondary, myanmar: isMy),
                  ),
                )
              : ListView(
                  padding: const EdgeInsets.fromLTRB(
                    AppSpacing.lg,
                    AppSpacing.xs,
                    AppSpacing.lg,
                    AppSpacing.xl,
                  ),
                  children: <Widget>[
                    _SalesSurfaceCard(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: <Widget>[
                          Row(
                            children: <Widget>[
                              Expanded(
                                child: Text(
                                  fmt(detail.grandTotal),
                                  style: AppTypography.displayHero(colors.textPrimary),
                                ),
                              ),
                              _SalesStatusPill(
                                label: detail.status.label,
                                icon: detail.status == InvoiceStatusValue.voided
                                    ? Icons.cancel_rounded
                                    : Icons.verified_rounded,
                                fg: detail.status == InvoiceStatusValue.voided
                                    ? colors.danger
                                    : colors.success,
                                bg: detail.status == InvoiceStatusValue.voided
                                    ? colors.dangerSoft
                                    : colors.successSoft,
                              ),
                            ],
                          ),
                          const SizedBox(height: AppSpacing.sm),
                          _SummaryKeyValue(
                            label: isMy ? 'ရက်စွဲ' : 'Issued',
                            value: DateFormatter.formatDateTime(detail.issuedAt),
                          ),
                          if (detail.cashierName != null && detail.cashierName!.isNotEmpty)
                            _SummaryKeyValue(
                              label: isMy ? 'ငွေကိုင်' : 'Cashier',
                              value: detail.cashierName!,
                            ),
                          const Divider(height: AppSpacing.md),
                          _SummaryKeyValue(
                            label: isMy ? 'စုစုပေါင်း' : 'Subtotal',
                            value: fmt(detail.subtotal),
                          ),
                          if (MoneyFormatter.isGreaterThanZero(detail.discountTotal))
                            _SummaryKeyValue(
                              label: isMy ? 'လျှော့ဈေး' : 'Discount',
                              value: '-${fmt(detail.discountTotal)}',
                            ),
                          if (MoneyFormatter.isGreaterThanZero(detail.taxTotal))
                            _SummaryKeyValue(
                              label: isMy ? 'အခွန်' : 'Tax',
                              value: fmt(detail.taxTotal),
                            ),
                          _SummaryKeyValue(
                            label: isMy ? 'ပေးချေပြီး' : 'Paid',
                            value: fmt(detail.paidTotal),
                          ),
                          if (MoneyFormatter.isGreaterThanZero(detail.returnedTotal))
                            _SummaryKeyValue(
                              label: isMy ? 'ပြန်အမ်းပြီး' : 'Returned',
                              value: fmt(detail.returnedTotal),
                              valueColor: colors.danger,
                            ),
                          _SummaryKeyValue(
                            label: isMy ? 'ကျန်ငွေ' : 'Outstanding',
                            value: fmt(detail.outstandingAmount),
                            valueColor: MoneyFormatter.isGreaterThanZero(detail.outstandingAmount)
                                ? colors.warning
                                : colors.success,
                          ),
                          if (detail.voidReason != null &&
                              detail.voidReason!.isNotEmpty) ...<Widget>[
                            const Divider(height: AppSpacing.md),
                            Text(
                              '${isMy ? 'ပယ်ဖျက်ရသည့် အကြောင်းရင်း' : 'Void Reason'}: ${detail.voidReason}',
                              style: AppTypography.caption(colors.danger, myanmar: isMy),
                            ),
                          ],
                        ],
                      ),
                    ),
                    const SizedBox(height: AppSpacing.md),
                    Text(
                      isMy
                          ? 'ကုန်ပစ္စည်းများ (${detail.items.length})'
                          : 'Items (${detail.items.length})',
                      style: AppTypography.sectionTitle(colors.textPrimary, myanmar: isMy),
                    ),
                    const SizedBox(height: AppSpacing.sm),
                    _SalesSurfaceCard(
                      child: Column(
                        children: <Widget>[
                          for (var i = 0; i < detail.items.length; i++) ...<Widget>[
                            if (i > 0) const Divider(height: AppSpacing.md),
                            Row(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: <Widget>[
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: <Widget>[
                                      Text(
                                        detail.items[i].descriptionSnapshot,
                                        style: AppTypography.bodyStrong(
                                          colors.textPrimary,
                                          myanmar: isMy,
                                        ),
                                      ),
                                      Text(
                                        '${MoneyFormatter.formatDecimalCompact(detail.items[i].quantity, maxDecimals: 4)} ${detail.items[i].unitCode} × ${fmt(detail.items[i].actualUnitPrice)}',
                                        style: AppTypography.caption(colors.textSecondary)
                                            .copyWith(fontFeatures: AppTypography.tabularFeatures),
                                      ),
                                    ],
                                  ),
                                ),
                                const SizedBox(width: AppSpacing.sm),
                                Text(
                                  fmt(detail.items[i].lineTotal),
                                  style: AppTypography.bodyStrong(colors.textPrimary)
                                      .copyWith(fontFeatures: AppTypography.tabularFeatures),
                                ),
                              ],
                            ),
                          ],
                        ],
                      ),
                    ),
                    if (detail.paymentAllocations.isNotEmpty) ...<Widget>[
                      const SizedBox(height: AppSpacing.md),
                      Text(
                        isMy
                            ? 'ငွေပေးချေမှုများ'
                            : 'Payments (${detail.paymentAllocations.length})',
                        style: AppTypography.sectionTitle(colors.textPrimary, myanmar: isMy),
                      ),
                      const SizedBox(height: AppSpacing.sm),
                      _SalesSurfaceCard(
                        child: Column(
                          children: <Widget>[
                            for (var i = 0; i < detail.paymentAllocations.length; i++) ...<Widget>[
                              if (i > 0) const Divider(height: AppSpacing.md),
                              Row(
                                children: <Widget>[
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: <Widget>[
                                        Text(
                                          '${detail.paymentAllocations[i].paymentNumber} · ${detail.paymentAllocations[i].paymentMethod}',
                                          style: AppTypography.bodyStrong(colors.textPrimary),
                                        ),
                                        Text(
                                          DateFormatter.formatDateTime(
                                            detail.paymentAllocations[i].createdAt,
                                          ),
                                          style: AppTypography.helperText(colors.textMuted),
                                        ),
                                      ],
                                    ),
                                  ),
                                  Text(
                                    fmt(detail.paymentAllocations[i].allocatedAmount),
                                    style: AppTypography.bodyStrong(
                                      detail.paymentAllocations[i].reversedAt != null
                                          ? colors.danger
                                          : colors.success,
                                    ).copyWith(fontFeatures: AppTypography.tabularFeatures),
                                  ),
                                ],
                              ),
                            ],
                          ],
                        ),
                      ),
                    ],
                    if (detail.returns.isNotEmpty) ...<Widget>[
                      const SizedBox(height: AppSpacing.md),
                      Text(
                        isMy
                            ? 'ပြန်အမ်းမှတ်တမ်းများ'
                            : 'Previous Returns (${detail.returns.length})',
                        style: AppTypography.sectionTitle(colors.textPrimary, myanmar: isMy),
                      ),
                      const SizedBox(height: AppSpacing.sm),
                      _SalesSurfaceCard(
                        child: Column(
                          children: <Widget>[
                            for (var i = 0; i < detail.returns.length; i++) ...<Widget>[
                              if (i > 0) const Divider(height: AppSpacing.md),
                              Row(
                                children: <Widget>[
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: <Widget>[
                                        Text(
                                          '${detail.returns[i].returnNumber} · ${detail.returns[i].settlementType.apiValue}',
                                          style: AppTypography.bodyStrong(colors.textPrimary),
                                        ),
                                        Text(
                                          DateFormatter.formatDateTime(detail.returns[i].createdAt),
                                          style: AppTypography.helperText(colors.textMuted),
                                        ),
                                      ],
                                    ),
                                  ),
                                  Text(
                                    '-${fmt(detail.returns[i].totalRefundAmount)}',
                                    style: AppTypography.bodyStrong(colors.danger)
                                        .copyWith(fontFeatures: AppTypography.tabularFeatures),
                                  ),
                                ],
                              ),
                            ],
                          ],
                        ),
                      ),
                    ],
                  ],
                ),
        ),
        if (detail != null &&
            (detail.isPrintable || detail.isReturnable || detail.isLiveUnpaidVoidable))
          Container(
            padding: const EdgeInsets.fromLTRB(
              AppSpacing.lg,
              AppSpacing.md,
              AppSpacing.lg,
              AppSpacing.md,
            ),
            decoration: BoxDecoration(
              color: colors.surface,
              border: Border(top: BorderSide(color: colors.border)),
            ),
            child: Wrap(
              spacing: AppSpacing.sm,
              runSpacing: AppSpacing.sm,
              children: <Widget>[
                if (detail.isPrintable)
                  OutlinedButton.icon(
                    key: const ValueKey<String>('invoice-detail-reprint-button'),
                    onPressed: _isActionBusy ? null : () => _reprintInvoice(detail),
                    style: OutlinedButton.styleFrom(
                      minimumSize: const Size(120, AppTouchTarget.minSize),
                      shape: AppRadius.pillShape,
                    ),
                    icon: const Icon(Icons.print_rounded, size: 18),
                    label: Text(isMy ? 'ပြန်ပရင့်မည်' : 'Reprint Receipt'),
                  ),
                if (detail.isLiveUnpaidVoidable)
                  OutlinedButton.icon(
                    key: const ValueKey<String>('invoice-detail-void-button'),
                    onPressed: _isActionBusy ? null : () => _voidInvoice(detail),
                    style: OutlinedButton.styleFrom(
                      foregroundColor: colors.danger,
                      side: BorderSide(color: colors.dangerBorder),
                      minimumSize: const Size(120, AppTouchTarget.minSize),
                      shape: AppRadius.pillShape,
                    ),
                    icon: const Icon(Icons.block_rounded, size: 18),
                    label: Text(isMy ? 'ပယ်ဖျက်မည်' : 'Void Invoice'),
                  ),
                if (detail.isReturnable)
                  FilledButton.icon(
                    key: const ValueKey<String>('invoice-detail-return-button'),
                    onPressed: _isActionBusy ? null : () => _openCreateReturn(detail),
                    style: FilledButton.styleFrom(
                      minimumSize: const Size(140, AppTouchTarget.minSize),
                      shape: AppRadius.pillShape,
                    ),
                    icon: const Icon(Icons.assignment_return_rounded, size: 18),
                    label: Text(isMy ? 'ပြန်သွင်း / ပြန်အမ်း' : 'Process Return'),
                  ),
              ],
            ),
          ),
      ],
    );

    if (widget.fullPage) {
      return Scaffold(
        key: const ValueKey<String>('pos-invoice-detail-screen'),
        backgroundColor: colors.canvas,
        appBar: AppBar(
          toolbarHeight: isMy ? 66 : 60,
          title: MediaQuery.withClampedTextScaling(
            maxScaleFactor: 1.25,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: <Widget>[
                Text(
                  detail?.displayNumber ?? (isMy ? 'ဘောက်ချာ အသေးစိတ်' : 'Invoice Detail'),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: AppTypography.sectionTitle(colors.textPrimary, myanmar: isMy),
                ),
                if (detail != null)
                  Text(
                    '${detail.customerName} · ${detail.branchName}',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: AppTypography.caption(colors.textSecondary, myanmar: isMy),
                  ),
              ],
            ),
          ),
        ),
        body: SafeArea(
          top: false,
          child: Align(
            alignment: Alignment.topCenter,
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: VelaConstants.maxDetailWidth),
              child: contentColumn,
            ),
          ),
        ),
      );
    }

    return Material(
      color: colors.surfaceElevated,
      child: SafeArea(child: contentColumn),
    );
  }
}

/// Opens the interactive Sales Return creation modal bottom sheet.
Future<SalesReturnRecord?> showCreateSalesReturnSheet(
  BuildContext context, {
  required StaffSession session,
  required InvoiceDetail invoice,
  bool isMy = false,
  SalesHistoryApprovalCallback? onRequestApprovalToken,
}) {
  return showModalBottomSheet<SalesReturnRecord>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    sheetAnimationStyle: AppMotion.sheetAnimationStyle(context),
    builder: (sheetCtx) => SizedBox(
      height: MediaQuery.sizeOf(sheetCtx).height * 0.92,
      child: CreateSalesReturnSheet(
        session: session,
        invoice: invoice,
        isMy: isMy,
        onRequestApprovalToken: onRequestApprovalToken,
      ),
    ),
  );
}

class CreateSalesReturnSheet extends ConsumerStatefulWidget {
  const CreateSalesReturnSheet({
    super.key,
    required this.session,
    required this.invoice,
    this.isMy = false,
    this.onRequestApprovalToken,
    this.fullPage = false,
  });

  final StaffSession session;
  final InvoiceDetail invoice;
  final bool isMy;
  final SalesHistoryApprovalCallback? onRequestApprovalToken;
  final bool fullPage;

  @override
  ConsumerState<CreateSalesReturnSheet> createState() => _CreateSalesReturnSheetState();
}

class _CreateSalesReturnSheetState extends ConsumerState<CreateSalesReturnSheet> {
  static const Uuid _uuid = Uuid();

  late final Map<String, TextEditingController> _qtyControllers;
  final _reasonController = TextEditingController();
  ReturnSettlementType _settlementType = ReturnSettlementType.cashRefund;
  RefundPaymentMethodOption _refundMethod = RefundPaymentMethodOption.cash;
  late String _idempotencyKey;
  bool _isSubmitting = false;
  String? _errorMessage;

  @override
  void initState() {
    super.initState();
    _idempotencyKey = _uuid.v4();
    _qtyControllers = <String, TextEditingController>{
      for (final item in widget.invoice.items) item.id: TextEditingController(text: '0'),
    };
  }

  @override
  void dispose() {
    for (final ctrl in _qtyControllers.values) {
      ctrl.dispose();
    }
    _reasonController.dispose();
    super.dispose();
  }

  Map<String, String> get _currentQuantities => <String, String>{
    for (final entry in _qtyControllers.entries) entry.key: entry.value.text,
  };

  void _stepQuantity(InvoiceItem item, int delta) {
    final ctrl = _qtyControllers[item.id];
    if (ctrl == null) return;
    final current = MoneyFormatter.parseOrZero(normalizeMyanmarDigits(ctrl.text));
    final sold = MoneyFormatter.parseOrZero(item.quantity);
    final next = current + Decimal.fromInt(delta);
    final clamped = next < Decimal.zero ? Decimal.zero : (next > sold ? sold : next);
    ctrl.text = MoneyFormatter.formatDecimalCompact(clamped.toString(), maxDecimals: 4);
    setState(() => _errorMessage = null);
  }

  List<SalesReturnLineInput>? _validateAndBuildInputs() {
    final inputs = <SalesReturnLineInput>[];
    for (final item in widget.invoice.items) {
      final raw = normalizeMyanmarDigits(_qtyControllers[item.id]?.text ?? '').trim();
      if (raw.isEmpty || raw == '0' || raw == '0.0' || raw == '0.00' || raw == '0.0000') {
        continue;
      }
      if (!MoneyFormatter.isValidQuantityInput(raw)) {
        setState(() {
          _errorMessage =
              'Invalid return quantity for ${item.descriptionSnapshot} (max 4 decimals).';
        });
        return null;
      }
      final dec = Decimal.tryParse(raw);
      final sold = MoneyFormatter.parseOrZero(item.quantity);
      if (dec == null || dec <= Decimal.zero) continue;
      if (!item.unitAllowsDecimal && dec != dec.truncate()) {
        setState(() {
          _errorMessage = '${item.unitCode} does not allow fractional return quantities.';
        });
        return null;
      }
      if (dec > sold) {
        setState(() {
          _errorMessage =
              'Return quantity for ${item.descriptionSnapshot} exceeds sold quantity (${MoneyFormatter.formatDecimalCompact(item.quantity, maxDecimals: 4)}).';
        });
        return null;
      }
      inputs.add(SalesReturnLineInput(invoiceItemId: item.id, quantity: dec.toString()));
    }
    if (inputs.isEmpty) {
      setState(() {
        _errorMessage = widget.isMy
            ? 'ပြန်သွင်းမည့် ကုန်ပစ္စည်း အနည်းဆုံး ၁ ခု ရွေးချယ်ပါ။'
            : 'Select a return quantity for at least one line item.';
      });
      return null;
    }
    final reason = _reasonController.text.trim();
    if (reason.length < 3) {
      setState(() {
        _errorMessage = widget.isMy
            ? 'ပြန်သွင်းရသည့် အကြောင်းရင်း (အနည်းဆုံး စာလုံး ၃ လုံး) ထည့်ပါ။'
            : 'Enter a return reason (at least 3 characters).';
      });
      return null;
    }
    return inputs;
  }

  Future<void> _submit() async {
    if (_isSubmitting) return;
    final items = _validateAndBuildInputs();
    if (items == null) return;

    final reason = _reasonController.text.trim();
    setState(() {
      _isSubmitting = true;
      _errorMessage = null;
    });

    try {
      final repo = ref.read(salesHistoryRepositoryProvider);
      SalesReturnRecord created;
      try {
        created = await repo.createSalesReturn(
          idempotencyKey: _idempotencyKey,
          invoiceId: widget.invoice.id,
          reason: reason,
          settlementType: _settlementType,
          refundPaymentMethod: _settlementType == ReturnSettlementType.cashRefund
              ? _refundMethod.apiValue
              : null,
          items: items,
        );
      } on PosApiException catch (err) {
        if (err.statusCode == 403 && widget.onRequestApprovalToken != null) {
          final itemsHash = computeSalesReturnItemsHash(items);
          final token = await widget.onRequestApprovalToken!(
            action: 'SALES_RETURN',
            binding: <String, String>{'invoiceId': widget.invoice.id, 'itemsHash': itemsHash},
            reason: reason,
          );
          if (token == null || token.trim().isEmpty) {
            if (mounted) {
              setState(() {
                _isSubmitting = false;
                _errorMessage = 'Manager approval cancelled for sales return.';
              });
            }
            return;
          }
          created = await repo.createSalesReturn(
            idempotencyKey: _idempotencyKey,
            invoiceId: widget.invoice.id,
            reason: reason,
            settlementType: _settlementType,
            refundPaymentMethod: _settlementType == ReturnSettlementType.cashRefund
                ? _refundMethod.apiValue
                : null,
            items: items,
            approvalToken: token.trim(),
          );
        } else {
          rethrow;
        }
      }

      if (!mounted) return;
      final router = GoRouter.maybeOf(context);
      if (router != null && context.canPop()) {
        context.pop(created);
      } else {
        Navigator.of(context).pop(created);
      }
    } on PosApiException catch (err) {
      if (!mounted) return;
      setState(() {
        _isSubmitting = false;
        _errorMessage = err.message;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _isSubmitting = false;
        _errorMessage = 'Unable to submit sales return.';
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final isMy = widget.isMy;
    final currency = widget.session.defaultCurrency;
    final scale = widget.session.currencyScale;
    final preview = SalesReturnPreviewCalculator.estimate(
      invoice: widget.invoice,
      quantitiesByItemId: _currentQuantities,
      currencyScale: scale,
    );
    String fmt(Decimal amount) =>
        MoneyFormatter.formatMoney(amount.toString(), scale: scale, currency: currency);
    final bottomInset = MediaQuery.viewInsetsOf(context).bottom;

    final returnColumn = Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        if (!widget.fullPage)
          Padding(
            padding: const EdgeInsets.fromLTRB(
              AppSpacing.lg,
              AppSpacing.md,
              AppSpacing.sm,
              AppSpacing.xs,
            ),
            child: Row(
              children: <Widget>[
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: <Widget>[
                      Text(
                        isMy ? 'ကုန်ပစ္စည်း ပြန်သွင်းမည်' : 'Process Sales Return',
                        style: AppTypography.pageTitle(colors.textPrimary, myanmar: isMy),
                      ),
                      Text(
                        '${widget.invoice.displayNumber} · ${widget.invoice.customerName}',
                        style: AppTypography.caption(colors.textSecondary, myanmar: isMy),
                      ),
                    ],
                  ),
                ),
                IconButton(
                  tooltip: 'Close',
                  constraints: const BoxConstraints(
                    minWidth: AppTouchTarget.minSize,
                    minHeight: AppTouchTarget.minSize,
                  ),
                  onPressed: () => Navigator.of(context).pop(),
                  icon: const Icon(Icons.close_rounded),
                ),
              ],
            ),
          ),
        Expanded(
          child: ListView(
            padding: const EdgeInsets.fromLTRB(
              AppSpacing.lg,
              AppSpacing.sm,
              AppSpacing.lg,
              AppSpacing.lg,
            ),
            children: <Widget>[
              for (final item in widget.invoice.items) ...<Widget>[
                _SalesSurfaceCard(
                  padding: const EdgeInsets.all(AppSpacing.md),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: <Widget>[
                      Text(
                        item.descriptionSnapshot,
                        style: AppTypography.bodyStrong(colors.textPrimary, myanmar: isMy),
                      ),
                      Text(
                        '${isMy ? 'ရောင်းချပြီး' : 'Sold'}: ${MoneyFormatter.formatDecimalCompact(item.quantity, maxDecimals: 4)} ${item.unitCode} · ${MoneyFormatter.formatMoney(item.actualUnitPrice, scale: scale, currency: currency)}',
                        style: AppTypography.caption(colors.textSecondary)
                            .copyWith(fontFeatures: AppTypography.tabularFeatures),
                      ),
                      const SizedBox(height: AppSpacing.sm),
                      Row(
                        children: <Widget>[
                          IconButton.outlined(
                            key: ValueKey<String>('return-qty-dec-${item.id}'),
                            constraints: const BoxConstraints(
                              minWidth: AppTouchTarget.minSize,
                              minHeight: AppTouchTarget.minSize,
                            ),
                            onPressed: () => _stepQuantity(item, -1),
                            icon: const Icon(Icons.remove_rounded),
                          ),
                          const SizedBox(width: AppSpacing.sm),
                          Expanded(
                            child: TextField(
                              key: ValueKey<String>('return-qty-input-${item.id}'),
                              controller: _qtyControllers[item.id],
                              keyboardType: TextInputType.numberWithOptions(
                                decimal: item.unitAllowsDecimal,
                              ),
                              textAlign: TextAlign.center,
                              onChanged: (_) => setState(() => _errorMessage = null),
                              decoration: InputDecoration(
                                labelText: '${isMy ? 'ပြန်သွင်း' : 'Return'} (${item.unitCode})',
                              ),
                            ),
                          ),
                          const SizedBox(width: AppSpacing.sm),
                          IconButton.outlined(
                            key: ValueKey<String>('return-qty-inc-${item.id}'),
                            constraints: const BoxConstraints(
                              minWidth: AppTouchTarget.minSize,
                              minHeight: AppTouchTarget.minSize,
                            ),
                            onPressed: () => _stepQuantity(item, 1),
                            icon: const Icon(Icons.add_rounded),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: AppSpacing.sm),
              ],
              const SizedBox(height: AppSpacing.sm),
              Text(
                isMy ? 'ပြန်အမ်းပုံစံ' : 'Settlement Type',
                style: AppTypography.subsectionTitle(colors.textPrimary, myanmar: isMy),
              ),
              const SizedBox(height: AppSpacing.xs),
              SegmentedButton<ReturnSettlementType>(
                key: const ValueKey<String>('return-settlement-selector'),
                segments: <ButtonSegment<ReturnSettlementType>>[
                  ButtonSegment<ReturnSettlementType>(
                    value: ReturnSettlementType.cashRefund,
                    label: Text(isMy ? 'ငွေပြန်အမ်း' : 'Cash Refund'),
                  ),
                  ButtonSegment<ReturnSettlementType>(
                    value: ReturnSettlementType.creditNote,
                    label: Text(isMy ? 'Credit Note' : 'Credit Note'),
                  ),
                ],
                selected: <ReturnSettlementType>{_settlementType},
                onSelectionChanged: (set) => setState(() => _settlementType = set.first),
              ),
              if (_settlementType == ReturnSettlementType.cashRefund) ...<Widget>[
                const SizedBox(height: AppSpacing.md),
                Wrap(
                  spacing: AppSpacing.sm,
                  runSpacing: AppSpacing.xs,
                  children: RefundPaymentMethodOption.values
                      .map(
                        (method) => ChoiceChip(
                          key: ValueKey<String>('return-method-${method.apiValue}'),
                          label: Text(method.label),
                          selected: _refundMethod == method,
                          materialTapTargetSize: MaterialTapTargetSize.padded,
                          onSelected: (_) => setState(() => _refundMethod = method),
                        ),
                      )
                      .toList(growable: false),
                ),
              ],
              const SizedBox(height: AppSpacing.md),
              TextField(
                key: const ValueKey<String>('return-reason-field'),
                controller: _reasonController,
                maxLines: 2,
                decoration: InputDecoration(
                  labelText: isMy ? 'ပြန်သွင်းရသည့် အကြောင်းရင်း' : 'Return Reason (3–500 chars)',
                  hintText: 'Damaged item returned by customer',
                ),
              ),
              const SizedBox(height: AppSpacing.md),
              Container(
                key: const ValueKey<String>('return-preview-card'),
                padding: const EdgeInsets.all(AppSpacing.md),
                decoration: BoxDecoration(
                  color: colors.accentSoft,
                  borderRadius: BorderRadius.circular(AppRadius.control),
                  border: Border.all(color: colors.accentSoftBorder),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: <Widget>[
                    Text(
                      isMy ? 'ခန့်မှန်း ပြန်အမ်းငွေ' : 'Estimated Refund Preview',
                      style: AppTypography.label(colors.accent, myanmar: isMy),
                    ),
                    const SizedBox(height: AppSpacing.xs),
                    _SummaryKeyValue(
                      label: isMy ? 'စုစုပေါင်း ပြန်အမ်းငွေ' : 'Total Refund',
                      value: fmt(preview.totalRefundAmount),
                      valueColor: colors.textPrimary,
                    ),
                    _SummaryKeyValue(
                      label: isMy ? 'AR ခုနှိမ်ငွေ' : 'AR Credit Offset',
                      value: fmt(preview.arCreditApplied),
                    ),
                    _SummaryKeyValue(
                      label: isMy ? 'အသားတင် ပေးအမ်းငွေ' : 'Net Settlement',
                      value: fmt(preview.netSettlementAmount),
                      valueColor: colors.accent,
                    ),
                  ],
                ),
              ),
              if (_errorMessage != null && _errorMessage!.isNotEmpty) ...<Widget>[
                const SizedBox(height: AppSpacing.sm),
                _SalesHistoryBanner(
                  icon: Icons.error_outline_rounded,
                  message: _errorMessage!,
                  fg: colors.danger,
                  bg: colors.dangerSoft,
                  border: colors.dangerBorder,
                  isMy: isMy,
                ),
              ],
            ],
          ),
        ),
        Container(
          padding: const EdgeInsets.fromLTRB(
            AppSpacing.lg,
            AppSpacing.md,
            AppSpacing.lg,
            AppSpacing.md,
          ),
          decoration: BoxDecoration(
            color: colors.surface,
            border: Border(top: BorderSide(color: colors.border)),
          ),
          child: FilledButton.icon(
            key: const ValueKey<String>('return-submit-button'),
            onPressed: _isSubmitting ? null : _submit,
            style: FilledButton.styleFrom(
              minimumSize: const Size.fromHeight(52),
              shape: AppRadius.pillShape,
            ),
            icon: _isSubmitting
                ? const SizedBox(
                    width: 18,
                    height: 18,
                    child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                  )
                : const Icon(Icons.check_circle_outline_rounded),
            label: Text(
              isMy ? 'ပြန်အမ်းမှု အတည်ပြုမည်' : 'Submit Sales Return',
              style: AppTypography.buttonLabel(colors.onPrimary, myanmar: isMy),
            ),
          ),
        ),
      ],
    );

    if (widget.fullPage) {
      return Scaffold(
        key: const ValueKey<String>('pos-create-sales-return-screen'),
        backgroundColor: colors.canvas,
        appBar: AppBar(
          toolbarHeight: isMy ? 66 : 60,
          title: MediaQuery.withClampedTextScaling(
            maxScaleFactor: 1.25,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: <Widget>[
                Text(
                  isMy ? 'ကုန်ပစ္စည်း ပြန်သွင်းမည်' : 'Process Sales Return',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: AppTypography.sectionTitle(colors.textPrimary, myanmar: isMy),
                ),
                Text(
                  '${widget.invoice.displayNumber} · ${widget.invoice.customerName}',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: AppTypography.caption(colors.textSecondary, myanmar: isMy),
                ),
              ],
            ),
          ),
        ),
        body: SafeArea(
          top: false,
          child: Align(
            alignment: Alignment.topCenter,
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: VelaConstants.maxDetailWidth),
              child: returnColumn,
            ),
          ),
        ),
      );
    }

    return Material(
      color: colors.surfaceElevated,
      child: SafeArea(
        child: Padding(
          padding: EdgeInsets.only(bottom: bottomInset),
          child: returnColumn,
        ),
      ),
    );
  }
}

(Color fg, Color bg, IconData icon) _invoiceStatusColors(
  AppSemanticColors colors,
  InvoiceStatusValue status,
  bool hasDue,
) {
  if (status == InvoiceStatusValue.voided) {
    return (colors.danger, colors.dangerSoft, Icons.cancel_outlined);
  }
  if (status == InvoiceStatusValue.draft) {
    return (colors.textSecondary, colors.surfaceSubtle, Icons.edit_outlined);
  }
  if (hasDue) {
    return (colors.warning, colors.warningSoft, Icons.schedule_rounded);
  }
  return (colors.success, colors.successSoft, Icons.check_circle_rounded);
}

class _SalesSurfaceCard extends StatelessWidget {
  const _SalesSurfaceCard({
    super.key,
    required this.child,
    this.padding = const EdgeInsets.all(AppSpacing.lg),
  });

  final Widget child;
  final EdgeInsetsGeometry padding;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final highContrast = context.isHighContrast;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final radius = BorderRadius.circular(AppRadius.card);
    final borderSide = highContrast
        ? BorderSide(color: colors.controlBorder, width: 1)
        : (isDark
              ? BorderSide(color: colors.border.withValues(alpha: 0.75), width: 1)
              : BorderSide.none);

    final Widget surface = Material(
      color: colors.surface,
      elevation: 0,
      surfaceTintColor: Colors.transparent,
      shape: RoundedRectangleBorder(borderRadius: radius, side: borderSide),
      clipBehavior: Clip.antiAlias,
      child: Padding(padding: padding, child: child),
    );

    if (isDark || highContrast) {
      return surface;
    }
    return DecoratedBox(
      decoration: BoxDecoration(
        borderRadius: radius,
        boxShadow: const <BoxShadow>[
          BoxShadow(color: Color(0x0D111625), blurRadius: 14, offset: Offset(0, 4)),
          BoxShadow(color: Color(0x06111625), blurRadius: 3, offset: Offset(0, 1)),
        ],
      ),
      child: surface,
    );
  }
}

class _SalesHistoryBanner extends StatelessWidget {
  const _SalesHistoryBanner({
    required this.icon,
    required this.message,
    required this.fg,
    required this.bg,
    required this.border,
    required this.isMy,
  });

  final IconData icon;
  final String message;
  final Color fg;
  final Color bg;
  final Color border;
  final bool isMy;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(AppSpacing.md),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(AppRadius.control),
        border: Border.all(color: border),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Icon(icon, size: 18, color: fg),
          const SizedBox(width: AppSpacing.sm),
          Expanded(
            child: Text(message, style: AppTypography.caption(fg, myanmar: isMy)),
          ),
        ],
      ),
    );
  }
}

class _SalesHistoryEmptyCard extends StatelessWidget {
  const _SalesHistoryEmptyCard({
    required this.icon,
    required this.title,
    required this.subtitle,
    required this.isMy,
  });

  final IconData icon;
  final String title;
  final String subtitle;
  final bool isMy;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    return _SalesSurfaceCard(
      child: Column(
        children: <Widget>[
          Icon(icon, size: 38, color: colors.textMuted),
          const SizedBox(height: AppSpacing.sm),
          Text(title, style: AppTypography.bodyStrong(colors.textPrimary, myanmar: isMy)),
          const SizedBox(height: AppSpacing.xs),
          Text(
            subtitle,
            textAlign: TextAlign.center,
            style: AppTypography.caption(colors.textSecondary, myanmar: isMy),
          ),
        ],
      ),
    );
  }
}

class _SalesStatusPill extends StatelessWidget {
  const _SalesStatusPill({
    required this.label,
    required this.icon,
    required this.fg,
    required this.bg,
  });

  final String label;
  final IconData icon;
  final Color fg;
  final Color bg;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: AppSpacing.sm + 2, vertical: 4),
      decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(AppRadius.pill)),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          Icon(icon, size: 13, color: fg),
          const SizedBox(width: 4),
          Text(label, style: AppTypography.label(fg)),
        ],
      ),
    );
  }
}

class _VoidInvoiceDialog extends StatefulWidget {
  const _VoidInvoiceDialog({required this.invoiceNumber, required this.isMy});

  final String invoiceNumber;
  final bool isMy;

  @override
  State<_VoidInvoiceDialog> createState() => _VoidInvoiceDialogState();
}

class _VoidInvoiceDialogState extends State<_VoidInvoiceDialog> {
  final _reasonCtrl = TextEditingController();
  String? _error;

  @override
  void dispose() {
    _reasonCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: Text(widget.isMy ? 'ဘောက်ချာ ပယ်ဖျက်မည်' : 'Void Invoice'),
      content: SizedBox(
        width: 360,
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              Text(
                widget.isMy
                    ? '${widget.invoiceNumber} ကို ပယ်ဖျက်ပြီး ကုန်ပစ္စည်းများ ပြန်လည်ထည့်သွင်းပါမည်။'
                    : 'Voiding ${widget.invoiceNumber} restocks inventory and cannot be undone.',
              ),
              const SizedBox(height: AppSpacing.md),
              TextField(
                key: const ValueKey<String>('void-invoice-reason-field'),
                controller: _reasonCtrl,
                maxLines: 2,
                decoration: InputDecoration(
                  labelText: widget.isMy
                      ? 'ပယ်ဖျက်ရသည့် အကြောင်းရင်း'
                      : 'Void Reason (3–500 chars)',
                  errorText: _error,
                ),
              ),
            ],
          ),
        ),
      ),
      actions: <Widget>[
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: Text(widget.isMy ? 'မလုပ်တော့ပါ' : 'Cancel'),
        ),
        FilledButton(
          key: const ValueKey<String>('confirm-void-invoice-button'),
          onPressed: () {
            final text = _reasonCtrl.text.trim();
            if (text.length < 3) {
              setState(() => _error = 'Enter at least 3 characters.');
              return;
            }
            Navigator.of(context).pop(text);
          },
          child: Text(widget.isMy ? 'ပယ်ဖျက်မည်' : 'Confirm Void'),
        ),
      ],
    );
  }
}

class _SummaryKeyValue extends StatelessWidget {
  const _SummaryKeyValue({required this.label, required this.value, this.valueColor});

  final String label;
  final String value;
  final Color? valueColor;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 3),
      child: Row(
        children: <Widget>[
          Expanded(child: Text(label, style: AppTypography.caption(colors.textSecondary))),
          const SizedBox(width: AppSpacing.sm),
          Text(
            value,
            style: AppTypography.bodyStrong(valueColor ?? colors.textPrimary)
                .copyWith(fontFeatures: AppTypography.tabularFeatures),
          ),
        ],
      ),
    );
  }
}
