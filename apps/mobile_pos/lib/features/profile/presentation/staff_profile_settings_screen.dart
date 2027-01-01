import 'package:flutter/foundation.dart' show kReleaseMode;
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart';

import '../../auth/presentation/staff_auth_controller.dart';
import '../../pos/presentation/pos_controller.dart';
import 'staff_profile_settings_sheet.dart';

export '../../pos/presentation/pos_settings_screens.dart' show PosSecuritySettingsScreen;

/// Full-page opaque Material 3 **Manage Profile** screen (`/pos/settings`).
///
/// Reuses [StaffProfileSettingsSheet] in [StaffSettingsSectionMode.profileOnly]
/// full-page `Scaffold` + `AppBar` mode so staff can view and edit their
/// profile exclusively when tapping Manage Profile.
class StaffProfileSettingsScreen extends ConsumerWidget {
  const StaffProfileSettingsScreen({super.key, this.isReleaseMode = kReleaseMode});

  final bool isReleaseMode;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final session = ref.watch(staffAuthControllerProvider).asData?.value;
    final workspace = ref.watch(posWorkspaceControllerProvider);

    if (session == null || !session.isStaff) {
      return const Scaffold(body: Center(child: VelaLoadingIndicator()));
    }

    return StaffProfileSettingsSheet(
      fullPage: true,
      mode: StaffSettingsSectionMode.profileOnly,
      session: session,
      activeBranchName: workspace.activeBranch?.name,
      isReleaseMode: isReleaseMode,
      onProfileUpdated: (updated) {
        ref
            .read(staffAuthControllerProvider.notifier)
            .updateCurrentSessionProfile(fullName: updated.fullName, phone: updated.phone);
      },
    );
  }
}
