import 'dart:async';

import 'package:decimal/decimal.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart';

import '../../auth/domain/staff_auth_models.dart';
import '../domain/owner_dashboard_models.dart';
import 'owner_dashboard_controller.dart';

/// Embeddable Owner Mobile Console screen for `PosShellScreen` tabs.
///
/// Renders 100% opaque native Material 3 Indigo Ledger surfaces (zero `BackdropFilter`),
/// tabular financial figures via `Decimal` / `MoneyFormatter`, Myanmar Unicode safety,
/// and graceful `403` permission fallback when a staff member lacks `reports.read`.
class OwnerDashboardScreen extends ConsumerStatefulWidget {
  const OwnerDashboardScreen({
    super.key,
    required this.session,
    this.isMy = false,
    this.activeBranchId,
    this.activeBranchName,
    this.onAlertTap,
  });

  final StaffSession session;
  final bool isMy;
  final String? activeBranchId;
  final String? activeBranchName;
  final void Function(OwnerDashboardAlertItem alert)? onAlertTap;

  @override
  ConsumerState<OwnerDashboardScreen> createState() => _OwnerDashboardScreenState();
}

class _OwnerDashboardScreenState extends ConsumerState<OwnerDashboardScreen> {
  @override
  void initState() {
    super.initState();
    Future<void>.microtask(_initialLoad);
  }

