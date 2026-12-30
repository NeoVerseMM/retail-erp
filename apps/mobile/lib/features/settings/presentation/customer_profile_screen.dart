import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart' hide VelaBrandMark;

import '../../../core/errors/app_failure.dart';
import '../../../core/l10n/app_l10n.dart';
import '../../../core/widgets/app_feedback.dart';
import '../../../core/widgets/customer_profile_sheet.dart';
import '../../portal/presentation/portal_providers.dart';

/// Full-page Customer Profile screen (`/portal/profile`, strictly authenticated
/// customers only), reusing [CustomerProfileBody] inside an opaque Material 3
/// [Scaffold] with pull-to-refresh and [VelaResponsiveContainer].
class CustomerProfileScreen extends ConsumerWidget {
  const CustomerProfileScreen({super.key});

  Future<void> _handleRefresh(BuildContext context, WidgetRef ref, AppL10n l10n) async {
    try {
      final failure = await ref.read(portalProfileProvider.notifier).refresh();
      if (failure != null && context.mounted) {
        showSafeRefreshErrorSnackBar(context, failure);
      }
    } on AppFailure catch (failure) {
      if (context.mounted) {
        showSafeRefreshErrorSnackBar(context, failure);
      }
    } catch (_) {
      if (context.mounted) {
        showSafeRefreshErrorSnackBar(context, ServerFailure(message: l10n.refreshFailedFallback));
      }
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final isMyanmar = context.isMyanmarLocale;
    final responsive = context.velaResponsive;

    return Scaffold(
      appBar: AppBar(
        toolbarHeight: isMyanmar ? 60.0 : kToolbarHeight,
        title: MediaQuery.withClampedTextScaling(
          maxScaleFactor: 1.34,
          child: Text(l10n.customerProfileTitle, maxLines: 1, overflow: TextOverflow.ellipsis),
        ),
      ),
      body: SafeArea(
        top: false,
        child: RefreshIndicator(
          onRefresh: () => _handleRefresh(context, ref, l10n),
          child: SingleChildScrollView(
            physics: const AlwaysScrollableScrollPhysics(),
            child: VelaResponsiveContainer(
              maxWidth: VelaConstants.maxDetailWidth,
              padding: EdgeInsets.fromLTRB(
                responsive.pagePadding,
                AppSpacing.sm,
                responsive.pagePadding,
                AppSpacing.xxl,
              ),
              child: const CustomerProfileBody(isSheet: false),
            ),
          ),
        ),
      ),
    );
  }
}
