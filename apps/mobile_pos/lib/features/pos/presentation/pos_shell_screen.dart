import 'dart:async';

import 'package:decimal/decimal.dart';
import 'package:flutter/foundation.dart' show kReleaseMode;
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart';

import '../../../core/config/pos_server_url_controller.dart';
import '../../../core/permissions/pos_permission_dialogs.dart';
import '../../../core/preferences/pos_preferences_controller.dart';
import '../../../core/router/pos_router.dart';
import '../../../core/widgets/pos_brand_mark.dart';
import '../../approvals/data/remote_approval_repository.dart';
import '../../approvals/domain/approval_models.dart';
import '../../approvals/presentation/manager_approval_sheets.dart';
import '../../auth/domain/staff_auth_models.dart';
import '../../auth/presentation/staff_auth_controller.dart';
import '../../held_carts/domain/held_cart_models.dart';
import '../../held_carts/presentation/held_carts_screen.dart';
import '../../held_carts/presentation/held_carts_sheet.dart';
import '../../owner_console/domain/owner_dashboard_models.dart';
import '../../owner_console/presentation/owner_dashboard_screen.dart';
import '../../pin_switch/presentation/pin_switch_sheet.dart';
import '../../profile/presentation/staff_profile_settings_sheet.dart';
import '../../sales_history/domain/sales_history_models.dart';
import '../../sales_history/presentation/sales_history_controller.dart';
import '../../sales_history/presentation/sales_history_view.dart';
import '../../scanner/domain/scan_result_parser.dart';
import '../../scanner/presentation/barcode_scanner_sheet.dart';
import '../../shifts/presentation/cash_shift_screen.dart';
import '../../shifts/presentation/cash_shift_sheet.dart';
import '../../stock_counts/presentation/stock_counts_view.dart';
import '../domain/pos_cart_calculator.dart';
import '../domain/pos_models.dart';
import 'pos_controller.dart';

class PosShellScreen extends ConsumerStatefulWidget {
  const PosShellScreen({super.key, required this.session});

  final StaffSession session;

  @override
  ConsumerState<PosShellScreen> createState() => _PosShellScreenState();
}

class _PosShellScreenState extends ConsumerState<PosShellScreen> {
  int _selectedTab = 0;

  void _selectTab(int index) {
    if (index != _selectedTab) {
      if (ref.read(posPreferencesProvider).hapticsEnabled) {
        unawaited(HapticFeedback.selectionClick());
      }
      setState(() => _selectedTab = index);
    }
  }

  String _staffInitials(String fullName) {
    final parts = fullName.trim().split(RegExp(r'\s+')).where((p) => p.isNotEmpty).toList();
    if (parts.isEmpty) return '';
    final latin = RegExp(r'[A-Za-z0-9]');
    final letters = parts
        .map((p) => p.split('').firstWhere((ch) => latin.hasMatch(ch), orElse: () => ''))
        .where((c) => c.isNotEmpty)
        .toList(growable: false);
    if (letters.length >= 2) return '${letters.first}${letters.last}'.toUpperCase();
    if (letters.length == 1) return letters.first.toUpperCase();
    return '';
  }

  Future<void> _openProfileSettingsSheet(BuildContext context, {required bool isMy}) async {
    if (GoRouter.maybeOf(context) != null) {
      await context.push<void>(PosRoutes.settings);
      return;
    }
    final workspace = ref.read(posWorkspaceControllerProvider);
    final config = ref.read(posAppConfigProvider);
    await showStaffProfileSettingsSheet(
      context: context,
      session: widget.session,
      activeBranchName: workspace.activeBranch?.name,
      activeServerUrl: config.apiBaseUrl,
      appVersion: config.appVersion,
      cachedCatalogCount: workspace.catalog.length,
      cachedCustomerCount: workspace.customers.length,
      pendingOutboxCount: workspace.pendingOutboxCount,
      onOpenDevServer: kReleaseMode
          ? null
          : () {
              Navigator.of(context).maybePop();
              unawaited(showPosDevServerSheet(this.context));
            },
      onOpenShift: () {
        Navigator.of(context).maybePop();
        unawaited(_openShiftSheet(this.context, isMy: isMy));
      },
      onOpenPinSwitch: () {
        Navigator.of(context).maybePop();
        unawaited(_openPinSwitchSheet(this.context, isMy: isMy));
      },
      onSignOut: () {
        Navigator.of(context).maybePop();
        unawaited(ref.read(staffAuthControllerProvider.notifier).logout());
      },
      onForceResync: () => ref.read(posWorkspaceControllerProvider.notifier).syncCatalog(),
      onClearLocalCache: () =>
          ref.read(posWorkspaceControllerProvider.notifier).clearLocalCatalogCache(),
      onProfileUpdated: (updated) {
        ref
            .read(staffAuthControllerProvider.notifier)
            .updateCurrentSessionProfile(fullName: updated.fullName, phone: updated.phone);
      },
      readCurrentRefreshToken: () async =>
          (await ref.read(posTokenStorageProvider).readTokens())?.refreshToken,
    );
  }

  String _resolvedBranchId() {
    final active = ref.read(posWorkspaceControllerProvider).activeBranchId.trim();
    return active.isNotEmpty ? active : widget.session.branchId;
  }

  Future<void> _openShiftSheet(BuildContext context, {required bool isMy}) async {
    final branchId = _resolvedBranchId();
    if (branchId.isEmpty) return;
    if (GoRouter.maybeOf(context) != null) {
      await context.push<void>(PosRoutes.shift, extra: CashShiftRouteExtra(branchId: branchId));
      return;
    }
    await showCashShiftSheet(
      context: context,
      session: widget.session,
      branchId: branchId,
      isMyanmar: isMy,
    );
  }

  Future<void> _openPinSwitchSheet(BuildContext context, {required bool isMy}) async {
    final branchId = _resolvedBranchId();
    final switched = await showPinSwitchSheet(
      context: context,
      currentSession: widget.session,
      branchId: branchId,
      isMyanmar: isMy,
    );
    if (switched == null || !mounted) return;
    await ref.read(staffAuthControllerProvider.notifier).adoptPinSession(switched);
    if (!mounted) return;
    VelaSnackBar.show(
      this.context,
      message: 'Switched cashier to ${switched.session.fullName}',
      tone: VelaStatusTone.success,
      isMyanmar: isMy,
    );
  }

  Future<String?> _requestManagerApprovalToken({
    required String action,
    required Map<String, String> binding,
    required String reason,
  }) async {
    final isMy = ref.read(posPreferencesProvider).locale == AppLocaleCode.my;
    final result = await showManagerPinApprovalSheet(
      context: context,
      repository: ref.read(approvalRepositoryProvider),
      branchId: _resolvedBranchId(),
      action: ManagerApprovalAction.fromApi(action),
      binding: binding,
      initialReason: reason,
      isMyanmar: isMy,
    );
    return result?.approvalToken;
  }

  Future<void> _printInvoiceFromHistory(Map<String, dynamic> rawPrintData) async {
    final printData = InvoicePrintData.fromJson(rawPrintData);
    final doc = printData.toEscPosReceiptDocument();
    final res = await ref.read(posWorkspaceControllerProvider.notifier).printEscPosDocument(doc);
    if (mounted) {
      VelaSnackBar.show(
        context,
        message: res.message,
        tone: res.ok ? VelaStatusTone.success : VelaStatusTone.warning,
      );
    }
  }

  Future<String?> _scanRawBarcode(BuildContext context, {required bool isMy}) async {
    if (GoRouter.maybeOf(context) != null) {
      final intent = await context.push<PosScanIntent>(PosRoutes.scanner);
      return intent?.code;
    }
    final intent = await showBarcodeScannerSheet(context: context, isMyanmar: isMy);
    return intent?.code;
  }

  void _handleOwnerAlertTap(BuildContext context, OwnerDashboardAlertItem alert, bool isMy) {
    switch (alert.category.toUpperCase()) {
      case 'CASH_VARIANCE':
      case 'DAILY_CLOSING':
        unawaited(_openShiftSheet(context, isMy: isMy));
      case 'LOW_STOCK':
        _selectTab(2);
      case 'OVERDUE_AR':
        _selectTab(1);
      default:
        break;
    }
  }

  Future<void> _openBranchPicker(BuildContext context) async {
    final workspace = ref.read(posWorkspaceControllerProvider);
    if (workspace.branches.length <= 1) return;
    final colors = context.appColors;
    final isMy = ref.read(posPreferencesProvider).locale == AppLocaleCode.my;

    await showModalBottomSheet<void>(
      context: context,
      sheetAnimationStyle: AppMotion.sheetAnimationStyle(context),
      builder: (sheetCtx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(
            AppSpacing.lg,
            AppSpacing.md,
            AppSpacing.lg,
            AppSpacing.xl,
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: <Widget>[
              Center(
                child: Container(
                  width: 36,
                  height: 4,
                  decoration: BoxDecoration(
                    color: colors.border,
                    borderRadius: BorderRadius.circular(AppRadius.pill),
                  ),
                ),
              ),
              const SizedBox(height: AppSpacing.md),
              Text(
                isMy ? 'ဆိုင်ခွဲ ရွေးချယ်ရန်' : 'Select Active Branch',
                style: AppTypography.pageTitle(colors.textPrimary, myanmar: isMy),
              ),
              const SizedBox(height: AppSpacing.md),
              for (final branch in workspace.branches)
                ListTile(
                  key: ValueKey<String>('pos-branch-${branch.id}'),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(AppRadius.sm)),
                  leading: Icon(
                    branch.id == workspace.activeBranchId
                        ? Icons.radio_button_checked_rounded
                        : Icons.storefront_outlined,
                    color: branch.id == workspace.activeBranchId
                        ? colors.primary
                        : colors.textSecondary,
                  ),
                  title: Text(
                    branch.name,
                    style: AppTypography.bodyStrong(colors.textPrimary, myanmar: isMy),
                  ),
                  subtitle: Text(
                    '${branch.code}${branch.address != null && branch.address!.isNotEmpty ? ' · ${branch.address}' : ''}',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: AppTypography.caption(colors.textMuted),
                  ),
                  trailing: branch.id == workspace.activeBranchId
                      ? Icon(Icons.check_rounded, color: colors.primary)
                      : null,
                  onTap: () {
                    Navigator.of(sheetCtx).pop();
                    ref.read(posWorkspaceControllerProvider.notifier).selectBranch(branch.id);
                  },
                ),
            ],
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final highContrast = context.isHighContrast;
    final prefs = ref.watch(posPreferencesProvider);
    final isMy = prefs.locale == AppLocaleCode.my;
    final workspace = ref.watch(posWorkspaceControllerProvider);
    final connectivity = ref.watch(networkConnectivityProvider);
    final pendingCount = workspace.pendingOutboxCount;
    final isTablet = AppBreakpoints.isTabletOrWider(MediaQuery.sizeOf(context).width);
    final activeBranch = workspace.activeBranch;
    final canSwitchBranch = workspace.branches.length > 1;

    final destinations = <NavigationDestination>[
      NavigationDestination(
        icon: const Icon(Icons.point_of_sale_outlined),
        selectedIcon: const Icon(Icons.point_of_sale_rounded),
        label: isMy ? 'ကောင်တာ' : 'Register',
      ),
      NavigationDestination(
        icon: Badge(
          isLabelVisible: pendingCount > 0,
          label: Text('$pendingCount'),
          child: const Icon(Icons.cloud_sync_outlined),
        ),
        selectedIcon: Badge(
          isLabelVisible: pendingCount > 0,
          label: Text('$pendingCount'),
          child: const Icon(Icons.cloud_sync_rounded),
        ),
        label: isMy ? 'အော့ဖ်လိုင်း' : 'Outbox',
      ),
      NavigationDestination(
        icon: const Icon(Icons.inventory_2_outlined),
        selectedIcon: const Icon(Icons.inventory_2_rounded),
        label: isMy ? 'လက်ကျန်စစ်' : 'Stock',
      ),
      NavigationDestination(
        icon: const Icon(Icons.insights_outlined),
        selectedIcon: const Icon(Icons.insights_rounded),
        label: isMy ? 'ဆိုင်ရှင်' : 'Owner',
      ),
      NavigationDestination(
        icon: const Icon(Icons.print_outlined),
        selectedIcon: const Icon(Icons.print_rounded),
        label: isMy ? 'ပရင်တာ' : 'Printer',
      ),
    ];

    final railDestinations = <NavigationRailDestination>[
      NavigationRailDestination(
        icon: const Icon(Icons.point_of_sale_outlined),
        selectedIcon: const Icon(Icons.point_of_sale_rounded),
        label: Text(isMy ? 'ကောင်တာ' : 'Register'),
      ),
      NavigationRailDestination(
        icon: Badge(
          isLabelVisible: pendingCount > 0,
          label: Text('$pendingCount'),
          child: const Icon(Icons.cloud_sync_outlined),
        ),
        selectedIcon: Badge(
          isLabelVisible: pendingCount > 0,
          label: Text('$pendingCount'),
          child: const Icon(Icons.cloud_sync_rounded),
        ),
        label: Text(isMy ? 'အော့ဖ်လိုင်း' : 'Outbox'),
      ),
      NavigationRailDestination(
        icon: const Icon(Icons.inventory_2_outlined),
        selectedIcon: const Icon(Icons.inventory_2_rounded),
        label: Text(isMy ? 'လက်ကျန်စစ်' : 'Stock'),
      ),
      NavigationRailDestination(
        icon: const Icon(Icons.insights_outlined),
        selectedIcon: const Icon(Icons.insights_rounded),
        label: Text(isMy ? 'ဆိုင်ရှင်' : 'Owner'),
      ),
      NavigationRailDestination(
        icon: const Icon(Icons.print_outlined),
        selectedIcon: const Icon(Icons.print_rounded),
        label: Text(isMy ? 'ပရင်တာ' : 'Printer'),
      ),
    ];

    final resolvedBranchId = _resolvedBranchId();
    final body = switch (_selectedTab) {
      0 => _RegisterTab(
        session: widget.session,
        isMy: isMy,
        onOpenOutbox: () => _selectTab(1),
        onOpenPrinter: () => _selectTab(4),
        onOpenShift: () => _openShiftSheet(context, isMy: isMy),
      ),
      1 => _OutboxTab(
        session: widget.session,
        isMy: isMy,
        activeBranchId: resolvedBranchId,
        onRequestApprovalToken: _requestManagerApprovalToken,
        onPrintInvoice: _printInvoiceFromHistory,
      ),
      2 => _StockCheckTab(
        session: widget.session,
        isMy: isMy,
        activeBranchId: resolvedBranchId,
        activeBranchName: activeBranch?.name,
        onScanBarcode: () => _scanRawBarcode(context, isMy: isMy),
      ),
      3 => OwnerDashboardScreen(
        session: widget.session,
        isMy: isMy,
        activeBranchId: resolvedBranchId.isNotEmpty ? resolvedBranchId : null,
        activeBranchName: activeBranch?.name,
        onAlertTap: (alert) => _handleOwnerAlertTap(context, alert, isMy),
      ),
      _ => _PrinterAndShopTab(
        session: widget.session,
        isMy: isMy,
        onOpenShift: () => _openShiftSheet(context, isMy: isMy),
        onOpenPinSwitch: () => _openPinSwitchSheet(context, isMy: isMy),
        onOpenProfileSettings: () => _openProfileSettingsSheet(context, isMy: isMy),
      ),
    };

    final responsive = context.velaResponsive;
    final isCompactPhone = responsive.isCompactPhone;
    final showCompactAppBar = MediaQuery.sizeOf(context).width < 430;
    final subtitleText = activeBranch != null
        ? '${activeBranch.name} · ${widget.session.fullName}'
        : '${widget.session.domainCode} · ${widget.session.fullName}';

    final titleRow = Row(
      children: <Widget>[
        PosBrandMark(size: isCompactPhone ? 30 : 34, elevated: false),
        SizedBox(width: isCompactPhone ? AppSpacing.xs + 2 : AppSpacing.sm + 2),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              Row(
                mainAxisSize: MainAxisSize.min,
                children: <Widget>[
                  Flexible(
                    child: Text(
                      widget.session.shopName.isEmpty ? 'Vela POS' : widget.session.shopName,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: AppTypography.sectionTitle(
                        colors.textPrimary,
                        myanmar: isMy,
                      ).copyWith(fontSize: responsive.fontSize(16, min: 14, max: 18)),
                    ),
                  ),
                  if (canSwitchBranch) ...<Widget>[
                    const SizedBox(width: 2),
                    Icon(
                      Icons.keyboard_arrow_down_rounded,
                      size: responsive.iconSize(18),
                      color: colors.textSecondary,
                    ),
                  ],
                ],
              ),
              Text(
                subtitleText,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: AppTypography.caption(
                  colors.textMuted,
                  myanmar: isMy,
                ).copyWith(fontSize: responsive.fontSize(12, min: 11, max: 13.5)),
              ),
            ],
          ),
        ),
      ],
    );

