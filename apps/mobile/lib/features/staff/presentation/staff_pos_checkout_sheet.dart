import 'package:decimal/decimal.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/l10n/app_l10n.dart';
import '../../../core/money/money_formatter.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../core/widgets/app_widgets.dart';
import '../../auth/presentation/auth_controller.dart';
import '../domain/staff_models.dart';
import 'staff_providers.dart';

/// Shared dialog allowing exact numeric entry for a POS cart line quantity.
Future<void> showQuantityEditDialog(BuildContext context, WidgetRef ref, PosCartLine line) async {
  final updated = await showDialog<String>(
    context: context,
    builder: (_) => _QuantityEditDialog(line: line),
  );
  if (updated != null && updated.isNotEmpty && context.mounted) {
    ref.read(posCartControllerProvider.notifier).setLineQuantity(line.product.id, updated);
  }
}

/// Compact modal sheet for selecting the active POS branch & customer without
/// pushing product catalog items below the fold.
Future<void> showPosContextPickerSheet(
  BuildContext context, {
  required List<StaffBranch> branches,
  required List<StaffCustomer> customers,
  required StaffBranch? activeBranch,
  required StaffCustomer? activeCustomer,
}) {
  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    builder: (_) => _PosContextPickerSheet(
      branches: branches,
      customers: customers,
      initialBranchId: activeBranch?.id,
      initialCustomerId: activeCustomer?.id,
    ),
  );
}

/// Step 2 POS Checkout Sheet showing editable lines, authoritative server totals,
/// Myanmar tender chips, shop digital wallet receiver details, and exact Decimal change due.
Future<void> showPosCheckoutSheet(
  BuildContext context, {
  required bool canCreateSales,
  required StaffBranch? activeBranch,
  required StaffCustomer? activeCustomer,
}) {
  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    builder: (_) => PosCheckoutSheet(
      canCreateSales: canCreateSales,
      activeBranch: activeBranch,
      activeCustomer: activeCustomer,
    ),
  );
}

class _PosContextPickerSheet extends ConsumerWidget {
  const _PosContextPickerSheet({
    required this.branches,
    required this.customers,
    required this.initialBranchId,
    required this.initialCustomerId,
  });

  final List<StaffBranch> branches;
  final List<StaffCustomer> customers;
  final String? initialBranchId;
  final String? initialCustomerId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final colors = context.appColors;
    final theme = Theme.of(context);
    final isMyanmar = context.isMyanmarLocale;
    final cart = ref.watch(posCartControllerProvider);
    final bottomPadding = MediaQuery.viewInsetsOf(context).bottom + AppSpacing.xl;

    final selectedBranchId = cart.branchId ?? initialBranchId;
    final selectedCustomerId = cart.customerId ?? initialCustomerId;