  @override
  void didUpdateWidget(covariant OwnerDashboardScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.activeBranchId != widget.activeBranchId) {
      unawaited(
        ref
            .read(ownerDashboardControllerProvider.notifier)
            .syncBranchContext(widget.activeBranchId),
      );
    }
  }

  Future<void> _initialLoad() async {
    final notifier = ref.read(ownerDashboardControllerProvider.notifier);
    final branchId = (widget.activeBranchId ?? '').trim().isNotEmpty
        ? widget.activeBranchId
        : widget.session.branchId;
    await notifier.load(overrideBranchId: branchId);
  }

  Future<void> _pickCalendarDate(BuildContext context, String currentDateStr) async {
    final initial = DateTime.tryParse(currentDateStr) ?? DateTime.now();
    final now = DateTime.now();
    final picked = await showDatePicker(
      context: context,
      initialDate: initial.isAfter(now) ? now : initial,
      firstDate: DateTime(now.year - 5, 1, 1),
      lastDate: DateTime(now.year + 1, 12, 31),
    );
    if (picked == null || !mounted) return;
    final formatted = OwnerDashboardController.formatBusinessDate(picked);
    await ref.read(ownerDashboardControllerProvider.notifier).selectBusinessDate(formatted);
  }

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final responsive = context.velaResponsive;
    final state = ref.watch(ownerDashboardControllerProvider);
    final controller = ref.read(ownerDashboardControllerProvider.notifier);
    final isMy = widget.isMy;
    final todayStr = OwnerDashboardController.formatBusinessDate(DateTime.now());
    final yesterdayStr = OwnerDashboardController.formatBusinessDate(
      DateTime.now().subtract(const Duration(days: 1)),
    );
    final hasReportsPermission =
        widget.session.permissions.isEmpty || widget.session.permissions.contains('reports.read');

    return RefreshIndicator(
      onRefresh: () => controller.load(),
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
                _OwnerFilterBar(
                  businessDate: state.businessDate,
                  todayStr: todayStr,
                  yesterdayStr: yesterdayStr,
                  allBranches: state.allBranches,
                  selectedBranchLabel: (widget.activeBranchName ?? '').trim().isNotEmpty
                      ? widget.activeBranchName!.trim()
                      : (isMy ? 'လက်ရှိဆိုင်ခွဲ' : 'Selected Branch'),
                  isMy: isMy,
                  isLoading: state.isLoading,
                  onSelectDate: controller.selectBusinessDate,
                  onOpenCalendar: () => _pickCalendarDate(context, state.businessDate),
                  onToggleAllBranches: controller.setAllBranches,
                ),
                const SizedBox(height: AppSpacing.md),
                if (state.isForbidden ||
                    (!hasReportsPermission && state.report == null && !state.isLoading))
                  _OwnerForbiddenEmptyState(isMy: isMy, detail: state.errorMessage)
                else ...<Widget>[
                  if (state.errorMessage != null && state.errorMessage!.isNotEmpty) ...<Widget>[
                    _OwnerErrorBanner(
                      message: state.errorMessage!,
                      isMy: isMy,
                      onRetry: () => controller.load(),
                    ),
                    const SizedBox(height: AppSpacing.md),
                  ],
                  if (state.isLoading && state.report == null)
                    const Column(
                      key: ValueKey<String>('owner-dashboard-loading-skeleton'),
                      children: <Widget>[
                        VelaCardSkeleton(lines: 3),
                        SizedBox(height: AppSpacing.md),
                        VelaListSkeleton(itemCount: 3),
                      ],
                    )
                  else if (state.report != null)
                    _OwnerReportBody(
                      report: state.report!,
                      isMy: isMy,
                      onAlertTap: widget.onAlertTap,
                    )
                  else
                    _OwnerSurfaceCard(
                      child: Column(
                        children: <Widget>[
                          Icon(
                            Icons.analytics_outlined,
                            size: responsive.iconSize(36),
                            color: colors.textMuted,
                          ),
                          const SizedBox(height: AppSpacing.sm),
                          Text(
                            isMy
                                ? 'ဒက်ရှ်ဘုတ် အချက်အလက် မရှိသေးပါ'
                                : 'No dashboard data loaded yet',
                            style: AppTypography.bodyStrong(colors.textPrimary, myanmar: isMy),
                          ),
                          const SizedBox(height: AppSpacing.md),
                          FilledButton.icon(
                            onPressed: () => controller.load(),
                            style: FilledButton.styleFrom(
                              minimumSize: const Size(140, AppTouchTarget.minSize),
                              shape: AppRadius.pillShape,
                            ),
                            icon: const Icon(Icons.refresh_rounded, size: 18),
                            label: Text(isMy ? 'ပြန်လည်ဖတ်ရှုမည်' : 'Load Dashboard'),
                          ),
                        ],
                      ),
                    ),
                ],
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _OwnerFilterBar extends StatelessWidget {
  const _OwnerFilterBar({
    required this.businessDate,
    required this.todayStr,
    required this.yesterdayStr,
    required this.allBranches,
    required this.selectedBranchLabel,
    required this.isMy,
    required this.isLoading,
    required this.onSelectDate,
    required this.onOpenCalendar,
    required this.onToggleAllBranches,
  });

  final String businessDate;
  final String todayStr;
  final String yesterdayStr;
  final bool allBranches;
  final String selectedBranchLabel;
  final bool isMy;
  final bool isLoading;
  final Future<void> Function(String yyyyMmDd) onSelectDate;
  final VoidCallback onOpenCalendar;
  final Future<void> Function(bool allBranches) onToggleAllBranches;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final isCustomDate = businessDate != todayStr && businessDate != yesterdayStr;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        Wrap(
          spacing: AppSpacing.sm,
          runSpacing: AppSpacing.xs,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: <Widget>[
            ChoiceChip(
              key: const ValueKey<String>('owner-date-today'),
              label: Text(isMy ? 'ယနေ့' : 'Today'),
              selected: businessDate == todayStr,
              materialTapTargetSize: MaterialTapTargetSize.padded,
              onSelected: isLoading ? null : (_) => onSelectDate(todayStr),
            ),
            ChoiceChip(
              key: const ValueKey<String>('owner-date-yesterday'),
              label: Text(isMy ? 'မနေ့က' : 'Yesterday'),
              selected: businessDate == yesterdayStr,
              materialTapTargetSize: MaterialTapTargetSize.padded,
              onSelected: isLoading ? null : (_) => onSelectDate(yesterdayStr),
            ),
            ActionChip(
              key: const ValueKey<String>('owner-date-calendar'),
              avatar: Icon(
                Icons.calendar_today_rounded,
                size: 16,
                color: isCustomDate ? colors.accent : colors.textSecondary,
              ),
              label: Text(
                isCustomDate ? businessDate : (isMy ? 'ရက်စွဲရွေး' : 'Pick Date'),
                style: AppTypography.label(
                  isCustomDate ? colors.accent : colors.textPrimary,
                  myanmar: isMy,
                ).copyWith(fontFeatures: AppTypography.tabularFeatures),
              ),
              materialTapTargetSize: MaterialTapTargetSize.padded,
              onPressed: isLoading ? null : onOpenCalendar,
            ),
          ],
        ),
        const SizedBox(height: AppSpacing.sm),
        SegmentedButton<bool>(
          key: const ValueKey<String>('owner-branch-scope-toggle'),
          segments: <ButtonSegment<bool>>[
            ButtonSegment<bool>(
              value: false,
              icon: const Icon(Icons.storefront_outlined, size: 16),
              label: Text(selectedBranchLabel, maxLines: 1, overflow: TextOverflow.ellipsis),
            ),
            ButtonSegment<bool>(
              value: true,
              icon: const Icon(Icons.domain_rounded, size: 16),
              label: Text(isMy ? 'ဆိုင်ခွဲအားလုံး' : 'All Branches'),
            ),
          ],
          selected: <bool>{allBranches},
          onSelectionChanged: isLoading ? null : (set) => onToggleAllBranches(set.first),
        ),
      ],
    );
  }
}

class _OwnerReportBody extends StatelessWidget {
  const _OwnerReportBody({required this.report, required this.isMy, this.onAlertTap});

  final OwnerDashboardReport report;
  final bool isMy;
  final void Function(OwnerDashboardAlertItem alert)? onAlertTap;

  @override
  Widget build(BuildContext context) {
    final currency = report.currency;
    final scale = report.currencyScale;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        _OwnerHeroKpiCard(report: report, isMy: isMy),
        const SizedBox(height: AppSpacing.md),
        _PaymentMixCashFlowCard(sales: report.sales, currency: currency, scale: scale, isMy: isMy),
        const SizedBox(height: AppSpacing.md),
        _CashControlSessionsCard(
          cashControl: report.cashControl,
          sessions: report.sessions,
          currency: currency,
          scale: scale,
          isMy: isMy,
        ),
        const SizedBox(height: AppSpacing.md),
        _InventorySummaryCard(
          inventory: report.inventory,
          currency: currency,
          scale: scale,
          isMy: isMy,
        ),
        const SizedBox(height: AppSpacing.md),
        _CreditAndPayablesCard(credit: report.credit, currency: currency, scale: scale, isMy: isMy),
        const SizedBox(height: AppSpacing.md),
        _ActionableAlertsSection(alerts: report.alerts, isMy: isMy, onAlertTap: onAlertTap),
      ],
    );
  }
}