    final double circleSize = isCompactPhone ? 34 : 38;
    final double actionIconSize = responsive.iconSize(18, min: 16, max: 21);

    return Scaffold(
      backgroundColor: colors.canvas,
      appBar: AppBar(
        toolbarHeight: isMy ? 62 : 58,
        titleSpacing: isCompactPhone ? AppSpacing.sm : NavigationToolbar.kMiddleSpacing,
        title: canSwitchBranch
            ? InkWell(
                key: const ValueKey<String>('pos-branch-switcher'),
                borderRadius: BorderRadius.circular(AppRadius.sm),
                onTap: () => _openBranchPicker(context),
                child: ConstrainedBox(
                  constraints: const BoxConstraints(minHeight: AppTouchTarget.minSize),
                  child: Align(alignment: AlignmentDirectional.centerStart, child: titleRow),
                ),
              )
            : titleRow,
        actions: <Widget>[
          IconButton(
            key: const ValueKey<String>('pos-shift-button'),
            tooltip: isMy ? 'ကောင်တာအဆိုင်း (Shift)' : 'Cashier Shift',
            constraints: const BoxConstraints(
              minWidth: AppTouchTarget.minSize,
              minHeight: AppTouchTarget.minSize,
            ),
            padding: EdgeInsets.zero,
            onPressed: () => _openShiftSheet(context, isMy: isMy),
            icon: Container(
              width: circleSize,
              height: circleSize,
              decoration: BoxDecoration(
                color: colors.surface,
                shape: BoxShape.circle,
                border: Border.all(
                  color: highContrast ? colors.controlBorder : colors.border,
                  width: 1,
                ),
              ),
              alignment: Alignment.center,
              child: Icon(Icons.point_of_sale_rounded, size: actionIconSize, color: colors.accent),
            ),
          ),
          if (!isCompactPhone)
            IconButton(
              key: const ValueKey<String>('pos-pin-switch-button'),
              tooltip: isMy ? 'ဝန်ထမ်း PIN ပြောင်းရန်' : 'Quick Staff PIN Switch',
              constraints: const BoxConstraints(
                minWidth: AppTouchTarget.minSize,
                minHeight: AppTouchTarget.minSize,
              ),
              padding: EdgeInsets.zero,
              onPressed: () => _openPinSwitchSheet(context, isMy: isMy),
              icon: Container(
                width: circleSize,
                height: circleSize,
                decoration: BoxDecoration(
                  color: colors.surface,
                  shape: BoxShape.circle,
                  border: Border.all(
                    color: highContrast ? colors.controlBorder : colors.border,
                    width: 1,
                  ),
                ),
                alignment: Alignment.center,
                child: Icon(Icons.pin_outlined, size: actionIconSize, color: colors.textPrimary),
              ),
            ),
          if (!isCompactPhone) ...<Widget>[
            _ConnectivityChip(
              isOffline: connectivity.isOffline,
              isMy: isMy,
              compact: showCompactAppBar,
            ),
            const SizedBox(width: AppSpacing.xs),
          ],
          IconButton(
            key: const ValueKey<String>('pos-sync-catalog-button'),
            tooltip: isMy ? 'ကုန်ပစ္စည်း စင့်ခ်လုပ်မည်' : 'Sync catalog',
            constraints: const BoxConstraints(
              minWidth: AppTouchTarget.minSize,
              minHeight: AppTouchTarget.minSize,
            ),
            padding: EdgeInsets.zero,
            onPressed: workspace.isSyncingCatalog
                ? null
                : () => ref.read(posWorkspaceControllerProvider.notifier).syncCatalog(),
            icon: Container(
              width: circleSize,
              height: circleSize,
              decoration: BoxDecoration(
                color: colors.surface,
                shape: BoxShape.circle,
                border: Border.all(
                  color: highContrast ? colors.controlBorder : colors.border,
                  width: 1,
                ),
              ),
              alignment: Alignment.center,
              child: workspace.isSyncingCatalog
                  ? const SizedBox(
                      width: 18,
                      height: 18,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    )
                  : Icon(Icons.sync_rounded, size: actionIconSize, color: colors.textPrimary),
            ),
          ),
          IconButton(
            key: const ValueKey<String>('pos-profile-settings-button'),
            tooltip: isMy ? 'အကောင့်နှင့် ဆက်တင်များ' : 'Profile & Settings',
            constraints: const BoxConstraints(
              minWidth: AppTouchTarget.minSize,
              minHeight: AppTouchTarget.minSize,
            ),
            padding: EdgeInsets.zero,
            onPressed: () => _openProfileSettingsSheet(context, isMy: isMy),
            icon: Container(
              width: circleSize,
              height: circleSize,
              decoration: BoxDecoration(
                color: colors.accentSoft,
                shape: BoxShape.circle,
                border: Border.all(
                  color: highContrast ? colors.accent : colors.accentSoftBorder,
                  width: 1,
                ),
              ),
              alignment: Alignment.center,
              child: _staffInitials(widget.session.fullName).isNotEmpty
                  ? Text(
                      _staffInitials(widget.session.fullName),
                      style: AppTypography.label(colors.accent)
                          .copyWith(fontSize: responsive.fontSize(12.5, min: 11, max: 14)),
                    )
                  : Icon(Icons.person_rounded, size: actionIconSize, color: colors.accent),
            ),
          ),
          SizedBox(width: isCompactPhone ? 2 : AppSpacing.xs),
        ],
      ),
      body: Column(
        children: <Widget>[
          if (workspace.lastStatusMessage != null && workspace.lastStatusMessage!.isNotEmpty)
            Container(
              width: double.infinity,
              padding: const EdgeInsets.symmetric(
                horizontal: AppSpacing.lg,
                vertical: AppSpacing.xs + 3,
              ),
              decoration: BoxDecoration(
                color: colors.accentSoft,
                border: Border(bottom: BorderSide(color: colors.accentSoftBorder)),
              ),
              child: Row(
                children: <Widget>[
                  Icon(Icons.info_outline_rounded, size: 15, color: colors.accent),
                  const SizedBox(width: AppSpacing.sm),
                  Expanded(
                    child: Text(
                      workspace.lastStatusMessage!,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: AppTypography.caption(colors.accent, myanmar: isMy),
                    ),
                  ),
                ],
              ),
            ),
          Expanded(
            child: isTablet
                ? Row(
                    children: <Widget>[
                      NavigationRail(
                        selectedIndex: _selectedTab,
                        onDestinationSelected: _selectTab,
                        destinations: railDestinations,
                      ),
                      const VerticalDivider(width: 1),
                      Expanded(child: body),
                    ],
                  )
                : body,
          ),
        ],
      ),
      bottomNavigationBar: isTablet
          ? null
          : Container(
              decoration: BoxDecoration(
                color: colors.surface,
                border: Border(
                  top: BorderSide(
                    color: highContrast ? colors.controlBorder : colors.border,
                    width: 1,
                  ),
                ),
              ),
              child: NavigationBar(
                selectedIndex: _selectedTab,
                animationDuration: AppMotion.duration(context, AppMotion.normal),
                onDestinationSelected: _selectTab,
                destinations: destinations,
              ),
            ),
    );
  }
}

/// Shared opaque Indigo Ledger POS card with subtle Light ambient shadow and
/// crisp Dark Mode hairline (zero BackdropFilter, High Contrast compliant).
class _PosSurfaceCard extends StatelessWidget {
  const _PosSurfaceCard({
    required this.child,
    this.padding = const EdgeInsets.all(AppSpacing.md + 2),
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

class _ConnectivityChip extends StatelessWidget {
  const _ConnectivityChip({required this.isOffline, required this.isMy, this.compact = false});

  final bool isOffline;
  final bool isMy;
  final bool compact;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final bg = isOffline ? colors.warningSoft : colors.successSoft;
    final fg = isOffline ? colors.warning : colors.success;
    final border = isOffline ? colors.warningBorder : colors.successBorder;
    final label = isOffline
        ? (isMy ? 'အော့ဖ်လိုင်း' : 'Offline')
        : (isMy ? 'အွန်လိုင်း' : 'Online');
    return Semantics(
      label: label,
      child: Container(
        padding: EdgeInsets.symmetric(horizontal: compact ? 8 : AppSpacing.sm + 2, vertical: 5),
        decoration: BoxDecoration(
          color: bg,
          borderRadius: BorderRadius.circular(AppRadius.pill),
          border: Border.all(color: border),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            Icon(
              isOffline ? Icons.cloud_off_rounded : Icons.cloud_done_rounded,
              size: 14,
              color: fg,
            ),
            if (!compact) ...<Widget>[
              const SizedBox(width: 4),
              Text(label, style: AppTypography.label(fg, myanmar: isMy)),
            ],
          ],
        ),
      ),
    );
  }
}

/// Modal searchable picker for attaching a Walk-In, Contractor, or Vela Member Pass customer.
Future<void> _showCustomerPickerSheet(
  BuildContext context, {
  required WidgetRef ref,
  required StaffSession session,
  required bool isMy,
}) {
  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    sheetAnimationStyle: AppMotion.sheetAnimationStyle(context),
    builder: (_) => _CustomerPickerSheet(session: session, isMy: isMy),
  );
}

class _CustomerPickerSheet extends ConsumerStatefulWidget {
  const _CustomerPickerSheet({required this.session, required this.isMy});

  final StaffSession session;
  final bool isMy;

  @override
  ConsumerState<_CustomerPickerSheet> createState() => _CustomerPickerSheetState();
}

class _CustomerPickerSheetState extends ConsumerState<_CustomerPickerSheet> {
  final _searchController = TextEditingController();
  String _query = '';

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final workspace = ref.watch(posWorkspaceControllerProvider);
    final selectedId = workspace.effectiveCustomer?.id;
    final matches = workspace.customers
        .where(
          (c) =>
              buildMyanmarSearchMatch(_query, <String?>[c.name, c.nameSecondary, c.code, c.phone]),
        )
        .toList(growable: false);

    return DraggableScrollableSheet(
      expand: false,
      initialChildSize: 0.78,
      maxChildSize: 0.94,
      minChildSize: 0.5,
      builder: (sheetCtx, scrollController) => Padding(
        padding: EdgeInsets.fromLTRB(
          AppSpacing.lg,
          AppSpacing.md,
          AppSpacing.lg,
          MediaQuery.viewInsetsOf(sheetCtx).bottom + AppSpacing.lg,
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: <Widget>[
            Center(
              child: Container(
                width: 36,
                height: 4,
                decoration: BoxDecoration(
                  color: colors.border,
                  borderRadius: BorderRadius.circular(AppRadius.pill),
                ),
              ),
            ),
            const SizedBox(height: AppSpacing.md),
            Row(
              children: <Widget>[
                Expanded(
                  child: Text(
                    widget.isMy ? 'ဖောက်သည် ရွေးချယ်ရန်' : 'Select Customer',
                    style: AppTypography.pageTitle(colors.textPrimary, myanmar: widget.isMy),
                  ),
                ),
                IconButton(
                  tooltip: 'Close',
                  constraints: const BoxConstraints(
                    minWidth: AppTouchTarget.minSize,
                    minHeight: AppTouchTarget.minSize,
                  ),
                  onPressed: () => Navigator.of(sheetCtx).pop(),
                  icon: const Icon(Icons.close_rounded),
                ),
              ],
            ),
            const SizedBox(height: AppSpacing.sm),
            TextField(
              key: const ValueKey<String>('pos-customer-search'),
              controller: _searchController,
              onChanged: (v) => setState(() => _query = v),
              decoration: InputDecoration(
                hintText: widget.isMy
                    ? 'အမည် / ဖုန်း / Vela ကုဒ် (CUST-...) ရှာပါ...'
                    : 'Search name, phone, or Vela Member code (CUST-...)...',
                prefixIcon: const Icon(Icons.person_search_rounded),
                suffixIcon: _query.isNotEmpty
                    ? IconButton(
                        onPressed: () {
                          _searchController.clear();
                          setState(() => _query = '');
                        },
                        icon: const Icon(Icons.clear_rounded),
                      )
                    : null,
              ),
            ),
            const SizedBox(height: AppSpacing.md),
            Expanded(
              child: matches.isEmpty
                  ? Center(
                      child: Text(
                        widget.isMy ? 'ဖောက်သည် မတွေ့ပါ။' : 'No matching customers found.',
                        style: AppTypography.body(colors.textMuted, myanmar: widget.isMy),
                      ),
                    )
                  : ListView.separated(
                      controller: scrollController,
                      itemCount: matches.length,
                      separatorBuilder: (_, _) => const SizedBox(height: AppSpacing.xs),
                      itemBuilder: (context, idx) {
                        final customer = matches[idx];
                        final isSelected = customer.id == selectedId;
                        final hasDue = MoneyFormatter.isGreaterThanZero(
                          customer.outstandingArBalance,
                        );
                        return ListTile(
                          key: ValueKey<String>('pos-customer-option-${customer.id}'),
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(AppRadius.control),
                            side: BorderSide(
                              color: isSelected ? colors.primary : colors.border,
                              width: isSelected ? 1.5 : 1,
                            ),
                          ),
                          tileColor: isSelected ? colors.accentSoft : colors.surface,
                          leading: Container(
                            width: 38,
                            height: 38,
                            decoration: BoxDecoration(
                              color: customer.isWalkIn ? colors.surfaceSubtle : colors.accentSoft,
                              shape: BoxShape.circle,
                            ),
                            alignment: Alignment.center,
                            child: Icon(
                              customer.isWalkIn
                                  ? Icons.directions_walk_rounded
                                  : Icons.person_rounded,
                              size: 19,
                              color: customer.isWalkIn ? colors.textSecondary : colors.accent,
                            ),
                          ),
                          title: Text(
                            customer.name,
                            style: AppTypography.bodyStrong(colors.textPrimary, myanmar: true),
                          ),
                          subtitle: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: <Widget>[
                              Text(
                                '${customer.code}${customer.phone != null && customer.phone!.isNotEmpty ? ' · ${customer.phone}' : ''}',
                                style: AppTypography.caption(colors.textSecondary),
                              ),
                              if (hasDue)
                                Text(
                                  'AR Due: ${MoneyFormatter.formatMoney(customer.outstandingArBalance, scale: widget.session.currencyScale, currency: widget.session.defaultCurrency)}',
                                  style: AppTypography.caption(colors.danger),
                                ),
                            ],
                          ),
                          trailing: isSelected
                              ? Icon(Icons.check_circle_rounded, color: colors.primary)
                              : null,
                          onTap: () {
                            ref
                                .read(posWorkspaceControllerProvider.notifier)
                                .selectCustomer(customer);
                            Navigator.of(sheetCtx).pop();
                          },
                        );
                      },
                    ),
            ),
          ],
        ),
      ),
    );
  }
}