    return SingleChildScrollView(
      padding: EdgeInsets.fromLTRB(AppSpacing.lg, 10, AppSpacing.lg, bottomPadding),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          const AppSheetDragHandle(),
          Row(
            children: [
              Expanded(
                child: Semantics(
                  header: true,
                  child: Text(
                    l10n.posContextTitle,
                    style: AppTypography.pageTitle(colors.textPrimary, myanmar: isMyanmar),
                  ),
                ),
              ),
              IconButton(
                tooltip: l10n.closeTooltip,
                constraints: const BoxConstraints(
                  minWidth: AppTouchTarget.minSize,
                  minHeight: AppTouchTarget.minSize,
                ),
                onPressed: () => Navigator.of(context).pop(),
                icon: const Icon(Icons.close),
              ),
            ],
          ),
          const SizedBox(height: AppSpacing.md),
          DropdownButtonFormField<String>(
            key: ValueKey<String?>('sheet-branch-$selectedBranchId'),
            initialValue: selectedBranchId,
            isDense: false,
            isExpanded: true,
            decoration: InputDecoration(labelText: l10n.branchLabel),
            items: [
              for (final branch in branches)
                DropdownMenuItem<String>(
                  value: branch.id,
                  child: Text(
                    '${formatInlineBilingual(branch.name, branch.nameSecondary)} (${branch.code})',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: AppTypography.withMyanmarSafety(
                      theme.textTheme.bodyLarge ??
                          AppTypography.bodyStrong(colors.textPrimary, myanmar: true),
                    ),
                  ),
                ),
            ],
            onChanged: branches.isEmpty
                ? null
                : (value) {
                    if (value != null) {
                      ref.read(posCartControllerProvider.notifier).setBranchId(value);
                    }
                  },
          ),
          const SizedBox(height: AppSpacing.md),
          DropdownButtonFormField<String>(
            key: ValueKey<String?>('sheet-customer-$selectedCustomerId'),
            initialValue: selectedCustomerId,
            isDense: false,
            isExpanded: true,
            decoration: InputDecoration(labelText: l10n.customerLabel),
            items: [
              for (final customer in customers)
                DropdownMenuItem<String>(
                  value: customer.id,
                  child: Text(
                    customer.isWalkIn
                        ? '${formatInlineBilingual(customer.name, customer.nameSecondary)} (${l10n.walkInTag})'
                        : '${formatInlineBilingual(customer.name, customer.nameSecondary)} (${customer.code})',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: AppTypography.withMyanmarSafety(
                      theme.textTheme.bodyLarge ??
                          AppTypography.bodyStrong(colors.textPrimary, myanmar: true),
                    ),
                  ),
                ),
            ],
            onChanged: customers.isEmpty
                ? null
                : (value) {
                    if (value != null) {
                      ref.read(posCartControllerProvider.notifier).setCustomerId(value);
                    }
                  },
          ),
          const SizedBox(height: AppSpacing.lg),
          AppButton(
            label: l10n.closeTooltip,
            variant: AppButtonVariant.primary,
            fullWidth: true,
            onPressed: () => Navigator.of(context).pop(),
          ),
        ],
      ),
    );
  }
}

class PosCheckoutSheet extends ConsumerStatefulWidget {
  const PosCheckoutSheet({
    super.key,
    required this.canCreateSales,
    required this.activeBranch,
    required this.activeCustomer,
  });

  final bool canCreateSales;
  final StaffBranch? activeBranch;
  final StaffCustomer? activeCustomer;

  @override
  ConsumerState<PosCheckoutSheet> createState() => _PosCheckoutSheetState();
}

class _PosCheckoutSheetState extends ConsumerState<PosCheckoutSheet> {
  late final TextEditingController _notesController;
  final TextEditingController _cashTenderedController = TextEditingController();

  @override
  void initState() {
    super.initState();
    _notesController = TextEditingController(text: ref.read(posCartControllerProvider).notes);
  }

  @override
  void dispose() {
    _notesController.dispose();
    _cashTenderedController.dispose();
    super.dispose();
  }