class _OwnerHeroKpiCard extends StatelessWidget {
  const _OwnerHeroKpiCard({required this.report, required this.isMy});

  final OwnerDashboardReport report;
  final bool isMy;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final highContrast = context.isHighContrast;
    final currency = report.currency;
    final scale = report.currencyScale;
    final sales = report.sales;

    return Container(
      key: const ValueKey<String>('owner-hero-kpi-card'),
      padding: const EdgeInsets.all(AppSpacing.xl),
      decoration: BoxDecoration(
        color: highContrast ? colors.primary : null,
        gradient: highContrast
            ? null
            : LinearGradient(
                begin: Alignment.topLeft,
                end: Alignment.bottomRight,
                colors: <Color>[colors.primary, colors.primaryDeep],
              ),
        borderRadius: BorderRadius.circular(AppRadius.dialog),
        border: highContrast ? Border.all(color: colors.controlBorder, width: 1.5) : null,
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Row(
            children: <Widget>[
              Expanded(
                child: Text(
                  isMy ? 'အသားတင် ရောင်းအား' : 'Net Sales',
                  style: AppTypography.label(colors.heroMuted, myanmar: isMy),
                ),
              ),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: AppSpacing.sm + 2, vertical: 4),
                decoration: BoxDecoration(
                  color: colors.heroBadgeBg,
                  borderRadius: BorderRadius.circular(AppRadius.pill),
                ),
                child: Text(
                  '${report.businessDate} · ${report.branchId == null ? (isMy ? 'ဆိုင်ခွဲအားလုံး' : 'All Branches') : (isMy ? 'ဆိုင်ခွဲ' : 'Branch')}',
                  style: AppTypography.caption(
                    colors.onPrimary,
                    myanmar: isMy,
                  ).copyWith(fontFeatures: AppTypography.tabularFeatures),
                ),
              ),
            ],
          ),
          const SizedBox(height: AppSpacing.xs),
          Text(
            MoneyFormatter.formatMoney(sales.netSales, scale: scale, currency: currency),
            style: AppTypography.displayHero(colors.onPrimary, myanmar: isMy),
          ),
          const SizedBox(height: AppSpacing.md),
          Wrap(
            spacing: AppSpacing.sm,
            runSpacing: AppSpacing.sm,
            children: <Widget>[
              _HeroBadgeMetric(
                label: isMy ? 'စုစုပေါင်းရောင်းအား' : 'Gross Sales',
                value: MoneyFormatter.formatMoney(
                  sales.grossSales,
                  scale: scale,
                  currency: currency,
                ),
              ),
              _HeroBadgeMetric(
                label: isMy ? 'ပြန်အမ်းငွေ' : 'Refunds',
                value: MoneyFormatter.formatMoney(
                  sales.refundsTotal,
                  scale: scale,
                  currency: currency,
                ),
              ),
              _HeroBadgeMetric(
                label: isMy ? 'ဘောက်ချာ' : 'Invoices',
                value: '${sales.invoiceCount}',
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class _HeroBadgeMetric extends StatelessWidget {
  const _HeroBadgeMetric({required this.label, required this.value});

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: AppSpacing.md, vertical: AppSpacing.xs + 2),
      decoration: BoxDecoration(
        color: colors.heroBadgeBg,
        borderRadius: BorderRadius.circular(AppRadius.sm),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          Text(label, style: AppTypography.helperText(colors.heroMuted)),
          Text(
            value,
            style: AppTypography.bodyStrong(colors.onPrimary)
                .copyWith(fontFeatures: AppTypography.tabularFeatures),
          ),
        ],
      ),
    );
  }
}

class _PaymentMixCashFlowCard extends StatelessWidget {
  const _PaymentMixCashFlowCard({
    required this.sales,
    required this.currency,
    required this.scale,
    required this.isMy,
  });

  final OwnerDashboardSales sales;
  final String currency;
  final int scale;
  final bool isMy;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    String fmt(String raw) => MoneyFormatter.formatMoney(raw, scale: scale, currency: currency);