class _RegisterTab extends ConsumerStatefulWidget {
  const _RegisterTab({
    required this.session,
    required this.isMy,
    required this.onOpenOutbox,
    required this.onOpenPrinter,
    required this.onOpenShift,
  });

  final StaffSession session;
  final bool isMy;
  final VoidCallback onOpenOutbox;
  final VoidCallback onOpenPrinter;
  final Future<void> Function() onOpenShift;

  @override
  ConsumerState<_RegisterTab> createState() => _RegisterTabState();
}

class _RegisterTabState extends ConsumerState<_RegisterTab> {
  final _searchController = TextEditingController();
  final _discountController = TextEditingController();
  final _tenderedController = TextEditingController();
  String _query = '';
  String? _selectedCategory;
  bool _forceOffline = false;

  @override
  void dispose() {
    _searchController.dispose();
    _discountController.dispose();
    _tenderedController.dispose();
    super.dispose();
  }

  Future<void> _openScanner() async {
    PosScanIntent? intent;
    if (GoRouter.maybeOf(context) != null) {
      intent = await context.push<PosScanIntent>(PosRoutes.scanner);
    } else {
      intent = await showBarcodeScannerSheet(context: context, isMyanmar: widget.isMy);
    }
    if (intent == null || !mounted) return;
    final feedback = await ref
        .read(posWorkspaceControllerProvider.notifier)
        .handleScannedIntent(intent);
    if (!mounted) return;
    await HapticFeedback.lightImpact();
    if (!mounted) return;
    VelaSnackBar.show(
      context,
      message: feedback.message,
      tone: VelaStatusTone.info,
      isMyanmar: widget.isMy,
    );
  }

  Future<void> _openHeldCarts() async {
    final workspace = ref.read(posWorkspaceControllerProvider);
    final branchId = workspace.activeBranchId.isNotEmpty
        ? workspace.activeBranchId
        : widget.session.branchId;
    if (branchId.isEmpty) return;
    HeldSaleRecord? resumed;
    if (GoRouter.maybeOf(context) != null) {
      resumed = await context.push<HeldSaleRecord>(
        PosRoutes.heldCarts,
        extra: HeldCartsRouteExtra(branchId: branchId),
      );
    } else {
      resumed = await showHeldCartsSheet(
        context: context,
        branchId: branchId,
        currency: widget.session.defaultCurrency,
        currencyScale: widget.session.currencyScale,
        isMyanmar: widget.isMy,
      );
    }
    if (resumed == null || !mounted) return;
    ref.read(posWorkspaceControllerProvider.notifier).resumeHeldCart(resumed);
    if (resumed.discountValue != null && resumed.discountValue!.isNotEmpty) {
      _discountController.text = resumed.discountValue!;
    } else {
      _discountController.clear();
    }
    VelaSnackBar.show(
      context,
      message: 'Resumed held cart ${resumed.saleNumber}',
      tone: VelaStatusTone.success,
      isMyanmar: widget.isMy,
    );
  }

  Future<void> _handleParkCart() async {
    final saved = await ref.read(posWorkspaceControllerProvider.notifier).parkCurrentCart();
    if (!mounted || saved == null) return;
    _discountController.clear();
    _tenderedController.clear();
    VelaSnackBar.show(
      context,
      message: 'Cart parked · ${saved.saleNumber}',
      tone: VelaStatusTone.info,
      isMyanmar: widget.isMy,
    );
  }

  Future<void> _handleCompleteSale(PosCartTotals totals) async {
    final workspace = ref.read(posWorkspaceControllerProvider);
    final tenderedRaw = _tenderedController.text.trim().isEmpty
        ? (workspace.isCreditSale ? '0' : totals.grandTotal.toString())
        : normalizeMyanmarDigits(_tenderedController.text.trim());

    OfflineQueuedSale? sale;
    try {
      sale = await ref
          .read(posWorkspaceControllerProvider.notifier)
          .completeSale(amountTenderedRaw: tenderedRaw, forceOffline: _forceOffline);
    } on CashierShiftRequiredException catch (err) {
      if (!mounted) return;
      VelaSnackBar.show(
        context,
        message: err.message,
        tone: VelaStatusTone.warning,
        isMyanmar: widget.isMy,
      );
      await widget.onOpenShift();
      return;
    } on CreditLimitOverrideRequiredException catch (err) {
      if (!mounted) return;
      final branchId = workspace.activeBranchId.isNotEmpty
          ? workspace.activeBranchId
          : widget.session.branchId;
      final approval = await showManagerPinApprovalSheet(
        context: context,
        repository: ref.read(approvalRepositoryProvider),
        branchId: branchId,
        action: ManagerApprovalAction.creditLimitOverride,
        binding: <String, String>{
          'customerId': err.customerId,
          'projectedTotalAr': err.projectedTotalAr,
        },
        title: widget.isMy ? 'အကြွေးကန့်သတ်ချက် ကျော်လွန်ခွင့်ပြုချက်' : 'Credit Limit Override',
        subtitle:
            '${err.customerName} projected AR ${err.projectedTotalAr} exceeds limit ${err.creditLimit}.',
        initialReason: 'Manager credit limit approval at Vela POS',
        isMyanmar: widget.isMy,
      );
      if (approval == null || !mounted) return;
      sale = await ref
          .read(posWorkspaceControllerProvider.notifier)
          .completeSale(
            amountTenderedRaw: tenderedRaw,
            forceOffline: _forceOffline,
            creditLimitApprovalToken: approval.approvalToken,
          );
    }

    if (!mounted || sale == null) return;
    await HapticFeedback.mediumImpact();
    if (!mounted) return;
    _discountController.clear();
    _tenderedController.clear();
    final docNo = sale.syncedInvoiceNumber ?? sale.offlineReceiptNumber;
    VelaSnackBar.show(
      context,
      message: sale.status == OfflineSaleStatus.synced
          ? 'Sale completed · $docNo'
          : 'Saved to Offline Outbox · $docNo',
      tone: sale.status == OfflineSaleStatus.synced
          ? VelaStatusTone.success
          : VelaStatusTone.warning,
      isMyanmar: widget.isMy,
    );
  }

