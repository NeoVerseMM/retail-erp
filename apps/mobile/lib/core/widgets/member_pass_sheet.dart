import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart' hide VelaBrandMark;

import '../../features/portal/domain/portal_models.dart';
import '../l10n/app_l10n.dart';
import 'app_bottom_sheet_scaffold.dart';
import 'vela_brand_mark.dart';

Future<void> showMemberPassSheet(BuildContext context, {required PortalProfile profile}) {
  return showAppModalBottomSheet<void>(
    context: context,
    builder: (_) => MemberPassSheet(profile: profile),
  );
}

/// Digital Member & Loyalty Pass bottom sheet displaying the customer's shop
/// identity, loyalty balance, and a scannable `vela://member/<CODE>` QR code
/// (`VelaQrCodeCard`) for fast Vela POS counter scanning.
class MemberPassSheet extends StatelessWidget {
  const MemberPassSheet({super.key, required this.profile});

  final PortalProfile profile;

  Future<void> _copyCode(BuildContext context, bool isMyanmar) async {
    final l10n = context.l10n;
    await Clipboard.setData(ClipboardData(text: profile.code));
    if (!context.mounted) {
      return;
    }
    VelaSnackBar.show(
      context,
      message: l10n.memberCodeCopiedMessage,
      tone: VelaStatusTone.success,
      isMyanmar: isMyanmar,
    );
  }

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final l10n = context.l10n;
    final isMyanmar = context.isMyanmarLocale;
    final responsive = context.velaResponsive;
    final isLargeText = responsive.isLargeTextScale;

    return AppBottomSheetScaffold(
      title: l10n.memberPassTitle,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          SizedBox(height: responsive.spacing(AppSpacing.xs)),
          DecoratedBox(
            decoration: BoxDecoration(
              gradient: LinearGradient(
                begin: Alignment.topLeft,
                end: Alignment.bottomRight,
                colors: <Color>[colors.primary, colors.primaryDeep],
              ),
              borderRadius: BorderRadius.circular(AppRadius.dialog),
            ),
            child: Padding(
              padding: EdgeInsets.all(responsive.cardPadding),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: <Widget>[
                  Row(
                    children: <Widget>[
                      VelaBrandMark(size: responsive.isCompactPhone ? 32 : 36, elevated: false),
                      const SizedBox(width: AppSpacing.md),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: <Widget>[
                            Text(
                              profile.tenantName,
                              maxLines: isLargeText ? 2 : 1,
                              overflow: TextOverflow.ellipsis,
                              style: AppTypography.withMyanmarSafety(
                                AppTypography.sectionTitle(
                                  colors.onPrimary,
                                  myanmar: true,
                                ).copyWith(fontSize: context.velaFont(16, min: 14, max: 19)),
                              ),
                            ),
                            if (profile.tenantNameSecondary != null &&
                                profile.tenantNameSecondary!.trim().isNotEmpty)
                              Text(
                                profile.tenantNameSecondary!.trim(),
                                maxLines: isLargeText ? 2 : 1,
                                overflow: TextOverflow.ellipsis,
                                style: AppTypography.withMyanmarSafety(
                                  AppTypography.caption(
                                    colors.heroMuted,
                                    myanmar: true,
                                  ).copyWith(fontSize: context.velaFont(12.5, min: 11.5, max: 15)),
                                ),
                              ),
                          ],
                        ),
                      ),
                    ],
                  ),
                  SizedBox(height: responsive.spacing(AppSpacing.md)),
                  Text(
                    profile.name,
                    style: AppTypography.withMyanmarSafety(
                      AppTypography.pageTitle(
                        colors.onPrimary,
                        myanmar: true,
                      ).copyWith(fontSize: context.velaFont(21, min: 18, max: 25)),
                    ),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    '${profile.code} • ${profile.phone}',
                    style: AppTypography.caption(colors.heroMuted, myanmar: isMyanmar).copyWith(
                      fontSize: context.velaFont(12.5, min: 11.5, max: 15),
                      fontFeatures: AppTypography.tabularFeatures,
                    ),
                  ),
                  SizedBox(height: responsive.spacing(AppSpacing.md)),
                  Container(
                    padding: EdgeInsets.symmetric(
                      horizontal: responsive.isCompactPhone ? AppSpacing.sm + 2 : AppSpacing.md,
                      vertical: AppSpacing.sm,
                    ),
                    decoration: BoxDecoration(
                      color: colors.heroBadgeBg,
                      borderRadius: BorderRadius.circular(AppRadius.control),
                    ),
                    child: Wrap(
                      alignment: WrapAlignment.spaceBetween,
                      crossAxisAlignment: WrapCrossAlignment.center,
                      spacing: AppSpacing.sm,
                      runSpacing: AppSpacing.xs,
                      children: <Widget>[
                        Text(
                          l10n.loyaltyPointsLabel,
                          style: AppTypography.withMyanmarSafety(
                            AppTypography.label(colors.heroMuted, myanmar: isMyanmar),
                          ),
                        ),
                        Text(
                          MoneyFormatter.formatPoints(
                            profile.loyaltyBalance,
                            unitLabel: l10n.pointsUnitLabel,
                          ),
                          style: AppTypography.bodyStrong(
                            colors.onPrimary,
                            myanmar: isMyanmar,
                          ).copyWith(fontFeatures: AppTypography.tabularFeatures),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ),
          SizedBox(height: responsive.sectionGap),
          // Wrap VelaQrCodeCard's internal SelectableText in unified card semantics
          // so screen readers announce the QR pass cleanly without a sub-48dp
          // read-only EditableText longPress tap-target violation.
          Semantics(
            container: true,
            image: true,
            label: '${l10n.memberBarcodeSemanticLabel}: ${profile.code}',
            value: l10n.memberPassCounterHint,
            child: ExcludeSemantics(
              child: VelaQrCodeCard(
                data: VelaQrCodeCard.buildMemberQrPayload(profile.code),
                displayCode: profile.code,
                subtitle: l10n.memberPassCounterHint,
                qrSize: responsive.qrSize(),
                showCopyAction: false,
                semanticLabel: '${l10n.memberBarcodeSemanticLabel}: ${profile.code}',
                isMyanmar: isMyanmar,
              ),
            ),
          ),
          SizedBox(height: responsive.spacing(AppSpacing.md)),
          VelaButton(
            key: const ValueKey<String>('vela-member-pass-copy-btn'),
            label: l10n.copyMemberCodeAction,
            icon: Icons.content_copy_rounded,
            variant: VelaButtonVariant.tonal,
            fullWidth: true,
            isMyanmar: isMyanmar,
            onPressed: () => _copyCode(context, isMyanmar),
          ),
        ],
      ),
    );
  }
}