    return _OwnerSurfaceCard(
      key: const ValueKey<String>('owner-payment-mix-card'),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Row(
            children: <Widget>[
              Icon(Icons.payments_outlined, size: 20, color: colors.accent),
              const SizedBox(width: AppSpacing.sm),
              Text(
                isMy ? 'ငွေပေးချေမှုနှင့် ငွေစီးဆင်းမှု' : 'Payment Mix & Cash Flow',
                style: AppTypography.sectionTitle(colors.textPrimary, myanmar: isMy),
              ),
            ],
          ),
          const SizedBox(height: AppSpacing.md),
          _MoneyLedgerRow(
            label: isMy ? 'ငွေသား (Cash)' : 'Cash Sales',
            value: fmt(sales.cashSales),
            isMy: isMy,
          ),
          _MoneyLedgerRow(label: 'KBZPay', value: fmt(sales.kpaySales), isMy: isMy),
          _MoneyLedgerRow(label: 'MMQR / WavePay', value: fmt(sales.mmqrSales), isMy: isMy),
          if (MoneyFormatter.isGreaterThanZero(sales.digitalSales) ||
              MoneyFormatter.isGreaterThanZero(sales.otherSales)) ...<Widget>[
            _MoneyLedgerRow(
              label: isMy ? 'ဒစ်ဂျစ်တယ် (စုစုပေါင်း)' : 'Digital Sales Total',
              value: fmt(sales.digitalSales),
              isMy: isMy,
            ),
            if (MoneyFormatter.isGreaterThanZero(sales.otherSales))
              _MoneyLedgerRow(
                label: isMy ? 'အခြား ငွေပေးချေမှု' : 'Other Tenders',
                value: fmt(sales.otherSales),
                isMy: isMy,
              ),
          ],
          _MoneyLedgerRow(
            label: isMy ? 'အကြွေးရောင်းအား' : 'Credit Sales',
            value: fmt(sales.creditSales),
            valueColor: MoneyFormatter.isGreaterThanZero(sales.creditSales) ? colors.warning : null,
            isMy: isMy,
          ),
          const Divider(height: AppSpacing.lg),
          _MoneyLedgerRow(
            label: isMy ? 'အကြွေးပြန်ကောက်ငွေ' : 'Customer Collections',
            value: fmt(sales.customerCollections),
            valueColor: colors.success,
            isMy: isMy,
          ),
          _MoneyLedgerRow(
            label: isMy ? 'စရိတ်စက စုစုပေါင်း' : 'Operating Expenses',
            value: fmt(sales.expensesTotal),
            valueColor: MoneyFormatter.isGreaterThanZero(sales.expensesTotal)
                ? colors.danger
                : null,
            isMy: isMy,
          ),
          _MoneyLedgerRow(
            label: isMy ? 'ငွေသားစရိတ်' : 'Cash Expenses',
            value: fmt(sales.cashExpensesTotal),
            isMutedLabel: true,
            isMy: isMy,
          ),
        ],
      ),
    );
  }
}

class _CashControlSessionsCard extends StatelessWidget {
  const _CashControlSessionsCard({
    required this.cashControl,
    required this.sessions,
    required this.currency,
    required this.scale,
    required this.isMy,
  });

  final OwnerDashboardCashControl cashControl;
  final List<OwnerDashboardSessionItem> sessions;
  final String currency;
  final int scale;
  final bool isMy;

  (Color fg, Color bg, IconData icon) _closingColors(AppSemanticColors colors) {
    return switch (cashControl.closingStatus) {
      OwnerClosingStatus.confirmed => (colors.success, colors.successSoft, Icons.verified_rounded),
      OwnerClosingStatus.reopened => (colors.warning, colors.warningSoft, Icons.lock_open_rounded),
      OwnerClosingStatus.partial => (colors.warning, colors.warningSoft, Icons.timelapse_rounded),
      OwnerClosingStatus.notClosed => (
        colors.textSecondary,
        colors.surfaceSubtle,
        Icons.schedule_rounded,
      ),
    };
  }

  (Color fg, Color bg) _varianceTone(AppSemanticColors colors, String rawVariance) {
    final dec = MoneyFormatter.parseOrZero(rawVariance);
    if (dec == Decimal.zero) {
      return (colors.success, colors.successSoft);
    }
    if (dec < Decimal.zero) {
      return (colors.danger, colors.dangerSoft);
    }
    return (colors.warning, colors.warningSoft);
  }

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final (statusFg, statusBg, statusIcon) = _closingColors(colors);
    final (varFg, varBg) = _varianceTone(colors, cashControl.totalCashVariance);
    String fmt(String raw) => MoneyFormatter.formatMoney(raw, scale: scale, currency: currency);

