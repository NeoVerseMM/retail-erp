import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import '../constants/vela_constants.dart';
import '../dialogs/vela_dialogs.dart';
import '../enums/vela_enums.dart';
import '../responsive/vela_responsive.dart';
import '../theme/app_theme.dart';
import '../theme/app_tokens.dart';

/// Opaque inline semantic alert banner sharing the porcelain-disc visual
/// language of [VelaToast] (`ADR-0023` & `ADR-0027`, zero `BackdropFilter`).
///
/// Renders an `18 dp`-rounded soft-tinted banner with matching semantic hairline
/// border, a `34×34` white porcelain circular icon disc with semantic halo,
/// bold title, optional description, optional 1-tap copyable monospace
/// `requestId` chip (which copies to clipboard and triggers a success
/// [VelaSnackBar]), and an optional trailing Indigo pill recovery CTA (`>= 48 dp`
/// touch target). Honors Myanmar Unicode `>= 1.6` line-height safety and
/// `Semantics(liveRegion: true)` for danger alerts.
class VelaAlert extends StatelessWidget {
  const VelaAlert({
    super.key,
    required this.title,
    this.description,
    this.requestId,
    this.tone = VelaStatusTone.info,
    this.icon,
    this.actionLabel,
    this.onAction,
    this.requestIdCopiedMessage,
    this.isMyanmar = false,
  });

  final String title;
  final String? description;
  final String? requestId;
  final VelaStatusTone tone;
  final IconData? icon;
  final String? actionLabel;
  final VoidCallback? onAction;
  final String? requestIdCopiedMessage;
  final bool isMyanmar;

  static const double _cardRadius = 18;

  Future<void> _copyRequestId(BuildContext context, String value, bool myLocale) async {
    await Clipboard.setData(ClipboardData(text: value));
    if (!context.mounted) {
      return;
    }
    VelaSnackBar.show(
      context,
      message:
          requestIdCopiedMessage ?? (myLocale ? 'Request ID ကူးယူပြီးပါပြီ' : 'Request ID copied'),
      tone: VelaStatusTone.success,
      isMyanmar: myLocale,
    );
  }

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final responsive = context.velaResponsive;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final highContrast = context.isHighContrast;
    final spec = _resolveAlertSpec(colors, tone, highContrast);

    final bool myLocale = isMyanmar || context.isMyanmarLocale;
    final bool titleMyanmar = myLocale || VelaConstants.containsMyanmar(title);
    final String? trimmedDescription = description?.trim();
    final bool hasDescription = trimmedDescription != null && trimmedDescription.isNotEmpty;
    final bool descriptionMyanmar =
        hasDescription && (myLocale || VelaConstants.containsMyanmar(trimmedDescription));
    final String? trimmedRequestId = requestId?.trim();
    final bool hasRequestId = trimmedRequestId != null && trimmedRequestId.isNotEmpty;
    final bool hasAction =
        actionLabel != null && actionLabel!.trim().isNotEmpty && onAction != null;
    final bool actionMyanmar =
        hasAction && (myLocale || VelaConstants.containsMyanmar(actionLabel!));
    final bool stackActionBelow =
        hasAction && (responsive.isCompactPhone || responsive.isLargeTextScale);

    final bool isIndigoSurface = tone == VelaStatusTone.info || tone == VelaStatusTone.accent;
    final Color actionBg = isIndigoSurface
        ? (isDark ? colors.surfaceElevated : colors.surface)
        : colors.accentSoft;

