import 'package:material_ui/material_ui.dart';

import '../l10n/app_l10n.dart';
import '../preferences/preferences_models.dart';
import '../theme/app_theme.dart';
import '../theme/app_tokens.dart';

enum AppStatusTone { neutral, info, success, warning, danger }

typedef AppL10nStatusLabel = String Function(AppL10n l10n);

/// Shared `DESIGN.md` pill combining an icon and text label (never color alone).
class AppStatusBadge extends StatelessWidget {
  const AppStatusBadge({
    super.key,
    required this.label,
    required this.icon,
    this.tone = AppStatusTone.neutral,
    this.labelBuilder,
  });

  final String label;
  final IconData icon;
  final AppStatusTone tone;
  final AppL10nStatusLabel? labelBuilder;

  factory AppStatusBadge.invoiceStatus(String status) {
    final upper = status.toUpperCase();
    return switch (upper) {
      'FINALIZED' => AppStatusBadge(
        label: 'FINALIZED',
        labelBuilder: (l10n) => l10n.statusFinalized,
        icon: Icons.check_circle_outline,
        tone: AppStatusTone.success,
      ),
      'MIGRATED' => AppStatusBadge(
        label: 'MIGRATED',
        labelBuilder: (l10n) => l10n.statusMigrated,
        icon: Icons.history_edu_outlined,
        tone: AppStatusTone.info,
      ),
      'VOIDED' => AppStatusBadge(
        label: 'VOIDED',
        labelBuilder: (l10n) => l10n.statusVoided,
        icon: Icons.cancel_outlined,
        tone: AppStatusTone.danger,
      ),
      'DRAFT' => AppStatusBadge(
        label: 'DRAFT',
        labelBuilder: (l10n) => l10n.statusDraft,
        icon: Icons.edit_note_outlined,
        tone: AppStatusTone.neutral,
      ),
      _ => AppStatusBadge(
        label: upper,
        icon: Icons.edit_note_outlined,
        tone: AppStatusTone.neutral,
      ),
    };
  }

  factory AppStatusBadge.paymentStatus(String status) {
    final upper = status.toUpperCase();
    return switch (upper) {
      'POSTED' => AppStatusBadge(
        label: 'POSTED',
        labelBuilder: (l10n) => l10n.statusPosted,
        icon: Icons.verified_outlined,
        tone: AppStatusTone.success,
      ),
      'REVERSED' => AppStatusBadge(
        label: 'REVERSED',
        labelBuilder: (l10n) => l10n.statusReversed,
        icon: Icons.undo_rounded,
        tone: AppStatusTone.danger,
      ),
      _ => AppStatusBadge(
        label: upper,
        icon: Icons.receipt_long_outlined,
        tone: AppStatusTone.neutral,
      ),
    };
  }

  factory AppStatusBadge.lowStock() => AppStatusBadge(
    label: 'LOW STOCK',
    labelBuilder: (l10n) => l10n.statusLowStock,
    icon: Icons.warning_amber_rounded,
    tone: AppStatusTone.warning,
  );

  factory AppStatusBadge.workspaceMode(AppWorkspaceMode mode) => switch (mode) {
    AppWorkspaceMode.live => const AppStatusBadge(
      label: 'LIVE',
      icon: Icons.verified_outlined,
      tone: AppStatusTone.success,
    ),
    AppWorkspaceMode.uat => const AppStatusBadge(
      label: 'UAT',
      icon: Icons.science_outlined,
      tone: AppStatusTone.info,
    ),
    AppWorkspaceMode.demo => const AppStatusBadge(
      label: 'DEMO',
      icon: Icons.auto_awesome_outlined,
      tone: AppStatusTone.warning,
    ),
  };

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final resolvedLabel = labelBuilder != null ? labelBuilder!(context.l10n) : label;
    final (Color bg, Color fg, Color border) = switch (tone) {
      AppStatusTone.neutral => (colors.surfaceSubtle, colors.textSecondary, colors.neutralBorder),
      AppStatusTone.info => (colors.accentSoft, colors.accent, colors.accentSoftBorder),
      AppStatusTone.success => (colors.successSoft, colors.success, colors.successBorder),
      AppStatusTone.warning => (colors.loyaltySoft, colors.loyalty, colors.loyaltyBorder),
      AppStatusTone.danger => (colors.dangerSoft, colors.danger, colors.dangerBorder),
    };

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2.5),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(AppRadius.badge),
        border: Border.all(color: border, width: 1),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          Icon(icon, size: 12, color: fg),
          const SizedBox(width: 3),
          Flexible(
            child: Text(
              resolvedLabel,
              style: AppTypography.label(fg, myanmar: context.isMyanmarLocale),
              softWrap: true,
            ),
          ),
        ],
      ),
    );
  }
}
