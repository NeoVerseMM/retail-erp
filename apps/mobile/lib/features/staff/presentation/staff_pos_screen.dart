import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/errors/app_failure.dart';
import '../../../core/l10n/app_l10n.dart';
import '../../../core/money/money_formatter.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../core/widgets/app_widgets.dart';
import '../../auth/presentation/auth_controller.dart';
import '../domain/staff_models.dart';
import 'staff_pos_checkout_sheet.dart';
import 'staff_providers.dart';

class StaffPosScreen extends ConsumerStatefulWidget {
  const StaffPosScreen({super.key});

  @override
  ConsumerState<StaffPosScreen> createState() => _StaffPosScreenState();
}

class _StaffPosScreenState extends ConsumerState<StaffPosScreen> {
  final _searchController = TextEditingController();
  final _scrollController = ScrollController();

  @override
  void dispose() {
    _searchController.dispose();
    _scrollController.dispose();
    super.dispose();
  }

  StaffBranch? _resolveBranch(List<StaffBranch> branches, String? selectedId) {
    if (branches.isEmpty) {
      return null;
    }
    for (final b in branches) {
      if (b.id == selectedId) {
        return b;
      }
    }
    return branches.firstWhere((b) => b.isDefault, orElse: () => branches.first);
  }

  StaffCustomer? _resolveCustomer(List<StaffCustomer> customers, String? selectedId) {
    if (customers.isEmpty) {
      return null;
    }
    for (final c in customers) {
      if (c.id == selectedId) {
        return c;
      }
    }
    return customers.firstWhere((c) => c.isWalkIn, orElse: () => customers.first);
  }

