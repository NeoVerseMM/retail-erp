import 'package:material_ui/material_ui.dart';

import '../theme/app_theme.dart';
import '../theme/app_tokens.dart';

enum AppStatusTone { neutral, info, success, warning, danger }

/// Shared `DESIGN.md` pill combining an icon and text label (never color alone).
class AppStatusBadge extends StatelessWidget {
  const AppStatusBadge({
    super.key,
    required this.label,
    required this.icon,
    this.tone = AppStatusTone.neutral,
  });

  final String label;
  final IconData icon;
  final AppStatusTone tone;

  factory AppStatusBadge.invoiceStatus(String status) {
    return switch (status.toUpperCase()) {
      'FINALIZED' => const AppStatusBadge(
        label: 'FINALIZED',
        icon: Icons.check_circle_outline,
        tone: AppStatusTone.success,
      ),
      'MIGRATED' => const AppStatusBadge(
        label: 'MIGRATED',
        icon: Icons.history_edu_outlined,
        tone: AppStatusTone.info,
      ),
      'VOIDED' => const AppStatusBadge(
        label: 'VOIDED',
        icon: Icons.cancel_outlined,
        tone: AppStatusTone.danger,
      ),
      _ => AppStatusBadge(
        label: status.toUpperCase(),
        icon: Icons.edit_note_outlined,
        tone: AppStatusTone.neutral,
      ),
    };
  }

  factory AppStatusBadge.paymentStatus(String status) {
    return switch (status.toUpperCase()) {
      'POSTED' => const AppStatusBadge(
        label: 'POSTED',
        icon: Icons.verified_outlined,
        tone: AppStatusTone.success,
      ),
      'REVERSED' => const AppStatusBadge(
        label: 'REVERSED',
        icon: Icons.undo_rounded,
        tone: AppStatusTone.danger,
      ),
      _ => AppStatusBadge(
        label: status.toUpperCase(),
        icon: Icons.receipt_long_outlined,
        tone: AppStatusTone.neutral,
      ),
    };
  }

  factory AppStatusBadge.lowStock() => const AppStatusBadge(
    label: 'LOW STOCK',
    icon: Icons.warning_amber_rounded,
    tone: AppStatusTone.warning,
  );

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final (Color bg, Color fg) = switch (tone) {
      AppStatusTone.neutral => (colors.surfaceSubtle, colors.textSecondary),
      AppStatusTone.info => (colors.accentSoft, colors.accent),
      AppStatusTone.success => (colors.successSoft, colors.success),
      AppStatusTone.warning => (colors.loyaltySoft, colors.loyalty),
      AppStatusTone.danger => (colors.dangerSoft, colors.danger),
    };

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: AppSpacing.sm, vertical: AppSpacing.xs),
      decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(AppRadius.badge)),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          Icon(icon, size: 14, color: fg),
          const SizedBox(width: AppSpacing.xs),
          Text(label, style: AppTypography.label(fg)),
        ],
      ),
    );
  }
}
