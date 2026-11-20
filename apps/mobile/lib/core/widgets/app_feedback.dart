import 'package:material_ui/material_ui.dart';

import '../theme/app_theme.dart';
import '../theme/app_tokens.dart';
import 'app_button.dart';
import 'app_card.dart';

class AppLoadingState extends StatelessWidget {
  const AppLoadingState({super.key, this.message = 'Loading...'});

  final String message;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    return Center(
      child: Semantics(
        container: true,
        liveRegion: true,
        label: message,
        child: ExcludeSemantics(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              CircularProgressIndicator(color: colors.accent),
              const SizedBox(height: AppSpacing.md),
              Text(message, style: AppTypography.body(colors.textSecondary)),
            ],
          ),
        ),
      ),
    );
  }
}

class AppEmptyState extends StatelessWidget {
  const AppEmptyState({
    super.key,
    required this.title,
    required this.message,
    this.icon = Icons.inbox_outlined,
    this.actionLabel,
    this.onAction,
  });

  final String title;
  final String message;
  final IconData icon;
  final String? actionLabel;
  final VoidCallback? onAction;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(AppSpacing.xxl),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            Container(
              padding: const EdgeInsets.all(AppSpacing.md),
              decoration: BoxDecoration(color: colors.surfaceSubtle, shape: BoxShape.circle),
              child: Icon(icon, size: 32, color: colors.textSecondary),
            ),
            const SizedBox(height: AppSpacing.md),
            Text(
              title,
              textAlign: TextAlign.center,
              style: AppTypography.sectionTitle(colors.textPrimary),
            ),
            const SizedBox(height: AppSpacing.xs),
            Text(
              message,
              textAlign: TextAlign.center,
              style: AppTypography.body(colors.textSecondary),
            ),
            if (actionLabel != null && onAction != null) ...<Widget>[
              const SizedBox(height: AppSpacing.lg),
              AppButton(
                label: actionLabel!,
                variant: AppButtonVariant.secondary,
                onPressed: onAction,
              ),
            ],
          ],
        ),
      ),
    );
  }
}

class AppErrorBanner extends StatelessWidget {
  const AppErrorBanner({super.key, required this.message, this.onRetry, this.onDismiss});

  final String message;
  final VoidCallback? onRetry;
  final VoidCallback? onDismiss;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    return AppCard(
      backgroundColor: colors.dangerSoft,
      borderColor: colors.danger,
      padding: const EdgeInsets.all(AppSpacing.md),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              Icon(Icons.error_outline, color: colors.danger, size: 20),
              const SizedBox(width: AppSpacing.sm),
              Expanded(
                child: Semantics(
                  container: true,
                  liveRegion: true,
                  child: Text(message, style: AppTypography.bodyStrong(colors.danger)),
                ),
              ),
              if (onDismiss != null)
                IconButton(
                  icon: Icon(Icons.close, size: 18, color: colors.danger),
                  tooltip: 'Dismiss error',
                  onPressed: onDismiss,
                  constraints: const BoxConstraints(
                    minWidth: AppTouchTarget.minSize,
                    minHeight: AppTouchTarget.minSize,
                  ),
                ),
            ],
          ),
          if (onRetry != null) ...<Widget>[
            const SizedBox(height: AppSpacing.sm),
            AppButton(label: 'Retry', variant: AppButtonVariant.secondary, onPressed: onRetry),
          ],
        ],
      ),
    );
  }
}

class AppOfflineSyncBanner extends StatelessWidget {
  const AppOfflineSyncBanner({
    super.key,
    required this.pendingCount,
    required this.isSyncing,
    required this.onSyncPressed,
  });

  final int pendingCount;
  final bool isSyncing;
  final VoidCallback onSyncPressed;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final copyBlock = Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: <Widget>[
        Icon(Icons.cloud_off_outlined, color: colors.loyalty, size: 22),
        const SizedBox(width: AppSpacing.md),
        Expanded(
          child: Semantics(
            container: true,
            liveRegion: true,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: <Widget>[
                Text(
                  '$pendingCount queued offline checkout${pendingCount == 1 ? '' : 's'}',
                  style: AppTypography.bodyStrong(colors.loyalty),
                ),
                const SizedBox(height: 2),
                Text(
                  'Original Idempotency-Key preserved for safe retry.',
                  style: AppTypography.caption(colors.textSecondary),
                ),
              ],
            ),
          ),
        ),
      ],
    );

    return AppCard(
      backgroundColor: colors.loyaltySoft,
      borderColor: colors.loyalty,
      padding: const EdgeInsets.all(AppSpacing.md),
      child: LayoutBuilder(
        builder: (context, constraints) {
          final textScale = MediaQuery.textScalerOf(context).scale(1);
          final stack = textScale > 1.35 || constraints.maxWidth < 360;
          if (stack) {
            return Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: <Widget>[
                copyBlock,
                const SizedBox(height: AppSpacing.md),
                AppButton(
                  label: 'Sync Now',
                  fullWidth: true,
                  isLoading: isSyncing,
                  onPressed: onSyncPressed,
                ),
              ],
            );
          }
          return Row(
            children: <Widget>[
              Expanded(child: copyBlock),
              const SizedBox(width: AppSpacing.sm),
              AppButton(label: 'Sync Now', isLoading: isSyncing, onPressed: onSyncPressed),
            ],
          );
        },
      ),
    );
  }
}
