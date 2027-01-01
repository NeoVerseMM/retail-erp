import 'package:flutter/foundation.dart' show kReleaseMode;
import 'package:material_ui/material_ui.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart' hide VelaBrandMark;

import '../../../core/l10n/app_l10n.dart';
import '../../../core/widgets/preferences_sheet.dart';

/// Full-page Customer Settings & Preferences screen (`/settings`), reusing
/// [CustomerSettingsBody] inside a clean opaque Material 3 [Scaffold] with
/// [VelaResponsiveContainer].
class CustomerSettingsScreen extends StatelessWidget {
  const CustomerSettingsScreen({super.key, this.isReleaseMode = kReleaseMode});

  final bool isReleaseMode;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final isMyanmar = context.isMyanmarLocale;
    final responsive = context.velaResponsive;

    return Scaffold(
      appBar: AppBar(
        toolbarHeight: isMyanmar ? 60.0 : kToolbarHeight,
        title: MediaQuery.withClampedTextScaling(
          maxScaleFactor: 1.34,
          child: Text(l10n.preferencesTitle, maxLines: 1, overflow: TextOverflow.ellipsis),
        ),
      ),
      body: SafeArea(
        top: false,
        child: SingleChildScrollView(
          child: VelaResponsiveContainer(
            maxWidth: VelaConstants.maxDetailWidth,
            padding: EdgeInsets.fromLTRB(
              responsive.pagePadding,
              AppSpacing.sm,
              responsive.pagePadding,
              AppSpacing.xxl,
            ),
            child: CustomerSettingsBody(isReleaseMode: isReleaseMode, isSheet: false),
          ),
        ),
      ),
    );
  }
}

/// Embedded Customer Settings tab rendered in the 5th `StatefulShellBranch`
/// (`/portal/settings`) of `PortalShellScreen`, reusing [CustomerSettingsBody]
/// with scroll clearance above the floating translucent [VelaBottomNavBar].
class PortalSettingsTab extends StatelessWidget {
  const PortalSettingsTab({super.key, this.isReleaseMode = kReleaseMode});

  final bool isReleaseMode;

  @override
  Widget build(BuildContext context) {
    final responsive = context.velaResponsive;

    return ListView(
      key: const ValueKey<String>('portal-settings-tab-scroll'),
      physics: const AlwaysScrollableScrollPhysics(),
      padding: EdgeInsets.zero,
      children: <Widget>[
        VelaResponsiveContainer(
          maxWidth: VelaConstants.maxDetailWidth,
          padding: EdgeInsets.fromLTRB(
            responsive.pagePadding,
            AppSpacing.sm,
            responsive.pagePadding,
            VelaBottomNavBar.scrollBottomClearance(context, extra: AppSpacing.xxl),
          ),
          child: CustomerSettingsBody(isReleaseMode: isReleaseMode, isSheet: false),
        ),
      ],
    );
  }
}