  void _openMobileCartSheet(BuildContext context) {
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      sheetAnimationStyle: AppMotion.sheetAnimationStyle(context),
      builder: (sheetCtx) => DraggableScrollableSheet(
        expand: false,
        initialChildSize: 0.86,
        maxChildSize: 0.95,
        minChildSize: 0.55,
        builder: (_, scrollController) => _CartCheckoutPanel(
          session: widget.session,
          isMy: widget.isMy,
          discountController: _discountController,
          tenderedController: _tenderedController,
          forceOffline: _forceOffline,
          onForceOfflineChanged: (v) => setState(() => _forceOffline = v),
          onParkCart: () async {
            await _handleParkCart();
            if (sheetCtx.mounted && ref.read(posWorkspaceControllerProvider).cart.isEmpty) {
              Navigator.of(sheetCtx).pop();
            }
          },
          onCompleteSale: (totals) async {
            await _handleCompleteSale(totals);
            if (sheetCtx.mounted && ref.read(posWorkspaceControllerProvider).cart.isEmpty) {
              Navigator.of(sheetCtx).pop();
            }
          },
          scrollController: scrollController,
          showDragHandle: true,
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final highContrast = context.isHighContrast;
    final workspace = ref.watch(posWorkspaceControllerProvider);
    final activeCustomer = workspace.effectiveCustomer;

    final categories =
        workspace.catalog
            .map((item) => item.categoryName?.trim())
            .whereType<String>()
            .where((c) => c.isNotEmpty)
            .toSet()
            .toList()
          ..sort();

    final effectiveCategory = (_selectedCategory != null && categories.contains(_selectedCategory))
        ? _selectedCategory
        : null;

    final filtered = workspace.catalog
        .where((item) {
          if (effectiveCategory != null && item.categoryName?.trim() != effectiveCategory) {
            return false;
          }
          return buildMyanmarSearchMatch(_query, <String?>[
            item.name,
            item.nameSecondary,
            item.sku,
            item.barcode,
            item.categoryName,
          ]);
        })
        .toList(growable: false);

    final cartQtyByProduct = <String, String>{};
    for (final line in workspace.cart) {
      cartQtyByProduct[line.product.productId] = line.quantity;
    }

    final totals = PosCartCalculator.calculate(
      lines: workspace.cart,
      discountType: workspace.discountType,
      discountValueRaw: workspace.discountValue,
      callerMaxDiscountPercentRaw: widget.session.maxDiscountPercent,
      currencyScale: widget.session.currencyScale,
    );

    final isWide = MediaQuery.sizeOf(context).width >= 900;

    final catalogPane = Column(
      children: <Widget>[
        Padding(
          padding: const EdgeInsets.fromLTRB(
            AppSpacing.lg,
            AppSpacing.md,
            AppSpacing.lg,
            AppSpacing.xs,
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: <Widget>[
              TextField(
                key: const ValueKey<String>('pos-catalog-search'),
                controller: _searchController,
                onChanged: (v) => setState(() => _query = v),
                decoration: InputDecoration(
                  hintText: widget.isMy
                      ? 'ပစ္စည်းအမည် / SKU / Barcode ရှာဖွေပါ...'
                      : 'Search product, Myanmar name, SKU, or barcode...',
                  prefixIcon: const Icon(Icons.search_rounded),
                  suffixIcon: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: <Widget>[
                      if (_query.isNotEmpty)
                        IconButton(
                          tooltip: 'Clear search',
                          onPressed: () {
                            _searchController.clear();
                            setState(() => _query = '');
                          },
                          icon: const Icon(Icons.clear_rounded),
                        ),
                      IconButton(
                        key: const ValueKey<String>('pos-scan-barcode-button'),
                        tooltip: widget.isMy
                            ? 'Barcode / Member QR စကင်န်ဖတ်မည်'
                            : 'Scan Barcode or Member QR',
                        onPressed: _openScanner,
                        icon: Icon(Icons.qr_code_scanner_rounded, color: colors.primary),
                      ),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: AppSpacing.sm),
              SingleChildScrollView(
                scrollDirection: Axis.horizontal,
                child: Row(
                  children: <Widget>[
                    _StatusMetaPill(
                      key: const ValueKey<String>('pos-customer-picker-pill'),
                      icon: activeCustomer?.isWalkIn == false
                          ? Icons.person_rounded
                          : Icons.person_outline_rounded,
                      label: activeCustomer?.name ?? (widget.isMy ? 'Walk-in ဖောက်သည်' : 'Walk-In'),
                      fg: activeCustomer?.isWalkIn == false ? colors.accent : colors.textPrimary,
                      bg: activeCustomer?.isWalkIn == false
                          ? colors.accentSoft
                          : colors.surfaceSubtle,
                      onTap: workspace.customers.isEmpty
                          ? null
                          : () => _showCustomerPickerSheet(
                              context,
                              ref: ref,
                              session: widget.session,
                              isMy: widget.isMy,
                            ),
                    ),
                    const SizedBox(width: AppSpacing.xs + 2),
                    _StatusMetaPill(
                      key: const ValueKey<String>('pos-held-carts-pill'),
                      icon: Icons.pause_circle_outline_rounded,
                      label: widget.isMy ? 'ဆိုင်းထားသောစျေးခြင်း' : 'Held Carts',
                      fg: colors.textPrimary,
                      bg: colors.surfaceSubtle,
                      onTap: _openHeldCarts,
                    ),
                    const SizedBox(width: AppSpacing.xs + 2),
                    _StatusMetaPill(
                      icon: Icons.inventory_2_outlined,
                      label: '${workspace.catalog.length} ${widget.isMy ? 'ပစ္စည်း' : 'items'}',
                      fg: colors.textSecondary,
                      bg: colors.surfaceSubtle,
                    ),
                    const SizedBox(width: AppSpacing.xs + 2),
                    if (workspace.pendingOutboxCount > 0) ...<Widget>[
                      _StatusMetaPill(
                        icon: Icons.cloud_upload_outlined,
                        label:
                            '${workspace.pendingOutboxCount} ${widget.isMy ? 'စင့်ခ်ရန်ကျန်' : 'pending sync'}',
                        fg: colors.warning,
                        bg: colors.warningSoft,
                        onTap: widget.onOpenOutbox,
                      ),
                      const SizedBox(width: AppSpacing.xs + 2),
                    ],
                    _StatusMetaPill(
                      icon: Icons.print_outlined,
                      label: workspace.printerConfig.isConfigured
                          ? workspace.printerConfig.displayLabel
                          : (widget.isMy ? 'ပရင်တာ မချိတ်ရသေး' : 'Printer not set'),
                      fg: workspace.printerConfig.isConfigured ? colors.accent : colors.textMuted,
                      bg: workspace.printerConfig.isConfigured
                          ? colors.accentSoft
                          : colors.surfaceSubtle,
                      onTap: widget.onOpenPrinter,
                    ),
                  ],
                ),
              ),
              if (categories.length > 1) ...<Widget>[
                const SizedBox(height: AppSpacing.xs + 2),
                SingleChildScrollView(
                  scrollDirection: Axis.horizontal,
                  child: Row(
                    children: <Widget>[
                      ChoiceChip(
                        label: Text(widget.isMy ? 'အားလုံး' : 'All'),
                        selected: effectiveCategory == null,
                        showCheckmark: false,
                        onSelected: (_) => setState(() => _selectedCategory = null),
                      ),
                      for (final cat in categories) ...<Widget>[
                        const SizedBox(width: AppSpacing.xs + 2),
                        ChoiceChip(
                          label: Text(cat),
                          selected: effectiveCategory == cat,
                          showCheckmark: false,
                          onSelected: (_) => setState(() => _selectedCategory = cat),
                        ),
                      ],
                    ],
                  ),
                ),
              ],
            ],
          ),
        ),
        Expanded(
          child: filtered.isEmpty
              ? Center(
                  child: Padding(
                    padding: const EdgeInsets.all(AppSpacing.xxl),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: <Widget>[
                        Container(
                          width: 56,
                          height: 56,
                          decoration: BoxDecoration(
                            color: colors.surfaceSubtle,
                            shape: BoxShape.circle,
                          ),
                          child: Icon(
                            Icons.inventory_2_outlined,
                            size: context.velaIcon(28),
                            color: colors.textMuted,
                          ),
                        ),
                        const SizedBox(height: AppSpacing.md),
                        Text(
                          workspace.catalog.isEmpty
                              ? (widget.isMy
                                    ? 'ကုန်ပစ္စည်းစာရင်း မရှိသေးပါ။ Sync ခလုတ်နှိပ်ပါ။'
                                    : 'No synced catalog items yet. Tap Sync to load products.')
                              : (widget.isMy
                                    ? 'ရှာဖွေမှုနှင့် ကိုက်ညီသော ပစ္စည်းမတွေ့ပါ။'
                                    : 'No matching products found.'),
                          textAlign: TextAlign.center,
                          style: AppTypography.body(colors.textSecondary, myanmar: widget.isMy),
                        ),
                      ],
                    ),
                  ),
                )
              : LayoutBuilder(
                  builder: (BuildContext ctx, BoxConstraints constraints) {
                    final responsive = ctx.velaResponsive;
                    final paneWidth = constraints.maxWidth;
                    final int columns = paneWidth >= 840 ? 4 : (paneWidth >= 500 ? 3 : 2);
                    final double gridGap = responsive.isCompactPhone ? 8 : 10;
                    final double textScale = MediaQuery.textScalerOf(ctx)
                        .scale(1.0)
                        .clamp(1.0, 1.8)
                        .toDouble();
                    final double baseExtent = widget.isMy
                        ? 234
                        : (responsive.isCompactPhone ? 214 : 218);
                    final double mainAxisExtent = (baseExtent * textScale).ceilToDouble();

                    return GridView.builder(
                      key: const ValueKey<String>('pos-catalog-grid'),
                      padding: EdgeInsets.fromLTRB(
                        responsive.pagePadding,
                        AppSpacing.sm,
                        responsive.pagePadding,
                        AppSpacing.xxl,
                      ),
                      gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
                        crossAxisCount: columns,
                        crossAxisSpacing: gridGap,
                        mainAxisSpacing: gridGap,
                        mainAxisExtent: mainAxisExtent,
                      ),
                      itemCount: filtered.length,
                      itemBuilder: (context, index) {
                        final item = filtered[index];
                        final stockDec = MoneyFormatter.parseOrZero(item.availableStock);
                        final isLow = stockDec <= Decimal.zero;
                        final inCartQty = cartQtyByProduct[item.productId];
                        final double cardPad = responsive.isCompactPhone ? 10 : 12;

                        return _PosSurfaceCard(
                          padding: EdgeInsets.all(cardPad),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: <Widget>[
                              Row(
                                children: <Widget>[
                                  ExcludeSemantics(
                                    child: Container(
                                      width: responsive.isCompactPhone ? 28 : 32,
                                      height: responsive.isCompactPhone ? 28 : 32,
                                      decoration: BoxDecoration(
                                        color: inCartQty != null
                                            ? colors.accentSoft
                                            : (isLow ? colors.dangerSoft : colors.surfaceSubtle),
                                        borderRadius: BorderRadius.circular(AppRadius.xs),
                                      ),
                                      alignment: Alignment.center,
                                      child: Icon(
                                        inCartQty != null
                                            ? Icons.shopping_bag_rounded
                                            : Icons.inventory_2_outlined,
                                        size: responsive.iconSize(16, min: 14, max: 19),
                                        color: inCartQty != null
                                            ? colors.accent
                                            : (isLow ? colors.danger : colors.textSecondary),
                                      ),
                                    ),
                                  ),
                                  const SizedBox(width: AppSpacing.xs),
                                  Expanded(
                                    child: Align(
                                      alignment: AlignmentDirectional.centerEnd,
                                      child: Container(
                                        padding: const EdgeInsets.symmetric(
                                          horizontal: 6,
                                          vertical: 2,
                                        ),
                                        decoration: BoxDecoration(
                                          color: isLow ? colors.dangerSoft : colors.successSoft,
                                          borderRadius: BorderRadius.circular(AppRadius.pill),
                                        ),
                                        child: Text(
                                          '${item.availableStock} ${item.baseUnitCode}',
                                          maxLines: 1,
                                          overflow: TextOverflow.ellipsis,
                                          style:
                                              AppTypography.helperText(
                                                isLow ? colors.danger : colors.success,
                                              ).copyWith(
                                                fontSize: responsive.fontSize(11, min: 10, max: 13),
                                                fontWeight: FontWeight.w600,
                                                fontFeatures: AppTypography.tabularFeatures,
                                              ),
                                        ),
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                              const SizedBox(height: AppSpacing.xs + 2),
                              Text(
                                item.name,
                                maxLines: 2,
                                overflow: TextOverflow.ellipsis,
                                style: AppTypography.bodyStrong(
                                  colors.textPrimary,
                                  myanmar: widget.isMy,
                                ).copyWith(fontSize: responsive.fontSize(13.5, min: 12, max: 15.5)),
                              ),
                              const SizedBox(height: 2),
                              Text(
                                item.sku,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: AppTypography.caption(
                                  colors.textMuted,
                                ).copyWith(fontSize: responsive.fontSize(11, min: 10.5, max: 12.5)),
                              ),
                              const Spacer(),
                              FittedBox(
                                fit: BoxFit.scaleDown,
                                alignment: AlignmentDirectional.centerStart,
                                child: Text(
                                  MoneyFormatter.formatMoney(
                                    item.defaultUnit.defaultUnitPrice,
                                    scale: widget.session.currencyScale,
                                    currency: widget.session.defaultCurrency,
                                  ),
                                  style: AppTypography.financialAmount(colors.textPrimary).copyWith(
                                    fontSize: responsive.fontSize(14.5, min: 12.5, max: 16.5),
                                  ),
                                ),
                              ),
                              const SizedBox(height: AppSpacing.xs + 2),
                              FilledButton.tonalIcon(
                                key: ValueKey<String>('pos-add-${item.productId}'),
                                onPressed: () {
                                  HapticFeedback.lightImpact();
                                  ref.read(posWorkspaceControllerProvider.notifier).addItem(item);
                                },
                                style: FilledButton.styleFrom(
                                  minimumSize: const Size.fromHeight(AppTouchTarget.minSize),
                                  padding: const EdgeInsets.symmetric(horizontal: 10),
                                  shape: AppRadius.pillShape,
                                  backgroundColor: inCartQty != null
                                      ? colors.primary
                                      : colors.accentSoft,
                                  foregroundColor: inCartQty != null
                                      ? colors.onPrimary
                                      : colors.accent,
                                ),
                                icon: Icon(Icons.add_rounded, size: responsive.iconSize(17)),
                                label: Text(
                                  inCartQty != null
                                      ? '×$inCartQty'
                                      : (widget.isMy ? 'ထည့်' : 'Add'),
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: AppTypography.buttonLabel(
                                    inCartQty != null ? colors.onPrimary : colors.accent,
                                    myanmar: widget.isMy,
                                  ).copyWith(fontSize: responsive.fontSize(13, min: 11.5, max: 15)),
                                ),
                              ),
                            ],
                          ),
                        );
                      },
                    );
                  },
                ),
        ),
      ],
    );

    if (isWide) {
      return Row(
        children: <Widget>[
          Expanded(flex: 3, child: catalogPane),
          const VerticalDivider(width: 1),
          SizedBox(
            width: 396,
            child: _CartCheckoutPanel(
              session: widget.session,
              isMy: widget.isMy,
              discountController: _discountController,
              tenderedController: _tenderedController,
              forceOffline: _forceOffline,
              onForceOfflineChanged: (v) => setState(() => _forceOffline = v),
              onParkCart: _handleParkCart,
              onCompleteSale: _handleCompleteSale,
            ),
          ),
        ],
      );
    }

    return Column(
      children: <Widget>[
        Expanded(child: catalogPane),
        if (workspace.cart.isNotEmpty)
          SafeArea(
            top: false,
            child: Padding(
              padding: const EdgeInsets.fromLTRB(
                AppSpacing.lg,
                AppSpacing.xs,
                AppSpacing.lg,
                AppSpacing.md,
              ),
              child: DecoratedBox(
                decoration: BoxDecoration(
                  color: highContrast ? colors.primary : null,
                  gradient: highContrast
                      ? null
                      : LinearGradient(
                          begin: Alignment.topLeft,
                          end: Alignment.bottomRight,
                          colors: <Color>[colors.primary, colors.primaryDeep],
                        ),
                  borderRadius: BorderRadius.circular(AppRadius.card),
                  boxShadow: highContrast
                      ? null
                      : <BoxShadow>[
                          BoxShadow(
                            color: colors.primary.withValues(alpha: 0.28),
                            blurRadius: 20,
                            offset: const Offset(0, 8),
                          ),
                        ],
                ),
                child: Padding(
                  padding: const EdgeInsets.symmetric(
                    horizontal: AppSpacing.lg,
                    vertical: AppSpacing.md,
                  ),
                  child: Row(
                    children: <Widget>[
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          mainAxisSize: MainAxisSize.min,
                          children: <Widget>[
                            Text(
                              '${workspace.cart.length} ${widget.isMy ? 'မျိုး ရွေးထားသည်' : 'item(s) in cart'}',
                              style: AppTypography.caption(colors.heroMuted, myanmar: widget.isMy),
                            ),
                            FittedBox(
                              fit: BoxFit.scaleDown,
                              alignment: AlignmentDirectional.centerStart,
                              child: Text(
                                MoneyFormatter.formatMoney(
                                  totals.grandTotal.toString(),
                                  scale: widget.session.currencyScale,
                                  currency: widget.session.defaultCurrency,
                                ),
                                style: AppTypography.pageTitle(colors.onPrimary),
                              ),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(width: AppSpacing.md),
                      FilledButton.icon(
                        key: const ValueKey<String>('pos-open-cart-button'),
                        onPressed: () => _openMobileCartSheet(context),
                        style: FilledButton.styleFrom(
                          minimumSize: const Size(132, AppTouchTarget.minSize),
                          backgroundColor: colors.onPrimary,
                          foregroundColor: colors.primaryDeep,
                          shape: AppRadius.pillShape,
                          elevation: 0,
                        ),
                        icon: const Icon(Icons.arrow_forward_rounded, size: 18),
                        label: Text(
                          widget.isMy ? 'ငွေရှင်းမည်' : 'Checkout',
                          style: AppTypography.buttonLabel(
                            colors.primaryDeep,
                            myanmar: widget.isMy,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
      ],
    );
  }
}

class _StatusMetaPill extends StatelessWidget {
  const _StatusMetaPill({
    super.key,
    required this.icon,
    required this.label,
    required this.fg,
    required this.bg,
    this.onTap,
  });

  final IconData icon;
  final String label;
  final Color fg;
  final Color bg;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final pill = Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
      decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(AppRadius.pill)),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          Icon(icon, size: 14, color: fg),
          const SizedBox(width: 5),
          Text(label, style: AppTypography.caption(fg)),
          if (onTap != null) ...<Widget>[
            const SizedBox(width: 2),
            Icon(Icons.chevron_right_rounded, size: 14, color: fg),
          ],
        ],
      ),
    );
    if (onTap == null) return pill;
    return InkWell(borderRadius: BorderRadius.circular(AppRadius.pill), onTap: onTap, child: pill);
  }
}

class _CartCheckoutPanel extends ConsumerStatefulWidget {
  const _CartCheckoutPanel({
    required this.session,
    required this.isMy,
    required this.discountController,
    required this.tenderedController,
    required this.forceOffline,
    required this.onForceOfflineChanged,
    required this.onParkCart,
    required this.onCompleteSale,
    this.scrollController,
    this.showDragHandle = false,
  });

  final StaffSession session;
  final bool isMy;
  final TextEditingController discountController;
  final TextEditingController tenderedController;
  final bool forceOffline;
  final ValueChanged<bool> onForceOfflineChanged;
  final Future<void> Function() onParkCart;
  final Future<void> Function(PosCartTotals totals) onCompleteSale;
  final ScrollController? scrollController;
  final bool showDragHandle;

  @override
  ConsumerState<_CartCheckoutPanel> createState() => _CartCheckoutPanelState();
}

class _CartCheckoutPanelState extends ConsumerState<_CartCheckoutPanel> {
  Future<void> _requestDiscountOverride(PosWorkspaceState workspace, PosCartTotals totals) async {
    final customerId = workspace.effectiveCustomer?.id ?? workspace.walkInCustomerId ?? '';
    final branchId = workspace.activeBranchId.isNotEmpty
        ? workspace.activeBranchId
        : widget.session.branchId;
    if (branchId.isEmpty || customerId.isEmpty) return;

    final result = await showDiscountOverrideSheet(
      context: context,
      repository: ref.read(approvalRepositoryProvider),
      branchId: branchId,
      customerId: customerId,
      saleId: workspace.activeParkedSaleId,
      items: workspace.cart
          .map(
            (line) => DiscountOverrideLineInput(
              productId: line.product.productId,
              unitId: line.unit.unitId,
              quantity: line.quantity,
              actualUnitPrice: line.unitPrice,
            ),
          )
          .toList(growable: false),
      invoiceDiscount:
          workspace.discountType != PosDiscountType.none &&
              workspace.discountValue.trim().isNotEmpty
          ? InvoiceDiscountPayload(
              discountType: workspace.discountType == PosDiscountType.percentage
                  ? 'PERCENTAGE'
                  : 'FIXED',
              discountValue: workspace.discountValue.trim(),
            )
          : null,
      summaryLabel:
          'Discount ${totals.effectiveDiscountPercent}% (${MoneyFormatter.formatMoney(totals.discountAmount.toString(), scale: widget.session.currencyScale, currency: widget.session.defaultCurrency)})',
      isMyanmar: widget.isMy,
    );
    if (result == null || !mounted) return;
    ref
        .read(posWorkspaceControllerProvider.notifier)
        .applyDiscountOverride(
          overrideToken: result.overrideToken,
          approvedByName: result.approvedByName,
        );
  }

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final workspace = ref.watch(posWorkspaceControllerProvider);
    final controller = ref.read(posWorkspaceControllerProvider.notifier);
    final activeCustomer = workspace.effectiveCustomer;
    final totals = PosCartCalculator.calculate(
      lines: workspace.cart,
      discountType: workspace.discountType,
      discountValueRaw: workspace.discountValue,
      callerMaxDiscountPercentRaw: widget.session.maxDiscountPercent,
      currencyScale: widget.session.currencyScale,
    );
    final tenderedRaw = normalizeMyanmarDigits(widget.tenderedController.text.trim());
    final effectivePaidRaw = workspace.splitTenders.isNotEmpty
        ? workspace.splitTendersTotal.toString()
        : (tenderedRaw.isEmpty
              ? (workspace.isCreditSale ? '0' : totals.grandTotal.toString())
              : tenderedRaw);
    final changeDue = PosCartCalculator.calculateChangeDue(
      grandTotal: totals.grandTotal,
      amountTenderedRaw: effectivePaidRaw,
    );
    final remainingDue = totals.grandTotal - MoneyFormatter.parseOrZero(effectivePaidRaw);
    final blockedByDiscount = totals.exceedsRoleDiscountCap && !workspace.hasDiscountOverride;

    return Column(
      children: <Widget>[
        Expanded(
          child: ListView(
            key: const ValueKey<String>('pos-cart-scroll-view'),
            controller: widget.scrollController,
            padding: const EdgeInsets.fromLTRB(
              AppSpacing.lg,
              AppSpacing.lg,
              AppSpacing.lg,
              AppSpacing.md,
            ),
            children: <Widget>[
              if (widget.showDragHandle) ...<Widget>[
                Center(
                  child: Container(
                    width: 36,
                    height: 4,
                    margin: const EdgeInsets.only(bottom: AppSpacing.md),
                    decoration: BoxDecoration(
                      color: colors.border,
                      borderRadius: BorderRadius.circular(AppRadius.pill),
                    ),
                  ),
                ),
              ],
              Row(
                children: <Widget>[
                  Expanded(
                    child: Text(
                      widget.isMy
                          ? 'ငွေရှင်းခြင်း (${workspace.cart.length})'
                          : 'Current Cart (${workspace.cart.length})',
                      style: AppTypography.sectionTitle(colors.textPrimary, myanmar: widget.isMy),
                    ),
                  ),
                  if (workspace.cart.isNotEmpty) ...<Widget>[
                    TextButton.icon(
                      key: const ValueKey<String>('pos-park-cart-button'),
                      onPressed: workspace.isParkingCart ? null : widget.onParkCart,
                      style: TextButton.styleFrom(
                        minimumSize: const Size(AppTouchTarget.minSize, AppTouchTarget.minSize),
                      ),
                      icon: const Icon(Icons.pause_circle_outline_rounded, size: 17),
                      label: Text(widget.isMy ? 'ဆိုင်းထား' : 'Hold'),
                    ),
                    TextButton(
                      onPressed: controller.clearCart,
                      style: TextButton.styleFrom(
                        minimumSize: const Size(AppTouchTarget.minSize, AppTouchTarget.minSize),
                      ),
                      child: Text(widget.isMy ? 'ရှင်းမည်' : 'Clear'),
                    ),
                  ],
                ],
              ),
              if (workspace.customers.isNotEmpty) ...<Widget>[
                const SizedBox(height: AppSpacing.xs),
                InkWell(
                  borderRadius: BorderRadius.circular(AppRadius.control),
                  onTap: () => _showCustomerPickerSheet(
                    context,
                    ref: ref,
                    session: widget.session,
                    isMy: widget.isMy,
                  ),
                  child: Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: AppSpacing.md,
                      vertical: AppSpacing.sm + 2,
                    ),
                    decoration: BoxDecoration(
                      color: colors.surfaceSubtle,
                      borderRadius: BorderRadius.circular(AppRadius.control),
                    ),
                    child: Row(
                      children: <Widget>[
                        Icon(
                          activeCustomer?.isWalkIn == false
                              ? Icons.person_rounded
                              : Icons.directions_walk_rounded,
                          size: 18,
                          color: colors.accent,
                        ),
                        const SizedBox(width: AppSpacing.sm),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: <Widget>[
                              Text(
                                activeCustomer?.name ?? 'Walk-In Customer',
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: AppTypography.bodyStrong(colors.textPrimary, myanmar: true),
                              ),
                              if (activeCustomer != null)
                                Text(
                                  '${activeCustomer.code}${activeCustomer.phone != null && activeCustomer.phone!.isNotEmpty ? ' · ${activeCustomer.phone}' : ''}',
                                  style: AppTypography.caption(colors.textMuted),
                                ),
                            ],
                          ),
                        ),
                        Text(
                          widget.isMy ? 'ပြောင်း' : 'Change',
                          style: AppTypography.label(colors.accent, myanmar: widget.isMy),
                        ),
                      ],
                    ),
                  ),
                ),
              ],
              const SizedBox(height: AppSpacing.sm),
              if (workspace.cart.isEmpty)
                Padding(
                  padding: const EdgeInsets.symmetric(vertical: AppSpacing.xxxl),
                  child: Column(
                    children: <Widget>[
                      Icon(Icons.shopping_cart_outlined, size: 36, color: colors.textMuted),
                      const SizedBox(height: AppSpacing.sm),
                      Text(
                        widget.isMy
                            ? 'ကုန်ပစ္စည်းများ ရွေးချယ်ထည့်သွင်းပါ။'
                            : 'Add products from the catalog to start a sale.',
                        textAlign: TextAlign.center,
                        style: AppTypography.body(colors.textMuted, myanmar: widget.isMy),
                      ),
                    ],
                  ),
                )
              else ...<Widget>[
                for (var i = 0; i < workspace.cart.length; i++) ...<Widget>[
                  _CartLineTile(
                    index: i,
                    line: workspace.cart[i],
                    lineTotal: totals.lineTotals[i],
                    session: widget.session,
                    isMy: widget.isMy,
                  ),
                  const SizedBox(height: AppSpacing.sm),
                ],
                const Divider(height: AppSpacing.xl),
                Text(
                  widget.isMy ? 'လျှော့စျေး (Discount)' : 'Invoice Discount',
                  style: AppTypography.label(colors.textSecondary, myanmar: widget.isMy),
                ),
                const SizedBox(height: AppSpacing.xs),
                SegmentedButton<PosDiscountType>(
                  segments: const <ButtonSegment<PosDiscountType>>[
                    ButtonSegment(value: PosDiscountType.none, label: Text('None')),
                    ButtonSegment(value: PosDiscountType.fixed, label: Text('Fixed')),
                    ButtonSegment(value: PosDiscountType.percentage, label: Text('%')),
                  ],
                  selected: <PosDiscountType>{workspace.discountType},
                  onSelectionChanged: (set) {
                    final nextType = set.first;
                    controller.setDiscount(
                      type: nextType,
                      value: nextType == PosDiscountType.none
                          ? ''
                          : widget.discountController.text.trim(),
                    );
                  },
                ),
                if (workspace.discountType != PosDiscountType.none) ...<Widget>[
                  const SizedBox(height: AppSpacing.sm),
                  TextField(
                    key: const ValueKey<String>('pos-discount-input'),
                    controller: widget.discountController,
                    keyboardType: const TextInputType.numberWithOptions(decimal: true),
                    onChanged: (v) => controller.setDiscount(
                      type: workspace.discountType,
                      value: normalizeMyanmarDigits(v.trim()),
                    ),
                    decoration: InputDecoration(
                      labelText: workspace.discountType == PosDiscountType.percentage
                          ? 'Discount % (max ${widget.session.maxDiscountPercent}%)'
                          : 'Discount Amount (${widget.session.defaultCurrency})',
                    ),
                  ),
                ],
                if (totals.exceedsRoleDiscountCap) ...<Widget>[
                  const SizedBox(height: AppSpacing.sm),
                  if (workspace.hasDiscountOverride)
                    Container(
                      padding: const EdgeInsets.all(AppSpacing.sm + 2),
                      decoration: BoxDecoration(
                        color: colors.successSoft,
                        borderRadius: BorderRadius.circular(AppRadius.control),
                      ),
                      child: Row(
                        children: <Widget>[
                          Icon(Icons.verified_user_rounded, size: 18, color: colors.success),
                          const SizedBox(width: AppSpacing.sm),
                          Expanded(
                            child: Text(
                              'Manager override approved by ${workspace.activeDiscountApprovedBy ?? 'Manager'}',
                              style: AppTypography.caption(colors.success),
                            ),
                          ),
                        ],
                      ),
                    )
                  else
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: <Widget>[
                        Text(
                          'Discount ${totals.effectiveDiscountPercent}% exceeds role limit ${widget.session.maxDiscountPercent}%.',
                          style: AppTypography.caption(colors.danger),
                        ),
                        const SizedBox(height: AppSpacing.xs),
                        OutlinedButton.icon(
                          key: const ValueKey<String>('pos-request-discount-override-button'),
                          onPressed: () => _requestDiscountOverride(workspace, totals),
                          style: OutlinedButton.styleFrom(
                            minimumSize: const Size.fromHeight(AppTouchTarget.minSize),
                            shape: AppRadius.pillShape,
                          ),
                          icon: const Icon(Icons.admin_panel_settings_outlined, size: 18),
                          label: Text(
                            widget.isMy
                                ? 'မန်နေဂျာ PIN ခွင့်ပြုချက်တောင်းမည်'
                                : 'Request Manager PIN Override',
                          ),
                        ),
                      ],
                    ),
                ],
                const SizedBox(height: AppSpacing.md),
                Row(
                  children: <Widget>[
                    Expanded(
                      child: Text(
                        widget.isMy ? 'ငွေပေးချေမှု နည်းလမ်း' : 'Payment Method',
                        style: AppTypography.label(colors.textSecondary, myanmar: widget.isMy),
                      ),
                    ),
                    if (workspace.splitTenders.isNotEmpty)
                      TextButton(
                        onPressed: controller.clearSplitTenders,
                        child: Text(widget.isMy ? 'ခွဲငွေရှင်း' : 'Clear Split'),
                      ),
                  ],
                ),
                const SizedBox(height: AppSpacing.xs),
                Wrap(
                  spacing: AppSpacing.xs,
                  runSpacing: AppSpacing.xs,
                  children: PosPaymentMethod.values
                      .map(
                        (method) => ChoiceChip(
                          label: Text(method.label),
                          selected: workspace.paymentMethod == method,
                          onSelected: (_) => controller.setPaymentMethod(method),
                        ),
                      )
                      .toList(growable: false),
                ),
                if (workspace.splitTenders.isNotEmpty) ...<Widget>[
                  const SizedBox(height: AppSpacing.sm),
                  Wrap(
                    spacing: AppSpacing.xs,
                    runSpacing: AppSpacing.xs,
                    children: <Widget>[
                      for (var i = 0; i < workspace.splitTenders.length; i++)
                        InputChip(
                          label: Text(
                            '${workspace.splitTenders[i].paymentMethod.label}: ${MoneyFormatter.formatMoney(workspace.splitTenders[i].amount, scale: widget.session.currencyScale, currency: widget.session.defaultCurrency)}',
                            style: AppTypography.caption(colors.textPrimary),
                          ),
                          onDeleted: () => controller.removeSplitTenderAt(i),
                        ),
                    ],
                  ),
                ],
                const SizedBox(height: AppSpacing.md),
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: <Widget>[
                    Expanded(
                      child: TextField(
                        key: const ValueKey<String>('pos-tendered-input'),
                        controller: widget.tenderedController,
                        keyboardType: const TextInputType.numberWithOptions(decimal: true),
                        onChanged: (_) => setState(() {}),
                        decoration: InputDecoration(
                          labelText: widget.isMy ? 'ပေးငွေ (Amount Tendered)' : 'Amount Tendered',
                          hintText: remainingDue > Decimal.zero
                              ? remainingDue.toString()
                              : totals.grandTotal.toString(),
                          prefixIcon: const Icon(Icons.payments_outlined),
                        ),
                      ),
                    ),
                    const SizedBox(width: AppSpacing.xs),
                    OutlinedButton(
                      key: const ValueKey<String>('pos-add-split-tender-button'),
                      onPressed: () {
                        final amtRaw = normalizeMyanmarDigits(
                          widget.tenderedController.text.trim(),
                        );
                        final amt = MoneyFormatter.tryParse(amtRaw);
                        if (amt == null || amt <= Decimal.zero) return;
                        controller.addSplitTender(
                          PosPaymentTender(
                            paymentMethod: workspace.paymentMethod,
                            amount: amt.toString(),
                          ),
                        );
                        widget.tenderedController.clear();
                        setState(() {});
                      },
                      style: OutlinedButton.styleFrom(
                        minimumSize: const Size(74, 54),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(AppRadius.control),
                        ),
                      ),
                      child: Text(widget.isMy ? '+ ခွဲပေး' : '+ Split'),
                    ),
                  ],
                ),
                if (workspace.canUseCreditSale) ...<Widget>[
                  const SizedBox(height: AppSpacing.xs),
                  SwitchListTile(
                    key: const ValueKey<String>('pos-credit-sale-switch'),
                    contentPadding: EdgeInsets.zero,
                    value: workspace.isCreditSale,
                    onChanged: controller.setCreditSale,
                    title: Text(
                      widget.isMy ? 'အကြွေးအရောင်း (Credit / AR)' : 'Credit Sale (Account AR)',
                      style: AppTypography.body(colors.textPrimary, myanmar: widget.isMy),
                    ),
                    subtitle: Text(
                      widget.isMy
                          ? 'ကျန်ငွေကို ဖောက်သည်အကြွေးစာရင်းသို့ ထည့်မည်'
                          : 'Record unpaid balance on customer credit account',
                      style: AppTypography.caption(colors.textMuted, myanmar: widget.isMy),
                    ),
                  ),
                ],
                if (workspace.paymentMethod == PosPaymentMethod.cash) ...<Widget>[
                  const SizedBox(height: AppSpacing.xs + 2),
                  Wrap(
                    spacing: AppSpacing.xs,
                    runSpacing: AppSpacing.xs,
                    children: <Widget>[
                      ActionChip(
                        label: Text(widget.isMy ? 'အတိအကျ' : 'Exact'),
                        onPressed: () {
                          widget.tenderedController.text = totals.grandTotal.toString();
                          setState(() {});
                        },
                      ),
                      ActionChip(
                        label: const Text('+10,000'),
                        onPressed: () {
                          final base =
                              MoneyFormatter.tryParse(
                                normalizeMyanmarDigits(widget.tenderedController.text.trim()),
                              ) ??
                              totals.grandTotal;
                          widget.tenderedController.text = (base + Decimal.fromInt(10000))
                              .toString();
                          setState(() {});
                        },
                      ),
                      ActionChip(
                        label: const Text('+50,000'),
                        onPressed: () {
                          final base =
                              MoneyFormatter.tryParse(
                                normalizeMyanmarDigits(widget.tenderedController.text.trim()),
                              ) ??
                              totals.grandTotal;
                          widget.tenderedController.text = (base + Decimal.fromInt(50000))
                              .toString();
                          setState(() {});
                        },
                      ),
                    ],
                  ),
                ],
                if (!kReleaseMode) ...<Widget>[
                  const SizedBox(height: AppSpacing.sm),
                  SwitchListTile(
                    key: const ValueKey<String>('pos-force-offline-switch'),
                    contentPadding: EdgeInsets.zero,
                    value: widget.forceOffline,
                    onChanged: widget.onForceOfflineChanged,
                    title: Text(
                      widget.isMy
                          ? 'အော့ဖ်လိုင်းတန်းစီ (Force Offline)'
                          : 'Queue Offline (Test Mode)',
                      style: AppTypography.body(colors.textPrimary, myanmar: widget.isMy),
                    ),
                  ),
                ],
              ],
            ],
          ),
        ),
        if (workspace.cart.isNotEmpty)
          SafeArea(
            top: false,
            child: Container(
              padding: const EdgeInsets.fromLTRB(
                AppSpacing.lg,
                AppSpacing.sm,
                AppSpacing.lg,
                AppSpacing.md,
              ),
              decoration: BoxDecoration(
                color: colors.surface,
                border: Border(top: BorderSide(color: colors.border)),
              ),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: <Widget>[
                  Container(
                    padding: const EdgeInsets.all(AppSpacing.md),
                    decoration: BoxDecoration(
                      color: colors.surfaceSubtle,
                      borderRadius: BorderRadius.circular(AppRadius.control),
                    ),
                    child: Column(
                      children: <Widget>[
                        _TotalRow(
                          label: widget.isMy ? 'စုစုပေါင်း' : 'Subtotal',
                          value: MoneyFormatter.formatMoney(
                            totals.subtotal.toString(),
                            scale: widget.session.currencyScale,
                            currency: widget.session.defaultCurrency,
                          ),
                        ),
                        if (totals.discountAmount > Decimal.zero)
                          _TotalRow(
                            label: widget.isMy ? 'လျှော့စျေး' : 'Discount',
                            value:
                                '-${MoneyFormatter.formatMoney(totals.discountAmount.toString(), scale: widget.session.currencyScale, currency: widget.session.defaultCurrency)}',
                            valueColor: colors.warning,
                          ),
                        if (totals.taxAmount > Decimal.zero)
                          _TotalRow(
                            label: widget.isMy ? 'အခွန်' : 'Tax',
                            value: MoneyFormatter.formatMoney(
                              totals.taxAmount.toString(),
                              scale: widget.session.currencyScale,
                              currency: widget.session.defaultCurrency,
                            ),
                          ),
                        const Divider(height: AppSpacing.md),
                        _TotalRow(
                          label: widget.isMy ? 'ကျသင့်ငွေ' : 'Grand Total',
                          value: MoneyFormatter.formatMoney(
                            totals.grandTotal.toString(),
                            scale: widget.session.currencyScale,
                            currency: widget.session.defaultCurrency,
                          ),
                          strong: true,
                        ),
                        if (changeDue > Decimal.zero) ...<Widget>[
                          const SizedBox(height: 2),
                          _TotalRow(
                            label: widget.isMy ? 'ပြန်အမ်းငွေ' : 'Change Due',
                            value: MoneyFormatter.formatMoney(
                              changeDue.toString(),
                              scale: widget.session.currencyScale,
                              currency: widget.session.defaultCurrency,
                            ),
                            valueColor: colors.success,
                          ),
                        ],
                      ],
                    ),
                  ),
                  const SizedBox(height: AppSpacing.md),
                  FilledButton.icon(
                    key: const ValueKey<String>('pos-complete-sale-button'),
                    onPressed: (workspace.isCheckingOut || blockedByDiscount)
                        ? null
                        : () => widget.onCompleteSale(totals),
                    style: FilledButton.styleFrom(
                      minimumSize: const Size.fromHeight(52),
                      shape: AppRadius.pillShape,
                    ),
                    icon: workspace.isCheckingOut
                        ? const SizedBox(
                            width: 18,
                            height: 18,
                            child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                          )
                        : const Icon(Icons.check_circle_outline_rounded),
                    label: Text(
                      widget.isMy ? 'အရောင်းအတည်ပြုမည်' : 'Complete Sale',
                      style: AppTypography.buttonLabel(colors.onPrimary, myanmar: widget.isMy),
                    ),
                  ),
                ],
              ),
            ),
          ),
      ],
    );
  }
}

class _CartLineTile extends ConsumerWidget {
  const _CartLineTile({
    required this.index,
    required this.line,
    required this.lineTotal,
    required this.session,
    required this.isMy,
  });

  final int index;
  final PosCartLine line;
  final Decimal lineTotal;
  final StaffSession session;
  final bool isMy;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final colors = context.appColors;
    final controller = ref.read(posWorkspaceControllerProvider.notifier);
    final qtyDec = MoneyFormatter.parseOrZero(line.quantity);

    return _PosSurfaceCard(
      padding: const EdgeInsets.all(AppSpacing.md),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Row(
            children: <Widget>[
              Expanded(
                child: Text(
                  line.product.name,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: AppTypography.bodyStrong(colors.textPrimary, myanmar: isMy),
                ),
              ),
              const SizedBox(width: AppSpacing.sm),
              Text(
                MoneyFormatter.formatMoney(
                  lineTotal.toString(),
                  scale: session.currencyScale,
                  currency: session.defaultCurrency,
                ),
                style: AppTypography.financialAmount(colors.primary),
              ),
            ],
          ),
          const SizedBox(height: AppSpacing.xs),
          Row(
            children: <Widget>[
              if (line.product.units.length > 1)
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10),
                  decoration: BoxDecoration(
                    color: colors.surfaceSubtle,
                    borderRadius: BorderRadius.circular(AppRadius.pill),
                  ),
                  child: DropdownButton<String>(
                    value: line.unit.unitId,
                    isDense: true,
                    underline: const SizedBox.shrink(),
                    items: line.product.units
                        .map(
                          (u) => DropdownMenuItem<String>(value: u.unitId, child: Text(u.unitCode)),
                        )
                        .toList(growable: false),
                    onChanged: (nextId) {
                      if (nextId == null) return;
                      final chosen = line.product.units.firstWhere((u) => u.unitId == nextId);
                      controller.selectLineUnit(index, chosen);
                    },
                  ),
                )
              else
                Text(
                  '${MoneyFormatter.formatMoney(line.unitPrice, scale: session.currencyScale, currency: session.defaultCurrency)} / ${line.unit.unitCode}',
                  style: AppTypography.caption(colors.textMuted),
                ),
              const Spacer(),
              IconButton(
                tooltip: 'Decrease quantity',
                constraints: const BoxConstraints(
                  minWidth: AppTouchTarget.minSize,
                  minHeight: AppTouchTarget.minSize,
                ),
                onPressed: () =>
                    controller.updateLineQuantity(index, (qtyDec - Decimal.one).toString()),
                icon: const Icon(Icons.remove_circle_outline_rounded),
              ),
              Text(line.quantity, style: AppTypography.bodyStrong(colors.textPrimary)),
              IconButton(
                tooltip: 'Increase quantity',
                constraints: const BoxConstraints(
                  minWidth: AppTouchTarget.minSize,
                  minHeight: AppTouchTarget.minSize,
                ),
                onPressed: () =>
                    controller.updateLineQuantity(index, (qtyDec + Decimal.one).toString()),
                icon: const Icon(Icons.add_circle_outline_rounded),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class _TotalRow extends StatelessWidget {
  const _TotalRow({required this.label, required this.value, this.strong = false, this.valueColor});

  final String label;
  final String value;
  final bool strong;
  final Color? valueColor;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 2),
      child: Row(
        children: <Widget>[
          Expanded(
            child: Text(
              label,
              style: strong
                  ? AppTypography.sectionTitle(colors.textPrimary)
                  : AppTypography.body(colors.textSecondary),
            ),
          ),
          Text(
            value,
            style: strong
                ? AppTypography.sectionTitle(valueColor ?? colors.textPrimary)
                : AppTypography.bodyStrong(valueColor ?? colors.textPrimary),
          ),
        ],
      ),
    );
  }
}

class _OutboxTab extends ConsumerStatefulWidget {
  const _OutboxTab({
    required this.session,
    required this.isMy,
    required this.activeBranchId,
    required this.onRequestApprovalToken,
    required this.onPrintInvoice,
  });

  final StaffSession session;
  final bool isMy;
  final String activeBranchId;
  final SalesHistoryApprovalCallback onRequestApprovalToken;
  final SalesHistoryPrintCallback onPrintInvoice;

  @override
  ConsumerState<_OutboxTab> createState() => _OutboxTabState();
}

class _OutboxTabState extends ConsumerState<_OutboxTab> {
  int _section = 0;

  @override
  Widget build(BuildContext context) {
    final session = widget.session;
    final isMy = widget.isMy;
    final colors = context.appColors;
    final highContrast = context.isHighContrast;
    final workspace = ref.watch(posWorkspaceControllerProvider);
    final controller = ref.read(posWorkspaceControllerProvider.notifier);
    final hasPending = workspace.pendingOutboxCount > 0;
    final syncedCount = workspace.outbox.length - workspace.pendingOutboxCount;
    final startColor = hasPending ? colors.primary : colors.heroSettledStart;
    final endColor = hasPending ? colors.primaryDeep : colors.heroSettledEnd;

    return Column(
      children: <Widget>[
        Padding(
          padding: const EdgeInsets.fromLTRB(
            AppSpacing.lg,
            AppSpacing.md,
            AppSpacing.lg,
            AppSpacing.xs,
          ),
          child: SizedBox(
            width: double.infinity,
            child: SegmentedButton<int>(
              key: const ValueKey<String>('pos-outbox-mode-toggle'),
              segments: <ButtonSegment<int>>[
                ButtonSegment<int>(
                  value: 0,
                  icon: const Icon(Icons.cloud_sync_outlined, size: 17),
                  label: Text(
                    isMy ? 'အော့ဖ်လိုင်း (${workspace.outbox.length})' : 'Offline Outbox',
                  ),
                ),
                ButtonSegment<int>(
                  value: 1,
                  icon: const Icon(Icons.receipt_long_outlined, size: 17),
                  label: Text(isMy ? 'ဘောင်ချာနှင့် ပြန်အမ်း' : 'Invoices & Returns'),
                ),
              ],
              selected: <int>{_section},
              onSelectionChanged: (set) => setState(() => _section = set.first),
            ),
          ),
        ),
        Expanded(
          child: _section == 1
              ? SalesHistoryView(
                  session: session,
                  activeBranchId: widget.activeBranchId.isNotEmpty ? widget.activeBranchId : null,
                  isMy: isMy,
                  defaultPaperWidthMm: workspace.printerConfig.paperWidthMm,
                  onRequestApprovalToken: widget.onRequestApprovalToken,
                  onPrintInvoice: widget.onPrintInvoice,
                )
              : ListView(
                  padding: const EdgeInsets.all(AppSpacing.lg),
                  children: <Widget>[
                    DecoratedBox(
                      decoration: BoxDecoration(
                        color: highContrast ? startColor : null,
                        gradient: highContrast
                            ? null
                            : LinearGradient(
                                begin: Alignment.topLeft,
                                end: Alignment.bottomRight,
                                colors: <Color>[startColor, endColor],
                              ),
                        borderRadius: BorderRadius.circular(AppRadius.dialog),
                        boxShadow: highContrast
                            ? null
                            : <BoxShadow>[
                                BoxShadow(
                                  color: startColor.withValues(alpha: 0.24),
                                  blurRadius: 22,
                                  offset: const Offset(0, 8),
                                ),
                              ],
                      ),
                      child: Padding(
                        padding: const EdgeInsets.all(AppSpacing.lg + 2),
                        child: Row(
                          children: <Widget>[
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: <Widget>[
                                  Text(
                                    isMy ? 'အော့ဖ်လိုင်း အရောင်းတန်းစီ' : 'Offline Sync Outbox',
                                    style: AppTypography.label(colors.heroMuted, myanmar: isMy),
                                  ),
                                  const SizedBox(height: 2),
                                  Text(
                                    hasPending
                                        ? '${workspace.pendingOutboxCount} Pending'
                                        : (isMy ? 'အားလုံး စင့်ခ်ပြီး' : 'All Synced'),
                                    style: AppTypography.displayHero(
                                      colors.onPrimary,
                                      myanmar: isMy,
                                    ),
                                  ),
                                  const SizedBox(height: 2),
                                  Text(
                                    '$syncedCount synced · ${workspace.outbox.length} total receipts',
                                    style: AppTypography.caption(colors.heroMuted),
                                  ),
                                ],
                              ),
                            ),
                            const SizedBox(width: AppSpacing.md),
                            FilledButton.icon(
                              key: const ValueKey<String>('pos-sync-outbox-button'),
                              onPressed: workspace.isSyncingOutbox || !hasPending
                                  ? null
                                  : () => controller.syncOutbox(),
                              style: FilledButton.styleFrom(
                                minimumSize: const Size(124, AppTouchTarget.minSize),
                                backgroundColor: colors.onPrimary,
                                foregroundColor: startColor,
                                disabledBackgroundColor: colors.onPrimary.withValues(alpha: 0.24),
                                disabledForegroundColor: colors.onPrimary.withValues(alpha: 0.72),
                                shape: AppRadius.pillShape,
                                elevation: 0,
                              ),
                              icon: workspace.isSyncingOutbox
                                  ? SizedBox(
                                      width: 16,
                                      height: 16,
                                      child: CircularProgressIndicator(
                                        strokeWidth: 2,
                                        color: startColor,
                                      ),
                                    )
                                  : const Icon(Icons.cloud_upload_rounded, size: 18),
                              label: Text(isMy ? 'စင့်ခ်လုပ်' : 'Sync Now'),
                            ),
                          ],
                        ),
                      ),
                    ),
                    const SizedBox(height: AppSpacing.lg),
                    if (workspace.outbox.isEmpty)
                      Padding(
                        padding: const EdgeInsets.symmetric(vertical: AppSpacing.xxxl),
                        child: Text(
                          isMy ? 'အရောင်းမှတ်တမ်း မရှိသေးပါ။' : 'No counter receipts recorded yet.',
                          textAlign: TextAlign.center,
                          style: AppTypography.body(colors.textMuted, myanmar: isMy),
                        ),
                      )
                    else
                      for (final sale in workspace.outbox) ...<Widget>[
                        _PosSurfaceCard(
                          padding: const EdgeInsets.all(AppSpacing.md + 2),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: <Widget>[
                              Row(
                                crossAxisAlignment: CrossAxisAlignment.center,
                                children: <Widget>[
                                  Expanded(
                                    child: Text(
                                      sale.syncedInvoiceNumber ?? sale.offlineReceiptNumber,
                                      maxLines: 1,
                                      softWrap: false,
                                      overflow: TextOverflow.ellipsis,
                                      style: AppTypography.bodyStrong(colors.textPrimary),
                                    ),
                                  ),
                                  const SizedBox(width: AppSpacing.sm),
                                  _SaleStatusBadge(status: sale.status),
                                ],
                              ),
                              const SizedBox(height: AppSpacing.xs),
                              Text(
                                '${sale.customerName} · ${DateFormatter.formatDateTime(sale.soldAtIso)} · ${sale.paymentMethod.label} · ${sale.lines.length} line(s)',
                                style: AppTypography.caption(colors.textSecondary),
                              ),
                              if (sale.syncedInvoiceNumber != null)
                                Text(
                                  'Offline ref: ${sale.offlineReceiptNumber}',
                                  style: AppTypography.caption(colors.textMuted),
                                ),
                              if (sale.lastError != null && sale.status != OfflineSaleStatus.synced)
                                Padding(
                                  padding: const EdgeInsets.only(top: AppSpacing.xs),
                                  child: Text(
                                    sale.lastError!,
                                    maxLines: 2,
                                    overflow: TextOverflow.ellipsis,
                                    style: AppTypography.caption(colors.danger),
                                  ),
                                ),
                              const SizedBox(height: AppSpacing.md),
                              Row(
                                children: <Widget>[
                                  Expanded(
                                    child: FittedBox(
                                      fit: BoxFit.scaleDown,
                                      alignment: AlignmentDirectional.centerStart,
                                      child: Text(
                                        MoneyFormatter.formatMoney(
                                          sale.grandTotal,
                                          scale: session.currencyScale,
                                          currency: session.defaultCurrency,
                                        ),
                                        style: AppTypography.sectionTitle(colors.primary),
                                      ),
                                    ),
                                  ),
                                  const SizedBox(width: AppSpacing.sm),
                                  OutlinedButton.icon(
                                    key: ValueKey<String>(
                                      'pos-reprint-${sale.offlineReceiptNumber}',
                                    ),
                                    onPressed: () async {
                                      final res = await controller.printReceipt(sale);
                                      if (context.mounted) {
                                        ScaffoldMessenger.of(context)
                                            .showSnackBar(SnackBar(content: Text(res.message)));
                                      }
                                    },
                                    style: OutlinedButton.styleFrom(
                                      minimumSize: const Size(104, AppTouchTarget.minSize),
                                      shape: AppRadius.pillShape,
                                    ),
                                    icon: const Icon(Icons.print_rounded, size: 18),
                                    label: Text(isMy ? 'ပရင့်' : 'Print'),
                                  ),
                                ],
                              ),
                            ],
                          ),
                        ),
                        const SizedBox(height: AppSpacing.sm + 2),
                      ],
                  ],
                ),
        ),
      ],
    );
  }
}