    Widget buildActionButton() {
      return Semantics(
        button: true,
        label: actionLabel,
        excludeSemantics: true,
        child: Material(
          type: MaterialType.transparency,
          child: InkWell(
            onTap: onAction,
            customBorder: AppRadius.pillShape,
            splashColor: colors.accent.withValues(alpha: 0.14),
            highlightColor: colors.accent.withValues(alpha: 0.08),
            child: ConstrainedBox(
              constraints: const BoxConstraints(
                minWidth: VelaConstants.minTouchTarget,
                minHeight: VelaConstants.minTouchTarget,
              ),
              child: Center(
                widthFactor: 1,
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 13, vertical: 7),
                  decoration: BoxDecoration(
                    color: actionBg,
                    borderRadius: BorderRadius.circular(AppRadius.pill),
                    border: Border.all(
                      color: highContrast ? colors.accent : colors.accentSoftBorder,
                      width: highContrast
                          ? VelaConstants.borderWidthHighContrast
                          : VelaConstants.borderWidthHairline,
                    ),
                  ),
                  child: Text(
                    actionLabel!,
                    style: AppTypography.withMyanmarSafety(
                      AppTypography.label(colors.accent, myanmar: actionMyanmar).copyWith(
                        fontSize: responsive.fontSize(12.5, min: 11.5, max: 15),
                        fontWeight: FontWeight.w600,
                      ),
                      forceLineHeight: actionMyanmar,
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      );
    }

    Widget buildRequestIdChip(String idValue) {
      return Semantics(
        button: true,
        label: myLocale ? 'Request ID $idValue ကို ကူးယူမည်' : 'Copy Request ID $idValue',
        excludeSemantics: true,
        child: Material(
          type: MaterialType.transparency,
          child: InkWell(
            key: const ValueKey<String>('vela_alert_request_id_chip'),
            onTap: () => _copyRequestId(context, idValue, myLocale),
            customBorder: AppRadius.pillShape,
            splashColor: colors.accent.withValues(alpha: 0.12),
            highlightColor: colors.accent.withValues(alpha: 0.06),
            child: ConstrainedBox(
              constraints: const BoxConstraints(
                minWidth: VelaConstants.minTouchTarget,
                minHeight: VelaConstants.minTouchTarget,
              ),
              child: Align(
                alignment: Alignment.centerLeft,
                widthFactor: 1,
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                  decoration: BoxDecoration(
                    color: isDark ? colors.surfaceElevated : colors.surface,
                    borderRadius: BorderRadius.circular(AppRadius.pill),
                    border: Border.all(
                      color: highContrast ? colors.controlBorder : colors.border,
                      width: highContrast
                          ? VelaConstants.borderWidthHighContrast
                          : VelaConstants.borderWidthHairline,
                    ),
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: <Widget>[
                      Icon(
                        Icons.content_copy_rounded,
                        size: responsive.iconSize(13.5, min: 12, max: 17),
                        color: colors.textSecondary,
                      ),
                      const SizedBox(width: 6),
                      Flexible(
                        child: Text(
                          'ID: $idValue',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            fontFamily: 'monospace',
                            fontSize: responsive.fontSize(11.5, min: 11, max: 13.5),
                            fontWeight: FontWeight.w500,
                            color: colors.textSecondary,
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
      );
    }

    return Semantics(
      container: true,
      liveRegion: tone == VelaStatusTone.danger,
      child: Container(
        decoration: BoxDecoration(
          color: spec.background,
          borderRadius: BorderRadius.circular(_cardRadius),
          border: Border.all(
            color: spec.border,
            width: highContrast
                ? VelaConstants.borderWidthHighContrast
                : VelaConstants.borderWidthHairline,
          ),
        ),
        padding: EdgeInsets.symmetric(
          horizontal: responsive.isCompactPhone ? AppSpacing.md : 14,
          vertical: AppSpacing.md,
        ),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: <Widget>[
            Padding(
              padding: const EdgeInsets.only(top: 1),
              child: _VelaAlertPorcelainDisc(
                spec: spec,
                iconOverride: icon,
                isDark: isDark,
                highContrast: highContrast,
                controlBorder: colors.controlBorder,
              ),
            ),
            const SizedBox(width: AppSpacing.md),
            Expanded(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: <Widget>[
                  Text(
                    title,
                    style: AppTypography.withMyanmarSafety(
                      AppTypography.bodyStrong(
                        colors.textPrimary,
                        myanmar: titleMyanmar,
                      ).copyWith(fontSize: responsive.fontSize(14, min: 12.5, max: 16.5)),
                      forceLineHeight: titleMyanmar,
                    ),
                  ),
                  if (hasDescription) ...<Widget>[
                    const SizedBox(height: 3),
                    Text(
                      trimmedDescription,
                      style: AppTypography.withMyanmarSafety(
                        AppTypography.body(
                          colors.textSecondary,
                          myanmar: descriptionMyanmar,
                        ).copyWith(fontSize: responsive.fontSize(13, min: 12, max: 15.5)),
                        forceLineHeight: descriptionMyanmar,
                      ),
                    ),
                  ],
                  if (hasRequestId) ...<Widget>[
                    const SizedBox(height: 2),
                    buildRequestIdChip(trimmedRequestId),
                  ],
                  if (stackActionBelow) ...<Widget>[
                    const SizedBox(height: 2),
                    Align(alignment: Alignment.centerLeft, child: buildActionButton()),
                  ],
                ],
              ),
            ),
            if (hasAction && !stackActionBelow) ...<Widget>[
              const SizedBox(width: AppSpacing.sm),
              Align(alignment: Alignment.center, child: buildActionButton()),
            ],
          ],
        ),
      ),
    );
  }
}

@immutable
class _VelaAlertToneSpec {
  const _VelaAlertToneSpec({
    required this.background,
    required this.border,
    required this.haloAccent,
    required this.discGlyph,
    required this.defaultIcon,
  });

  final Color background;
  final Color border;
  final Color haloAccent;
  final Color discGlyph;
  final IconData defaultIcon;
}

_VelaAlertToneSpec _resolveAlertSpec(
  AppSemanticColors colors,
  VelaStatusTone tone,
  bool highContrast,
) => switch (tone) {
  VelaStatusTone.neutral => _VelaAlertToneSpec(
    background: colors.surfaceSubtle,
    border: highContrast ? colors.controlBorder : colors.border,
    haloAccent: const Color(0xFF475166),
    discGlyph: highContrast ? colors.textPrimary : const Color(0xFF475166),
    defaultIcon: Icons.notifications_rounded,
  ),
  VelaStatusTone.info || VelaStatusTone.accent => _VelaAlertToneSpec(
    background: colors.accentSoft,
    border: highContrast ? colors.accent : colors.accentSoftBorder,
    haloAccent: const Color(0xFF007AFF),
    discGlyph: highContrast ? colors.accent : const Color(0xFF007AFF),
    defaultIcon: Icons.info_rounded,
  ),
  VelaStatusTone.success => _VelaAlertToneSpec(
    background: colors.successSoft,
    border: highContrast ? colors.success : colors.successBorder,
    haloAccent: const Color(0xFF34C759),
    discGlyph: highContrast ? colors.success : const Color(0xFF34C759),
    defaultIcon: Icons.check_circle_rounded,
  ),
  VelaStatusTone.warning => _VelaAlertToneSpec(
    background: colors.warningSoft,
    border: highContrast ? colors.warning : colors.warningBorder,
    haloAccent: const Color(0xFFFF9500),
    discGlyph: highContrast ? colors.warning : const Color(0xFFFF9500),
    defaultIcon: Icons.warning_rounded,
  ),
  VelaStatusTone.danger => _VelaAlertToneSpec(
    background: colors.dangerSoft,
    border: highContrast ? colors.danger : colors.dangerBorder,
    haloAccent: const Color(0xFFFF3B30),
    discGlyph: highContrast ? colors.danger : const Color(0xFFFF3B30),
    defaultIcon: Icons.error_rounded,
  ),
};

class _VelaAlertPorcelainDisc extends StatelessWidget {
  const _VelaAlertPorcelainDisc({
    required this.spec,
    required this.iconOverride,
    required this.isDark,
    required this.highContrast,
    required this.controlBorder,
  });

  final _VelaAlertToneSpec spec;
  final IconData? iconOverride;
  final bool isDark;
  final bool highContrast;
  final Color controlBorder;

  @override
  Widget build(BuildContext context) {
    return ExcludeSemantics(
      child: Container(
        key: const ValueKey<String>('vela_alert_porcelain_disc'),
        width: 34,
        height: 34,
        decoration: BoxDecoration(
          shape: BoxShape.circle,
          gradient: const LinearGradient(
            begin: Alignment.topCenter,
            end: Alignment.bottomCenter,
            colors: <Color>[Color(0xFFFFFFFF), Color(0xFFF3F5FA)],
          ),
          border: Border.all(
            color: highContrast
                ? controlBorder
                : (isDark
                      ? Colors.white.withValues(alpha: 0.92)
                      : const Color(0xFF0D1B31).withValues(alpha: 0.08)),
            width: highContrast
                ? VelaConstants.borderWidthHighContrast
                : VelaConstants.borderWidthHairline,
          ),
          boxShadow: highContrast
              ? null
              : <BoxShadow>[
                  BoxShadow(
                    color: isDark
                        ? Colors.black.withValues(alpha: 0.34)
                        : const Color(0xFF0D1B31).withValues(alpha: 0.12),
                    blurRadius: isDark ? 10 : 8,
                    spreadRadius: -2,
                    offset: const Offset(0, 3),
                  ),
                  BoxShadow(
                    color: spec.haloAccent.withValues(alpha: isDark ? 0.18 : 0.14),
                    blurRadius: 0,
                    spreadRadius: 2.5,
                    offset: Offset.zero,
                  ),
                ],
        ),
        alignment: Alignment.center,
        child: Icon(iconOverride ?? spec.defaultIcon, size: 19, color: spec.discGlyph),
      ),
    );
  }
}