  PosCartLine? _findCartLine(List<PosCartLine> lines, String productId) {
    for (final line in lines) {
      if (line.product.id == productId) {
        return line;
      }
    }
    return null;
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

  void _openCheckoutSheet({
    required bool canCreateSales,
    required StaffBranch? activeBranch,
    required StaffCustomer? activeCustomer,
  }) {
    showPosCheckoutSheet(
      context,
      canCreateSales: canCreateSales,
      activeBranch: activeBranch,
      activeCustomer: activeCustomer,
    );
  }

  @override
  Widget build(BuildContext context) {
    final session = ref.watch(authControllerProvider).asData?.value;
    final canCreateSales = session?.hasPermission('sales.create') ?? false;
    final currency = session?.tenant?.defaultCurrency ?? 'MMK';
    final scale = session?.tenant?.currencyScale ?? 0;

    final branchesAsync = ref.watch(staffBranchesProvider);
    final customersAsync = ref.watch(staffCustomersProvider);
    final categoriesAsync = ref.watch(staffCategoriesProvider);
    final selectedCategoryId = ref.watch(staffSelectedCategoryIdProvider);
    final productsAsync = ref.watch(staffProductsProvider);
    final cart = ref.watch(posCartControllerProvider);
    final offlineQueue = ref.watch(offlineQueueControllerProvider);

    final colors = context.appColors;
    final theme = Theme.of(context);
    final l10n = context.l10n;
    final isMyanmar = context.isMyanmarLocale;

    final branches = branchesAsync.asData?.value ?? const <StaffBranch>[];
    final customers = customersAsync.asData?.value ?? const <StaffCustomer>[];
    final categories = categoriesAsync.asData?.value ?? const <StaffCategory>[];
    final activeBranch = _resolveBranch(branches, cart.branchId);
    final activeCustomer = _resolveCustomer(customers, cart.customerId);

    if (activeBranch != null && cart.branchId != activeBranch.id) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) {
          ref.read(posCartControllerProvider.notifier).setBranchId(activeBranch.id);
        }
      });
    }
    if (activeCustomer != null && cart.customerId != activeCustomer.id) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) {
          ref.read(posCartControllerProvider.notifier).setCustomerId(activeCustomer.id);
        }
      });
    }

    final cartTotal = cart.preview?.grandTotal ?? _estimateCartSubtotal(cart.lines);
    final isLargeText = MediaQuery.textScalerOf(context).scale(1) > 1.35;
    // At large accessibility text scales, render the cart summary inline below
    // the catalog so it never competes as a persistent overlay over content.
    final showStickyCartBar = cart.lines.isNotEmpty && !isLargeText;

    Widget buildCartSummaryBar({required bool elevated}) {
      return AppCard(
        padding: const EdgeInsets.symmetric(horizontal: AppSpacing.md, vertical: AppSpacing.sm),
        borderColor: colors.primary.withValues(alpha: elevated ? 0.28 : 0.22),
        backgroundColor: colors.surface,
        child: AppResponsiveHeader(
          minHorizontalWidth: 320,
          rowCrossAxisAlignment: CrossAxisAlignment.center,
          leading: Semantics(
            container: true,
            liveRegion: true,
            label:
                '${l10n.cartBarItemCountLabel(cart.lines.length)}, ${MoneyFormatter.formatMoney(cartTotal, scale: scale, currency: currency)}',
            child: ExcludeSemantics(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    l10n.cartBarItemCountLabel(cart.lines.length),
                    style: AppTypography.withMyanmarSafety(
                      theme.textTheme.labelLarge?.copyWith(color: colors.textSecondary) ??
                          AppTypography.caption(colors.textSecondary, myanmar: isMyanmar),
                      forceLineHeight: isMyanmar,
                    ),
                  ),
                  AppMoneyText(
                    amount: cartTotal,
                    currency: currency,
                    scale: scale,
                    style: AppTypography.sectionTitle(
                      colors.textPrimary,
                      myanmar: isMyanmar,
                    ).copyWith(fontFeatures: AppTypography.tabularFeatures),
                  ),
                ],
              ),
            ),
          ),
          trailing: AppButton(
            label: l10n.reviewAndCheckoutLabel,
            icon: Icons.shopping_cart_checkout_outlined,
            onPressed: () => _openCheckoutSheet(
              canCreateSales: canCreateSales,
              activeBranch: activeBranch,
              activeCustomer: activeCustomer,
            ),
          ),
        ),
      );
    }

    return Stack(
      children: [
        RefreshIndicator(
          onRefresh: () async {
            ref.invalidate(staffBranchesProvider);
            ref.invalidate(staffCustomersProvider);
            ref.invalidate(staffCategoriesProvider);
            ref.invalidate(staffShopProfileProvider);
            ref.invalidate(staffProductsProvider);
            await ref.read(offlineQueueControllerProvider.notifier).refresh();
          },
          child: ListView(
            controller: _scrollController,
            padding: EdgeInsets.fromLTRB(
              AppSpacing.lg,
              AppSpacing.lg,
              AppSpacing.lg,
              showStickyCartBar ? 112 : AppSpacing.lg,
            ),
            children: [
              AppSectionHeader(title: l10n.staffPosTitle),
              const SizedBox(height: AppSpacing.sm),
              if (offlineQueue.items.isNotEmpty) ...[
                AppOfflineSyncBanner(
                  pendingCount: offlineQueue.items.length,
                  isSyncing: offlineQueue.isSyncing,
                  onSyncPressed: () => ref.read(offlineQueueControllerProvider.notifier).syncAll(),
                ),
                const SizedBox(height: AppSpacing.sm),
                AppCard(
                  backgroundColor: colors.surfaceSubtle,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(l10n.queuedOfflineCheckoutsTitle, style: theme.textTheme.titleSmall),
                      const SizedBox(height: AppSpacing.xs),
                      for (final queued in offlineQueue.items)
                        Padding(
                          padding: const EdgeInsets.symmetric(vertical: AppSpacing.xs),
                          child: Row(
                            children: [
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    AppBilingualName(
                                      primary: queued.customerName,
                                      secondary: queued.customerNameSecondary,
                                      primaryStyle: theme.textTheme.bodyMedium,
                                    ),
                                    Text(
                                      MoneyFormatter.formatMoney(
                                        queued.estimatedTotal,
                                        scale: scale,
                                        currency: currency,
                                      ),
                                      style: theme.textTheme.bodySmall?.copyWith(
                                        color: colors.textSecondary,
                                        fontFeatures: AppTypography.tabularFeatures,
                                      ),
                                    ),
                                    if (queued.lastError != null && queued.lastError!.isNotEmpty)
                                      Text(
                                        l10n.retryAttemptLabel(
                                          queued.retryCount,
                                          queued.lastError!,
                                        ),
                                        style: AppTypography.withMyanmarSafety(
                                          theme.textTheme.bodySmall?.copyWith(
                                                color: colors.danger,
                                              ) ??
                                              AppTypography.caption(colors.danger, myanmar: true),
                                        ),
                                      ),
                                  ],
                                ),
                              ),
                              IconButton(
                                tooltip: l10n.discardQueuedCheckoutSemantic(queued.customerName),
                                constraints: const BoxConstraints(
                                  minWidth: AppTouchTarget.minSize,
                                  minHeight: AppTouchTarget.minSize,
                                ),
                                onPressed: offlineQueue.isSyncing
                                    ? null
                                    : () => ref
                                          .read(offlineQueueControllerProvider.notifier)
                                          .dismissItem(queued.idempotencyKey),
                                icon: const Icon(Icons.close),
                              ),
                            ],
                          ),
                        ),
                    ],
                  ),
                ),
                const SizedBox(height: AppSpacing.md),
              ],
              if (offlineQueue.statusMessage != null) ...[
                AppCard(
                  backgroundColor: colors.successSoft,
                  borderColor: colors.success.withValues(alpha: 0.35),
                  child: Semantics(
                    container: true,
                    liveRegion: true,
                    child: Text(
                      offlineQueue.statusMessage!,
                      style: theme.textTheme.bodyMedium?.copyWith(color: colors.success),
                    ),
                  ),
                ),
                const SizedBox(height: AppSpacing.md),
              ],
              if (offlineQueue.errorMessage != null) ...[
                AppErrorBanner(
                  message: offlineQueue.errorMessage!,
                  onRetry: () => ref.read(offlineQueueControllerProvider.notifier).syncAll(),
                ),
                const SizedBox(height: AppSpacing.md),
              ],
              if (cart.infoMessage != null) ...[
                AppCard(
                  backgroundColor: colors.successSoft,
                  borderColor: colors.success.withValues(alpha: 0.35),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Semantics(
                        container: true,
                        liveRegion: true,
                        child: Text(
                          cart.infoMessage!,
                          style: theme.textTheme.bodyMedium?.copyWith(color: colors.success),
                        ),
                      ),
                      if (cart.lastCheckout != null) ...[
                        const SizedBox(height: AppSpacing.sm),
                        Wrap(
                          spacing: AppSpacing.sm,
                          runSpacing: AppSpacing.xs,
                          children: [
                            AppButton(
                              label: l10n.viewInvoiceLabel,
                              variant: AppButtonVariant.secondary,
                              icon: Icons.receipt_long_outlined,
                              onPressed: () =>
                                  context.push('/staff/invoices/${cart.lastCheckout!.invoice.id}'),
                            ),
                          ],
                        ),
                      ],
                    ],
                  ),
                ),
                const SizedBox(height: AppSpacing.md),
              ],
              if (cart.errorMessage != null) ...[
                AppErrorBanner(
                  message: cart.errorMessage!,
                  onRetry: () => ref.read(posCartControllerProvider.notifier).recalculate(),
                ),
                const SizedBox(height: AppSpacing.md),
              ],
              if (!canCreateSales) ...[
                AppErrorBanner(message: l10n.posReadOnlyBanner),
                const SizedBox(height: AppSpacing.md),
              ],
              AppCard(
                padding: const EdgeInsets.symmetric(
                  horizontal: AppSpacing.md,
                  vertical: AppSpacing.sm,
                ),
                backgroundColor: colors.surfaceSubtle,
                child: branchesAsync.isLoading || customersAsync.isLoading
                    ? AppLoadingState(message: l10n.loadingBranchesCustomers)
                    : branchesAsync.hasError || customersAsync.hasError
                    ? AppErrorBanner(
                        message: l10n.unableLoadBranchCustomer,
                        onRetry: () {
                          ref.invalidate(staffBranchesProvider);
                          ref.invalidate(staffCustomersProvider);
                        },
                      )
                    : AppResponsiveHeader(
                        minHorizontalWidth: 320,
                        rowCrossAxisAlignment: CrossAxisAlignment.center,
                        leading: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              l10n.branchAndCustomerLabel,
                              style: AppTypography.withMyanmarSafety(
                                theme.textTheme.labelSmall?.copyWith(color: colors.textSecondary) ??
                                    AppTypography.caption(colors.textSecondary, myanmar: isMyanmar),
                                forceLineHeight: isMyanmar,
                              ),
                            ),
                            const SizedBox(height: AppSpacing.xs),
                            Text(
                              [
                                if (activeBranch != null) activeBranch.name,
                                if (activeCustomer != null)
                                  activeCustomer.isWalkIn
                                      ? '${formatInlineBilingual(activeCustomer.name, activeCustomer.nameSecondary)} (${l10n.walkInTag})'
                                      : formatInlineBilingual(
                                          activeCustomer.name,
                                          activeCustomer.nameSecondary,
                                        ),
                              ].join(' • '),
                              style: AppTypography.withMyanmarSafety(
                                theme.textTheme.titleSmall ??
                                    AppTypography.bodyStrong(
                                      colors.textPrimary,
                                      myanmar: isMyanmar,
                                    ),
                              ),
                            ),
                          ],
                        ),
                        trailing: AppButton(
                          label: l10n.changeContextLabel,
                          icon: Icons.tune_outlined,
                          variant: AppButtonVariant.secondary,
                          onPressed: branches.isEmpty && customers.isEmpty
                              ? null
                              : () => showPosContextPickerSheet(
                                  context,
                                  branches: branches,
                                  customers: customers,
                                  activeBranch: activeBranch,
                                  activeCustomer: activeCustomer,
                                ),
                        ),
                      ),
              ),
              const SizedBox(height: AppSpacing.lg),
              AppSectionHeader(title: l10n.productCatalogTitle),
              const SizedBox(height: AppSpacing.sm),
              AppTextField(
                label: l10n.searchProductsLabel,
                hintText: l10n.searchProductsHint,
                controller: _searchController,
                prefixIcon: const Icon(Icons.search),
                onChanged: (value) => ref.read(staffProductSearchProvider.notifier).setQuery(value),
                suffixIcon: _searchController.text.isEmpty
                    ? null
                    : IconButton(
                        tooltip: l10n.clearProductSearchTooltip,
                        onPressed: () {
                          _searchController.clear();
                          ref.read(staffProductSearchProvider.notifier).setQuery('');
                        },
                        icon: const Icon(Icons.clear),
                      ),
              ),
              if (categories.isNotEmpty) ...[
                const SizedBox(height: AppSpacing.sm),
                SingleChildScrollView(
                  scrollDirection: Axis.horizontal,
                  child: Row(
                    children: [
                      FilterChip(
                        materialTapTargetSize: MaterialTapTargetSize.padded,
                        label: Text(
                          l10n.allCategoriesFilter,
                          style: AppTypography.withMyanmarSafety(
                            theme.textTheme.labelMedium ??
                                AppTypography.caption(colors.textPrimary, myanmar: isMyanmar),
                            forceLineHeight: isMyanmar,
                          ),
                        ),
                        selected: selectedCategoryId == null,
                        onSelected: (_) =>
                            ref.read(staffSelectedCategoryIdProvider.notifier).select(null),
                      ),
                      const SizedBox(width: AppSpacing.xs),
                      for (final category in categories) ...[
                        FilterChip(
                          materialTapTargetSize: MaterialTapTargetSize.padded,
                          label: Text(
                            formatInlineBilingual(category.name, category.nameSecondary),
                            style: AppTypography.withMyanmarSafety(
                              theme.textTheme.labelMedium ??
                                  AppTypography.caption(colors.textPrimary, myanmar: true),
                            ),
                          ),
                          selected: selectedCategoryId == category.id,
                          onSelected: (_) => ref
                              .read(staffSelectedCategoryIdProvider.notifier)
                              .select(selectedCategoryId == category.id ? null : category.id),
                        ),
                        const SizedBox(width: AppSpacing.xs),
                      ],
                    ],
                  ),
                ),
              ],
              const SizedBox(height: AppSpacing.md),
              productsAsync.when(
                loading: () => AppLoadingState(message: l10n.loadingProducts),
                error: (err, _) => AppErrorBanner(
                  message: err is AppFailure ? err.message : l10n.unableLoadCatalog,
                  onRetry: () => ref.invalidate(staffProductsProvider),
                ),
                data: (products) {
                  if (products.isEmpty) {
                    return AppEmptyState(
                      icon: Icons.inventory_2_outlined,
                      title: l10n.noMatchingProductsTitle,
                      message: l10n.noMatchingProductsMessage,
                    );
                  }
                  final visible = products.take(12).toList(growable: false);
                  return Column(
                    children: [
                      for (final product in visible) ...[
                        _CatalogProductCard(
                          product: product,
                          cartLine: _findCartLine(cart.lines, product.id),
                          canCreateSales: canCreateSales,
                          isSubmitting: cart.isSubmitting,
                          currency: currency,
                          scale: scale,
                          onAdd: () =>
                              ref.read(posCartControllerProvider.notifier).addProduct(product),
                          onDecrement: () => ref
                              .read(posCartControllerProvider.notifier)
                              .decrementLine(product.id),
                          onIncrement: () => ref
                              .read(posCartControllerProvider.notifier)
                              .incrementLine(product.id),
                          onEditQuantity: (line) => showQuantityEditDialog(context, ref, line),
                        ),
                        const SizedBox(height: AppSpacing.sm),
                      ],
                    ],
                  );
                },
              ),
              if (cart.lines.isNotEmpty && isLargeText) ...[
                const SizedBox(height: AppSpacing.md),
                buildCartSummaryBar(elevated: false),
              ],
            ],
          ),
        ),
        if (showStickyCartBar)
          Align(
            alignment: Alignment.bottomCenter,
            child: SafeArea(
              top: false,
              minimum: const EdgeInsets.all(AppSpacing.md),
              child: buildCartSummaryBar(elevated: true),
            ),
          ),
      ],
    );
  }
}

