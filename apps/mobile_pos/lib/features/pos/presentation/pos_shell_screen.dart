import 'dart:async';

import 'package:decimal/decimal.dart';
import 'package:flutter/foundation.dart' show kReleaseMode;
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart';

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
import '../../sales_history/presentation/sales_history_screens.dart';
import '../../scanner/domain/hid_barcode_buffer.dart';
import '../../scanner/domain/scan_result_parser.dart';
import '../../scanner/presentation/barcode_scanner_sheet.dart';
import '../../scanner/presentation/pos_hardware_scanner_listener.dart';
import '../../shifts/presentation/cash_shift_screen.dart';
import '../../shifts/presentation/cash_shift_sheet.dart';
import '../../stock_counts/presentation/stock_counts_view.dart';
import '../data/sqlite_pos_local_store.dart';
import '../domain/pos_cart_calculator.dart';
import '../domain/pos_models.dart';
import '../domain/pos_permissions.dart';
import 'pos_controller.dart';
import 'pos_outbox_screen.dart';
import 'pos_sale_confirmation_dialog.dart';
import 'pos_services_view.dart';
import 'pos_settings_screens.dart';

class PosShellScreen extends ConsumerStatefulWidget {
  const PosShellScreen({super.key, required this.session, this.hidScannerClock});

  final StaffSession session;
  final HidClock? hidScannerClock;

  @override
  ConsumerState<PosShellScreen> createState() => _PosShellScreenState();
}

class _PosShellScreenState extends ConsumerState<PosShellScreen> {
  late PosNavTab _activeTab;
  final Set<PosNavTab> _mountedTabs = <PosNavTab>{};
  final ValueNotifier<String?> _stockHidScanQuery = ValueNotifier<String?>(null);

  @override
  void initState() {
    super.initState();
    final visible = PosPermissions(widget.session.permissions).visibleTabs;
    _activeTab = visible.first;
    _mountedTabs.add(_activeTab);
  }

  @override
  void dispose() {
    _stockHidScanQuery.dispose();
    super.dispose();
  }

  Future<void> _handleHardwareBarcodeScan(
    BuildContext context, {
    required String code,
    required PosNavTab activeTab,
    required bool isMy,
    required bool hapticsEnabled,
  }) async {
    final trimmed = code.trim();
    if (trimmed.isEmpty) return;

    if (activeTab == PosNavTab.pos) {
      final feedback = await ref
          .read(posWorkspaceControllerProvider.notifier)
          .handleBarcodeScan(trimmed);
      if (hapticsEnabled) {
        unawaited(HapticFeedback.selectionClick());
      }
      if (!context.mounted) return;
      VelaToast.show(
        context,
        title: feedback.ok
            ? (isMy ? 'စကန်ဖတ်ပြီး' : 'Scanned')
            : (isMy ? 'ကုဒ်မတွေ့ပါ' : 'Scan not found'),
        description: feedback.message,
        tone: feedback.ok ? VelaStatusTone.success : VelaStatusTone.warning,
        isMyanmar: isMy,
      );
      return;
    }

    if (activeTab == PosNavTab.stock) {
      // Force notification even when scanning the same barcode twice consecutively.
      if (_stockHidScanQuery.value == trimmed) {
        _stockHidScanQuery.value = null;
      }
      _stockHidScanQuery.value = trimmed;

      final workspace = ref.read(posWorkspaceControllerProvider);
      final normalized = normalizeMyanmarDigits(trimmed).trim().toLowerCase();
      PosCatalogItem? found;
      for (final item in workspace.catalog) {
        if (item.barcode?.trim().toLowerCase() == normalized ||
            item.sku.trim().toLowerCase() == normalized) {
          found = item;
          break;
        }
      }
      if (found == null) {
        final local = ref.read(posLocalStoreProvider);
        final branchId = _resolvedBranchId();
        if (local is SqlitePosLocalStore && branchId.isNotEmpty) {
          found = await local.findCatalogByExactCode(
            tenantId: widget.session.tenantId,
            branchId: branchId,
            code: trimmed,
          );
        }
      }
      if (hapticsEnabled) {
        unawaited(HapticFeedback.selectionClick());
      }
      if (!context.mounted) return;
      VelaToast.show(
        context,
        title: found != null
            ? found.name
            : (isMy ? 'လက်ကျန်စာရင်းတွင် မတွေ့ပါ' : 'Stock item not found'),
        description: found != null
            ? (isMy
                  ? 'လက်ကျန်: ${found.availableStock} ${found.baseUnitCode} · ${found.sku}'
                  : 'Stock: ${found.availableStock} ${found.baseUnitCode} · ${found.sku}')
            : (isMy
                  ? '"$trimmed" နှင့် ကိုက်ညီသော ပစ္စည်းမတွေ့ပါ။'
                  : 'No stock item matched "$trimmed".'),
        tone: found != null ? VelaStatusTone.info : VelaStatusTone.warning,
        isMyanmar: isMy,
      );
    }
  }

  @override
  void didUpdateWidget(covariant PosShellScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    final visible = PosPermissions(widget.session.permissions).visibleTabs;
    final operatorChanged =
        oldWidget.session.userId != widget.session.userId ||
        oldWidget.session.tenantId != widget.session.tenantId;
    if (operatorChanged) {
      _mountedTabs.clear();
    } else {
      _mountedTabs.retainAll(visible);
    }
    if (!visible.contains(_activeTab)) {
      _activeTab = visible.first;
    }
    _mountedTabs.add(_activeTab);
  }

