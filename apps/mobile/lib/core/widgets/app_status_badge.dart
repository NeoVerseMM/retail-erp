import 'package:material_ui/material_ui.dart';

import '../l10n/app_l10n.dart';
import '../theme/app_theme.dart';
import '../theme/app_tokens.dart';

enum AppStatusTone { neutral, info, success, warning, danger, loyalty }

enum AppStatusBadgeSize { sm, md }

typedef AppL10nStatusLabel = String Function(AppL10n l10n);

typedef _StatusBadgeSpec = ({AppStatusTone tone, IconData icon, AppL10nStatusLabel labelBuilder});

/// Shared Indigo Ledger capsule pill (`DESIGN.md`) combining a filled semantic
/// icon and localized Title Case text on a soft tinted borderless fill
/// (upgrading automatically to a crisp `1 dp` border under High Contrast) with
/// WCAG 2.1 AA contrast and Myanmar script safety.
class AppStatusBadge extends StatelessWidget {
  const AppStatusBadge({
    super.key,
    required this.label,
    required this.icon,
    this.tone = AppStatusTone.neutral,
    this.size = AppStatusBadgeSize.sm,
    this.labelBuilder,
  });

  final String label;
  final IconData icon;
  final AppStatusTone tone;
  final AppStatusBadgeSize size;
  final AppL10nStatusLabel? labelBuilder;