    return _OwnerSurfaceCard(
      key: const ValueKey<String>('owner-cash-control-card'),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Row(
            children: <Widget>[
              Icon(Icons.point_of_sale_rounded, size: 20, color: colors.accent),
              const SizedBox(width: AppSpacing.sm),
              Expanded(
                child: Text(
                  isMy ? 'ငွေသေတ္တာနှင့် အဆိုင်းထိန်းချုပ်မှု' : 'Cash Control & Live Drawers',
                  style: AppTypography.sectionTitle(colors.textPrimary, myanmar: isMy),
                ),
              ),
              _StatusPill(
                label: cashControl.closingStatus.label,
                icon: statusIcon,
                fg: statusFg,
                bg: statusBg,
              ),
            ],
          ),
          const SizedBox(height: AppSpacing.md),
          Container(
            padding: const EdgeInsets.all(AppSpacing.md),
            decoration: BoxDecoration(
              color: varBg,
              borderRadius: BorderRadius.circular(AppRadius.control),
            ),
            child: Row(
              children: <Widget>[
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: <Widget>[
                      Text(
                        isMy ? 'စုစုပေါင်း ငွေသားကွာခြားချက်' : 'Total Cash Variance',
                        style: AppTypography.label(varFg, myanmar: isMy),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        fmt(cashControl.totalCashVariance),
                        style: AppTypography.financialAmount(varFg, myanmar: isMy),
                      ),
                    ],
                  ),
                ),
                Column(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: <Widget>[
                    Text(
                      '${cashControl.openSessionsCount} ${isMy ? 'ဖွင့်ထား' : 'Open'} · ${cashControl.closedSessionsCount} ${isMy ? 'ပိတ်ပြီး' : 'Closed'}',
                      style: AppTypography.caption(
                        varFg,
                        myanmar: isMy,
                      ).copyWith(fontFeatures: AppTypography.tabularFeatures),
                    ),
                    if (cashControl.unreviewedSessionCount > 0)
                      Text(
                        '${cashControl.unreviewedSessionCount} ${isMy ? 'စစ်ဆေးရန်ကျန်' : 'unreviewed'}',
                        style: AppTypography.label(colors.warning, myanmar: isMy),
                      ),
                  ],
                ),
              ],
            ),
          ),
          if (cashControl.closings.isNotEmpty) ...<Widget>[
            const SizedBox(height: AppSpacing.md),
            Text(
              isMy ? 'နေ့စဉ်စာရင်းပိတ်များ' : 'Daily Closings',
              style: AppTypography.label(colors.textSecondary, myanmar: isMy),
            ),
            const SizedBox(height: AppSpacing.xs),
            for (final closing in cashControl.closings)
              Padding(
                padding: const EdgeInsets.only(bottom: AppSpacing.xs),
                child: Row(
                  children: <Widget>[
                    Expanded(
                      child: Text(
                        '${closing.closingNumber} · ${closing.branchName}',
                        style: AppTypography.caption(colors.textPrimary, myanmar: isMy),
                      ),
                    ),
                    Text(
                      '${closing.status} (${fmt(closing.cashVariance)})',
                      style: AppTypography.caption(colors.textSecondary)
                          .copyWith(fontFeatures: AppTypography.tabularFeatures),
                    ),
                  ],
                ),
              ),
          ],
          const SizedBox(height: AppSpacing.md),
          Text(
            isMy ? 'ငွေကိုင် အဆိုင်းများ' : 'Drawer Sessions (${sessions.length})',
            style: AppTypography.subsectionTitle(colors.textPrimary, myanmar: isMy),
          ),
          const SizedBox(height: AppSpacing.sm),
          if (sessions.isEmpty)
            Text(
              isMy
                  ? 'ယနေ့ ငွေကိုင်အဆိုင်း မရှိသေးပါ'
                  : 'No drawer sessions recorded for this date.',
              style: AppTypography.caption(colors.textMuted, myanmar: isMy),
            )
          else
            for (final session in sessions) ...<Widget>[
              _DrawerSessionTile(session: session, currency: currency, scale: scale, isMy: isMy),
              const SizedBox(height: AppSpacing.sm),
            ],
        ],
      ),
    );
  }
}

class _DrawerSessionTile extends StatelessWidget {
  const _DrawerSessionTile({
    required this.session,
    required this.currency,
    required this.scale,
    required this.isMy,
  });

  final OwnerDashboardSessionItem session;
  final String currency;
  final int scale;
  final bool isMy;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    String fmt(String raw) => MoneyFormatter.formatMoney(raw, scale: scale, currency: currency);
    final isOpen = session.status == 'OPEN';
    final varianceDec = MoneyFormatter.tryParse(session.cashVariance);
    final varianceColor = varianceDec == null || varianceDec == Decimal.zero
        ? colors.success
        : (varianceDec < Decimal.zero ? colors.danger : colors.warning);

    return Container(
      padding: const EdgeInsets.all(AppSpacing.md),
      decoration: BoxDecoration(
        color: colors.surfaceSubtle,
        borderRadius: BorderRadius.circular(AppRadius.control),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Row(
            children: <Widget>[
              Expanded(
                child: Text(
                  '${session.drawerName} (${session.drawerCode})',
                  style: AppTypography.bodyStrong(colors.textPrimary, myanmar: isMy),
                ),
              ),
              _StatusPill(
                label: session.status,
                icon: isOpen
                    ? Icons.play_circle_outline_rounded
                    : Icons.check_circle_outline_rounded,
                fg: isOpen ? colors.accent : colors.success,
                bg: isOpen ? colors.accentSoft : colors.successSoft,
              ),
            ],
          ),
          const SizedBox(height: 2),
          Text(
            '${session.cashierName} · ${session.branchName} · ${session.sessionNumber}',
            style: AppTypography.caption(colors.textSecondary, myanmar: isMy),
          ),
          const SizedBox(height: AppSpacing.sm),
          Wrap(
            spacing: AppSpacing.md,
            runSpacing: AppSpacing.xs,
            children: <Widget>[
              _MiniMetric(label: isMy ? 'အဖွင့်ငွေ' : 'Opening', value: fmt(session.openingFloat)),
              if (session.expectedClosingCash != null)
                _MiniMetric(
                  label: isMy ? 'မျှော်မှန်းငွေ' : 'Expected',
                  value: fmt(session.expectedClosingCash!),
                ),
              if (session.actualClosingCash != null)
                _MiniMetric(
                  label: isMy ? 'လက်တွေ့ငွေ' : 'Actual',
                  value: fmt(session.actualClosingCash!),
                ),
              if (session.cashVariance != null)
                _MiniMetric(
                  label: isMy ? 'ကွာခြားချက်' : 'Variance',
                  value: fmt(session.cashVariance!),
                  valueColor: varianceColor,
                ),
            ],
          ),
          if (session.varianceReason != null && session.varianceReason!.isNotEmpty) ...<Widget>[
            const SizedBox(height: AppSpacing.xs),
            Text(
              '${isMy ? 'အကြောင်းရင်း' : 'Reason'}: ${session.varianceReason}',
              style: AppTypography.helperText(colors.warning, myanmar: isMy),
            ),
          ],
          const SizedBox(height: AppSpacing.xs),
          Text(
            '${isMy ? 'ဖွင့်ချိန်' : 'Opened'}: ${DateFormatter.formatDateTime(session.openedAt)}'
            '${session.closedAt != null ? ' · ${isMy ? 'ပိတ်ချိန်' : 'Closed'}: ${DateFormatter.formatDateTime(session.closedAt)}' : ''}',
            style: AppTypography.helperText(colors.textMuted),
          ),
        ],
      ),
    );
  }
}