  void _selectNavTab(PosNavTab tab) {
    final visible = PosPermissions(widget.session.permissions).visibleTabs;
    if (!visible.contains(tab)) return;
    if (tab != _activeTab || !_mountedTabs.contains(tab)) {
      if (tab != _activeTab && ref.read(posPreferencesProvider).hapticsEnabled) {
        unawaited(HapticFeedback.selectionClick());
      }
      setState(() {
        _activeTab = tab;
        _mountedTabs.add(tab);
      });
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
    await showStaffProfileSettingsSheet(
      context: context,
      session: widget.session,
      mode: StaffSettingsSectionMode.profileOnly,
      activeBranchName: workspace.activeBranch?.name,
      onProfileUpdated: (updated) {
        ref
            .read(staffAuthControllerProvider.notifier)
            .updateCurrentSessionProfile(fullName: updated.fullName, phone: updated.phone);
      },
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

  Future<void> _openOutboxScreen(BuildContext context) async {
    if (GoRouter.maybeOf(context) != null) {
      await context.push<void>(PosRoutes.outbox);
      return;
    }
    await Navigator.of(context)
        .push<void>(MaterialPageRoute<void>(builder: (_) => const PosOfflineOutboxScreen()));
  }

  Future<void> _openInvoicesScreen(BuildContext context) async {
    if (GoRouter.maybeOf(context) != null) {
      await context.push<void>(PosRoutes.invoices);
      return;
    }
    await Navigator.of(context)
        .push<void>(MaterialPageRoute<void>(builder: (_) => const PosSalesInvoicesScreen()));
  }

  Future<void> _openApiLogsScreen(BuildContext context, {required bool isMy}) async {
    if (GoRouter.maybeOf(context) != null) {
      await context.push<void>(PosRoutes.apiLogs);
      return;
    }
    final store = ref.read(velaApiLogStoreProvider);
    final activeUrl = ref.read(posAppConfigProvider).apiBaseUrl;
    await Navigator.of(context).push<void>(
      MaterialPageRoute<void>(
        builder: (_) => VelaApiLogsScreen(
          key: const ValueKey<String>('pos-api-logs-screen'),
          store: store,
          activeServerUrl: activeUrl,
          isMyanmar: isMy,
        ),
      ),
    );
  }

  Future<void> _openHeldCartsFromServices(BuildContext context, {required bool isMy}) async {
    final branchId = _resolvedBranchId();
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
        isMyanmar: isMy,
      );
    }
    if (resumed == null || !mounted) return;
    ref.read(posWorkspaceControllerProvider.notifier).resumeHeldCart(resumed);
    if (PosPermissions(widget.session.permissions).canAccessPos) {
      _selectNavTab(PosNavTab.pos);
    }
    VelaSnackBar.show(
      this.context,
      message: 'Resumed held cart ${resumed.saleNumber}',
      tone: VelaStatusTone.success,
      isMyanmar: isMy,
    );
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
    final permissions = PosPermissions(widget.session.permissions);
    switch (alert.category.toUpperCase()) {
      case 'CASH_VARIANCE':
      case 'DAILY_CLOSING':
        if (permissions.canAccessShifts) {
          unawaited(_openShiftSheet(context, isMy: isMy));
        }
      case 'LOW_STOCK':
        if (permissions.canAccessStock) {
          _selectNavTab(PosNavTab.stock);
        }
      case 'OVERDUE_AR':
        if (permissions.canAccessInvoices) {
          unawaited(_openInvoicesScreen(context));
        }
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

  VelaNavDestination _navDestinationFor(
    PosNavTab tab, {
    required bool isMy,
    required int pendingCount,
  }) {
    return switch (tab) {
      PosNavTab.pos => VelaNavDestination(
        icon: Icons.point_of_sale_outlined,
        selectedIcon: Icons.point_of_sale_rounded,
        label: isMy ? 'ကောင်တာ' : 'POS',
      ),
      PosNavTab.services => VelaNavDestination(
        icon: Icons.grid_view_outlined,
        selectedIcon: Icons.grid_view_rounded,
        label: isMy ? 'ဝန်ဆောင်မှု' : 'Services',
        badgeCount: pendingCount,
      ),
      PosNavTab.stock => VelaNavDestination(
        icon: Icons.inventory_2_outlined,
        selectedIcon: Icons.inventory_2_rounded,
        label: isMy ? 'လက်ကျန်' : 'Stock',
      ),
      PosNavTab.owner => VelaNavDestination(
        icon: Icons.analytics_outlined,
        selectedIcon: Icons.analytics_rounded,
        label: isMy ? 'ဆိုင်ရှင်' : 'Owner',
      ),
      PosNavTab.settings => VelaNavDestination(
        icon: Icons.settings_outlined,
        selectedIcon: Icons.settings_rounded,
        label: isMy ? 'ဆက်တင်' : 'Settings',
      ),
    };
  }

  NavigationRailDestination _railDestinationFor(
    PosNavTab tab, {
    required bool isMy,
    required int pendingCount,
  }) {
    return switch (tab) {
      PosNavTab.pos => NavigationRailDestination(
        icon: const Icon(Icons.point_of_sale_outlined),
        selectedIcon: const Icon(Icons.point_of_sale_rounded),
        label: Text(isMy ? 'ကောင်တာ' : 'POS'),
      ),
      PosNavTab.services => NavigationRailDestination(
        icon: Badge(
          isLabelVisible: pendingCount > 0,
          label: Text(pendingCount > 99 ? '99+' : '$pendingCount'),
          child: const Icon(Icons.grid_view_outlined),
        ),
        selectedIcon: Badge(
          isLabelVisible: pendingCount > 0,
          label: Text(pendingCount > 99 ? '99+' : '$pendingCount'),
          child: const Icon(Icons.grid_view_rounded),
        ),
        label: Text(isMy ? 'ဝန်ဆောင်မှု' : 'Services'),
      ),
      PosNavTab.stock => NavigationRailDestination(
        icon: const Icon(Icons.inventory_2_outlined),
        selectedIcon: const Icon(Icons.inventory_2_rounded),
        label: Text(isMy ? 'လက်ကျန်' : 'Stock'),
      ),
      PosNavTab.owner => NavigationRailDestination(
        icon: const Icon(Icons.analytics_outlined),
        selectedIcon: const Icon(Icons.analytics_rounded),
        label: Text(isMy ? 'ဆိုင်ရှင်' : 'Owner'),
      ),
      PosNavTab.settings => NavigationRailDestination(
        icon: const Icon(Icons.settings_outlined),
        selectedIcon: const Icon(Icons.settings_rounded),
        label: Text(isMy ? 'ဆက်တင်' : 'Settings'),
      ),
    };
  }

  Widget _buildTabView(
    BuildContext context, {
    required PosNavTab tab,
    required bool isMy,
    required String resolvedBranchId,
    required String? activeBranchName,
  }) {
    return switch (tab) {
      PosNavTab.pos => _RegisterTab(
        session: widget.session,
        isMy: isMy,
        onOpenOutbox: () => unawaited(_openOutboxScreen(context)),
        onOpenPrinter: () => unawaited(_openPrinterSettings(context)),
        onOpenShift: () => _openShiftSheet(context, isMy: isMy),
      ),
      PosNavTab.services => PosServicesView(
        session: widget.session,
        isMy: isMy,
        activeBranchName: activeBranchName,
        onOpenShift: () => _openShiftSheet(context, isMy: isMy),
        onOpenHeldCarts: () => _openHeldCartsFromServices(context, isMy: isMy),
        onOpenPinSwitch: () => _openPinSwitchSheet(context, isMy: isMy),
      ),
      PosNavTab.stock => _StockCheckTab(
        session: widget.session,
        isMy: isMy,
        activeBranchId: resolvedBranchId,
        activeBranchName: activeBranchName,
        externalScanQuery: _stockHidScanQuery,
        onScanBarcode: () => _scanRawBarcode(context, isMy: isMy),
      ),
      PosNavTab.owner => OwnerDashboardScreen(
        session: widget.session,
        isMy: isMy,
        activeBranchId: resolvedBranchId.isNotEmpty ? resolvedBranchId : null,
        activeBranchName: activeBranchName,
        onAlertTap: (alert) => _handleOwnerAlertTap(context, alert, isMy),
      ),
      PosNavTab.settings => PosSettingsHubTab(
        session: widget.session,
        isMy: isMy,
        activeBranchName: activeBranchName,
        onOpenProfileSettings: () => _openProfileSettingsSheet(context, isMy: isMy),
        onOpenPrinterSettings: () => _openPrinterSettings(context),
        onOpenDisplayPreferences: () => _openDisplayPreferences(context),
        onOpenShift:
            (PosPermissions(widget.session.permissions).canAccessShifts &&
                resolvedBranchId.isNotEmpty)
            ? () => _openShiftSheet(context, isMy: isMy)
            : null,
        onOpenPinSwitch: resolvedBranchId.isNotEmpty
            ? () => _openPinSwitchSheet(context, isMy: isMy)
            : null,
        onOpenSecuritySettings: () => _openSecuritySettings(context),
        onOpenSyncData: () => _openSyncData(context),
        onOpenApiLogs: () => _openApiLogsScreen(context, isMy: isMy),
      ),
    };
  }

  Future<void> _openSecuritySettings(BuildContext context) async {
    if (GoRouter.maybeOf(context) != null) {
      await context.push<void>(PosRoutes.securitySettings);
      return;
    }
    await Navigator.of(context)
        .push<void>(MaterialPageRoute<void>(builder: (_) => const PosSecuritySettingsScreen()));
  }

  Future<void> _openPrinterSettings(BuildContext context) async {
    if (GoRouter.maybeOf(context) != null) {
      await context.push<void>(PosRoutes.printerSettings);
      return;
    }
    await Navigator.of(context)
        .push<void>(MaterialPageRoute<void>(builder: (_) => const PosPrinterSettingsScreen()));
  }

  Future<void> _openDisplayPreferences(BuildContext context) async {
    if (GoRouter.maybeOf(context) != null) {
      await context.push<void>(PosRoutes.displayPreferences);
      return;
    }
    await Navigator.of(context)
        .push<void>(MaterialPageRoute<void>(builder: (_) => const PosDisplayPreferencesScreen()));
  }

  Future<void> _openSyncData(BuildContext context) async {
    if (GoRouter.maybeOf(context) != null) {
      await context.push<void>(PosRoutes.syncData);
      return;
    }
    await Navigator.of(context)
        .push<void>(MaterialPageRoute<void>(builder: (_) => const PosSyncDataSettingsScreen()));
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
    final permissions = PosPermissions(widget.session.permissions);
    final visibleTabs = permissions.visibleTabs;
    final effectiveTab = visibleTabs.contains(_activeTab) ? _activeTab : visibleTabs.first;
    final selectedIndex = visibleTabs.indexOf(effectiveTab);
    _mountedTabs.add(effectiveTab);

    final destinations = visibleTabs
        .map((PosNavTab tab) => _navDestinationFor(tab, isMy: isMy, pendingCount: pendingCount))
        .toList(growable: false);

    final railDestinations = visibleTabs
        .map((PosNavTab tab) => _railDestinationFor(tab, isMy: isMy, pendingCount: pendingCount))
        .toList(growable: false);

    final resolvedBranchId = _resolvedBranchId();
    final body = IndexedStack(
      key: const ValueKey<String>('pos-shell-indexed-stack'),
      index: selectedIndex,
      children: visibleTabs
          .map((PosNavTab tab) {
            if (!_mountedTabs.contains(tab)) {
              return const SizedBox.shrink();
            }
            return KeyedSubtree(
              key: ValueKey<String>('pos-tab-${tab.name}-${widget.session.userId}'),
              child: _buildTabView(
                context,
                tab: tab,
                isMy: isMy,
                resolvedBranchId: resolvedBranchId,
                activeBranchName: activeBranch?.name,
              ),
            );
          })
          .toList(growable: false),
    );

    final responsive = context.velaResponsive;
    final isCompactPhone = responsive.isCompactPhone;
    final showCompactAppBar = MediaQuery.sizeOf(context).width < 430;
    final subtitleText = activeBranch != null
        ? '${activeBranch.name} · ${widget.session.fullName}'
        : '${widget.session.domainCode} · ${widget.session.fullName}';

    final titleRow = Row(
      children: <Widget>[
        PosBrandMark(size: isCompactPhone ? 28 : 30, elevated: false),
        SizedBox(width: isCompactPhone ? AppSpacing.xs + 2 : AppSpacing.sm),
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
                      ).copyWith(fontSize: responsive.fontSize(15.5, min: 13.5, max: 17.5)),
                    ),
                  ),
                  if (canSwitchBranch) ...<Widget>[
                    const SizedBox(width: 2),
                    Icon(
                      Icons.keyboard_arrow_down_rounded,
                      size: responsive.iconSize(17),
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
                ).copyWith(fontSize: responsive.fontSize(11.5, min: 10.5, max: 13)),
              ),
            ],
          ),
        ),
      ],
    );

    final double circleSize = isCompactPhone ? 32 : 34;
    final double actionIconSize = responsive.iconSize(17, min: 15.5, max: 20);
    final bool showRail = isTablet && railDestinations.length >= 2;

    return Scaffold(
      backgroundColor: colors.canvas,
      extendBody: !isTablet,
      appBar: AppBar(
        toolbarHeight: isMy ? 54 : 50,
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
          if (permissions.canAccessShifts)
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
                child: Icon(
                  Icons.point_of_sale_rounded,
                  size: actionIconSize,
                  color: colors.accent,
                ),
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
            tooltip: isMy ? 'ကုန်ပစ္စည်း ပြန်လည်ဖတ်မည်' : 'Refresh catalog',
            constraints: const BoxConstraints(
              minWidth: AppTouchTarget.minSize,
              minHeight: AppTouchTarget.minSize,
            ),
            padding: EdgeInsets.zero,
            onPressed: workspace.isSyncingCatalog
                ? null
                : () async {
                    await ref.read(posWorkspaceControllerProvider.notifier).syncCatalog();
                    if (!context.mounted) return;
                    final latest = ref.read(posWorkspaceControllerProvider);
                    final msg = latest.lastStatusMessage;
                    final isErr =
                        msg != null &&
                        (msg.toLowerCase().contains('error') ||
                            msg.toLowerCase().contains('failed') ||
                            msg.toLowerCase().contains('offline'));
                    VelaToast.show(
                      context,
                      title: isErr
                          ? (isMy ? 'စင့်ခ်မအောင်မြင်ပါ' : 'Refresh issue')
                          : (isMy ? 'ကုန်ပစ္စည်းစာရင်း အသစ်ပြန်လည်ဖတ်ပြီး' : 'Catalog refreshed'),
                      description: msg ?? '${latest.catalog.length} ${isMy ? 'မျိုး' : 'items'}',
                      tone: isErr ? VelaStatusTone.warning : VelaStatusTone.success,
                      isMyanmar: isMy,
                    );
                  },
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
                      width: 16,
                      height: 16,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    )
                  : Icon(Icons.sync_rounded, size: actionIconSize, color: colors.textPrimary),
            ),
          ),
          IconButton(
            key: const ValueKey<String>('pos-profile-settings-button'),
            tooltip: isMy ? 'ပရိုဖိုင် စီမံရန်' : 'Manage Profile',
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
                          .copyWith(fontSize: responsive.fontSize(12, min: 10.5, max: 13.5)),
                    )
                  : Icon(Icons.person_rounded, size: actionIconSize, color: colors.accent),
            ),
          ),
          SizedBox(width: isCompactPhone ? 2 : AppSpacing.xs),
        ],
      ),
      body: PosHardwareScannerListener(
        key: const ValueKey<String>('pos-shell-hid-scanner-listener'),
        enabled:
            prefs.hardwareScannerEnabled &&
            (effectiveTab == PosNavTab.pos || effectiveTab == PosNavTab.stock),
        clock: widget.hidScannerClock,
        onBarcodeScanned: (String code) => unawaited(
          _handleHardwareBarcodeScan(
            context,
            code: code,
            activeTab: effectiveTab,
            isMy: isMy,
            hapticsEnabled: prefs.hapticsEnabled,
          ),
        ),
        child: Column(
          children: <Widget>[
            if (connectivity.isOffline)
              Padding(
                padding: const EdgeInsets.fromLTRB(AppSpacing.md, AppSpacing.xs, AppSpacing.md, 0),
                child: VelaAlert(
                  key: const ValueKey<String>('pos-shell-offline-alert'),
                  title: isMy
                      ? 'အော့ဖ်လိုင်းမုဒ် — အရောင်းများကို Outbox တွင် သိမ်းဆည်းမည်'
                      : 'Offline mode — sales will queue in Outbox',
                  tone: VelaStatusTone.warning,
                  icon: Icons.cloud_off_rounded,
                  isMyanmar: isMy,
                ),
              ),
            Expanded(
              child: showRail
                  ? Row(
                      children: <Widget>[
                        NavigationRail(
                          selectedIndex: selectedIndex,
                          onDestinationSelected: (int idx) => _selectNavTab(visibleTabs[idx]),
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
      ),
      bottomNavigationBar: isTablet
          ? null
          : VelaBottomNavBar(
              selectedIndex: selectedIndex,
              isMyanmar: isMy,
              animationDuration: AppMotion.duration(context, VelaBottomNavBar.defaultGlideDuration),
              onDestinationSelected: (int idx) => _selectNavTab(visibleTabs[idx]),
              destinations: destinations,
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
    final label = isOffline
        ? (isMy ? 'အော့ဖ်လိုင်း' : 'Offline')
        : (isMy ? 'အွန်လိုင်း' : 'Online');
    final icon = isOffline ? Icons.cloud_off_rounded : Icons.cloud_done_rounded;
    if (!compact) {
      return VelaStatusBadge(
        label: label,
        tone: isOffline ? VelaStatusTone.warning : VelaStatusTone.success,
        icon: icon,
        compact: true,
        isMyanmar: isMy,
      );
    }
    final bg = isOffline ? colors.warningSoft : colors.successSoft;
    final fg = isOffline ? colors.warning : colors.success;
    final border = isOffline ? colors.warningBorder : colors.successBorder;
    return Semantics(
      label: label,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 5),
        decoration: BoxDecoration(
          color: bg,
          borderRadius: BorderRadius.circular(AppRadius.pill),
          border: Border.all(color: border),
        ),
        child: Icon(icon, size: 14, color: fg),
      ),
    );
  }
}

class _PosSwitchRow extends StatelessWidget {
  const _PosSwitchRow({
    super.key,
    required this.title,
    required this.value,
    required this.onChanged,
    required this.isMy,
    this.enableHaptics = true,
  });

  final String title;
  final bool value;
  final ValueChanged<bool> onChanged;
  final bool isMy;
  final bool enableHaptics;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    return InkWell(
      borderRadius: BorderRadius.circular(AppRadius.sm),
      onTap: () => onChanged(!value),
      child: ConstrainedBox(
        constraints: const BoxConstraints(minHeight: VelaConstants.minTouchTarget),
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: AppSpacing.xs + 2),
          child: Row(
            children: <Widget>[
              Expanded(
                child: Text(
                  title,
                  style: AppTypography.withMyanmarSafety(
                    AppTypography.body(colors.textPrimary, myanmar: isMy),
                    forceLineHeight: isMy,
                  ),
                ),
              ),
              const SizedBox(width: AppSpacing.sm),
              VelaSwitch(
                value: value,
                onChanged: onChanged,
                semanticLabel: title,
                enableHaptics: enableHaptics,
              ),
            ],
          ),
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
            VelaSearchField(
              fieldKey: const ValueKey<String>('pos-customer-search'),
              controller: _searchController,
              hintText: widget.isMy
                  ? 'အမည် / ဖုန်း / Vela ကုဒ် (CUST-...) ရှာပါ...'
                  : 'Search name, phone, or Vela Member code (CUST-...)...',
              isMyanmar: widget.isMy,
              onChanged: (v) => setState(() => _query = v),
              onClear: () => setState(() => _query = ''),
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
    if (workspace.cart.isEmpty) return;

    final prefs = ref.read(posPreferencesProvider);
    final connectivity = ref.read(networkConnectivityProvider);
    final activeCustomer = workspace.effectiveCustomer;
    final tenderedRaw = _tenderedController.text.trim().isEmpty
        ? (workspace.isCreditSale ? '0' : totals.grandTotal.toString())
        : normalizeMyanmarDigits(_tenderedController.text.trim());

    final confirmation = await showPosSaleConfirmationDialog(
      context: context,
      cart: workspace.cart,
      totals: totals,
      customerName: activeCustomer?.name ?? (widget.isMy ? 'လက်လီဝယ်ယူသူ (Walk-In)' : 'Walk-In'),
      customerCode: activeCustomer?.code,
      paymentMethod: workspace.paymentMethod,
      splitTenders: workspace.splitTenders,
      isCreditSale: workspace.isCreditSale,
      tenderedRaw: tenderedRaw,
      isOfflineMode: _forceOffline || connectivity.isOffline,
      printerConfig: workspace.printerConfig,
      initialPrintReceipt: prefs.autoPrintReceipts,
      currency: widget.session.defaultCurrency,
      currencyScale: widget.session.currencyScale,
      isMy: widget.isMy,
      enableHaptics: prefs.hapticsEnabled,
    );
    if (confirmation == null || !confirmation.confirmed || !mounted) {
      return;
    }

    OfflineQueuedSale? sale;
    try {
      sale = await ref
          .read(posWorkspaceControllerProvider.notifier)
          .completeSale(
            amountTenderedRaw: tenderedRaw,
            forceOffline: _forceOffline,
            printReceiptAfterSale: confirmation.printReceipt,
          );
    } on CashierShiftRequiredException catch (err) {
      if (!mounted) return;
      VelaToast.show(
        context,
        title: widget.isMy ? 'ကောင်တာအဆိုင်း ဖွင့်ရန်လိုအပ်သည်' : 'Cashier shift required',
        description: err.message,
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
            printReceiptAfterSale: confirmation.printReceipt,
          );
    }

    if (!mounted) return;
    if (sale == null) {
      final errMsg = ref.read(posWorkspaceControllerProvider).lastStatusMessage;
      if (errMsg != null && errMsg.isNotEmpty) {
        VelaToast.show(
          context,
          title: widget.isMy ? 'အရောင်း မအောင်မြင်ပါ' : 'Could not complete sale',
          description: errMsg,
          tone: VelaStatusTone.danger,
          isMyanmar: widget.isMy,
        );
      }
      return;
    }

    await HapticFeedback.mediumImpact();
    if (!mounted) return;
    _discountController.clear();
    _tenderedController.clear();
    final completedSale = sale;
    final docNo = completedSale.syncedInvoiceNumber ?? completedSale.offlineReceiptNumber;
    final canOfferReprint = !confirmation.printReceipt && workspace.printerConfig.isConfigured;
    VelaToast.show(
      context,
      title: completedSale.status == OfflineSaleStatus.synced
          ? (widget.isMy ? 'အရောင်းအတည်ပြုပြီး' : 'Sale completed')
          : (widget.isMy ? 'အော့ဖ်လိုင်း Outbox သို့ သိမ်းပြီး' : 'Saved to Offline Outbox'),
      description: docNo,
      tone: completedSale.status == OfflineSaleStatus.synced
          ? VelaStatusTone.success
          : VelaStatusTone.warning,
      actionLabel: canOfferReprint ? (widget.isMy ? 'ပရင့်' : 'Print') : null,
      onAction: canOfferReprint
          ? () => unawaited(
              ref.read(posWorkspaceControllerProvider.notifier).printReceipt(completedSale),
            )
          : null,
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
          padding: EdgeInsets.fromLTRB(
            context.velaResponsive.pagePadding,
            AppSpacing.sm,
            context.velaResponsive.pagePadding,
            AppSpacing.xs,
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: <Widget>[
              VelaSearchField(
                fieldKey: const ValueKey<String>('pos-catalog-search'),
                controller: _searchController,
                hintText: widget.isMy
                    ? 'ပစ္စည်းအမည် / SKU / Barcode ရှာဖွေပါ...'
                    : 'Search product, SKU, or barcode...',
                isMyanmar: widget.isMy,
                onChanged: (v) => setState(() => _query = v),
                onClear: () => setState(() => _query = ''),
                onScanPressed: _openScanner,
                scanLabel: widget.isMy ? 'စကင်န်' : 'Scan',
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
                      label: activeCustomer == null || activeCustomer.isWalkIn
                          ? (widget.isMy ? 'Walk-in ဖောက်သည်' : 'Walk-In')
                          : activeCustomer.name,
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
                      key: const ValueKey<String>('pos-scan-barcode-button'),
                      icon: Icons.qr_code_scanner_rounded,
                      label: widget.isMy ? 'QR' : 'QR',
                      fg: colors.accent,
                      bg: colors.accentSoft,
                      onTap: _openScanner,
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
                    final compact =
                        responsive.isCompactPhone ||
                        ref.watch(posPreferencesProvider).compactDensity;
                    final paneWidth = constraints.maxWidth;
                    final int columns = paneWidth >= 1040
                        ? 5
                        : (paneWidth >= 720 ? 4 : (paneWidth >= 480 ? 3 : 2));
                    final double gridGap = compact ? 7 : 8;
                    final double textScale = MediaQuery.textScalerOf(ctx)
                        .scale(1.0)
                        .clamp(1.0, 1.8)
                        .toDouble();
                    final double baseExtent = widget.isMy ? 194 : (compact ? 174 : 180);
                    final double mainAxisExtent = (baseExtent * textScale).ceilToDouble();

                    return GridView.builder(
                      key: const ValueKey<String>('pos-catalog-grid'),
                      padding: EdgeInsets.fromLTRB(
                        responsive.pagePadding,
                        AppSpacing.xs + 2,
                        responsive.pagePadding,
                        workspace.cart.isNotEmpty
                            ? AppSpacing.md
                            : VelaBottomNavBar.scrollBottomClearance(ctx, extra: AppSpacing.xxl),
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
                        final double cardPad = compact ? 8 : 10;

                        return _PosSurfaceCard(
                          padding: EdgeInsets.all(cardPad),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: <Widget>[
                              Row(
                                children: <Widget>[
                                  ExcludeSemantics(
                                    child: Container(
                                      width: compact ? 24 : 26,
                                      height: compact ? 24 : 26,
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
                                        size: responsive.iconSize(14.5, min: 13.5, max: 17),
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
                                                fontSize: responsive.fontSize(
                                                  10.5,
                                                  min: 9.5,
                                                  max: 12,
                                                ),
                                                fontWeight: FontWeight.w600,
                                                fontFeatures: AppTypography.tabularFeatures,
                                              ),
                                        ),
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                              const SizedBox(height: AppSpacing.xs),
                              Text(
                                item.name,
                                maxLines: 2,
                                overflow: TextOverflow.ellipsis,
                                style: AppTypography.bodyStrong(
                                  colors.textPrimary,
                                  myanmar: widget.isMy,
                                ).copyWith(fontSize: responsive.fontSize(13, min: 12, max: 14.5)),
                              ),
                              const SizedBox(height: 1),
                              Text(
                                item.sku,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: AppTypography.caption(
                                  colors.textMuted,
                                ).copyWith(fontSize: responsive.fontSize(10.5, min: 10, max: 12)),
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
                                    fontSize: responsive.fontSize(14, min: 12.5, max: 15.5),
                                  ),
                                ),
                              ),
                              const SizedBox(height: 2),
                              VelaButton(
                                key: ValueKey<String>('pos-add-${item.productId}'),
                                label: inCartQty != null
                                    ? '×$inCartQty'
                                    : (widget.isMy ? 'ထည့်' : 'Add'),
                                icon: inCartQty != null ? null : Icons.add_rounded,
                                variant: inCartQty != null
                                    ? VelaButtonVariant.primary
                                    : VelaButtonVariant.tonal,
                                size: VelaButtonSize.compact,
                                fullWidth: true,
                                isMyanmar: widget.isMy,
                                onPressed: () {
                                  if (ref.read(posPreferencesProvider).hapticsEnabled) {
                                    HapticFeedback.lightImpact();
                                  }
                                  ref.read(posWorkspaceControllerProvider.notifier).addItem(item);
                                },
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
                AppSpacing.sm,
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
              discountType: line.hasLineDiscount
                  ? (line.discountType == PosDiscountType.percentage ? 'PERCENTAGE' : 'FIXED')
                  : null,
              discountValue: line.hasLineDiscount ? line.discountValue.trim() : null,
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
                    VelaButton(
                      key: const ValueKey<String>('pos-park-cart-button'),
                      label: widget.isMy ? 'ဆိုင်းထား' : 'Hold',
                      icon: Icons.pause_circle_outline_rounded,
                      variant: VelaButtonVariant.tonal,
                      size: VelaButtonSize.compact,
                      isLoading: workspace.isParkingCart,
                      isMyanmar: widget.isMy,
                      onPressed: workspace.isParkingCart ? null : widget.onParkCart,
                    ),
                    const SizedBox(width: AppSpacing.xs),
                    VelaButton(
                      label: widget.isMy ? 'ရှင်းမည်' : 'Clear',
                      variant: VelaButtonVariant.ghost,
                      size: VelaButtonSize.compact,
                      isMyanmar: widget.isMy,
                      onPressed: controller.clearCart,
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
                    itemDiscountAmount: i < totals.lineDiscountAmounts.length
                        ? totals.lineDiscountAmounts[i]
                        : Decimal.zero,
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
                VelaSegmentedControl<PosDiscountType>(
                  key: const ValueKey<String>('pos-discount-type-toggle'),
                  isMyanmar: widget.isMy,
                  selectedValue: workspace.discountType,
                  options: <VelaSegmentOption<PosDiscountType>>[
                    VelaSegmentOption<PosDiscountType>(
                      value: PosDiscountType.none,
                      label: widget.isMy ? 'မရှိ' : 'None',
                    ),
                    VelaSegmentOption<PosDiscountType>(
                      value: PosDiscountType.fixed,
                      label: widget.isMy ? 'ပမာဏ' : 'Fixed',
                    ),
                    const VelaSegmentOption<PosDiscountType>(
                      value: PosDiscountType.percentage,
                      label: '%',
                    ),
                  ],
                  onChanged: (nextType) {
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
                  VelaTextField(
                    fieldKey: const ValueKey<String>('pos-discount-input'),
                    controller: widget.discountController,
                    normalizeMyanmarDigits: true,
                    keyboardType: const TextInputType.numberWithOptions(decimal: true),
                    label: workspace.discountType == PosDiscountType.percentage
                        ? 'Discount % (max ${widget.session.maxDiscountPercent}%)'
                        : 'Discount Amount (${widget.session.defaultCurrency})',
                    prefixText: workspace.discountType == PosDiscountType.percentage
                        ? '%'
                        : widget.session.defaultCurrency,
                    isMyanmar: widget.isMy,
                    onChanged: (v) => controller.setDiscount(
                      type: workspace.discountType,
                      value: normalizeMyanmarDigits(v.trim()),
                    ),
                  ),
                ],
                if (totals.exceedsRoleDiscountCap) ...<Widget>[
                  const SizedBox(height: AppSpacing.sm),
                  if (workspace.hasDiscountOverride)
                    VelaAlert(
                      title: 'Manager override approved',
                      description: 'Approved by ${workspace.activeDiscountApprovedBy ?? 'Manager'}',
                      tone: VelaStatusTone.success,
                      icon: Icons.verified_user_rounded,
                      isMyanmar: widget.isMy,
                    )
                  else
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: <Widget>[
                        VelaAlert(
                          title: widget.isMy
                              ? 'လျှော့စျေး ကန့်သတ်ချက် ကျော်လွန်နေသည်'
                              : 'Discount exceeds role limit',
                          description:
                              'Discount ${totals.effectiveDiscountPercent}% exceeds role limit ${widget.session.maxDiscountPercent}%.',
                          tone: VelaStatusTone.danger,
                          isMyanmar: widget.isMy,
                        ),
                        const SizedBox(height: AppSpacing.xs),
                        VelaButton(
                          key: const ValueKey<String>('pos-request-discount-override-button'),
                          label: widget.isMy
                              ? 'မန်နေဂျာ PIN ခွင့်ပြုချက်တောင်းမည်'
                              : 'Request Manager PIN Override',
                          icon: Icons.admin_panel_settings_outlined,
                          variant: VelaButtonVariant.secondary,
                          fullWidth: true,
                          isMyanmar: widget.isMy,
                          onPressed: () => _requestDiscountOverride(workspace, totals),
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
                Builder(
                  builder: (BuildContext pillCtx) {
                    final shopProfile = workspace.shopProfile;
                    final enabledMethods =
                        shopProfile?.enabledPaymentMethods ?? PosShopProfile.orderedPaymentMethods;
                    final hapticsEnabled = ref.watch(posPreferencesProvider).hapticsEnabled;
                    final creditLabel =
                        shopProfile?.shopCreditLabel(isMy: widget.isMy) ??
                        (widget.isMy ? 'ဆိုင်အကြွေး' : 'Shop Credit');

                    return Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: <Widget>[
                        Wrap(
                          key: const ValueKey<String>('pos-payment-method-pills'),
                          spacing: AppSpacing.xs + 2,
                          runSpacing: 0,
                          children: <Widget>[
                            for (final method in enabledMethods)
                              _PosPaymentMethodPill(
                                key: ValueKey<String>('pos-pay-pill-${method.apiValue}'),
                                label:
                                    shopProfile?.pillLabelFor(method) ??
                                    PosShopProfile.defaultPillLabelFor(method),
                                selected:
                                    !workspace.isCreditSale && workspace.paymentMethod == method,
                                isMy: widget.isMy,
                                onTap: () {
                                  if (hapticsEnabled) {
                                    unawaited(HapticFeedback.selectionClick());
                                  }
                                  controller.setPaymentMethod(method);
                                },
                              ),
                            _PosPaymentMethodPill(
                              key: const ValueKey<String>('pos-pay-pill-SHOP_CREDIT'),
                              label: creditLabel,
                              selected: workspace.isCreditSale,
                              enabled: workspace.canUseCreditSale || workspace.isCreditSale,
                              isMy: widget.isMy,
                              onTap: () {
                                if (!workspace.canUseCreditSale && !workspace.isCreditSale) {
                                  VelaToast.show(
                                    pillCtx,
                                    title: widget.isMy
                                        ? 'ဖောက်သည်အကောင့် ရွေးချယ်ပါ'
                                        : 'Select a customer first',
                                    description: widget.isMy
                                        ? 'ဆိုင်အကြွေး (Shop Credit) အသုံးပြုရန် မှတ်ပုံတင်ထားသော ဖောက်သည်ကို ဦးစွာရွေးပါ။'
                                        : 'Shop Credit is only available for registered customers.',
                                    tone: VelaStatusTone.warning,
                                    isMyanmar: widget.isMy,
                                  );
                                  return;
                                }
                                if (hapticsEnabled) {
                                  unawaited(HapticFeedback.selectionClick());
                                }
                                controller.setCreditSale(!workspace.isCreditSale);
                              },
                            ),
                          ],
                        ),
                        if (workspace.isCreditSale) ...<Widget>[
                          const SizedBox(height: AppSpacing.xs),
                          Text(
                            widget.isMy
                                ? 'ကျန်ငွေကို ဖောက်သည်အကြွေးစာရင်း (AR) သို့ ထည့်သွင်းပါမည်။'
                                : 'Unpaid balance will be recorded on the customer credit account (AR).',
                            style: AppTypography.caption(colors.accent, myanmar: widget.isMy),
                          ),
                        ],
                      ],
                    );
                  },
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
                            '${workspace.shopProfile?.pillLabelFor(workspace.splitTenders[i].paymentMethod) ?? PosShopProfile.defaultPillLabelFor(workspace.splitTenders[i].paymentMethod)}: ${MoneyFormatter.formatMoney(workspace.splitTenders[i].amount, scale: widget.session.currencyScale, currency: widget.session.defaultCurrency)}',
                            style: AppTypography.caption(colors.textPrimary),
                          ),
                          onDeleted: () => controller.removeSplitTenderAt(i),
                        ),
                    ],
                  ),
                ],
                const SizedBox(height: AppSpacing.md),
                Row(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: <Widget>[
                    Expanded(
                      child: VelaTextField(
                        fieldKey: const ValueKey<String>('pos-tendered-input'),
                        controller: widget.tenderedController,
                        normalizeMyanmarDigits: true,
                        keyboardType: const TextInputType.numberWithOptions(decimal: true),
                        label: widget.isMy ? 'ပေးငွေ (Amount Tendered)' : 'Amount Tendered',
                        hintText: remainingDue > Decimal.zero
                            ? remainingDue.toString()
                            : totals.grandTotal.toString(),
                        prefixText: widget.session.defaultCurrency,
                        isMyanmar: widget.isMy,
                        onChanged: (_) => setState(() {}),
                      ),
                    ),
                    const SizedBox(width: AppSpacing.xs),
                    VelaButton(
                      key: const ValueKey<String>('pos-add-split-tender-button'),
                      label: widget.isMy ? '+ ခွဲပေး' : '+ Split',
                      variant: VelaButtonVariant.secondary,
                      size: VelaButtonSize.compact,
                      isMyanmar: widget.isMy,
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
                    ),
                  ],
                ),
                if (!workspace.isCreditSale &&
                    workspace.paymentMethod == PosPaymentMethod.cash) ...<Widget>[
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
                  _PosSwitchRow(
                    key: const ValueKey<String>('pos-force-offline-switch'),
                    title: widget.isMy
                        ? 'အော့ဖ်လိုင်းတန်းစီ (Force Offline)'
                        : 'Queue Offline (Test Mode)',
                    value: widget.forceOffline,
                    onChanged: widget.onForceOfflineChanged,
                    isMy: widget.isMy,
                    enableHaptics: ref.watch(posPreferencesProvider).hapticsEnabled,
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
                        if (totals.lineDiscountTotal > Decimal.zero &&
                            totals.invoiceDiscountAmount > Decimal.zero) ...<Widget>[
                          _TotalRow(
                            label: widget.isMy ? 'ပစ္စည်းလျှော့ဈေးများ' : 'Item Discounts',
                            value:
                                '-${MoneyFormatter.formatMoney(totals.lineDiscountTotal.toString(), scale: widget.session.currencyScale, currency: widget.session.defaultCurrency)}',
                            valueColor: colors.warning,
                          ),
                          _TotalRow(
                            label: widget.isMy ? 'ဘောက်ချာလျှော့ဈေး' : 'Bill Discount',
                            value:
                                '-${MoneyFormatter.formatMoney(totals.invoiceDiscountAmount.toString(), scale: widget.session.currencyScale, currency: widget.session.defaultCurrency)}',
                            valueColor: colors.warning,
                          ),
                        ] else if (totals.discountAmount > Decimal.zero)
                          _TotalRow(
                            label: totals.lineDiscountTotal > Decimal.zero
                                ? (widget.isMy ? 'ပစ္စည်းလျှော့ဈေးများ' : 'Item Discounts')
                                : (widget.isMy ? 'လျှော့စျေး' : 'Discount'),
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
                  VelaButton(
                    key: const ValueKey<String>('pos-complete-sale-button'),
                    label: widget.isMy ? 'အရောင်းအတည်ပြုမည်' : 'Complete Sale',
                    icon: Icons.check_circle_outline_rounded,
                    variant: VelaButtonVariant.primary,
                    size: VelaButtonSize.large,
                    fullWidth: true,
                    isLoading: workspace.isCheckingOut,
                    isMyanmar: widget.isMy,
                    onPressed: (workspace.isCheckingOut || blockedByDiscount)
                        ? null
                        : () => widget.onCompleteSale(totals),
                  ),
                ],
              ),
            ),
          ),
      ],
    );
  }
}

class _PosPaymentMethodPill extends StatelessWidget {
  const _PosPaymentMethodPill({
    super.key,
    required this.label,
    required this.selected,
    required this.onTap,
    required this.isMy,
    this.enabled = true,
  });

  final String label;
  final bool selected;
  final VoidCallback onTap;
  final bool isMy;
  final bool enabled;

  static const LinearGradient _lightSelectedGradient = LinearGradient(
    begin: Alignment.topCenter,
    end: Alignment.bottomCenter,
    colors: <Color>[Color(0xFF3C54E8), Color(0xFF2D43D6)],
  );

  static const LinearGradient _darkSelectedGradient = LinearGradient(
    begin: Alignment.topCenter,
    end: Alignment.bottomCenter,
    colors: <Color>[Color(0xFF4B65FF), Color(0xFF344CE6)],
  );

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final highContrast = context.isHighContrast;
    final bool hasMyanmar = isMy || VelaConstants.containsMyanmar(label);
    final double pillHeight = hasMyanmar ? 36.0 : 34.0;

    final Color textColor = selected
        ? colors.onPrimary
        : (enabled ? colors.textPrimary : colors.textSecondary);

    final BoxDecoration decoration = selected
        ? BoxDecoration(
            color: highContrast ? colors.primary : null,
            gradient: highContrast
                ? null
                : (isDark ? _darkSelectedGradient : _lightSelectedGradient),
            borderRadius: BorderRadius.circular(AppRadius.pill),
            border: highContrast
                ? Border.all(color: colors.primary, width: 1.5)
                : (isDark
                      ? Border.all(color: Colors.white.withValues(alpha: 0.14), width: 1)
                      : null),
            boxShadow: highContrast
                ? const <BoxShadow>[]
                : <BoxShadow>[
                    BoxShadow(
                      color: isDark ? const Color(0x523B55FF) : const Color(0x472D43D6),
                      blurRadius: isDark ? 8 : 5,
                      offset: const Offset(0, 2),
                    ),
                  ],
          )
        : BoxDecoration(
            color: enabled ? colors.surface : colors.surfaceSubtle,
            borderRadius: BorderRadius.circular(AppRadius.pill),
            border: Border.all(
              color: highContrast ? colors.controlBorder : colors.border,
              width: highContrast ? 1.5 : 1,
            ),
          );

    return MergeSemantics(
      child: Semantics(
        button: true,
        selected: selected,
        label: label,
        child: VelaScaleTap(
          pressedScale: 0.96,
          child: InkWell(
            onTap: onTap,
            borderRadius: BorderRadius.circular(AppRadius.pill),
            splashColor: colors.accent.withValues(alpha: 0.12),
            highlightColor: colors.accent.withValues(alpha: 0.06),
            child: ConstrainedBox(
              constraints: const BoxConstraints(
                minWidth: AppTouchTarget.minSize,
                minHeight: AppTouchTarget.minSize,
              ),
              child: Center(
                widthFactor: 1,
                heightFactor: 1,
                child: AnimatedContainer(
                  duration: AppMotion.duration(context, AppMotion.fast),
                  curve: AppMotion.curve(context, AppMotion.curveStandard),
                  constraints: BoxConstraints(minHeight: pillHeight),
                  padding: EdgeInsets.symmetric(horizontal: 12, vertical: hasMyanmar ? 4 : 5),
                  decoration: decoration,
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: <Widget>[
                      Text(
                        label,
                        maxLines: 1,
                        softWrap: false,
                        overflow: TextOverflow.ellipsis,
                        style: AppTypography.withMyanmarSafety(
                          AppTypography.body(textColor, myanmar: hasMyanmar).copyWith(
                            fontSize: 12.5,
                            height: hasMyanmar ? AppTypography.myanmarLineHeight : 1.2,
                            fontWeight: selected ? FontWeight.w600 : FontWeight.w500,
                          ),
                          forceLineHeight: hasMyanmar,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _CartLineTile extends ConsumerWidget {
  const _CartLineTile({
    required this.index,
    required this.line,
    required this.lineTotal,
    required this.itemDiscountAmount,
    required this.session,
    required this.isMy,
  });

  final int index;
  final PosCartLine line;
  final Decimal lineTotal;
  final Decimal itemDiscountAmount;
  final StaffSession session;
  final bool isMy;

  Future<void> _showItemDiscountSheet(BuildContext context, PosWorkspaceController controller) {
    return showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      showDragHandle: true,
      builder: (BuildContext sheetCtx) => _ItemDiscountBottomSheet(
        productName: line.product.name,
        initialType: line.discountType == PosDiscountType.none
            ? PosDiscountType.fixed
            : line.discountType,
        initialValue: line.discountValue,
        currency: session.defaultCurrency,
        isMy: isMy,
        onApply: (PosDiscountType type, String value) {
          controller.setLineDiscount(index, type: type, value: value);
        },
      ),
    );
  }

  void _removeLineWithUndo(
    BuildContext context,
    PosWorkspaceController controller, {
    required bool hapticsEnabled,
  }) {
    final removedLine = line;
    final removedIndex = index;
    if (hapticsEnabled) {
      unawaited(HapticFeedback.mediumImpact());
    }
    controller.updateLineQuantity(removedIndex, '0');
    VelaToast.show(
      context,
      title: isMy
          ? '${removedLine.product.name} ဖယ်ရှားပြီး'
          : 'Removed ${removedLine.product.name}',
      description: isMy ? 'စျေးခြင်းမှ ဖယ်ရှားလိုက်ပါပြီ' : 'Removed from current cart.',
      tone: VelaStatusTone.info,
      actionLabel: isMy ? 'ပြန်ထည့်' : 'Undo',
      onAction: () => controller.restoreLine(removedIndex, removedLine),
      isMyanmar: isMy,
    );
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final colors = context.appColors;
    final controller = ref.read(posWorkspaceControllerProvider.notifier);
    final hapticsEnabled = ref.watch(posPreferencesProvider).hapticsEnabled;

    return Dismissible(
      key: ValueKey<String>('pos-cart-dismissible-${line.product.productId}-${line.unit.unitId}'),
      direction: DismissDirection.endToStart,
      dismissThresholds: const <DismissDirection, double>{DismissDirection.endToStart: 0.35},
      background: Container(
        key: ValueKey<String>('pos-cart-delete-bg-${line.product.productId}'),
        decoration: BoxDecoration(
          color: colors.dangerSolid,
          borderRadius: BorderRadius.circular(AppRadius.card),
        ),
        padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg),
        alignment: AlignmentDirectional.centerEnd,
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            Icon(Icons.delete_outline_rounded, color: colors.onDanger, size: 20),
            const SizedBox(width: AppSpacing.xs + 2),
            Text(
              isMy ? 'ဖျက်မည်' : 'Delete',
              style: AppTypography.label(colors.onDanger, myanmar: isMy),
            ),
          ],
        ),
      ),
      onDismissed: (_) => _removeLineWithUndo(context, controller, hapticsEnabled: hapticsEnabled),
      child: _PosSurfaceCard(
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
                            (u) =>
                                DropdownMenuItem<String>(value: u.unitId, child: Text(u.unitCode)),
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
                  Expanded(
                    child: Text(
                      '${MoneyFormatter.formatMoney(line.unitPrice, scale: session.currencyScale, currency: session.defaultCurrency)} / ${line.unit.unitCode}',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: AppTypography.caption(colors.textMuted),
                    ),
                  ),
                if (line.product.units.length > 1) const Spacer(),
                const SizedBox(width: AppSpacing.xs),
                InkWell(
                  key: ValueKey<String>('pos-cart-line-discount-${line.product.productId}'),
                  borderRadius: BorderRadius.circular(AppRadius.pill),
                  onTap: () => _showItemDiscountSheet(context, controller),
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 5),
                    decoration: BoxDecoration(
                      color: itemDiscountAmount > Decimal.zero
                          ? colors.warningSoft
                          : colors.surfaceSubtle,
                      borderRadius: BorderRadius.circular(AppRadius.pill),
                      border: Border.all(
                        color: itemDiscountAmount > Decimal.zero ? colors.warning : colors.border,
                      ),
                    ),
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: <Widget>[
                        Icon(
                          Icons.local_offer_outlined,
                          size: 13,
                          color: itemDiscountAmount > Decimal.zero
                              ? colors.warning
                              : colors.textMuted,
                        ),
                        const SizedBox(width: 3),
                        Text(
                          itemDiscountAmount > Decimal.zero
                              ? (line.discountType == PosDiscountType.percentage
                                    ? '-${line.discountValue.trim()}%'
                                    : '-${MoneyFormatter.formatMoney(itemDiscountAmount.toString(), scale: session.currencyScale, currency: '')}')
                              : '%',
                          style:
                              AppTypography.caption(
                                itemDiscountAmount > Decimal.zero
                                    ? colors.warning
                                    : colors.textMuted,
                              ).copyWith(
                                fontWeight: FontWeight.w600,
                                fontFeatures: AppTypography.tabularFeatures,
                              ),
                        ),
                      ],
                    ),
                  ),
                ),
                const SizedBox(width: AppSpacing.xs),
                VelaQtyStepper(
                  key: ValueKey<String>('pos-cart-qty-stepper-${line.product.productId}'),
                  quantity: line.quantity,
                  step: '1',
                  minQuantity: '1',
                  compact: true,
                  isMyanmar: isMy,
                  itemLabel: line.product.name,
                  enableHaptics: hapticsEnabled,
                  onChanged: (nextQty) => controller.updateLineQuantity(index, nextQty),
                  onRemove: () =>
                      _removeLineWithUndo(context, controller, hapticsEnabled: hapticsEnabled),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class _ItemDiscountBottomSheet extends StatefulWidget {
  const _ItemDiscountBottomSheet({
    required this.productName,
    required this.initialType,
    required this.initialValue,
    required this.currency,
    required this.isMy,
    required this.onApply,
  });

  final String productName;
  final PosDiscountType initialType;
  final String initialValue;
  final String currency;
  final bool isMy;
  final void Function(PosDiscountType type, String value) onApply;

  @override
  State<_ItemDiscountBottomSheet> createState() => _ItemDiscountBottomSheetState();
}

class _ItemDiscountBottomSheetState extends State<_ItemDiscountBottomSheet> {
  late PosDiscountType _selectedType;
  late final TextEditingController _textController;

  @override
  void initState() {
    super.initState();
    _selectedType = widget.initialType;
    _textController = TextEditingController(text: widget.initialValue);
  }

  @override
  void dispose() {
    _textController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final isMy = widget.isMy;

    return SingleChildScrollView(
      padding: EdgeInsets.fromLTRB(
        AppSpacing.lg,
        AppSpacing.xs,
        AppSpacing.lg,
        MediaQuery.viewInsetsOf(context).bottom + AppSpacing.lg,
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          Text(
            isMy ? 'ပစ္စည်းလျှော့ဈေး' : 'Item Discount',
            style: AppTypography.sectionTitle(colors.textPrimary, myanmar: isMy),
          ),
          const SizedBox(height: 2),
          Text(
            widget.productName,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: AppTypography.caption(colors.textSecondary, myanmar: true),
          ),
          const SizedBox(height: AppSpacing.md),
          VelaSegmentedControl<PosDiscountType>(
            key: const ValueKey<String>('pos-line-discount-type-toggle'),
            isMyanmar: isMy,
            selectedValue: _selectedType,
            options: <VelaSegmentOption<PosDiscountType>>[
              VelaSegmentOption<PosDiscountType>(
                value: PosDiscountType.none,
                label: isMy ? 'မရှိ' : 'None',
              ),
              VelaSegmentOption<PosDiscountType>(
                value: PosDiscountType.fixed,
                label: isMy ? 'ပမာဏ' : 'Fixed',
              ),
              const VelaSegmentOption<PosDiscountType>(
                value: PosDiscountType.percentage,
                label: '%',
              ),
            ],
            onChanged: (nextType) {
              setState(() {
                _selectedType = nextType;
                if (nextType == PosDiscountType.none) {
                  _textController.clear();
                }
              });
            },
          ),
          if (_selectedType != PosDiscountType.none) ...<Widget>[
            const SizedBox(height: AppSpacing.md),
            VelaTextField(
              fieldKey: const ValueKey<String>('pos-line-discount-value-input'),
              controller: _textController,
              normalizeMyanmarDigits: true,
              autofocus: true,
              keyboardType: const TextInputType.numberWithOptions(decimal: true),
              label: _selectedType == PosDiscountType.percentage
                  ? (isMy ? 'လျှော့ဈေး (%)' : 'Discount (%)')
                  : (isMy
                        ? 'လျှော့ဈေး ပမာဏ (${widget.currency})'
                        : 'Discount Amount (${widget.currency})'),
              prefixText: _selectedType == PosDiscountType.percentage ? '%' : widget.currency,
              isMyanmar: isMy,
            ),
          ],
          const SizedBox(height: AppSpacing.md),
          Row(
            children: <Widget>[
              Expanded(
                child: VelaButton(
                  key: const ValueKey<String>('pos-line-discount-clear-button'),
                  label: isMy ? 'ရှင်းမည်' : 'Clear',
                  variant: VelaButtonVariant.secondary,
                  fullWidth: true,
                  isMyanmar: isMy,
                  onPressed: () {
                    widget.onApply(PosDiscountType.none, '');
                    Navigator.of(context).pop();
                  },
                ),
              ),
              const SizedBox(width: AppSpacing.sm),
              Expanded(
                flex: 2,
                child: VelaButton(
                  key: const ValueKey<String>('pos-line-discount-apply-button'),
                  label: isMy ? 'အသုံးပြုမည်' : 'Apply',
                  variant: VelaButtonVariant.primary,
                  fullWidth: true,
                  isMyanmar: isMy,
                  onPressed: () {
                    widget.onApply(
                      _selectedType,
                      normalizeMyanmarDigits(_textController.text.trim()),
                    );
                    Navigator.of(context).pop();
                  },
                ),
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

enum _StockStatusFilter { all, inStock, lowStock, outOfStock }

class _StockCheckTab extends ConsumerStatefulWidget {
  const _StockCheckTab({
    required this.session,
    required this.isMy,
    required this.activeBranchId,
    this.activeBranchName,
    this.externalScanQuery,
    required this.onScanBarcode,
  });

  final StaffSession session;
  final bool isMy;
  final String activeBranchId;
  final String? activeBranchName;
  final ValueNotifier<String?>? externalScanQuery;
  final Future<String?> Function() onScanBarcode;

  @override
  ConsumerState<_StockCheckTab> createState() => _StockCheckTabState();
}

class _StockCheckTabState extends ConsumerState<_StockCheckTab> {
  static final Decimal _lowStockThreshold = Decimal.fromInt(10);

  final _controller = TextEditingController();
  String _query = '';
  int _section = 0;
  _StockStatusFilter _statusFilter = _StockStatusFilter.all;
  String? _selectedCategory;

  @override
  void initState() {
    super.initState();
    widget.externalScanQuery?.addListener(_onExternalScanQueryChanged);
  }

  @override
  void didUpdateWidget(covariant _StockCheckTab oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.externalScanQuery != widget.externalScanQuery) {
      oldWidget.externalScanQuery?.removeListener(_onExternalScanQueryChanged);
      widget.externalScanQuery?.addListener(_onExternalScanQueryChanged);
    }
  }

  void _onExternalScanQueryChanged() {
    final code = widget.externalScanQuery?.value?.trim();
    if (code == null || code.isEmpty || !mounted) return;
    _controller.text = code;
    setState(() {
      _section = 0;
      _query = code;
    });
  }

  @override
  void dispose() {
    widget.externalScanQuery?.removeListener(_onExternalScanQueryChanged);
    _controller.dispose();
    super.dispose();
  }

  Future<void> _scanForLookup() async {
    final code = await widget.onScanBarcode();
    if (code == null || code.isEmpty || !mounted) return;
    _controller.text = code;
    setState(() => _query = code);
  }

  Future<void> _refreshStock() async {
    await ref.read(posWorkspaceControllerProvider.notifier).syncCatalog();
    if (!mounted) return;
    final latest = ref.read(posWorkspaceControllerProvider);
    VelaToast.show(
      context,
      title: widget.isMy ? 'ကုန်လက်ကျန် အသစ်ပြန်လည်ဖတ်ပြီး' : 'Stock refreshed',
      description: '${latest.catalog.length} ${widget.isMy ? 'မျိုး' : 'items'}',
      tone: VelaStatusTone.success,
      isMyanmar: widget.isMy,
    );
  }

  String _formatStockTotal(Decimal total) {
    final raw = total.toString();
    final parts = raw.split('.');
    final intPart = parts.first;
    final isNeg = intPart.startsWith('-');
    final digits = isNeg ? intPart.substring(1) : intPart;
    final buf = StringBuffer();
    for (var i = 0; i < digits.length; i++) {
      if (i > 0 && (digits.length - i) % 3 == 0) {
        buf.write(',');
      }
      buf.write(digits[i]);
    }
    final formattedInt = '${isNeg ? '-' : ''}$buf';
    if (parts.length == 1) return formattedInt;
    final frac = parts[1].replaceFirst(RegExp(r'0+$'), '');
    return frac.isEmpty ? formattedInt : '$formattedInt.$frac';
  }

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final responsive = context.velaResponsive;
    final isMy = widget.isMy;
    final workspace = ref.watch(posWorkspaceControllerProvider);
    final catalog = workspace.catalog;

    // Exact Decimal summary across synced branch catalog
    Decimal totalStockQty = Decimal.zero;
    int inStockCount = 0;
    int lowStockCount = 0;
    int outOfStockCount = 0;
    final Map<String, int> categoryCounts = <String, int>{};

    for (final item in catalog) {
      final qty = MoneyFormatter.parseOrZero(item.availableStock);
      if (qty > Decimal.zero) {
        totalStockQty += qty;
        inStockCount++;
        if (qty <= _lowStockThreshold) {
          lowStockCount++;
        }
      } else {
        outOfStockCount++;
      }
      final cat = item.categoryName?.trim();
      if (cat != null && cat.isNotEmpty) {
        categoryCounts[cat] = (categoryCounts[cat] ?? 0) + 1;
      }
    }

    final categories = categoryCounts.keys.toList()..sort();
    final effectiveCategory = (_selectedCategory != null && categories.contains(_selectedCategory))
        ? _selectedCategory
        : null;

    final matches = catalog
        .where((item) {
          if (effectiveCategory != null && item.categoryName?.trim() != effectiveCategory) {
            return false;
          }
          final qty = MoneyFormatter.parseOrZero(item.availableStock);
          switch (_statusFilter) {
            case _StockStatusFilter.all:
              break;
            case _StockStatusFilter.inStock:
              if (qty <= Decimal.zero) return false;
            case _StockStatusFilter.lowStock:
              if (qty <= Decimal.zero || qty > _lowStockThreshold) return false;
            case _StockStatusFilter.outOfStock:
              if (qty > Decimal.zero) return false;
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

    final bool hasActiveFilters =
        _statusFilter != _StockStatusFilter.all || effectiveCategory != null || _query.isNotEmpty;

    final statusDropdown = VelaDropdownFilter<_StockStatusFilter>(
      key: const ValueKey<String>('pos-stock-status-filter'),
      selectedValue: _statusFilter,
      isMyanmar: isMy,
      expanded: responsive.isCompactPhone,
      leadingIcon: Icons.inventory_2_outlined,
      options: <VelaDropdownOption<_StockStatusFilter>>[
        VelaDropdownOption<_StockStatusFilter>(
          value: _StockStatusFilter.all,
          label: isMy ? 'အားလုံး' : 'All Stock',
          count: catalog.length,
        ),
        VelaDropdownOption<_StockStatusFilter>(
          value: _StockStatusFilter.inStock,
          label: isMy ? 'လက်ကျန်ရှိ' : 'In Stock',
          count: inStockCount,
        ),
        VelaDropdownOption<_StockStatusFilter>(
          value: _StockStatusFilter.lowStock,
          label: isMy ? 'လက်ကျန်နည်း (≤10)' : 'Low Stock (≤10)',
          count: lowStockCount,
        ),
        VelaDropdownOption<_StockStatusFilter>(
          value: _StockStatusFilter.outOfStock,
          label: isMy ? 'ပစ္စည်းပြတ်' : 'Out of Stock',
          count: outOfStockCount,
        ),
      ],
      onChanged: (_StockStatusFilter next) => setState(() => _statusFilter = next),
    );

    final categoryDropdown = categories.isNotEmpty
        ? VelaDropdownFilter<String?>(
            key: const ValueKey<String>('pos-stock-category-filter'),
            selectedValue: effectiveCategory,
            isMyanmar: isMy,
            expanded: responsive.isCompactPhone,
            leadingIcon: Icons.category_outlined,
            options: <VelaDropdownOption<String?>>[
              VelaDropdownOption<String?>(
                value: null,
                label: isMy ? 'အမျိုးအစားအားလုံး' : 'All Categories',
                count: catalog.length,
              ),
              for (final cat in categories)
                VelaDropdownOption<String?>(value: cat, label: cat, count: categoryCounts[cat]),
            ],
            onChanged: (String? next) => setState(() => _selectedCategory = next),
          )
        : null;

    return Column(
      children: <Widget>[
        Padding(
          padding: EdgeInsets.fromLTRB(
            responsive.pagePadding,
            AppSpacing.sm + 2,
            responsive.pagePadding,
            AppSpacing.xs,
          ),
          child: VelaSegmentedControl<int>(
            key: const ValueKey<String>('pos-stock-mode-toggle'),
            isMyanmar: isMy,
            selectedValue: _section,
            options: <VelaSegmentOption<int>>[
              VelaSegmentOption<int>(
                value: 0,
                icon: Icons.search_rounded,
                label: isMy ? 'လက်ကျန်စစ်' : 'Stock Lookup',
              ),
              VelaSegmentOption<int>(
                value: 1,
                icon: Icons.fact_check_outlined,
                label: isMy ? 'စတော့ရေတွက်' : 'Cycle Counts',
              ),
            ],
            onChanged: (next) => setState(() => _section = next),
          ),
        ),
        if (_section == 1)
          Expanded(
            child: StockCountsView(
              session: widget.session,
              activeBranchId: widget.activeBranchId,
              activeBranchName: widget.activeBranchName,
              isMy: isMy,
              onScanBarcode: widget.onScanBarcode,
            ),
          )
        else ...<Widget>[
          Padding(
            padding: EdgeInsets.fromLTRB(
              responsive.pagePadding,
              AppSpacing.xs,
              responsive.pagePadding,
              AppSpacing.xs + 2,
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: <Widget>[
                // Live Branch Stock Totals Strip (Exact Decimal Math)
                VelaMetricStrip(
                  key: const ValueKey<String>('pos-stock-summary-strip'),
                  isMyanmar: isMy,
                  items: <VelaMetricItem>[
                    VelaMetricItem(
                      label: isMy ? 'ကုန်ပစ္စည်းမျိုး' : 'Total SKUs',
                      value: '${catalog.length}',
                      onTap: () => setState(() => _statusFilter = _StockStatusFilter.all),
                    ),
                    VelaMetricItem(
                      label: isMy ? 'စုစုပေါင်း လက်ကျန်' : 'Total Stock',
                      value: _formatStockTotal(totalStockQty),
                      tone: VelaStatusTone.info,
                    ),
                    VelaMetricItem(
                      label: isMy ? 'လက်ကျန်နည်း' : 'Low Stock',
                      value: '$lowStockCount',
                      tone: lowStockCount > 0 ? VelaStatusTone.warning : VelaStatusTone.neutral,
                      onTap: () => setState(
                        () => _statusFilter = _statusFilter == _StockStatusFilter.lowStock
                            ? _StockStatusFilter.all
                            : _StockStatusFilter.lowStock,
                      ),
                    ),
                    VelaMetricItem(
                      label: isMy ? 'ပစ္စည်းပြတ်' : 'Out of Stock',
                      value: '$outOfStockCount',
                      tone: outOfStockCount > 0 ? VelaStatusTone.danger : VelaStatusTone.neutral,
                      onTap: () => setState(
                        () => _statusFilter = _statusFilter == _StockStatusFilter.outOfStock
                            ? _StockStatusFilter.all
                            : _StockStatusFilter.outOfStock,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: AppSpacing.xs + 2),
                Row(
                  children: <Widget>[
                    Expanded(
                      child: VelaSearchField(
                        fieldKey: const ValueKey<String>('pos-stock-search'),
                        controller: _controller,
                        hintText: isMy
                            ? 'လက်ကျန်စစ်ဆေးရန် SKU / Barcode / အမည် ရှာပါ...'
                            : 'Search product, SKU, or barcode...',
                        isMyanmar: isMy,
                        onChanged: (v) => setState(() => _query = v),
                        onClear: () => setState(() => _query = ''),
                        onScanPressed: _scanForLookup,
                        scanLabel: isMy ? 'စကင်န်' : 'Scan',
                      ),
                    ),
                    const SizedBox(width: AppSpacing.xs),
                    IconButton(
                      key: const ValueKey<String>('pos-stock-refresh-button'),
                      tooltip: isMy ? 'လက်ကျန် ပြန်လည်ဖတ်မည်' : 'Refresh stock',
                      constraints: const BoxConstraints(
                        minWidth: AppTouchTarget.minSize,
                        minHeight: AppTouchTarget.minSize,
                      ),
                      onPressed: workspace.isSyncingCatalog ? null : _refreshStock,
                      icon: workspace.isSyncingCatalog
                          ? SizedBox(
                              width: 18,
                              height: 18,
                              child: CircularProgressIndicator(
                                strokeWidth: 2,
                                color: colors.accent,
                              ),
                            )
                          : Icon(Icons.refresh_rounded, color: colors.textPrimary),
                    ),
                  ],
                ),
                const SizedBox(height: AppSpacing.xs),
                SingleChildScrollView(
                  scrollDirection: Axis.horizontal,
                  child: Row(
                    children: <Widget>[
                      statusDropdown,
                      if (categoryDropdown != null) ...<Widget>[
                        const SizedBox(width: AppSpacing.xs + 2),
                        categoryDropdown,
                      ],
                      if (hasActiveFilters) ...<Widget>[
                        const SizedBox(width: AppSpacing.xs + 2),
                        VelaButton(
                          key: const ValueKey<String>('pos-stock-clear-filters-button'),
                          label: isMy ? 'ရှင်းမည်' : 'Reset',
                          icon: Icons.close_rounded,
                          variant: VelaButtonVariant.ghost,
                          size: VelaButtonSize.compact,
                          isMyanmar: isMy,
                          onPressed: () {
                            _controller.clear();
                            setState(() {
                              _query = '';
                              _statusFilter = _StockStatusFilter.all;
                              _selectedCategory = null;
                            });
                          },
                        ),
                      ],
                    ],
                  ),
                ),
              ],
            ),
          ),
          Expanded(
            child: RefreshIndicator(
              onRefresh: _refreshStock,
              child: matches.isEmpty
                  ? ListView(
                      physics: const AlwaysScrollableScrollPhysics(),
                      padding: EdgeInsets.fromLTRB(
                        responsive.pagePadding,
                        AppSpacing.xl,
                        responsive.pagePadding,
                        VelaBottomNavBar.scrollBottomClearance(context, extra: AppSpacing.xxl),
                      ),
                      children: <Widget>[
                        VelaEmptyState(
                          icon: Icons.inventory_2_outlined,
                          title: hasActiveFilters
                              ? (isMy
                                    ? 'ရွေးချယ်ထားသော စစ်ထုတ်မှုနှင့် ကိုက်ညီသော ပစ္စည်းမတွေ့ပါ'
                                    : 'No products match your stock filter')
                              : (isMy ? 'ကုန်ပစ္စည်းစာရင်း မရှိသေးပါ' : 'No synced stock items'),
                          subtitle: hasActiveFilters
                              ? (isMy
                                    ? 'စစ်ထုတ်မှုများကို ပြန်လည်ရှင်းလင်းပြီး ကြည့်ရှုပါ။'
                                    : 'Try resetting your status, category, or search filter.')
                              : (isMy
                                    ? 'Refresh ခလုတ်နှိပ်ပြီး ကုန်လက်ကျန်များ ဖတ်ရှုပါ။'
                                    : 'Tap Refresh to load branch stock from the server.'),
                          actionLabel: hasActiveFilters
                              ? (isMy ? 'စစ်ထုတ်မှု ရှင်းမည်' : 'Clear Filters')
                              : (isMy ? 'ပြန်လည်ဖတ်မည်' : 'Refresh Stock'),
                          onAction: hasActiveFilters
                              ? () {
                                  _controller.clear();
                                  setState(() {
                                    _query = '';
                                    _statusFilter = _StockStatusFilter.all;
                                    _selectedCategory = null;
                                  });
                                }
                              : _refreshStock,
                          isMyanmar: isMy,
                        ),
                      ],
                    )
                  : ListView.separated(
                      physics: const AlwaysScrollableScrollPhysics(),
                      padding: EdgeInsets.fromLTRB(
                        responsive.pagePadding,
                        0,
                        responsive.pagePadding,
                        VelaBottomNavBar.scrollBottomClearance(context, extra: AppSpacing.xxl),
                      ),
                      itemCount: matches.length,
                      separatorBuilder: (_, _) => const SizedBox(height: AppSpacing.sm),
                      itemBuilder: (context, index) {
                        final item = matches[index];
                        final available = MoneyFormatter.parseOrZero(item.availableStock);
                        final VelaStatusTone stockTone = available <= Decimal.zero
                            ? VelaStatusTone.danger
                            : (available <= _lowStockThreshold
                                  ? VelaStatusTone.warning
                                  : VelaStatusTone.success);
                        return _PosSurfaceCard(
                          padding: const EdgeInsets.all(AppSpacing.md),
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
                                        myanmar: isMy,
                                      ),
                                    ),
                                  ),
                                  const SizedBox(width: AppSpacing.sm),
                                  VelaStatusBadge(
                                    label: '${item.availableStock} ${item.baseUnitCode}',
                                    tone: stockTone,
                                    compact: true,
                                  ),
                                ],
                              ),
                              const SizedBox(height: AppSpacing.xs),
                              Text(
                                'SKU: ${item.sku}${item.barcode != null ? ' · Barcode: ${item.barcode}' : ''}${item.categoryName != null && item.categoryName!.isNotEmpty ? ' · ${item.categoryName}' : ''}',
                                style: AppTypography.caption(colors.textMuted),
                              ),
                              const SizedBox(height: AppSpacing.xs + 2),
                              Wrap(
                                spacing: AppSpacing.xs + 2,
                                runSpacing: AppSpacing.xs,
                                children: item.units
                                    .map(
                                      (u) => Chip(
                                        visualDensity: VisualDensity.compact,
                                        label: Text(
                                          '${u.unitCode} (×${u.factorToBase}): ${MoneyFormatter.formatMoney(u.defaultUnitPrice, scale: widget.session.currencyScale, currency: widget.session.defaultCurrency)}',
                                          style: AppTypography.caption(
                                            colors.textPrimary,
                                          ).copyWith(fontFeatures: AppTypography.tabularFeatures),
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
          ),
        ],
      ],
    );
  }
}