class _SaleStatusBadge extends StatelessWidget {
  const _SaleStatusBadge({required this.status});

  final OfflineSaleStatus status;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final (label, icon, fg, bg) = switch (status) {
      OfflineSaleStatus.synced => (
        'Synced',
        Icons.check_circle_rounded,
        colors.success,
        colors.successSoft,
      ),
      OfflineSaleStatus.pending => (
        'Pending',
        Icons.schedule_rounded,
        colors.warning,
        colors.warningSoft,
      ),
      OfflineSaleStatus.failed => ('Retry', Icons.error_rounded, colors.danger, colors.dangerSoft),
    };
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

class _StockCheckTab extends ConsumerStatefulWidget {
  const _StockCheckTab({
    required this.session,
    required this.isMy,
    required this.activeBranchId,
    this.activeBranchName,
    required this.onScanBarcode,
  });

  final StaffSession session;
  final bool isMy;
  final String activeBranchId;
  final String? activeBranchName;
  final Future<String?> Function() onScanBarcode;

  @override
  ConsumerState<_StockCheckTab> createState() => _StockCheckTabState();
}

class _StockCheckTabState extends ConsumerState<_StockCheckTab> {
  final _controller = TextEditingController();
  String _query = '';
  int _section = 0;

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  Future<void> _scanForLookup() async {
    final code = await widget.onScanBarcode();
    if (code == null || code.isEmpty || !mounted) return;
    _controller.text = code;
    setState(() => _query = code);
  }

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final workspace = ref.watch(posWorkspaceControllerProvider);
    final matches = workspace.catalog
        .where(
          (item) => buildMyanmarSearchMatch(_query, <String?>[
            item.name,
            item.nameSecondary,
            item.sku,
            item.barcode,
            item.categoryName,
          ]),
        )
        .toList(growable: false);