  static _StatusBadgeSpec _resolveStatusSpec(
    String status, {
    IconData fallbackIcon = Icons.schedule_rounded,
  }) {
    final upper = status.trim().toUpperCase();
    return switch (upper) {
      'FINALIZED' => (
        tone: AppStatusTone.success,
        icon: Icons.check_circle_rounded,
        labelBuilder: (AppL10n l10n) => l10n.statusFinalized,
      ),
      'MIGRATED' => (
        tone: AppStatusTone.info,
        icon: Icons.info_rounded,
        labelBuilder: (AppL10n l10n) => l10n.statusMigrated,
      ),
      'VOIDED' => (
        tone: AppStatusTone.danger,
        icon: Icons.cancel_rounded,
        labelBuilder: (AppL10n l10n) => l10n.statusVoided,
      ),
      'DRAFT' => (
        tone: AppStatusTone.neutral,
        icon: Icons.description_rounded,
        labelBuilder: (AppL10n l10n) => l10n.statusDraft,
      ),
      'POSTED' => (
        tone: AppStatusTone.success,
        icon: Icons.check_circle_rounded,
        labelBuilder: (AppL10n l10n) => l10n.statusPosted,
      ),
      'REVERSED' => (
        tone: AppStatusTone.danger,
        icon: Icons.cancel_rounded,
        labelBuilder: (AppL10n l10n) => l10n.statusReversed,
      ),
      'LOW_STOCK' => (
        tone: AppStatusTone.warning,
        icon: Icons.warning_rounded,
        labelBuilder: (AppL10n l10n) => l10n.statusLowStock,
      ),
      'ACTIVE' => (
        tone: AppStatusTone.success,
        icon: Icons.check_circle_rounded,
        labelBuilder: (AppL10n l10n) => l10n.statusActive,
      ),
      'INACTIVE' => (
        tone: AppStatusTone.neutral,
        icon: Icons.remove_circle_rounded,
        labelBuilder: (AppL10n l10n) => l10n.statusInactive,
      ),
      'CUSTOM' => (
        tone: AppStatusTone.info,
        icon: Icons.info_rounded,
        labelBuilder: (AppL10n l10n) => l10n.customUrlBadge,
      ),
      'DEFAULT' => (
        tone: AppStatusTone.neutral,
        icon: Icons.remove_circle_rounded,
        labelBuilder: (AppL10n l10n) => l10n.defaultUrlBadge,
      ),
      'LIVE_SALE' || 'HISTORICAL_MANUAL' || 'HISTORICAL_IMPORT' => (
        tone: AppStatusTone.info,
        icon: Icons.info_rounded,
        labelBuilder: (AppL10n l10n) => l10n.invoiceSourceTypeLabel(upper),
      ),
      'EARN' => (
        tone: AppStatusTone.success,
        icon: Icons.check_circle_rounded,
        labelBuilder: (AppL10n l10n) => l10n.loyaltyTxTypeLabel(upper),
      ),
      'REDEEM' => (
        tone: AppStatusTone.info,
        icon: Icons.info_rounded,
        labelBuilder: (AppL10n l10n) => l10n.loyaltyTxTypeLabel(upper),
      ),
      'ADJUST' => (
        tone: AppStatusTone.warning,
        icon: Icons.warning_rounded,
        labelBuilder: (AppL10n l10n) => l10n.loyaltyTxTypeLabel(upper),
      ),
      'EXPIRE' => (
        tone: AppStatusTone.neutral,
        icon: Icons.schedule_rounded,
        labelBuilder: (AppL10n l10n) => l10n.loyaltyTxTypeLabel(upper),
      ),
      'REVERSE' || 'REVERSAL' => (
        tone: AppStatusTone.danger,
        icon: Icons.cancel_rounded,
        labelBuilder: (AppL10n l10n) => l10n.loyaltyTxTypeLabel(upper),
      ),
      'PAID' || 'SETTLED' || 'COMPLETED' || 'VERIFIED' || 'APPROVED' || 'SUCCESS' => (
        tone: AppStatusTone.success,
        icon: Icons.check_circle_rounded,
        labelBuilder: (_) => AppL10n.humanizeEnum(upper),
      ),
      'PARTIAL' || 'PARTIALLY_PAID' || 'WARNING' || 'WARN' => (
        tone: AppStatusTone.warning,
        icon: Icons.warning_rounded,
        labelBuilder: (_) => AppL10n.humanizeEnum(upper),
      ),
      'PENDING' => (
        tone: AppStatusTone.warning,
        icon: Icons.schedule_rounded,
        labelBuilder: (_) => AppL10n.humanizeEnum(upper),
      ),
      'OVERDUE' ||
      'UNPAID' ||
      'CANCELLED' ||
      'FAILED' ||
      'REJECTED' ||
      'SUSPENDED' ||
      'OUT_OF_STOCK' ||
      'DANGER' => (
        tone: AppStatusTone.danger,
        icon: Icons.cancel_rounded,
        labelBuilder: (_) => AppL10n.humanizeEnum(upper),
      ),
      'ERROR' => (
        tone: AppStatusTone.danger,
        icon: Icons.error_rounded,
        labelBuilder: (_) => AppL10n.humanizeEnum(upper),
      ),
      'INFO' || 'OPEN' || 'IN_PROGRESS' => (
        tone: AppStatusTone.info,
        icon: Icons.info_rounded,
        labelBuilder: (_) => AppL10n.humanizeEnum(upper),
      ),
      'ARCHIVED' => (
        tone: AppStatusTone.neutral,
        icon: Icons.remove_circle_rounded,
        labelBuilder: (_) => AppL10n.humanizeEnum(upper),
      ),
      'DEBUG' => (
        tone: AppStatusTone.neutral,
        icon: Icons.info_rounded,
        labelBuilder: (_) => AppL10n.humanizeEnum(upper),
      ),
      _ => (
        tone: AppStatusTone.neutral,
        icon: fallbackIcon,
        labelBuilder: (_) => AppL10n.humanizeEnum(status),
      ),
    };
  }

  /// Resolves semantic tone, icon, and localized Title Case label from any API
  /// status code without leaking raw `UPPER_SNAKE_CASE` identifiers.
  factory AppStatusBadge.fromStatus(
    String status, {
    required AppL10n l10n,
    AppStatusBadgeSize size = AppStatusBadgeSize.sm,
    String? label,
    AppStatusTone? tone,
    IconData? icon,
  }) {
    final spec = _resolveStatusSpec(status);
    return AppStatusBadge(
      label: label ?? spec.labelBuilder(l10n),
      icon: icon ?? spec.icon,
      tone: tone ?? spec.tone,
      size: size,
    );
  }