class _CatalogProductCard extends StatelessWidget {
  const _CatalogProductCard({
    required this.product,
    required this.cartLine,
    required this.canCreateSales,
    required this.isSubmitting,
    required this.currency,
    required this.scale,
    required this.onAdd,
    required this.onDecrement,
    required this.onIncrement,
    required this.onEditQuantity,
  });

  final StaffProduct product;
  final PosCartLine? cartLine;
  final bool canCreateSales;
  final bool isSubmitting;
  final String currency;
  final int scale;
  final VoidCallback onAdd;
  final VoidCallback onDecrement;
  final VoidCallback onIncrement;
  final ValueChanged<PosCartLine> onEditQuantity;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final colors = context.appColors;
    final theme = Theme.of(context);
    final isInCart = cartLine != null;

    return AppCard(
      borderColor: isInCart ? colors.accent : null,
      backgroundColor: isInCart ? colors.accentSoft.withValues(alpha: 0.25) : null,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          AppResponsiveHeader(
            rowCrossAxisAlignment: CrossAxisAlignment.center,
            leading: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                AppBilingualName(
                  primary: product.name,
                  secondary: product.nameSecondary,
                  primaryStyle: theme.textTheme.titleSmall,
                ),
                const SizedBox(height: AppSpacing.xs),
                Text(
                  '${product.sku} • ${MoneyFormatter.formatMoney(product.defaultSellingPrice, scale: scale, currency: currency)} / ${product.baseUnitCode}',
                  style: theme.textTheme.bodySmall?.copyWith(
                    color: colors.textSecondary,
                    fontFeatures: AppTypography.tabularFeatures,
                  ),
                ),
              ],
            ),
            trailing: isInCart
                ? AppStatusBadge(
                    label: l10n.inCartBadgeLabel(
                      MoneyFormatter.formatDecimalCompact(cartLine!.quantity),
                    ),
                    icon: Icons.shopping_cart_outlined,
                    tone: AppStatusTone.info,
                  )
                : AppButton(
                    label: l10n.addButtonLabel,
                    icon: Icons.add,
                    variant: AppButtonVariant.secondary,
                    semanticLabel: l10n.addToCartSemantic(product.name),
                    onPressed: canCreateSales ? onAdd : null,
                  ),
          ),
          if (cartLine != null) ...[
            const SizedBox(height: AppSpacing.sm),
            Wrap(
              spacing: AppSpacing.sm,
              runSpacing: AppSpacing.xs,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                IconButton(
                  tooltip: l10n.decreaseQuantitySemantic(product.name),
                  constraints: const BoxConstraints(
                    minWidth: AppTouchTarget.minSize,
                    minHeight: AppTouchTarget.minSize,
                  ),
                  onPressed: isSubmitting || !canCreateSales ? null : onDecrement,
                  icon: const Icon(Icons.remove_circle_outline),
                ),
                OutlinedButton(
                  style: OutlinedButton.styleFrom(
                    minimumSize: const Size(AppTouchTarget.minSize, AppTouchTarget.minSize),
                  ),
                  onPressed: isSubmitting || !canCreateSales
                      ? null
                      : () => onEditQuantity(cartLine!),
                  child: Semantics(
                    label: l10n.editQuantitySemantic(
                      product.name,
                      MoneyFormatter.formatDecimalCompact(cartLine!.quantity),
                      product.baseUnitCode,
                    ),
                    child: ExcludeSemantics(
                      child: Text(
                        MoneyFormatter.formatDecimalCompact(cartLine!.quantity),
                        style: const TextStyle(fontFeatures: AppTypography.tabularFeatures),
                      ),
                    ),
                  ),
                ),
                IconButton(
                  tooltip: l10n.increaseQuantitySemantic(product.name),
                  constraints: const BoxConstraints(
                    minWidth: AppTouchTarget.minSize,
                    minHeight: AppTouchTarget.minSize,
                  ),
                  onPressed: isSubmitting || !canCreateSales ? null : onIncrement,
                  icon: const Icon(Icons.add_circle_outline),
                ),
              ],
            ),
          ],
        ],
      ),
    );
  }
}