    return Column(
      children: <Widget>[
        Padding(
          padding: const EdgeInsets.fromLTRB(
            AppSpacing.lg,
            AppSpacing.md,
            AppSpacing.lg,
            AppSpacing.xs,
          ),
          child: SizedBox(
            width: double.infinity,
            child: SegmentedButton<int>(
              key: const ValueKey<String>('pos-stock-mode-toggle'),
              segments: <ButtonSegment<int>>[
                ButtonSegment<int>(
                  value: 0,
                  icon: const Icon(Icons.search_rounded, size: 17),
                  label: Text(widget.isMy ? 'လက်ကျန်စစ်' : 'Stock Lookup'),
                ),
                ButtonSegment<int>(
                  value: 1,
                  icon: const Icon(Icons.fact_check_outlined, size: 17),
                  label: Text(widget.isMy ? 'စတော့ရေတွက်' : 'Cycle Counts'),
                ),
              ],
              selected: <int>{_section},
              onSelectionChanged: (set) => setState(() => _section = set.first),
            ),
          ),
        ),
        if (_section == 1)
          Expanded(
            child: StockCountsView(
              session: widget.session,
              activeBranchId: widget.activeBranchId,
              activeBranchName: widget.activeBranchName,
              isMy: widget.isMy,
              onScanBarcode: widget.onScanBarcode,
            ),
          )
        else ...<Widget>[
          Padding(
            padding: const EdgeInsets.fromLTRB(
              AppSpacing.lg,
              AppSpacing.sm,
              AppSpacing.lg,
              AppSpacing.md,
            ),
            child: TextField(
              key: const ValueKey<String>('pos-stock-search'),
              controller: _controller,
              onChanged: (v) => setState(() => _query = v),
              decoration: InputDecoration(
                labelText: widget.isMy
                    ? 'လက်ကျန်စစ်ဆေးရန် ရှာဖွေပါ'
                    : 'Instant Stock & Price Lookup',
                hintText: 'SKU, Barcode, or Product Name',
                prefixIcon: const Icon(Icons.search_rounded),
                suffixIcon: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: <Widget>[
                    if (_query.isNotEmpty)
                      IconButton(
                        onPressed: () {
                          _controller.clear();
                          setState(() => _query = '');
                        },
                        icon: const Icon(Icons.clear_rounded),
                      ),
                    IconButton(
                      key: const ValueKey<String>('pos-stock-scan-button'),
                      tooltip: widget.isMy ? 'Barcode စကင်န်ဖတ်မည်' : 'Scan Barcode',
                      onPressed: _scanForLookup,
                      icon: Icon(Icons.qr_code_scanner_rounded, color: colors.primary),
                    ),
                  ],
                ),
              ),
            ),
          ),
          Expanded(
            child: ListView.separated(
              padding: const EdgeInsets.fromLTRB(AppSpacing.lg, 0, AppSpacing.lg, AppSpacing.xxl),
              itemCount: matches.length,
              separatorBuilder: (_, _) => const SizedBox(height: AppSpacing.sm + 2),
              itemBuilder: (context, index) {
                final item = matches[index];
                final available = MoneyFormatter.parseOrZero(item.availableStock);
                return _PosSurfaceCard(
                  padding: const EdgeInsets.all(AppSpacing.md + 2),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: <Widget>[
                      Row(
                        children: <Widget>[
                          Expanded(
                            child: Text(
                              item.name,
                              style: AppTypography.bodyStrong(
                                colors.textPrimary,
                                myanmar: widget.isMy,
                              ),
                            ),
                          ),
                          const SizedBox(width: AppSpacing.sm),
                          Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: AppSpacing.sm + 2,
                              vertical: 5,
                            ),
                            decoration: BoxDecoration(
                              color: available > Decimal.zero
                                  ? colors.successSoft
                                  : colors.dangerSoft,
                              borderRadius: BorderRadius.circular(AppRadius.pill),
                            ),
                            child: Text(
                              '${item.availableStock} ${item.baseUnitCode}',
                              style: AppTypography.label(
                                available > Decimal.zero ? colors.success : colors.danger,
                              ).copyWith(fontFeatures: AppTypography.tabularFeatures),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: AppSpacing.xs),
                      Text(
                        'SKU: ${item.sku}${item.barcode != null ? ' · Barcode: ${item.barcode}' : ''}${item.categoryName != null && item.categoryName!.isNotEmpty ? ' · ${item.categoryName}' : ''}',
                        style: AppTypography.caption(colors.textMuted),
                      ),
                      const SizedBox(height: AppSpacing.sm),
                      Wrap(
                        spacing: AppSpacing.sm,
                        runSpacing: AppSpacing.xs,
                        children: item.units
                            .map(
                              (u) => Chip(
                                label: Text(
                                  '${u.unitCode} (×${u.factorToBase}): ${MoneyFormatter.formatMoney(u.defaultUnitPrice, scale: widget.session.currencyScale, currency: widget.session.defaultCurrency)}',
                                  style: AppTypography.caption(colors.textPrimary)
                                      .copyWith(fontFeatures: AppTypography.tabularFeatures),
                                ),
                              ),
                            )
                            .toList(growable: false),
                      ),
                    ],
                  ),
                );
              },
            ),
          ),
        ],
      ],
    );
  }
}