  Future<void> _confirmClearCart() async {
    final l10n = context.l10n;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: Text(l10n.clearCartConfirmTitle),
        content: Text(l10n.clearCartConfirmMessage),
        actions: [
          AppButton(
            label: l10n.cancelLabel,
            variant: AppButtonVariant.ghost,
            onPressed: () => Navigator.of(dialogContext).pop(false),
          ),
          AppButton(
            label: l10n.clearLabel,
            variant: AppButtonVariant.destructive,
            onPressed: () => Navigator.of(dialogContext).pop(true),
          ),
        ],
      ),
    );
    if (confirmed == true && mounted) {
      _notesController.clear();
      _cashTenderedController.clear();
      ref.read(posCartControllerProvider.notifier).clearCart();
      Navigator.of(context).pop();
    }
  }

  String _lineTotalFor(CalculatedCartPreview? preview, PosCartLine line) {
    if (preview != null) {
      for (final item in preview.lines) {
        if (item.productId == line.product.id) {
          return item.lineTotal;
        }
      }
    }
    return MoneyFormatter.multiply(line.product.defaultSellingPrice, line.quantity).toString();
  }

  bool _hasInsufficientStock(CalculatedCartPreview? preview, String productId) {
    if (preview == null) {
      return false;
    }
    for (final item in preview.lines) {
      if (item.productId == productId) {
        return !item.hasSufficientStock;
      }
    }
    return false;
  }

  String _estimateCartSubtotal(List<PosCartLine> lines) {
    var running = '0';
    for (final line in lines) {
      final lineTotal = MoneyFormatter.multiply(
        line.product.defaultSellingPrice,
        line.quantity,
      ).toString();
      running = MoneyFormatter.add(running, lineTotal).toString();
    }
    return running;
  }

  @override
  Widget build(BuildContext context) {
    final session = ref.watch(authControllerProvider).asData?.value;
    final currency = session?.tenant?.defaultCurrency ?? 'MMK';
    final scale = session?.tenant?.currencyScale ?? 0;

    final cart = ref.watch(posCartControllerProvider);
    final shopProfile = ref.watch(staffShopProfileProvider).asData?.value;
    final colors = context.appColors;
    final theme = Theme.of(context);
    final l10n = context.l10n;
    final isMyanmar = context.isMyanmarLocale;
    final bottomPadding = MediaQuery.viewInsetsOf(context).bottom + AppSpacing.xl;

    final branches = ref.watch(staffBranchesProvider).asData?.value ?? const <StaffBranch>[];
    final customers = ref.watch(staffCustomersProvider).asData?.value ?? const <StaffCustomer>[];

    StaffBranch? branch = widget.activeBranch;
    for (final b in branches) {
      if (b.id == cart.branchId) {
        branch = b;
        break;
      }
    }
    StaffCustomer? customer = widget.activeCustomer;
    for (final c in customers) {
      if (c.id == cart.customerId) {
        customer = c;
        break;
      }
    }

    final activeGrandTotal = cart.preview?.grandTotal ?? _estimateCartSubtotal(cart.lines);
    final cashSummary = calculatePosCashTender(
      grandTotal: activeGrandTotal,
      tenderedInput: _cashTenderedController.text,
    );

    const paymentOrder = <PosPaymentOption>[
      PosPaymentOption.cash,
      PosPaymentOption.bankTransfer,
      PosPaymentOption.card,
      PosPaymentOption.creditAccount,
      PosPaymentOption.other,
    ];

    return SelectionArea(
      child: SingleChildScrollView(
        padding: EdgeInsets.fromLTRB(AppSpacing.lg, 10, AppSpacing.lg, bottomPadding),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const AppSheetDragHandle(),
            Row(
              children: [
                Expanded(
                  child: Semantics(
                    header: true,
                    child: Text(
                      l10n.posCheckoutSheetTitle,
                      style: AppTypography.pageTitle(colors.textPrimary, myanmar: isMyanmar),
                    ),
                  ),
                ),
                IconButton(
                  tooltip: l10n.closeTooltip,
                  constraints: const BoxConstraints(
                    minWidth: AppTouchTarget.minSize,
                    minHeight: AppTouchTarget.minSize,
                  ),
                  onPressed: cart.isSubmitting ? null : () => Navigator.of(context).pop(),
                  icon: const Icon(Icons.close),
                ),
              ],
            ),
            if (branch != null || customer != null) ...[
              const SizedBox(height: AppSpacing.xs),
              Text(
                '${branch != null ? formatInlineBilingual(branch.name, branch.nameSecondary) : '-'} • ${customer != null ? formatInlineBilingual(customer.name, customer.nameSecondary) : '-'}',
                style: AppTypography.withMyanmarSafety(
                  theme.textTheme.bodySmall?.copyWith(color: colors.textSecondary) ??
                      AppTypography.caption(colors.textSecondary, myanmar: true),
                ),
              ),
            ],
            if (cart.errorMessage != null) ...[
              const SizedBox(height: AppSpacing.md),
              AppErrorBanner(
                message: cart.errorMessage!,
                onRetry: () => ref.read(posCartControllerProvider.notifier).recalculate(),
              ),
            ],
            if (cart.lines.isEmpty) ...[
              const SizedBox(height: AppSpacing.md),
              if (cart.lastCheckout != null && cart.infoMessage != null)
                AppCard(
                  backgroundColor: colors.successSoft,
                  borderColor: colors.success,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Icon(Icons.check_circle_outline, color: colors.success),
                          const SizedBox(width: AppSpacing.sm),
                          Expanded(
                            child: Semantics(
                              container: true,
                              liveRegion: true,
                              child: Text(
                                cart.infoMessage!,
                                style: AppTypography.bodyStrong(colors.success, myanmar: isMyanmar),
                              ),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: AppSpacing.md),
                      Wrap(
                        spacing: AppSpacing.sm,
                        runSpacing: AppSpacing.sm,
                        children: [
                          AppButton(
                            label: l10n.viewInvoiceLabel,
                            icon: Icons.receipt_long_outlined,
                            variant: AppButtonVariant.primary,
                            onPressed: () {
                              final invoiceId = cart.lastCheckout!.invoice.id;
                              Navigator.of(context).pop();
                              context.push('/staff/invoices/$invoiceId');
                            },
                          ),
                          AppButton(
                            label: l10n.closeTooltip,
                            variant: AppButtonVariant.secondary,
                            onPressed: () => Navigator.of(context).pop(),
                          ),
                        ],
                      ),
                    ],
                  ),
                )
              else if (cart.infoMessage != null)
                AppCard(
                  backgroundColor: colors.loyaltySoft,
                  borderColor: colors.loyalty,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Icon(Icons.cloud_off_outlined, color: colors.loyalty),
                          const SizedBox(width: AppSpacing.sm),
                          Expanded(
                            child: Semantics(
                              container: true,
                              liveRegion: true,
                              child: Text(
                                cart.infoMessage!,
                                style: AppTypography.bodyStrong(colors.loyalty, myanmar: isMyanmar),
                              ),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: AppSpacing.md),
                      AppButton(
                        label: l10n.closeTooltip,
                        fullWidth: true,
                        onPressed: () => Navigator.of(context).pop(),
                      ),
                    ],
                  ),
                )
              else
                AppEmptyState(
                  icon: Icons.shopping_cart_outlined,
                  title: l10n.cartEmptyTitle,
                  message: l10n.cartEmptyMessage,
                ),
            ] else ...[
              const SizedBox(height: AppSpacing.sm),
              AppSectionHeader(
                title: '${l10n.activeCartTitle} (${cart.lines.length})',
                actionLabel: l10n.clearLabel,
                onActionPressed: cart.isSubmitting ? null : _confirmClearCart,
              ),
              const SizedBox(height: 6),
              for (final line in cart.lines) ...[
                AppCard(
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      AppResponsiveHeader(
                        leading: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            AppBilingualName(
                              primary: line.product.name,
                              secondary: line.product.nameSecondary,
                              primaryStyle: theme.textTheme.titleSmall,
                            ),
                            Text(
                              '${line.product.sku} • ${line.product.baseUnitCode}',
                              style: theme.textTheme.bodySmall?.copyWith(
                                color: colors.textSecondary,
                              ),
                            ),
                          ],
                        ),
                        trailing: AppMoneyText(
                          amount: _lineTotalFor(cart.preview, line),
                          currency: currency,
                          scale: scale,
                        ),
                      ),
                      const SizedBox(height: 4),
                      Wrap(
                        spacing: 4,
                        runSpacing: 2,
                        crossAxisAlignment: WrapCrossAlignment.center,
                        children: [
                          IconButton(
                            tooltip: l10n.decreaseQuantitySemantic(line.product.name),
                            padding: EdgeInsets.zero,
                            constraints: const BoxConstraints(
                              minWidth: AppTouchTarget.minSize,
                              minHeight: AppTouchTarget.minSize,
                            ),
                            onPressed: cart.isSubmitting
                                ? null
                                : () => ref
                                      .read(posCartControllerProvider.notifier)
                                      .decrementLine(line.product.id),
                            icon: const Icon(Icons.remove_circle_outline, size: 20),
                          ),
                          OutlinedButton(
                            style: OutlinedButton.styleFrom(
                              minimumSize: const Size(44, 34),
                              tapTargetSize: MaterialTapTargetSize.padded,
                              padding: const EdgeInsets.symmetric(horizontal: 10),
                              side: BorderSide(color: colors.border),
                              backgroundColor: colors.surfaceSubtle,
                              shape: RoundedRectangleBorder(
                                borderRadius: BorderRadius.circular(AppRadius.control),
                              ),
                            ),
                            onPressed: cart.isSubmitting
                                ? null
                                : () => showQuantityEditDialog(context, ref, line),
                            child: Semantics(
                              label: l10n.editQuantitySemantic(
                                line.product.name,
                                MoneyFormatter.formatDecimalCompact(line.quantity),
                                line.product.baseUnitCode,
                              ),
                              child: ExcludeSemantics(
                                child: Text(
                                  MoneyFormatter.formatDecimalCompact(line.quantity),
                                  style: const TextStyle(
                                    fontFeatures: AppTypography.tabularFeatures,
                                  ),
                                ),
                              ),
                            ),
                          ),
                          IconButton(
                            tooltip: l10n.increaseQuantitySemantic(line.product.name),
                            padding: EdgeInsets.zero,
                            constraints: const BoxConstraints(
                              minWidth: AppTouchTarget.minSize,
                              minHeight: AppTouchTarget.minSize,
                            ),
                            onPressed: cart.isSubmitting
                                ? null
                                : () => ref
                                      .read(posCartControllerProvider.notifier)
                                      .incrementLine(line.product.id),
                            icon: const Icon(Icons.add_circle_outline, size: 20),
                          ),
                          if (_hasInsufficientStock(cart.preview, line.product.id))
                            AppStatusBadge.lowStock(),
                        ],
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 6),
              ],
              const SizedBox(height: 6),
              AppCard(
                padding: const EdgeInsets.all(12),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Row(
                      children: [
                        Expanded(
                          child: Semantics(
                            header: true,
                            child: Text(
                              l10n.checkoutSummaryTitle,
                              style: theme.textTheme.titleMedium,
                            ),
                          ),
                        ),
                        if (cart.isCalculating)
                          const SizedBox(
                            width: 18,
                            height: 18,
                            child: CircularProgressIndicator(strokeWidth: 2),
                          ),
                      ],
                    ),
                    const SizedBox(height: AppSpacing.sm),
                    if (cart.preview != null) ...[
                      AppKeyValueRow(
                        label: l10n.catalogSubtotalLabel,
                        value: MoneyFormatter.formatMoney(
                          cart.preview!.catalogSubtotal,
                          scale: scale,
                          currency: currency,
                        ),
                      ),
                      if (MoneyFormatter.isGreaterThanZero(cart.preview!.discountTotal))
                        AppKeyValueRow(
                          label: l10n.discountLabel,
                          value: MoneyFormatter.formatMoney(
                            cart.preview!.discountTotal,
                            scale: scale,
                            currency: currency,
                          ),
                        ),
                      if (MoneyFormatter.isGreaterThanZero(cart.preview!.taxTotal))
                        AppKeyValueRow(
                          label: l10n.taxLabel,
                          value: MoneyFormatter.formatMoney(
                            cart.preview!.taxTotal,
                            scale: scale,
                            currency: currency,
                          ),
                        ),
                      Semantics(
                        container: true,
                        liveRegion: true,
                        child: AppKeyValueRow(
                          label: l10n.authoritativeGrandTotalLabel,
                          value: MoneyFormatter.formatMoney(
                            cart.preview!.grandTotal,
                            scale: scale,
                            currency: currency,
                          ),
                          valueStyle: AppTypography.sectionTitle(
                            colors.accent,
                            myanmar: isMyanmar,
                          ),
                        ),
                      ),
                    ] else
                      AppKeyValueRow(
                        label: l10n.estimatedSubtotalLabel,
                        value: MoneyFormatter.formatMoney(
                          activeGrandTotal,
                          scale: scale,
                          currency: currency,
                        ),
                      ),
                  ],
                ),
              ),
              const SizedBox(height: AppSpacing.md),
              Semantics(
                header: true,
                child: Text(
                  l10n.paymentMethodTitle,
                  style: AppTypography.withMyanmarSafety(
                    theme.textTheme.labelLarge ??
                        AppTypography.label(colors.textPrimary, myanmar: true),
                  ),
                ),
              ),
              const SizedBox(height: AppSpacing.sm),
              Wrap(
                spacing: AppSpacing.sm,
                runSpacing: AppSpacing.sm,
                children: [
                  for (final option in paymentOrder)
                    ChoiceChip(
                      avatar: Icon(
                        cart.paymentOption == option
                            ? Icons.check_circle
                            : _iconForPaymentOption(option),
                        size: 18,
                        color: cart.paymentOption == option ? colors.accent : colors.textSecondary,
                      ),
                      label: Text(
                        option.localizedLabel(l10n),
                        style: AppTypography.withMyanmarSafety(
                          AppTypography.label(
                            cart.paymentOption == option ? colors.accent : colors.textPrimary,
                            myanmar: true,
                          ),
                        ),
                      ),
                      selected: cart.paymentOption == option,
                      showCheckmark: false,
                      materialTapTargetSize: MaterialTapTargetSize.padded,
                      onSelected: cart.isSubmitting
                          ? null
                          : (_) => ref
                                .read(posCartControllerProvider.notifier)
                                .setPaymentOption(option),
                    ),
                ],
              ),
              if (cart.paymentOption == PosPaymentOption.bankTransfer &&
                  shopProfile != null &&
                  shopProfile.hasWalletReceiver) ...[
                const SizedBox(height: AppSpacing.md),
                AppCard(
                  backgroundColor: colors.accentSoft,
                  borderColor: colors.accent.withValues(alpha: 0.35),
                  padding: const EdgeInsets.all(AppSpacing.md),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Icon(Icons.account_balance_wallet_outlined, color: colors.accent),
                          const SizedBox(width: AppSpacing.sm),
                          Expanded(
                            child: Text(
                              l10n.shopWalletReceiverTitle,
                              style: AppTypography.bodyStrong(colors.accent, myanmar: isMyanmar),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: AppSpacing.sm),
                      if (shopProfile.hasKbzPay)
                        AppKeyValueRow(
                          label: shopProfile.kbzPayName.trim().isNotEmpty
                              ? '${l10n.kbzPayLabel} (${shopProfile.kbzPayName.trim()})'
                              : l10n.kbzPayLabel,
                          value: shopProfile.kbzPayPhone.trim(),
                        ),
                      if (shopProfile.hasWavePay)
                        AppKeyValueRow(
                          label: shopProfile.wavePayName.trim().isNotEmpty
                              ? '${l10n.wavePayLabel} (${shopProfile.wavePayName.trim()})'
                              : l10n.wavePayLabel,
                          value: shopProfile.wavePayPhone.trim(),
                        ),
                    ],
                  ),
                ),
              ],
              if (cart.paymentOption == PosPaymentOption.cash) ...[
                const SizedBox(height: AppSpacing.md),
                AppCard(
                  backgroundColor: colors.surfaceSubtle,
                  padding: const EdgeInsets.all(AppSpacing.md),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      AppTextField(
                        label: l10n.cashTenderedOptionalLabel,
                        hintText: l10n.cashTenderedHint,
                        controller: _cashTenderedController,
                        enabled: !cart.isSubmitting,
                        keyboardType: TextInputType.numberWithOptions(decimal: scale > 0),
                        inputFormatters: [FilteringTextInputFormatter.allow(RegExp(r'[0-9.]'))],
                        onChanged: (_) => setState(() {}),
                      ),
                      const SizedBox(height: AppSpacing.sm),
                      Wrap(
                        spacing: AppSpacing.sm,
                        runSpacing: AppSpacing.sm,
                        children: [
                          ActionChip(
                            avatar: Icon(Icons.payments_outlined, size: 18, color: colors.accent),
                            label: Text(
                              '${l10n.exactAmountLabel} (${MoneyFormatter.formatMoney(activeGrandTotal, scale: scale, currency: currency)})',
                              style: AppTypography.withMyanmarSafety(
                                AppTypography.label(colors.accent, myanmar: true),
                              ).copyWith(fontFeatures: AppTypography.tabularFeatures),
                            ),
                            materialTapTargetSize: MaterialTapTargetSize.padded,
                            onPressed: cart.isSubmitting
                                ? null
                                : () {
                                    final parsedExact = MoneyFormatter.tryParse(activeGrandTotal);
                                    final exactInput = parsedExact == null
                                        ? activeGrandTotal.replaceAll(',', '').trim()
                                        : parsedExact.toStringAsFixed(scale.clamp(0, 4));
                                    setState(() {
                                      _cashTenderedController.text = exactInput;
                                    });
                                  },
                          ),
                        ],
                      ),
                      if (cashSummary.isValid) ...[
                        const SizedBox(height: AppSpacing.sm),
                        Semantics(
                          container: true,
                          liveRegion: true,
                          child: (cashSummary.balanceDue ?? Decimal.zero) > Decimal.zero
                              ? AppKeyValueRow(
                                  label: l10n.balanceShortfallLabel,
                                  value: MoneyFormatter.formatMoney(
                                    cashSummary.balanceDue.toString(),
                                    scale: scale,
                                    currency: currency,
                                  ),
                                  valueStyle: AppTypography.sectionTitle(
                                    colors.loyalty,
                                    myanmar: isMyanmar,
                                  ),
                                )
                              : AppKeyValueRow(
                                  label: l10n.changeDueLabel,
                                  value: MoneyFormatter.formatMoney(
                                    (cashSummary.changeDue ?? Decimal.zero).toString(),
                                    scale: scale,
                                    currency: currency,
                                  ),
                                  valueStyle: AppTypography.sectionTitle(
                                    colors.success,
                                    myanmar: isMyanmar,
                                  ),
                                ),
                        ),
                      ],
                    ],
                  ),
                ),
              ],
              const SizedBox(height: AppSpacing.md),
              AppTextField(
                label: l10n.receiptNotesOptionalLabel,
                hintText: l10n.receiptNotesHint,
                controller: _notesController,
                enabled: !cart.isSubmitting,
                onChanged: (value) => ref.read(posCartControllerProvider.notifier).setNotes(value),
              ),
              const SizedBox(height: AppSpacing.lg),
              AppButton(
                label: l10n.completeSaleLabel,
                icon: Icons.check_circle_outline,
                fullWidth: true,
                isLoading: cart.isSubmitting,
                onPressed: (widget.canCreateSales && branch != null && customer != null)
                    ? () => ref
                          .read(posCartControllerProvider.notifier)
                          .submitCheckout(branch: branch!, customer: customer!)
                    : null,
              ),
            ],
          ],
        ),
      ),
    );
  }

  IconData _iconForPaymentOption(PosPaymentOption option) => switch (option) {
    PosPaymentOption.cash => Icons.payments_outlined,
    PosPaymentOption.bankTransfer => Icons.qr_code_2_outlined,
    PosPaymentOption.card => Icons.credit_card_outlined,
    PosPaymentOption.creditAccount => Icons.receipt_long_outlined,
    PosPaymentOption.other => Icons.more_horiz,
  };
}

