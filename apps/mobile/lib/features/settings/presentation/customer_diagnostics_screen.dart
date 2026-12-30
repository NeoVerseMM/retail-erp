import 'package:flutter/foundation.dart' show kReleaseMode;
import 'package:material_ui/material_ui.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart' hide VelaBrandMark;

import '../../../core/l10n/app_l10n.dart';
import '../../../core/widgets/diagnostics_sheet.dart';

/// Full-page Diagnostics & Server Logs / Support Information screen
/// (`/diagnostics` and `/portal/diagnostics`), reusing [CustomerDiagnosticsBody]
/// inside an opaque Material 3 [Scaffold] with [SelectionArea].
class CustomerDiagnosticsScreen extends StatelessWidget {
  const CustomerDiagnosticsScreen({super.key, this.isReleaseMode = kReleaseMode});

  final bool isReleaseMode;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final isMyanmar = context.isMyanmarLocale;
    final responsive = context.velaResponsive;
    final title = isReleaseMode ? l10n.supportInfoTitle : l10n.diagnosticsTitle;

    return Scaffold(
      appBar: AppBar(
        toolbarHeight: isMyanmar ? 60.0 : kToolbarHeight,
        title: MediaQuery.withClampedTextScaling(
          maxScaleFactor: 1.34,
          child: Text(title, maxLines: 1, overflow: TextOverflow.ellipsis),
        ),
      ),
      body: SafeArea(
        top: false,
        child: SelectionArea(
          child: SingleChildScrollView(
            child: VelaResponsiveContainer(
              maxWidth: VelaConstants.maxDetailWidth,
              padding: EdgeInsets.fromLTRB(
                responsive.pagePadding,
                AppSpacing.sm,
                responsive.pagePadding,
                AppSpacing.xxl,
              ),
              child: CustomerDiagnosticsBody(isReleaseMode: isReleaseMode),
            ),
          ),
        ),
      ),
    );
  }
}