class _PrinterAndShopTab extends ConsumerStatefulWidget {
  const _PrinterAndShopTab({
    required this.session,
    required this.isMy,
    required this.onOpenShift,
    required this.onOpenPinSwitch,
    required this.onOpenProfileSettings,
  });

  final StaffSession session;
  final bool isMy;
  final Future<void> Function() onOpenShift;
  final Future<void> Function() onOpenPinSwitch;
  final Future<void> Function() onOpenProfileSettings;

  @override
  ConsumerState<_PrinterAndShopTab> createState() => _PrinterAndShopTabState();
}

class _PrinterAndShopTabState extends ConsumerState<_PrinterAndShopTab> {
  late ThermalPrinterConnectionType _connType;
  late TextEditingController _hostController;
  late TextEditingController _portController;
  late TextEditingController _btNameController;
  late TextEditingController _btAddressController;
  late int _paperWidthMm;
  late bool _autoOpenDrawer;
  late bool _preferBitmapForMyanmar;
  bool _isScanningBt = false;
  List<BluetoothPrinterDevice> _pairedPrinters = const <BluetoothPrinterDevice>[];

  @override
  void initState() {
    super.initState();
    final cfg = ref.read(posWorkspaceControllerProvider).printerConfig;
    _connType = cfg.connectionType;
    _hostController = TextEditingController(text: cfg.host);
    _portController = TextEditingController(text: cfg.port.toString());
    _btNameController = TextEditingController(text: cfg.bluetoothName);
    _btAddressController = TextEditingController(text: cfg.bluetoothAddress);
    _paperWidthMm = cfg.paperWidthMm;
    _autoOpenDrawer = cfg.autoOpenCashDrawer;
    _preferBitmapForMyanmar = cfg.preferBitmapForMyanmar;
  }

  @override
  void dispose() {
    _hostController.dispose();
    _portController.dispose();
    _btNameController.dispose();
    _btAddressController.dispose();
    super.dispose();
  }

  Future<void> _scanBluetoothPrinters() async {
    try {
      final permissionService = ref.read(velaPermissionServiceProvider);
      final permResult = await requestPosBluetoothPrinterPermission(
        context,
        permissionService: permissionService,
        isMy: widget.isMy,
      );
      if (!mounted) return;
      if (!permResult.isGranted && permResult.status != VelaPermissionStatus.unsupported) {
        if (!permResult.needsAppSettings) {
          VelaSnackBar.show(
            context,
            message: widget.isMy
                ? 'Bluetooth ပရင်တာရှာရန် ခွင့်ပြုချက် လိုအပ်ပါသည်။'
                : 'Bluetooth permission is required to scan paired thermal printers.',
            tone: VelaStatusTone.warning,
            isMyanmar: widget.isMy,
          );
        }
        return;
      }

      setState(() => _isScanningBt = true);
      final devices = await ref
          .read(posWorkspaceControllerProvider.notifier)
          .discoverBluetoothPrinters();
      if (!mounted) return;
      setState(() => _pairedPrinters = devices);
      if (devices.isEmpty) {
        VelaSnackBar.show(
          context,
          message: widget.isMy
              ? 'တွဲချိတ်ထားသော Bluetooth ပရင်တာ မတွေ့ပါ။ OS Settings တွင် ဦးစွာတွဲချိတ်ပါ။'
              : 'No paired Bluetooth printers found. Pair your printer in OS Settings first.',
          tone: VelaStatusTone.info,
          isMyanmar: widget.isMy,
        );
      }
    } on PlatformException catch (err) {
      if (!mounted) return;
      VelaSnackBar.show(
        context,
        message: err.message?.trim().isNotEmpty == true
            ? err.message!.trim()
            : 'Bluetooth unavailable (${err.code}). Enable Bluetooth and grant permission.',
        tone: VelaStatusTone.danger,
        isMyanmar: widget.isMy,
      );
    } catch (_) {
      if (!mounted) return;
      VelaSnackBar.show(
        context,
        message: widget.isMy
            ? 'Bluetooth ပရင်တာများ ရှာဖွေ၍မရပါ။'
            : 'Could not scan paired Bluetooth printers.',
        tone: VelaStatusTone.danger,
        isMyanmar: widget.isMy,
      );
    } finally {
      if (mounted) setState(() => _isScanningBt = false);
    }
  }

  ThermalPrinterConfig _buildConfig() {
    final parsedPort = int.tryParse(normalizeMyanmarDigits(_portController.text.trim())) ?? 9100;
    return ThermalPrinterConfig(
      connectionType: _connType,
      host: _hostController.text.trim(),
      port: parsedPort,
      bluetoothName: _btNameController.text.trim(),
      bluetoothAddress: _btAddressController.text.trim(),
      paperWidthMm: _paperWidthMm,
      autoOpenCashDrawer: _autoOpenDrawer,
      preferBitmapForMyanmar: _preferBitmapForMyanmar,
    );
  }

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final highContrast = context.isHighContrast;
    final workspace = ref.watch(posWorkspaceControllerProvider);
    final prefs = ref.watch(posPreferencesProvider);
    final activeServerUrl = ref.watch(posAppConfigProvider).apiBaseUrl;
    final owner = workspace.ownerSnapshot;
    final scale = widget.session.currencyScale;
    final currency = widget.session.defaultCurrency;

