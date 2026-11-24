import 'package:material_ui/material_ui.dart';

import '../l10n/app_l10n.dart';
import '../theme/app_theme.dart';
import '../theme/app_tokens.dart';
import 'app_button.dart';
import 'app_card.dart';

class AppLoadingState extends StatelessWidget {
  const AppLoadingState({super.key, this.message});

  final String? message;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final resolvedMessage = message ?? context.l10n.loadingLabel;
    return Center(
      child: Semantics(
        container: true,
        liveRegion: true,
        label: resolvedMessage,
        child: ExcludeSemantics(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              CircularProgressIndicator(color: colors.accent),
              const SizedBox(height: AppSpacing.md),
              Text(
                resolvedMessage,
                textAlign: TextAlign.center,
                style: AppTypography.body(colors.textSecondary, myanmar: context.isMyanmarLocale),
              ),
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
    final isMyanmar = context.isMyanmarLocale;
    return Center(
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: AppSpacing.xl, vertical: AppSpacing.xxl),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            Container(
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(color: colors.surfaceSubtle, shape: BoxShape.circle),
              child: Icon(icon, size: 28, color: colors.textSecondary),
            ),
            const SizedBox(height: AppSpacing.sm),
            Text(
              title,
              textAlign: TextAlign.center,
              style: AppTypography.sectionTitle(colors.textPrimary, myanmar: isMyanmar),
            ),
            const SizedBox(height: AppSpacing.xs),
            Text(
              message,
              textAlign: TextAlign.center,
              style: AppTypography.body(colors.textSecondary, myanmar: isMyanmar),
            ),
            if (actionLabel != null && onAction != null) ...<Widget>[
              const SizedBox(height: AppSpacing.md),
              AppButton(
                label: actionLabel!,
                variant: AppButtonVariant.secondary,
                compact: true,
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
    final l10n = context.l10n;
    final isMyanmar = context.isMyanmarLocale;
    return AppCard(
      backgroundColor: colors.dangerSoft,
      borderColor: colors.danger,
      padding: const EdgeInsets.all(10),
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
                  child: Text(
                    message,
                    style: AppTypography.bodyStrong(colors.danger, myanmar: isMyanmar),
                  ),
                ),
              ),
              if (onDismiss != null)
                IconButton(
                  icon: Icon(Icons.close, size: 18, color: colors.danger),
                  tooltip: l10n.dismissErrorTooltip,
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
            AppButton(
              label: l10n.retryLabel,
              variant: AppButtonVariant.secondary,
              onPressed: onRetry,
            ),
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
    this.onViewQueuePressed,
  });

  final int pendingCount;
  final bool isSyncing;
  final VoidCallback onSyncPressed;
  final VoidCallback? onViewQueuePressed;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final l10n = context.l10n;
    final isMyanmar = context.isMyanmarLocale;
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
                  l10n.queuedOfflineMessage(pendingCount),
                  style: AppTypography.bodyStrong(colors.loyalty, myanmar: isMyanmar),
                ),
                const SizedBox(height: 2),
                Text(
                  l10n.offlineKeyPreservedHint,
                  style: AppTypography.caption(colors.textSecondary, myanmar: isMyanmar),
                ),
              ],
            ),
          ),
        ),
      ],
    );

    final actions = Wrap(
      spacing: AppSpacing.xs,
      runSpacing: AppSpacing.xs,
      alignment: WrapAlignment.end,
      children: <Widget>[
        if (onViewQueuePressed != null)
          AppButton(
            label: l10n.viewQueueLabel,
            variant: AppButtonVariant.secondary,
            compact: true,
            onPressed: onViewQueuePressed,
          ),
        AppButton(
          label: l10n.syncNowLabel,
          compact: true,
          isLoading: isSyncing,
          onPressed: onSyncPressed,
        ),
      ],
    );

    return AppCard(
      backgroundColor: colors.loyaltySoft,
      borderColor: colors.loyalty,
      padding: const EdgeInsets.all(10),
      child: LayoutBuilder(
        builder: (context, constraints) {
          final textScale = MediaQuery.textScalerOf(context).scale(1);
          final stack = textScale > 1.35 || constraints.maxWidth < 360;
          if (stack) {
            return Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: <Widget>[
                copyBlock,
                const SizedBox(height: AppSpacing.sm),
                AppButton(
                  label: l10n.syncNowLabel,
                  fullWidth: true,
                  compact: true,
                  isLoading: isSyncing,
                  onPressed: onSyncPressed,
                ),
                if (onViewQueuePressed != null) ...<Widget>[
                  const SizedBox(height: AppSpacing.xs),
                  AppButton(
                    label: l10n.viewQueueLabel,
                    variant: AppButtonVariant.secondary,
                    fullWidth: true,
                    compact: true,
                    onPressed: onViewQueuePressed,
                  ),
                ],
              ],
            );
          }
          return Row(
            children: <Widget>[
              Expanded(child: copyBlock),
              const SizedBox(width: AppSpacing.sm),
              actions,
            ],
          );
        },
      ),
    );
  }
}
