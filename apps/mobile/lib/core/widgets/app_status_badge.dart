import 'package:material_ui/material_ui.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart' hide VelaBrandMark;

import '../l10n/app_l10n.dart';

enum AppStatusTone { neutral, info, success, warning, danger, loyalty }

enum AppStatusBadgeSize { sm, md }

typedef AppL10nStatusLabel = String Function(AppL10n l10n);

typedef _StatusBadgeSpec = ({AppStatusTone tone, IconData icon, AppL10nStatusLabel labelBuilder});

/// Shared semantic status capsule delegating directly to [VelaStatusBadge] from
/// `vela_mobile_core` (`ADR-0023` & `ADR-0027`), combining localized Title Case
/// status resolution, crisp semantic hairline borders, WCAG 2.1 AA contrast,
/// and Myanmar `1.75` stacked-diacritic protection.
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

  VelaStatusTone get _velaTone => switch (tone) {
    AppStatusTone.neutral => VelaStatusTone.neutral,
    AppStatusTone.info => VelaStatusTone.info,
    AppStatusTone.success => VelaStatusTone.success,
    AppStatusTone.warning => VelaStatusTone.warning,
    AppStatusTone.danger => VelaStatusTone.danger,
    AppStatusTone.loyalty => VelaStatusTone.warning,
  };

  @override
  Widget build(BuildContext context) {
    final resolvedLabel = labelBuilder != null ? labelBuilder!(context.l10n) : label;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final highContrast = context.isHighContrast;
    return VelaStatusBadge(
      label: resolvedLabel,
      tone: _velaTone,
      icon: icon,
      compact: size == AppStatusBadgeSize.sm,
      isMyanmar: context.isMyanmarLocale,
      // On compact 3dp-padded Dark badges (non-high-contrast), omit the subtle
      // hairline border so tonal dark pills stay crisp and border pixels never
      // intrude into 10.5dp Myanmar text contrast bounds.
      showBorder: !isDark || highContrast || size != AppStatusBadgeSize.sm,
    );
  }
}
