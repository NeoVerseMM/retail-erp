import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import '../constants/vela_constants.dart';
import '../dialogs/vela_dialogs.dart';
import '../enums/vela_enums.dart';
import '../responsive/vela_responsive.dart';
import '../theme/app_theme.dart';
import '../theme/app_tokens.dart';
import 'vela_button.dart';

/// Unified empty-state view with responsive tonal icon badge, Myanmar-safe copy,
/// and optional `>= 48 dp` primary/tonal action.
class VelaEmptyState extends StatelessWidget {
  const VelaEmptyState({
    super.key,
    required this.title,
    this.subtitle,
    this.icon = Icons.inbox_outlined,
    this.actionLabel,
    this.onAction,
    this.isMyanmar = false,
  });

  final String title;
  final String? subtitle;
  final IconData icon;
  final String? actionLabel;
  final VoidCallback? onAction;
  final bool isMyanmar;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final responsive = context.velaResponsive;
    final myLocale = isMyanmar || context.isMyanmarLocale;
    final titleMyanmar = myLocale || VelaConstants.containsMyanmar(title);
    final subtitleMyanmar =
        subtitle != null && (myLocale || VelaConstants.containsMyanmar(subtitle!));
    final double badgeSize = responsive.isCompactPhone ? 56 : 64;

