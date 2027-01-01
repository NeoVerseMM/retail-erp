import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart';

import '../../../core/router/pos_router.dart';
import '../../auth/domain/staff_auth_models.dart';
import '../../sales_history/presentation/sales_history_screens.dart';
import '../domain/pos_permissions.dart';
import 'pos_controller.dart';
import 'pos_outbox_screen.dart';

/// Immutable specification for a single card in the **Services** Grid View.
@immutable
class PosServiceTileSpec {
  const PosServiceTileSpec({
    required this.tileKey,
    required this.title,
    required this.subtitle,
    required this.icon,
    required this.iconBackground,
    required this.iconForeground,
    required this.onTap,
    this.badgeCount = 0,
  });

  final Key tileKey;
  final String title;
  final String subtitle;
  final IconData icon;
  final Color iconBackground;
  final Color iconForeground;
  final VoidCallback onTap;
  final int badgeCount;
}

/// Extensible permission-filtered **Services** Grid View for Vela POS.
///
/// Hosts fast navigation cards for Invoices, Sales Returns, Offline Outbox
/// (with live pending count badge), Cashier Shift, Held Carts, and Staff PIN
/// Switch across 2 columns on phones, 3 columns on tablets, and 4 columns on
/// wide tablets (`ADR-0023`, 100% opaque Material 3, zero `BackdropFilter`).
class PosServicesView extends ConsumerWidget {
  const PosServicesView({
    super.key,
    required this.session,
    required this.isMy,
    required this.onOpenShift,
    required this.onOpenHeldCarts,
    required this.onOpenPinSwitch,
    this.activeBranchName,
  });

  final StaffSession session;
  final bool isMy;
  final Future<void> Function() onOpenShift;
  final Future<void> Function() onOpenHeldCarts;
  final Future<void> Function() onOpenPinSwitch;
  final String? activeBranchName;

