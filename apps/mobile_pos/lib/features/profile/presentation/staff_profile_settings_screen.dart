import 'dart:async';

import 'package:flutter/foundation.dart' show kReleaseMode;
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart';

import '../../../core/config/pos_server_url_controller.dart';
import '../../../core/preferences/pos_preferences_controller.dart';
import '../../../core/router/pos_router.dart';
import '../../auth/presentation/staff_auth_controller.dart';
import '../../pin_switch/presentation/pin_switch_sheet.dart';
import '../../pos/presentation/pos_controller.dart';
import 'staff_profile_settings_sheet.dart';

/// Full-page opaque Material 3 **Staff Profile & Account Settings** screen (`/pos/settings`).
///
/// Reuses [StaffProfileSettingsSheet] in full-page `Scaffold` + `AppBar` mode wired
/// directly to live Riverpod auth, workspace, preferences, and GoRouter navigation.
class StaffProfileSettingsScreen extends ConsumerWidget {
  const StaffProfileSettingsScreen({super.key, this.isReleaseMode = kReleaseMode});

  final bool isReleaseMode;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final session = ref.watch(staffAuthControllerProvider).asData?.value;
    final workspace = ref.watch(posWorkspaceControllerProvider);
    final config = ref.watch(posAppConfigProvider);
    final prefs = ref.watch(posPreferencesProvider);
    final isMy = prefs.locale == AppLocaleCode.my;

    if (session == null || !session.isStaff) {
      return const Scaffold(body: Center(child: VelaLoadingIndicator()));
    }

    final resolvedBranchId = workspace.activeBranchId.trim().isNotEmpty
        ? workspace.activeBranchId.trim()
        : session.branchId;

    return StaffProfileSettingsSheet(
      fullPage: true,
      session: session,
      activeBranchName: workspace.activeBranch?.name,
      activeServerUrl: config.apiBaseUrl,
      appVersion: config.appVersion,
      cachedCatalogCount: workspace.catalog.length,
      cachedCustomerCount: workspace.customers.length,
      pendingOutboxCount: workspace.pendingOutboxCount,
      isReleaseMode: isReleaseMode,
      onOpenDevServer: isReleaseMode ? null : () => unawaited(showPosDevServerSheet(context)),
      onOpenShift: resolvedBranchId.isEmpty
          ? null
          : () {
              final router = GoRouter.maybeOf(context);
              if (router != null) {
                unawaited(context.push(PosRoutes.shift));
              }
            },
      onOpenPinSwitch: resolvedBranchId.isEmpty
          ? null
          : () async {
              final switched = await showPinSwitchSheet(
                context: context,
                currentSession: session,
                branchId: resolvedBranchId,
                isMyanmar: isMy,
              );
              if (switched == null || !context.mounted) return;
              await ref.read(staffAuthControllerProvider.notifier).adoptPinSession(switched);
              if (!context.mounted) return;
              VelaSnackBar.show(
                context,
                message: isMy
                    ? 'ဝန်ထမ်း ${switched.session.fullName} သို့ ပြောင်းလဲပြီးပါပြီ'
                    : 'Switched cashier to ${switched.session.fullName}',
                tone: VelaStatusTone.success,
                isMyanmar: isMy,
              );
            },
      onSignOut: () async {
        final confirmed = await showVelaConfirmDialog(
          context: context,
          title: isMy ? 'အကောင့်ထွက်မည်လား?' : 'Sign Out of Vela POS?',
          message: isMy
              ? 'ဆာဗာသို့ မပို့ရသေးသော အော့ဖ်လိုင်းအရောင်းများကို စက်တွင် ထိန်းသိမ်းထားပါသည်။'
              : 'Your session will end on this device. Any unsynced offline sales remain safely stored.',
          confirmLabel: isMy ? 'အကောင့်ထွက်မည်' : 'Sign Out',
          tone: VelaDialogTone.danger,
          icon: Icons.logout_rounded,
          isMyanmar: isMy,
        );
        if (!confirmed || !context.mounted) return;
        await ref.read(staffAuthControllerProvider.notifier).logout();
      },
      onForceSignOut: () => unawaited(ref.read(staffAuthControllerProvider.notifier).logout()),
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
}