    return Center(
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: VelaConstants.maxDialogWidth),
        child: Padding(
          padding: EdgeInsets.symmetric(
            horizontal: responsive.pagePadding,
            vertical: responsive.sectionGap,
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              Container(
                width: badgeSize,
                height: badgeSize,
                decoration: BoxDecoration(color: colors.surfaceSubtle, shape: BoxShape.circle),
                alignment: Alignment.center,
                child: Icon(
                  icon,
                  size: responsive.iconSize(VelaConstants.iconXl, min: 24, max: 36),
                  color: colors.textSecondary,
                ),
              ),
              const SizedBox(height: AppSpacing.md),
              Text(
                title,
                textAlign: TextAlign.center,
                style: AppTypography.withMyanmarSafety(
                  AppTypography.sectionTitle(
                    colors.textPrimary,
                    myanmar: titleMyanmar,
                  ).copyWith(fontSize: responsive.fontSize(17, min: 15, max: 21)),
                  forceLineHeight: titleMyanmar,
                ),
              ),
              if (subtitle != null && subtitle!.trim().isNotEmpty) ...<Widget>[
                const SizedBox(height: AppSpacing.xs),
                Text(
                  subtitle!,
                  textAlign: TextAlign.center,
                  style: AppTypography.withMyanmarSafety(
                    AppTypography.body(
                      colors.textSecondary,
                      myanmar: subtitleMyanmar,
                    ).copyWith(fontSize: responsive.fontSize(14, min: 12.5, max: 16.5)),
                    forceLineHeight: subtitleMyanmar,
                  ),
                ),
              ],
              if (actionLabel != null && onAction != null) ...<Widget>[
                const SizedBox(height: AppSpacing.lg),
                VelaButton(
                  label: actionLabel!,
                  variant: VelaButtonVariant.tonal,
                  size: VelaButtonSize.standard,
                  isMyanmar: myLocale,
                  onPressed: onAction,
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

/// Unified error-state view with responsive danger icon badge, Myanmar-safe copy,
/// optional 1-tap copyable `requestId` support pill, and primary Retry CTA.
class VelaErrorState extends StatelessWidget {
  const VelaErrorState({
    super.key,
    required this.title,
    required this.message,
    this.icon = Icons.error_outline_rounded,
    this.requestId,
    this.retryLabel,
    this.onRetry,
    this.requestIdCopiedMessage,
    this.isMyanmar = false,
  });

  final String title;
  final String message;
  final IconData icon;
  final String? requestId;
  final String? retryLabel;
  final VoidCallback? onRetry;
  final String? requestIdCopiedMessage;
  final bool isMyanmar;

  Future<void> _copyRequestId(BuildContext context, String value, bool myLocale) async {
    await Clipboard.setData(ClipboardData(text: value));
    if (!context.mounted) {
      return;
    }
    VelaSnackBar.show(
      context,
      message:
          requestIdCopiedMessage ?? (myLocale ? 'Request ID ကူးယူပြီးပါပြီ' : 'Request ID copied'),
      tone: VelaStatusTone.info,
      isMyanmar: myLocale,
    );
  }

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final responsive = context.velaResponsive;
    final highContrast = context.isHighContrast;
    final myLocale = isMyanmar || context.isMyanmarLocale;
    final titleMyanmar = myLocale || VelaConstants.containsMyanmar(title);
    final messageMyanmar = myLocale || VelaConstants.containsMyanmar(message);
    final trimmedRequestId = requestId?.trim();
    final hasRequestId = trimmedRequestId != null && trimmedRequestId.isNotEmpty;
    final double badgeSize = responsive.isCompactPhone ? 56 : 64;

    return Center(
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: VelaConstants.maxDialogWidth),
        child: Padding(
          padding: EdgeInsets.symmetric(
            horizontal: responsive.pagePadding,
            vertical: responsive.sectionGap,
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              Container(
                width: badgeSize,
                height: badgeSize,
                decoration: BoxDecoration(
                  color: colors.dangerSoft,
                  shape: BoxShape.circle,
                  border: highContrast
                      ? Border.all(
                          color: colors.danger,
                          width: VelaConstants.borderWidthHighContrast,
                        )
                      : null,
                ),
                alignment: Alignment.center,
                child: Icon(
                  icon,
                  size: responsive.iconSize(VelaConstants.iconXl, min: 24, max: 36),
                  color: colors.danger,
                ),
              ),
              const SizedBox(height: AppSpacing.md),
              Text(
                title,
                textAlign: TextAlign.center,
                style: AppTypography.withMyanmarSafety(
                  AppTypography.sectionTitle(
                    colors.textPrimary,
                    myanmar: titleMyanmar,
                  ).copyWith(fontSize: responsive.fontSize(17, min: 15, max: 21)),
                  forceLineHeight: titleMyanmar,
                ),
              ),
              const SizedBox(height: AppSpacing.xs),
              Text(
                message,
                textAlign: TextAlign.center,
                style: AppTypography.withMyanmarSafety(
                  AppTypography.body(
                    colors.textSecondary,
                    myanmar: messageMyanmar,
                  ).copyWith(fontSize: responsive.fontSize(14, min: 12.5, max: 16.5)),
                  forceLineHeight: messageMyanmar,
                ),
              ),
              if (hasRequestId) ...<Widget>[
                const SizedBox(height: AppSpacing.md),
                Semantics(
                  button: true,
                  label: 'Copy Request ID $trimmedRequestId',
                  child: Material(
                    color: colors.surfaceSubtle,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(AppRadius.pill),
                      side: BorderSide(
                        color: highContrast ? colors.controlBorder : colors.border,
                        width: VelaConstants.borderWidthHairline,
                      ),
                    ),
                    clipBehavior: Clip.antiAlias,
                    child: InkWell(
                      onTap: () => _copyRequestId(context, trimmedRequestId, myLocale),
                      child: ConstrainedBox(
                        constraints: const BoxConstraints(
                          minWidth: VelaConstants.minTouchTarget,
                          minHeight: VelaConstants.minTouchTarget,
                        ),
                        child: Padding(
                          padding: const EdgeInsets.symmetric(
                            horizontal: AppSpacing.md,
                            vertical: AppSpacing.sm,
                          ),
                          child: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: <Widget>[
                              Icon(
                                Icons.content_copy_rounded,
                                size: responsive.iconSize(VelaConstants.iconSm),
                                color: colors.textSecondary,
                              ),
                              const SizedBox(width: AppSpacing.sm),
                              Flexible(
                                child: Text(
                                  'ID: $trimmedRequestId',
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: AppTypography.caption(colors.textSecondary).copyWith(
                                    fontSize: responsive.fontSize(12, min: 11, max: 14),
                                    fontFeatures: AppTypography.tabularFeatures,
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ),
                  ),
                ),
              ],
              if (onRetry != null) ...<Widget>[
                const SizedBox(height: AppSpacing.lg),
                VelaButton(
                  label: retryLabel ?? (myLocale ? 'ပြန်ကြိုးစားမည်' : 'Try Again'),
                  icon: Icons.refresh_rounded,
                  variant: VelaButtonVariant.primary,
                  size: VelaButtonSize.standard,
                  isMyanmar: myLocale,
                  onPressed: onRetry,
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}