  factory AppStatusBadge.invoiceStatus(
    String status, {
    AppStatusBadgeSize size = AppStatusBadgeSize.sm,
  }) {
    final spec = _resolveStatusSpec(status, fallbackIcon: Icons.edit_note_outlined);
    return AppStatusBadge(
      label: spec.labelBuilder(AppL10n.en),
      labelBuilder: spec.labelBuilder,
      icon: spec.icon,
      tone: spec.tone,
      size: size,
    );
  }

  factory AppStatusBadge.paymentStatus(
    String status, {
    AppStatusBadgeSize size = AppStatusBadgeSize.sm,
  }) {
    final spec = _resolveStatusSpec(status, fallbackIcon: Icons.receipt_long_outlined);
    return AppStatusBadge(
      label: spec.labelBuilder(AppL10n.en),
      labelBuilder: spec.labelBuilder,
      icon: spec.icon,
      tone: spec.tone,
      size: size,
    );
  }

  factory AppStatusBadge.lowStock({AppStatusBadgeSize size = AppStatusBadgeSize.sm}) {
    final spec = _resolveStatusSpec('LOW_STOCK');
    return AppStatusBadge(
      label: spec.labelBuilder(AppL10n.en),
      labelBuilder: spec.labelBuilder,
      icon: spec.icon,
      tone: spec.tone,
      size: size,
    );
  }

  static final RegExp _myanmarScriptPattern = RegExp(r'[\u1000-\u109F\uAA60-\uAA7F\uA9E0-\uA9FF]');

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final highContrast = context.isHighContrast;
    final resolvedLabel = labelBuilder != null ? labelBuilder!(context.l10n) : label;
    final hasMyanmar = context.isMyanmarLocale || _myanmarScriptPattern.hasMatch(resolvedLabel);

    final ({Color bg, Color fg, Color border}) palette = switch (tone) {
      AppStatusTone.neutral => (
        bg: colors.surfaceSubtle,
        fg: colors.textSecondary,
        border: colors.controlBorder,
      ),
      AppStatusTone.info => (
        bg: colors.accentSoft,
        fg: colors.accent,
        border: colors.accentSoftBorder,
      ),
      AppStatusTone.success => (
        bg: colors.successSoft,
        fg: colors.success,
        border: colors.successBorder,
      ),
      AppStatusTone.warning => (
        bg: colors.warningSoft,
        fg: colors.warning,
        border: colors.warningBorder,
      ),
      AppStatusTone.danger => (
        bg: colors.dangerSoft,
        fg: colors.danger,
        border: colors.dangerBorder,
      ),
      AppStatusTone.loyalty => (
        bg: colors.loyaltySoft,
        fg: colors.loyalty,
        border: colors.loyaltyBorder,
      ),
    };

    final EdgeInsets padding = switch (size) {
      AppStatusBadgeSize.sm => EdgeInsets.symmetric(horizontal: 9, vertical: hasMyanmar ? 3.5 : 3),
      AppStatusBadgeSize.md => EdgeInsets.symmetric(horizontal: 11, vertical: hasMyanmar ? 5 : 4.5),
    };
    final double iconSize = switch (size) {
      AppStatusBadgeSize.sm => 13,
      AppStatusBadgeSize.md => 15,
    };
    final double gap = switch (size) {
      AppStatusBadgeSize.sm => 5,
      AppStatusBadgeSize.md => 6,
    };

    return AnimatedContainer(
      duration: AppMotion.duration(context, AppMotion.feedback),
      curve: AppMotion.curve(context, AppMotion.curveStandard),
      padding: padding,
      decoration: BoxDecoration(
        color: palette.bg,
        borderRadius: BorderRadius.circular(AppRadius.badge),
        border: highContrast ? Border.all(color: palette.border, width: 1) : null,
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.center,
        children: <Widget>[
          Icon(icon, size: iconSize, color: palette.fg),
          SizedBox(width: gap),
          Flexible(
            child: Text(
              resolvedLabel,
              style: AppTypography.withMyanmarSafety(
                AppTypography.label(palette.fg, myanmar: hasMyanmar),
                forceLineHeight: hasMyanmar,
              ),
              softWrap: true,
            ),
          ),
        ],
      ),
    );
  }
}