  Future<void> _pushRouteOrFallback(
    BuildContext context, {
    required String routePath,
    required WidgetBuilder fallbackBuilder,
  }) async {
    final router = GoRouter.maybeOf(context);
    if (router != null) {
      await context.push<void>(routePath);
      return;
    }
    await Navigator.of(context).push<void>(MaterialPageRoute<void>(builder: fallbackBuilder));
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final colors = context.appColors;
    final responsive = context.velaResponsive;
    final workspace = ref.watch(posWorkspaceControllerProvider);
    final permissions = PosPermissions(session.permissions);
    final pendingCount = workspace.pendingOutboxCount;

    final tiles = <PosServiceTileSpec>[
      if (permissions.canAccessInvoices)
        PosServiceTileSpec(
          tileKey: const ValueKey<String>('service-tile-invoices'),
          title: isMy ? 'ဘောက်ချာများ' : 'Invoices',
          subtitle: isMy
              ? 'ဘောက်ချာရှာဖွေ၊ ပရင့်ထပ်ထုတ်နှင့် ပယ်ဖျက်ရန်'
              : 'Search history, reprint receipts & void',
          icon: Icons.receipt_long_rounded,
          iconBackground: colors.accentSoft,
          iconForeground: colors.accent,
          onTap: () => unawaited(
            _pushRouteOrFallback(
              context,
              routePath: PosRoutes.invoices,
              fallbackBuilder: (_) => const PosSalesInvoicesScreen(),
            ),
          ),
        ),
      if (permissions.canAccessReturns)
        PosServiceTileSpec(
          tileKey: const ValueKey<String>('service-tile-returns'),
          title: isMy ? 'ပြန်အမ်းမှတ်တမ်း' : 'Sales Returns',
          subtitle: isMy
              ? 'ငွေပြန်အမ်းနှင့် Credit Note မှတ်တမ်းများ'
              : 'Cash refunds & customer credit notes',
          icon: Icons.assignment_return_rounded,
          iconBackground: colors.warningSoft,
          iconForeground: colors.warning,
          onTap: () => unawaited(
            _pushRouteOrFallback(
              context,
              routePath: PosRoutes.returns,
              fallbackBuilder: (_) => const PosSalesReturnsScreen(),
            ),
          ),
        ),
      if (permissions.canAccessOutbox)
        PosServiceTileSpec(
          tileKey: const ValueKey<String>('service-tile-outbox'),
          title: isMy ? 'အော့ဖ်လိုင်း တန်းစီ' : 'Offline Outbox',
          subtitle: pendingCount > 0
              ? (isMy
                    ? 'စင့်ခ်ရန်ကျန် $pendingCount ခု · ယခုပို့ရန်'
                    : '$pendingCount pending sale(s) ready to sync')
              : (isMy
                    ? 'အော့ဖ်လိုင်းနှင့် ကောင်တာ ဘောင်ချာများ'
                    : 'Manual sync queue & receipt history'),
          icon: Icons.cloud_sync_rounded,
          iconBackground: pendingCount > 0 ? colors.warningSoft : colors.successSoft,
          iconForeground: pendingCount > 0 ? colors.warning : colors.success,
          badgeCount: pendingCount,
          onTap: () => unawaited(
            _pushRouteOrFallback(
              context,
              routePath: PosRoutes.outbox,
              fallbackBuilder: (_) => const PosOfflineOutboxScreen(),
            ),
          ),
        ),
      if (permissions.canAccessShifts)
        PosServiceTileSpec(
          tileKey: const ValueKey<String>('service-tile-shift'),
          title: isMy ? 'ကောင်တာအဆိုင်း' : 'Cashier Shift',
          subtitle: isMy
              ? 'ငွေသေတ္တာဖွင့်/ပိတ်နှင့် ငွေထည့်/ထုတ်'
              : 'Open drawer, cash drops & close shift',
          icon: Icons.point_of_sale_rounded,
          iconBackground: colors.accentSoft,
          iconForeground: colors.accent,
          onTap: () => unawaited(onOpenShift()),
        ),
      if (permissions.canAccessHeldCarts)
        PosServiceTileSpec(
          tileKey: const ValueKey<String>('service-tile-held-carts'),
          title: isMy ? 'ဆိုင်းထားသော စျေးခြင်း' : 'Held Carts',
          subtitle: isMy
              ? 'ခေတ္တသိမ်းထားသော အရောင်းများ ပြန်ဖွင့်ရန်'
              : 'Resume or discard parked draft orders',
          icon: Icons.pause_circle_outline_rounded,
          iconBackground: colors.surfaceSubtle,
          iconForeground: colors.textPrimary,
          onTap: () => unawaited(onOpenHeldCarts()),
        ),
      PosServiceTileSpec(
        tileKey: const ValueKey<String>('service-tile-pin-switch'),
        title: isMy ? 'ဝန်ထမ်း PIN ပြောင်း' : 'Staff PIN Switch',
        subtitle: isMy
            ? 'ကောင်တာစက်ပေါ်တွင် ဝန်ထမ်းအမြန်ပြောင်းရန်'
            : 'Quick cashier handoff at this terminal',
        icon: Icons.pin_outlined,
        iconBackground: colors.accentSoft,
        iconForeground: colors.accent,
        onTap: () => unawaited(onOpenPinSwitch()),
      ),
    ];

    final double bottomClearance = VelaBottomNavBar.scrollBottomClearance(
      context,
      extra: AppSpacing.xxl,
    );

    return LayoutBuilder(
      builder: (BuildContext ctx, BoxConstraints constraints) {
        final double width = constraints.maxWidth;
        final int columns = width >= 1000 ? 4 : (width >= 600 ? 3 : 2);
        final double gridGap = responsive.isCompactPhone ? 10 : 12;
        final double textScale = MediaQuery.textScalerOf(ctx).scale(1.0).clamp(1.0, 1.8).toDouble();
        final double baseExtent = isMy ? 160 : (responsive.isCompactPhone ? 140 : 144);
        final double mainAxisExtent = (baseExtent * textScale).ceilToDouble();

        return CustomScrollView(
          key: const ValueKey<String>('pos-services-scroll-view'),
          slivers: <Widget>[
            SliverPadding(
              padding: EdgeInsets.fromLTRB(
                responsive.pagePadding,
                AppSpacing.sm + 2,
                responsive.pagePadding,
                AppSpacing.sm,
              ),
              sliver: SliverToBoxAdapter(
                child: Align(
                  alignment: Alignment.topCenter,
                  child: ConstrainedBox(
                    constraints: const BoxConstraints(maxWidth: VelaConstants.maxShellContentWidth),
                    child: VelaSectionHeader(
                      title: isMy ? 'ကောင်တာ ဝန်ဆောင်မှုများ' : 'Counter Services',
                      subtitle: (activeBranchName ?? '').trim().isNotEmpty
                          ? '${activeBranchName!.trim()} · ${session.fullName}'
                          : '${session.shopName} · ${session.fullName}',
                      isMyanmar: isMy,
                    ),
                  ),
                ),
              ),
            ),
            SliverPadding(
              padding: EdgeInsets.fromLTRB(
                responsive.pagePadding,
                AppSpacing.xs,
                responsive.pagePadding,
                bottomClearance,
              ),
              sliver: SliverToBoxAdapter(
                child: Align(
                  alignment: Alignment.topCenter,
                  child: ConstrainedBox(
                    constraints: const BoxConstraints(maxWidth: VelaConstants.maxShellContentWidth),
                    child: GridView.builder(
                      key: const ValueKey<String>('pos-services-grid'),
                      shrinkWrap: true,
                      physics: const NeverScrollableScrollPhysics(),
                      gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
                        crossAxisCount: columns,
                        crossAxisSpacing: gridGap,
                        mainAxisSpacing: gridGap,
                        mainAxisExtent: mainAxisExtent,
                      ),
                      itemCount: tiles.length,
                      itemBuilder: (BuildContext tileCtx, int index) {
                        return _ServiceGridCard(spec: tiles[index], isMy: isMy);
                      },
                    ),
                  ),
                ),
              ),
            ),
          ],
        );
      },
    );
  }
}