class _InventorySummaryCard extends StatelessWidget {
  const _InventorySummaryCard({
    required this.inventory,
    required this.currency,
    required this.scale,
    required this.isMy,
  });

  final OwnerDashboardInventory inventory;
  final String currency;
  final int scale;
  final bool isMy;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    return _OwnerSurfaceCard(
      key: const ValueKey<String>('owner-inventory-card'),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Row(
            children: <Widget>[
              Icon(Icons.inventory_2_outlined, size: 20, color: colors.accent),
              const SizedBox(width: AppSpacing.sm),
              Text(
                isMy ? 'ကုန်ပစ္စည်း လက်ကျန်အနှစ်ချုပ်' : 'Inventory & Stock Counts',
                style: AppTypography.sectionTitle(colors.textPrimary, myanmar: isMy),
              ),
            ],
          ),
          const SizedBox(height: AppSpacing.md),
          _MoneyLedgerRow(
            label: isMy ? 'WAC လက်ကျန်တန်ဖိုး' : 'Total WAC Value',
            value: MoneyFormatter.formatMoney(
              inventory.totalWacValue,
              scale: scale,
              currency: currency,
            ),
            isMy: isMy,
          ),
          const SizedBox(height: AppSpacing.sm),
          Wrap(
            spacing: AppSpacing.sm,
            runSpacing: AppSpacing.sm,
            children: <Widget>[
              _CountKpiTile(
                label: isMy ? 'SKU စုစုပေါင်း' : 'Total SKUs',
                value: '${inventory.totalSkus}',
                fg: colors.textPrimary,
                bg: colors.surfaceSubtle,
              ),
              _CountKpiTile(
                label: isMy ? 'လက်ကျန်နည်း' : 'Low Stock',
                value: '${inventory.lowStockCount}',
                fg: inventory.lowStockCount > 0 ? colors.warning : colors.success,
                bg: inventory.lowStockCount > 0 ? colors.warningSoft : colors.successSoft,
              ),
              _CountKpiTile(
                label: isMy ? 'လက်ကျန်ပြတ်' : 'Out of Stock',
                value: '${inventory.outOfStockCount}',
                fg: inventory.outOfStockCount > 0 ? colors.danger : colors.success,
                bg: inventory.outOfStockCount > 0 ? colors.dangerSoft : colors.successSoft,
              ),
              _CountKpiTile(
                label: isMy ? 'ဖွင့်ထားသော စာရင်းစစ်' : 'Open Counts',
                value: '${inventory.openStockCountCount}',
                fg: colors.accent,
                bg: colors.accentSoft,
              ),
              if (inventory.pendingAdjustmentCount > 0)
                _CountKpiTile(
                  label: isMy ? 'အတည်ပြုရန် ချိန်ညှိချက်' : 'Pending Adjustments',
                  value: '${inventory.pendingAdjustmentCount}',
                  fg: colors.warning,
                  bg: colors.warningSoft,
                ),
            ],
          ),
        ],
      ),
    );
  }
}

class _CreditAndPayablesCard extends StatelessWidget {
  const _CreditAndPayablesCard({
    required this.credit,
    required this.currency,
    required this.scale,
    required this.isMy,
  });

  final OwnerDashboardCredit credit;
  final String currency;
  final int scale;
  final bool isMy;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    String fmt(String raw) => MoneyFormatter.formatMoney(raw, scale: scale, currency: currency);