    final responsive = context.velaResponsive;
    return ListView(
      padding: EdgeInsets.zero,
      children: <Widget>[
        VelaResponsiveContainer(
          maxWidth: VelaConstants.maxShellContentWidth,
          padding: EdgeInsets.all(responsive.pagePadding),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: <Widget>[
              if (owner != null) ...<Widget>[
                DecoratedBox(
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
                    boxShadow: highContrast
                        ? null
                        : <BoxShadow>[
                            BoxShadow(
                              color: colors.primary.withValues(alpha: 0.24),
                              blurRadius: 22,
                              offset: const Offset(0, 8),
                            ),
                          ],
                  ),
                  child: Padding(
                    padding: const EdgeInsets.all(AppSpacing.lg + 2),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: <Widget>[
                        Row(
                          children: <Widget>[
                            Expanded(
                              child: Text(
                                widget.isMy ? 'ယနေ့ အရောင်းအကျဉ်းချုပ်' : 'Owner Today Snapshot',
                                style: AppTypography.label(colors.heroMuted, myanmar: widget.isMy),
                              ),
                            ),
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 3),
                              decoration: BoxDecoration(
                                color: colors.heroBadgeBg,
                                borderRadius: BorderRadius.circular(AppRadius.pill),
                              ),
                              child: Text(
                                '${owner.invoiceCount} inv',
                                style: AppTypography.label(colors.onPrimary),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: AppSpacing.xs),
                        FittedBox(
                          fit: BoxFit.scaleDown,
                          alignment: AlignmentDirectional.centerStart,
                          child: Text(
                            MoneyFormatter.formatMoney(
                              owner.netSales,
                              scale: scale,
                              currency: currency,
                            ),
                            style: AppTypography.displayHero(colors.onPrimary),
                          ),
                        ),
                        const SizedBox(height: AppSpacing.md),
                        Wrap(
                          spacing: AppSpacing.sm,
                          runSpacing: AppSpacing.xs + 2,
                          children: <Widget>[
                            _HeroStatPill(
                              label: 'Cash',
                              value: MoneyFormatter.formatMoney(
                                owner.cashSales,
                                scale: scale,
                                currency: currency,
                              ),
                            ),
                            _HeroStatPill(
                              label: 'KBZPay',
                              value: MoneyFormatter.formatMoney(
                                owner.kpaySales,
                                scale: scale,
                                currency: currency,
                              ),
                            ),
                            _HeroStatPill(
                              label: 'MMQR',
                              value: MoneyFormatter.formatMoney(
                                owner.mmqrSales,
                                scale: scale,
                                currency: currency,
                              ),
                            ),
                            _HeroStatPill(
                              label: 'Credit',
                              value: MoneyFormatter.formatMoney(
                                owner.creditSales,
                                scale: scale,
                                currency: currency,
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: AppSpacing.sm),
                        Text(
                          'Low Stock: ${owner.lowStockCount} · Out of Stock: ${owner.outOfStockCount} · Open AR: ${MoneyFormatter.formatMoney(owner.totalOpenAr, scale: scale, currency: currency)}',
                          style: AppTypography.caption(colors.heroMuted),
                        ),
                      ],
                    ),
                  ),
                ),
                const SizedBox(height: AppSpacing.md),
              ],
              _PosSurfaceCard(
                padding: const EdgeInsets.all(AppSpacing.lg),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: <Widget>[
                    Text(
                      widget.isMy
                          ? 'ဘောင်ချာ ပရင်တာ ဆက်တင် (ESC/POS)'
                          : 'Thermal Receipt Printer (ESC/POS)',
                      style: AppTypography.sectionTitle(colors.textPrimary, myanmar: widget.isMy),
                    ),
                    const SizedBox(height: AppSpacing.md),
                    SegmentedButton<ThermalPrinterConnectionType>(
                      segments: const <ButtonSegment<ThermalPrinterConnectionType>>[
                        ButtonSegment(
                          value: ThermalPrinterConnectionType.lanTcp,
                          icon: Icon(Icons.wifi_rounded),
                          label: Text('LAN (:9100)'),
                        ),
                        ButtonSegment(
                          value: ThermalPrinterConnectionType.bluetooth,
                          icon: Icon(Icons.bluetooth_rounded),
                          label: Text('Bluetooth'),
                        ),
                      ],
                      selected: <ThermalPrinterConnectionType>{_connType},
                      onSelectionChanged: (set) => setState(() => _connType = set.first),
                    ),
                    const SizedBox(height: AppSpacing.md),
                    if (_connType == ThermalPrinterConnectionType.lanTcp) ...<Widget>[
                      TextField(
                        key: const ValueKey<String>('pos-printer-host'),
                        controller: _hostController,
                        keyboardType: TextInputType.url,
                        decoration: const InputDecoration(
                          labelText: 'Printer IP Address',
                          hintText: '192.168.1.100',
                          prefixIcon: Icon(Icons.router_rounded),
                        ),
                      ),
                      const SizedBox(height: AppSpacing.sm),
                      TextField(
                        key: const ValueKey<String>('pos-printer-port'),
                        controller: _portController,
                        keyboardType: TextInputType.number,
                        decoration: const InputDecoration(
                          labelText: 'TCP Port',
                          hintText: '9100',
                          prefixIcon: Icon(Icons.settings_ethernet_rounded),
                        ),
                      ),
                    ] else ...<Widget>[
                      OutlinedButton.icon(
                        key: const ValueKey<String>('pos-bt-discover-button'),
                        onPressed: _isScanningBt ? null : _scanBluetoothPrinters,
                        style: OutlinedButton.styleFrom(
                          minimumSize: const Size.fromHeight(AppTouchTarget.minSize),
                          shape: AppRadius.pillShape,
                        ),
                        icon: _isScanningBt
                            ? const SizedBox(
                                width: 16,
                                height: 16,
                                child: CircularProgressIndicator(strokeWidth: 2),
                              )
                            : const Icon(Icons.bluetooth_searching_rounded, size: 18),
                        label: Text(
                          widget.isMy
                              ? 'တွဲထားသော Bluetooth ပရင်တာရှာမည်'
                              : 'Scan Paired Bluetooth Printers',
                        ),
                      ),
                      if (_pairedPrinters.isNotEmpty) ...<Widget>[
                        const SizedBox(height: AppSpacing.sm),
                        for (final device in _pairedPrinters)
                          ListTile(
                            dense: true,
                            shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(AppRadius.control),
                            ),
                            tileColor: colors.surfaceSubtle,
                            leading: Icon(Icons.print_outlined, color: colors.accent),
                            title: Text(
                              device.name,
                              style: AppTypography.bodyStrong(colors.textPrimary),
                            ),
                            subtitle: Text(
                              device.address,
                              style: AppTypography.caption(colors.textMuted),
                            ),
                            onTap: () {
                              _btNameController.text = device.name;
                              _btAddressController.text = device.address;
                              setState(() {});
                            },
                          ),
                      ],
                      const SizedBox(height: AppSpacing.sm),
                      TextField(
                        controller: _btNameController,
                        decoration: const InputDecoration(
                          labelText: 'Bluetooth Printer Name',
                          hintText: 'XP-58 / Sunmi InnerPrinter',
                          prefixIcon: Icon(Icons.bluetooth_connected_rounded),
                        ),
                      ),
                      const SizedBox(height: AppSpacing.sm),
                      TextField(
                        controller: _btAddressController,
                        decoration: const InputDecoration(
                          labelText: 'Bluetooth MAC / UUID',
                          hintText: '00:11:22:33:44:55',
                          prefixIcon: Icon(Icons.tag_rounded),
                        ),
                      ),
                    ],
                    const SizedBox(height: AppSpacing.md),
                    SegmentedButton<int>(
                      segments: const <ButtonSegment<int>>[
                        ButtonSegment(value: 80, label: Text('80mm (48 col)')),
                        ButtonSegment(value: 58, label: Text('58mm (32 col)')),
                      ],
                      selected: <int>{_paperWidthMm},
                      onSelectionChanged: (set) => setState(() => _paperWidthMm = set.first),
                    ),
                    const SizedBox(height: AppSpacing.sm),
                    SwitchListTile(
                      key: const ValueKey<String>('pos-bitmap-myanmar-switch'),
                      contentPadding: EdgeInsets.zero,
                      value: _preferBitmapForMyanmar,
                      onChanged: (v) => setState(() => _preferBitmapForMyanmar = v),
                      title: Text(
                        widget.isMy
                            ? 'မြန်မာစာ ဘောင်ချာ Bitmap ပရင့် (GS v 0)'
                            : 'Myanmar Unicode Bitmap Mode (GS v 0)',
                        style: AppTypography.body(colors.textPrimary, myanmar: widget.isMy),
                      ),
                      subtitle: Text(
                        widget.isMy
                            ? 'မြန်မာစာလုံးများ ပရင်တာတိုင်းတွင် ကြည်လင်စွာထွက်စေရန်'
                            : 'Rasterizes Burmese text cleanly on any 58mm/80mm thermal printer',
                        style: AppTypography.caption(colors.textMuted, myanmar: widget.isMy),
                      ),
                    ),
                    SwitchListTile(
                      contentPadding: EdgeInsets.zero,
                      value: _autoOpenDrawer,
                      onChanged: (v) => setState(() => _autoOpenDrawer = v),
                      title: Text(
                        widget.isMy
                            ? 'ငွေသားအရောင်းတွင် Cash Drawer အလိုအလျောက်ဖွင့်မည်'
                            : 'Auto-open Cash Drawer on Cash sales',
                        style: AppTypography.body(colors.textPrimary, myanmar: widget.isMy),
                      ),
                    ),
                    const SizedBox(height: AppSpacing.md),
                    Row(
                      children: <Widget>[
                        Expanded(
                          child: OutlinedButton.icon(
                            key: const ValueKey<String>('pos-save-printer-button'),
                            onPressed: () async {
                              await ref
                                  .read(posWorkspaceControllerProvider.notifier)
                                  .savePrinterConfig(_buildConfig());
                            },
                            style: OutlinedButton.styleFrom(
                              minimumSize: const Size.fromHeight(AppTouchTarget.minSize),
                              shape: AppRadius.pillShape,
                            ),
                            icon: const Icon(Icons.save_rounded),
                            label: Text(widget.isMy ? 'သိမ်းမည်' : 'Save'),
                          ),
                        ),
                        const SizedBox(width: AppSpacing.sm),
                        Expanded(
                          child: FilledButton.icon(
                            key: const ValueKey<String>('pos-test-print-button'),
                            onPressed: () async {
                              final config = _buildConfig();
                              if (config.connectionType == ThermalPrinterConnectionType.bluetooth) {
                                final permissionService = ref.read(velaPermissionServiceProvider);
                                final permResult = await requestPosBluetoothPrinterPermission(
                                  context,
                                  permissionService: permissionService,
                                  isMy: widget.isMy,
                                );
                                if (!context.mounted) return;
                                if (!permResult.isGranted &&
                                    permResult.status != VelaPermissionStatus.unsupported) {
                                  if (!permResult.needsAppSettings) {
                                    VelaSnackBar.show(
                                      context,
                                      message: widget.isMy
                                          ? 'Bluetooth ပရင်တာသို့ ပရင့်ထုတ်ရန် ခွင့်ပြုချက် လိုအပ်ပါသည်။'
                                          : 'Bluetooth permission is required to print to paired thermal printers.',
                                      tone: VelaStatusTone.warning,
                                      isMyanmar: widget.isMy,
                                    );
                                  }
                                  return;
                                }
                              }
                              final notifier = ref.read(posWorkspaceControllerProvider.notifier);
                              await notifier.savePrinterConfig(config);
                              final result = await notifier.testPrint();
                              if (context.mounted) {
                                VelaSnackBar.show(
                                  context,
                                  message: result.message,
                                  tone: result.ok ? VelaStatusTone.success : VelaStatusTone.warning,
                                  isMyanmar: widget.isMy,
                                );
                              }
                            },
                            style: FilledButton.styleFrom(
                              minimumSize: const Size.fromHeight(AppTouchTarget.minSize),
                              shape: AppRadius.pillShape,
                            ),
                            icon: const Icon(Icons.print_rounded),
                            label: Text(widget.isMy ? 'စမ်းသပ်ပရင့်' : 'Test Print'),
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
              const SizedBox(height: AppSpacing.md),
              _PosSurfaceCard(
                padding: const EdgeInsets.all(AppSpacing.lg),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: <Widget>[
                    Text(
                      widget.isMy ? 'ကောင်တာ လုပ်ငန်းများ' : 'Counter Shift & Terminal',
                      style: AppTypography.sectionTitle(colors.textPrimary, myanmar: widget.isMy),
                    ),
                    const SizedBox(height: AppSpacing.md),
                    Row(
                      children: <Widget>[
                        Expanded(
                          child: OutlinedButton.icon(
                            key: const ValueKey<String>('pos-counter-shift-card-btn'),
                            onPressed: widget.onOpenShift,
                            style: OutlinedButton.styleFrom(
                              minimumSize: const Size.fromHeight(AppTouchTarget.minSize),
                              shape: AppRadius.pillShape,
                            ),
                            icon: const Icon(Icons.point_of_sale_rounded, size: 18),
                            label: Text(widget.isMy ? 'ကောင်တာအဆိုင်း' : 'Cashier Shift'),
                          ),
                        ),
                        const SizedBox(width: AppSpacing.sm),
                        Expanded(
                          child: OutlinedButton.icon(
                            key: const ValueKey<String>('pos-counter-pin-card-btn'),
                            onPressed: widget.onOpenPinSwitch,
                            style: OutlinedButton.styleFrom(
                              minimumSize: const Size.fromHeight(AppTouchTarget.minSize),
                              shape: AppRadius.pillShape,
                            ),
                            icon: const Icon(Icons.pin_outlined, size: 18),
                            label: Text(widget.isMy ? 'PIN ပြောင်း' : 'PIN Switch'),
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
              const SizedBox(height: AppSpacing.md),
              _PosSurfaceCard(
                padding: const EdgeInsets.all(AppSpacing.lg),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: <Widget>[
                    Text(
                      widget.isMy ? 'ဝန်ထမ်းနှင့် ဆိုင်အချက်အလက်' : 'Staff & Display Preferences',
                      style: AppTypography.sectionTitle(colors.textPrimary, myanmar: widget.isMy),
                    ),
                    const SizedBox(height: AppSpacing.md),
                    InkWell(
                      key: const ValueKey<String>('pos-open-profile-settings-card'),
                      borderRadius: BorderRadius.circular(AppRadius.control),
                      onTap: widget.onOpenProfileSettings,
                      child: Container(
                        padding: const EdgeInsets.all(AppSpacing.md),
                        decoration: BoxDecoration(
                          color: colors.surfaceSubtle,
                          borderRadius: BorderRadius.circular(AppRadius.control),
                        ),
                        child: Row(
                          children: <Widget>[
                            Container(
                              width: 40,
                              height: 40,
                              decoration: BoxDecoration(
                                color: colors.accentSoft,
                                shape: BoxShape.circle,
                              ),
                              alignment: Alignment.center,
                              child: Icon(Icons.badge_outlined, size: 20, color: colors.accent),
                            ),
                            const SizedBox(width: AppSpacing.md),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: <Widget>[
                                  Text(
                                    widget.session.fullName,
                                    style: AppTypography.bodyStrong(colors.textPrimary),
                                  ),
                                  Text(
                                    widget.session.email,
                                    style: AppTypography.caption(colors.textSecondary),
                                  ),
                                  Text(
                                    '${widget.session.shopName} (${widget.session.domainCode}) · Max Discount ${widget.session.maxDiscountPercent}%',
                                    style: AppTypography.caption(colors.textMuted),
                                  ),
                                ],
                              ),
                            ),
                            Icon(Icons.chevron_right_rounded, color: colors.textSecondary),
                          ],
                        ),
                      ),
                    ),
                    const SizedBox(height: AppSpacing.sm),
                    OutlinedButton.icon(
                      key: const ValueKey<String>('pos-open-profile-settings-button'),
                      onPressed: widget.onOpenProfileSettings,
                      style: OutlinedButton.styleFrom(
                        minimumSize: const Size.fromHeight(AppTouchTarget.minSize),
                        shape: AppRadius.pillShape,
                      ),
                      icon: const Icon(Icons.manage_accounts_outlined, size: 18),
                      label: Text(
                        widget.isMy
                            ? 'ပရိုဖိုင်၊ လုံခြုံရေးနှင့် ဆက်တင်များ'
                            : 'Profile, Password, PIN & 2FA Settings',
                      ),
                    ),
                    const SizedBox(height: AppSpacing.md),
                    SegmentedButton<AppThemePreference>(
                      segments: const <ButtonSegment<AppThemePreference>>[
                        ButtonSegment(value: AppThemePreference.light, label: Text('Light')),
                        ButtonSegment(value: AppThemePreference.dark, label: Text('Dark')),
                        ButtonSegment(value: AppThemePreference.system, label: Text('System')),
                      ],
                      selected: <AppThemePreference>{prefs.themeMode},
                      onSelectionChanged: (set) =>
                          ref.read(posPreferencesProvider.notifier).setThemeMode(set.first),
                    ),
                    const SizedBox(height: AppSpacing.sm),
                    SegmentedButton<AppLocaleCode>(
                      segments: const <ButtonSegment<AppLocaleCode>>[
                        ButtonSegment(value: AppLocaleCode.en, label: Text('English')),
                        ButtonSegment(value: AppLocaleCode.my, label: Text('မြန်မာ')),
                      ],
                      selected: <AppLocaleCode>{prefs.locale},
                      onSelectionChanged: (set) =>
                          ref.read(posPreferencesProvider.notifier).setLocale(set.first),
                    ),
                    if (!kReleaseMode) ...<Widget>[
                      const SizedBox(height: AppSpacing.md),
                      OutlinedButton.icon(
                        onPressed: () => showPosDevServerSheet(context),
                        style: OutlinedButton.styleFrom(
                          minimumSize: const Size.fromHeight(AppTouchTarget.minSize),
                          shape: AppRadius.pillShape,
                        ),
                        icon: const Icon(Icons.dns_outlined, size: 18),
                        label: Text(
                          'Dev Server: $activeServerUrl',
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                    ],
                    const SizedBox(height: AppSpacing.md),
                    FilledButton.tonalIcon(
                      key: const ValueKey<String>('pos-signout-button'),
                      onPressed: () async {
                        final confirmed = await showVelaConfirmDialog(
                          context: context,
                          title: widget.isMy ? 'အကောင့်ထွက်မည်လား?' : 'Sign Out of Vela POS?',
                          message: widget.isMy
                              ? 'ဆာဗာသို့ မပို့ရသေးသော အော့ဖ်လိုင်းအရောင်းများကို စက်တွင် ထိန်းသိမ်းထားပါသည်။'
                              : 'Your session will end on this device. Any unsynced offline sales remain safely stored.',
                          confirmLabel: widget.isMy ? 'အကောင့်ထွက်မည်' : 'Sign Out',
                          tone: VelaDialogTone.danger,
                          icon: Icons.logout_rounded,
                          isMyanmar: widget.isMy,
                        );
                        if (!confirmed || !context.mounted) return;
                        await ref.read(staffAuthControllerProvider.notifier).logout();
                      },
                      style: FilledButton.styleFrom(
                        minimumSize: const Size.fromHeight(AppTouchTarget.minSize),
                        backgroundColor: colors.dangerSoft,
                        foregroundColor: colors.danger,
                        shape: AppRadius.pillShape,
                      ),
                      icon: const Icon(Icons.logout_rounded),
                      label: Text(widget.isMy ? 'အကောင့်ထွက်မည်' : 'Sign Out'),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }
}

class _HeroStatPill extends StatelessWidget {
  const _HeroStatPill({required this.label, required this.value});

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
      decoration: BoxDecoration(
        color: colors.heroBadgeBg,
        borderRadius: BorderRadius.circular(AppRadius.sm),
      ),
      child: Text(
        '$label: $value',
        style: AppTypography.caption(colors.onPrimary)
            .copyWith(fontFeatures: AppTypography.tabularFeatures),
      ),
    );
  }
}
