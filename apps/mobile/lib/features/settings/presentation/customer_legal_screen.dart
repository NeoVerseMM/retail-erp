import 'package:material_ui/material_ui.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart' hide VelaBrandMark;

import '../../../core/l10n/app_l10n.dart';
import '../../../core/widgets/legal_privacy_sheet.dart';

/// Full-page Privacy & Legal transparency screen (`/legal` and `/portal/legal`),
/// reusing [CustomerLegalBody] inside an opaque Material 3 [Scaffold].
class CustomerLegalScreen extends StatelessWidget {
  const CustomerLegalScreen({super.key});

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
          child: Text(l10n.privacyAndLegalTitle, maxLines: 1, overflow: TextOverflow.ellipsis),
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
              child: const CustomerLegalBody(showCloseButton: false),
            ),
          ),
        ),
      ),
    );
  }
}