    return _OwnerSurfaceCard(
      key: const ValueKey<String>('owner-credit-payables-card'),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Row(
            children: <Widget>[
              Icon(Icons.account_balance_wallet_outlined, size: 20, color: colors.accent),
              const SizedBox(width: AppSpacing.sm),
              Text(
                isMy
                    ? 'ရရန်အကြွေး (AR) နှင့် ပေးရန်အကြွေး (AP)'
                    : 'Receivables (AR) & Payables (AP)',
                style: AppTypography.sectionTitle(colors.textPrimary, myanmar: isMy),
              ),
            ],
          ),
          const SizedBox(height: AppSpacing.md),
          Text(
            isMy ? 'ဝယ်သူအကြွေး (Customer AR)' : 'Accounts Receivable (Customers)',
            style: AppTypography.label(colors.textSecondary, myanmar: isMy),
          ),
          const SizedBox(height: AppSpacing.xs),
          _MoneyLedgerRow(
            label: isMy ? 'ရရန်ကျန် စုစုပေါင်း' : 'Total Open AR',
            value: fmt(credit.totalOpenAr),
            isMy: isMy,
          ),
          _MoneyLedgerRow(
            label: isMy
                ? 'ရက်လွန် AR (${credit.overdueInvoiceCount} ဘောက်ချာ)'
                : 'Overdue AR (${credit.overdueInvoiceCount} invoices)',
            value: fmt(credit.overdueArTotal),
            valueColor: MoneyFormatter.isGreaterThanZero(credit.overdueArTotal)
                ? colors.danger
                : colors.success,
            isMy: isMy,
          ),
          const Divider(height: AppSpacing.lg),
          Text(
            isMy ? 'ပေးသွင်းသူအကြွေး (Supplier AP)' : 'Accounts Payable (Suppliers)',
            style: AppTypography.label(colors.textSecondary, myanmar: isMy),
          ),
          const SizedBox(height: AppSpacing.xs),
          _MoneyLedgerRow(
            label: isMy ? 'ပေးရန်ကျန် စုစုပေါင်း' : 'Total Open AP',
            value: fmt(credit.totalOpenAp),
            isMy: isMy,
          ),
          _MoneyLedgerRow(
            label: isMy
                ? 'ရက်လွန် AP (${credit.overdueSupplierCount} ပေးသွင်းသူ)'
                : 'Overdue AP (${credit.overdueSupplierCount} suppliers)',
            value: fmt(credit.overdueApTotal),
            valueColor: MoneyFormatter.isGreaterThanZero(credit.overdueApTotal)
                ? colors.danger
                : colors.success,
            isMy: isMy,
          ),
          _MoneyLedgerRow(
            label: isMy ? '၇ ရက်အတွင်း ပေးရန် AP' : 'Due in 7 Days (AP)',
            value: fmt(credit.dueIn7DaysApTotal),
            valueColor: MoneyFormatter.isGreaterThanZero(credit.dueIn7DaysApTotal)
                ? colors.warning
                : null,
            isMy: isMy,
          ),
          if (credit.pendingPurchaseApprovalsCount > 0)
            _MoneyLedgerRow(
              label: isMy ? 'အတည်ပြုရန် အဝယ်အမှာစာ' : 'Pending Purchase Approvals',
              value: '${credit.pendingPurchaseApprovalsCount}',
              valueColor: colors.warning,
              isMy: isMy,
            ),
        ],
      ),
    );
  }
}

class _ActionableAlertsSection extends StatelessWidget {
  const _ActionableAlertsSection({required this.alerts, required this.isMy, this.onAlertTap});

  final List<OwnerDashboardAlertItem> alerts;
  final bool isMy;
  final void Function(OwnerDashboardAlertItem alert)? onAlertTap;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    return _OwnerSurfaceCard(
      key: const ValueKey<String>('owner-alerts-section'),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Row(
            children: <Widget>[
              Icon(Icons.notifications_active_outlined, size: 20, color: colors.accent),
              const SizedBox(width: AppSpacing.sm),
              Expanded(
                child: Text(
                  isMy ? 'အရေးကြီး သတိပေးချက်များ' : 'Actionable Alerts (${alerts.length})',
                  style: AppTypography.sectionTitle(colors.textPrimary, myanmar: isMy),
                ),
              ),
            ],
          ),
          const SizedBox(height: AppSpacing.md),
          if (alerts.isEmpty)
            Container(
              padding: const EdgeInsets.all(AppSpacing.md),
              decoration: BoxDecoration(
                color: colors.successSoft,
                borderRadius: BorderRadius.circular(AppRadius.control),
              ),
              child: Row(
                children: <Widget>[
                  Icon(Icons.check_circle_rounded, size: 18, color: colors.success),
                  const SizedBox(width: AppSpacing.sm),
                  Expanded(
                    child: Text(
                      isMy ? 'လက်ရှိ အရေးကြီး သတိပေးချက် မရှိပါ' : 'All clear — no open alerts.',
                      style: AppTypography.body(colors.success, myanmar: isMy),
                    ),
                  ),
                ],
              ),
            )
          else
            for (final alert in alerts) ...<Widget>[
              _OwnerAlertCard(alert: alert, isMy: isMy, onTap: onAlertTap),
              const SizedBox(height: AppSpacing.sm),
            ],
        ],
      ),
    );
  }
}

class _OwnerAlertCard extends StatelessWidget {
  const _OwnerAlertCard({required this.alert, required this.isMy, this.onTap});

  final OwnerDashboardAlertItem alert;
  final bool isMy;
  final void Function(OwnerDashboardAlertItem alert)? onTap;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final (fg, bg, border, icon) = switch (alert.severity) {
      OwnerAlertSeverity.critical => (
        colors.danger,
        colors.dangerSoft,
        colors.dangerBorder,
        Icons.error_rounded,
      ),
      OwnerAlertSeverity.warning => (
        colors.warning,
        colors.warningSoft,
        colors.warningBorder,
        Icons.warning_amber_rounded,
      ),
      OwnerAlertSeverity.info => (
        colors.accent,
        colors.accentSoft,
        colors.accentSoftBorder,
        Icons.info_rounded,
      ),
    };