class _ServiceGridCard extends StatelessWidget {
  const _ServiceGridCard({required this.spec, required this.isMy});

  final PosServiceTileSpec spec;
  final bool isMy;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final responsive = context.velaResponsive;
    final double iconBoxSize = responsive.isCompactPhone ? 36 : 40;

    return VelaCard(
      key: spec.tileKey,
      onTap: spec.onTap,
      padding: EdgeInsets.all(responsive.isCompactPhone ? 11 : 13),
      semanticLabel: spec.badgeCount > 0 ? '${spec.title}, ${spec.badgeCount} pending' : spec.title,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Row(
            children: <Widget>[
              ExcludeSemantics(
                child: Container(
                  width: iconBoxSize,
                  height: iconBoxSize,
                  decoration: BoxDecoration(
                    color: spec.iconBackground,
                    borderRadius: BorderRadius.circular(AppRadius.md),
                  ),
                  alignment: Alignment.center,
                  child: Icon(
                    spec.icon,
                    size: responsive.iconSize(20, min: 18, max: 22),
                    color: spec.iconForeground,
                  ),
                ),
              ),
              const Spacer(),
              if (spec.badgeCount > 0)
                VelaStatusBadge(
                  key: const ValueKey<String>('service-tile-outbox-badge'),
                  label: spec.badgeCount > 99 ? '99+' : '${spec.badgeCount}',
                  tone: VelaStatusTone.warning,
                  compact: true,
                )
              else
                Icon(
                  Icons.chevron_right_rounded,
                  size: responsive.iconSize(18),
                  color: colors.textMuted,
                ),
            ],
          ),
          const Spacer(),
          Text(
            spec.title,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: AppTypography.withMyanmarSafety(
              AppTypography.bodyStrong(
                colors.textPrimary,
                myanmar: isMy,
              ).copyWith(fontSize: responsive.fontSize(14, min: 12.5, max: 16)),
              forceLineHeight: isMy,
            ),
          ),
          const SizedBox(height: 2),
          Text(
            spec.subtitle,
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
            style: AppTypography.withMyanmarSafety(
              AppTypography.caption(
                colors.textSecondary,
                myanmar: isMy,
              ).copyWith(fontSize: responsive.fontSize(11.5, min: 10.5, max: 13)),
              forceLineHeight: isMy,
            ),
          ),
        ],
      ),
    );
  }
}