class _QuantityEditDialog extends StatefulWidget {
  const _QuantityEditDialog({required this.line});

  final PosCartLine line;

  @override
  State<_QuantityEditDialog> createState() => _QuantityEditDialogState();
}

class _QuantityEditDialogState extends State<_QuantityEditDialog> {
  final _formKey = GlobalKey<FormState>();
  late final TextEditingController _qtyController;

  @override
  void initState() {
    super.initState();
    _qtyController = TextEditingController(
      text: MoneyFormatter.formatDecimalCompact(widget.line.quantity),
    );
  }

  @override
  void dispose() {
    _qtyController.dispose();
    super.dispose();
  }

  void _apply() {
    if (!(_formKey.currentState?.validate() ?? false)) {
      return;
    }
    Navigator.of(context).pop(_qtyController.text.trim());
  }

  @override
  Widget build(BuildContext context) {
    final line = widget.line;
    final l10n = context.l10n;
    return AlertDialog(
      title: AppBilingualName(
        primary: '${l10n.quantityLabel} — ${line.product.name}',
        secondary: line.product.nameSecondary,
        primaryStyle: Theme.of(context).textTheme.titleLarge,
      ),
      content: SingleChildScrollView(
        child: Form(
          key: _formKey,
          child: AppTextField(
            label: '${l10n.quantityLabel} (${line.product.baseUnitCode})',
            controller: _qtyController,
            autofocus: true,
            textInputAction: TextInputAction.done,
            onFieldSubmitted: (_) => _apply(),
            keyboardType: TextInputType.numberWithOptions(
              decimal: line.product.baseUnitAllowsDecimal,
            ),
            helperText: line.product.baseUnitAllowsDecimal
                ? l10n.decimalsHint
                : '${l10n.wholeUnitsHintPrefix} ${line.product.baseUnitCode}',
            validator: (value) {
              final parsed = MoneyFormatter.tryParse(value);
              if (parsed == null || parsed <= Decimal.zero) {
                return l10n.enterPositiveQtyError;
              }
              if (!line.product.baseUnitAllowsDecimal && !parsed.isInteger) {
                return '${line.product.baseUnitCode} ${l10n.requiresWholeNumbersError}';
              }
              return null;
            },
          ),
        ),
      ),
      actions: [
        AppButton(
          label: l10n.cancelLabel,
          variant: AppButtonVariant.ghost,
          onPressed: () => Navigator.of(context).pop(),
        ),
        AppButton(label: l10n.applyLabel, onPressed: _apply),
      ],
    );
  }
}