    return Material(
      color: bg,
      borderRadius: BorderRadius.circular(AppRadius.control),
      child: InkWell(
        key: ValueKey<String>('owner-alert-${alert.id}'),
        borderRadius: BorderRadius.circular(AppRadius.control),
        onTap: onTap == null ? null : () => onTap!(alert),
        child: Container(
          constraints: const BoxConstraints(minHeight: AppTouchTarget.minSize),
          padding: const EdgeInsets.all(AppSpacing.md),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(AppRadius.control),
            border: Border.all(color: border),
          ),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              Icon(icon, size: 20, color: fg),
              const SizedBox(width: AppSpacing.sm + 2),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: <Widget>[
                    Row(
                      children: <Widget>[
                        Expanded(
                          child: Text(
                            alert.title,
                            style: AppTypography.bodyStrong(fg, myanmar: isMy),
                          ),
                        ),
                        Text(alert.severity.apiValue, style: AppTypography.helperText(fg)),
                      ],
                    ),
                    const SizedBox(height: 2),
                    Text(
                      alert.detail,
                      style: AppTypography.caption(colors.textPrimary, myanmar: isMy),
                    ),
                  ],
                ),
              ),
              if (onTap != null) ...<Widget>[
                const SizedBox(width: AppSpacing.xs),
                Icon(Icons.chevron_right_rounded, color: fg, size: 20),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

class _OwnerForbiddenEmptyState extends StatelessWidget {
  const _OwnerForbiddenEmptyState({required this.isMy, this.detail});

  final bool isMy;
  final String? detail;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    return _OwnerSurfaceCard(
      key: const ValueKey<String>('owner-forbidden-empty-state'),
      padding: const EdgeInsets.all(AppSpacing.xl),
      child: Column(
        children: <Widget>[
          Container(
            width: 56,
            height: 56,
            decoration: BoxDecoration(color: colors.warningSoft, shape: BoxShape.circle),
            alignment: Alignment.center,
            child: Icon(Icons.lock_person_outlined, size: 28, color: colors.warning),
          ),
          const SizedBox(height: AppSpacing.md),
          Text(
            isMy ? 'ပိုင်ရှင် ဒက်ရှ်ဘုတ် ခွင့်ပြုချက် မရှိပါ' : 'Owner Console Restricted',
            textAlign: TextAlign.center,
            style: AppTypography.sectionTitle(colors.textPrimary, myanmar: isMy),
          ),
          const SizedBox(height: AppSpacing.xs),
          Text(
            detail != null && detail!.trim().isNotEmpty
                ? detail!
                : (isMy
                      ? 'ဤအကောင့်တွင် reports.read ခွင့်ပြုချက် မရှိပါ။ ဆိုင်ပိုင်ရှင် သို့မဟုတ် မန်နေဂျာအကောင့်ဖြင့် ဝင်ရောက်ပါ။'
                      : 'Your staff role does not include reports.read permission. Sign in with an Owner or Manager account to view branch KPIs.'),
            textAlign: TextAlign.center,
            style: AppTypography.body(colors.textSecondary, myanmar: isMy),
          ),
        ],
      ),
    );
  }
}

class _OwnerErrorBanner extends StatelessWidget {
  const _OwnerErrorBanner({required this.message, required this.isMy, required this.onRetry});

  final String message;
  final bool isMy;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    return Container(
      padding: const EdgeInsets.all(AppSpacing.md),
      decoration: BoxDecoration(
        color: colors.dangerSoft,
        borderRadius: BorderRadius.circular(AppRadius.control),
        border: Border.all(color: colors.dangerBorder),
      ),
      child: Row(
        children: <Widget>[
          Icon(Icons.error_outline_rounded, color: colors.danger, size: 20),
          const SizedBox(width: AppSpacing.sm),
          Expanded(
            child: Text(message, style: AppTypography.caption(colors.danger, myanmar: isMy)),
          ),
          TextButton(
            onPressed: onRetry,
            style: TextButton.styleFrom(
              minimumSize: const Size(AppTouchTarget.minSize, AppTouchTarget.minSize),
            ),
            child: Text(isMy ? 'ပြန်စမ်းမည်' : 'Retry'),
          ),
        ],
      ),
    );
  }
}

class _OwnerSurfaceCard extends StatelessWidget {
  const _OwnerSurfaceCard({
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

class _MoneyLedgerRow extends StatelessWidget {
  const _MoneyLedgerRow({
    required this.label,
    required this.value,
    this.valueColor,
    this.isMutedLabel = false,
    required this.isMy,
  });

  final String label;
  final String value;
  final Color? valueColor;
  final bool isMutedLabel;
  final bool isMy;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Row(
        children: <Widget>[
          Expanded(
            child: Text(
              label,
              style: AppTypography.body(
                isMutedLabel ? colors.textMuted : colors.textSecondary,
                myanmar: isMy,
              ),
            ),
          ),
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

class _CountKpiTile extends StatelessWidget {
  const _CountKpiTile({
    required this.label,
    required this.value,
    required this.fg,
    required this.bg,
  });

  final String label;
  final String value;
  final Color fg;
  final Color bg;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: AppSpacing.md, vertical: AppSpacing.sm),
      decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(AppRadius.sm)),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          Text(label, style: AppTypography.helperText(fg)),
          Text(
            value,
            style: AppTypography.financialAmount(fg)
                .copyWith(fontFeatures: AppTypography.tabularFeatures),
          ),
        ],
      ),
    );
  }
}

class _MiniMetric extends StatelessWidget {
  const _MiniMetric({required this.label, required this.value, this.valueColor});

  final String label;
  final String value;
  final Color? valueColor;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: <Widget>[
        Text(label, style: AppTypography.helperText(colors.textMuted)),
        Text(
          value,
          style: AppTypography.caption(valueColor ?? colors.textPrimary)
              .copyWith(fontWeight: FontWeight.w600, fontFeatures: AppTypography.tabularFeatures),
        ),
      ],
    );
  }
}

class _StatusPill extends StatelessWidget {
  const _StatusPill({required this.label, required this.icon, required this.fg, required this.bg});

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
          Icon(icon, size: 14, color: fg),
          const SizedBox(width: 4),
          Text(label, style: AppTypography.label(fg)),
        ],
      ),
    );
  }
}
