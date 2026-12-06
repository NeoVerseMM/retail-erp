import 'package:material_ui/material_ui.dart';

import '../l10n/app_l10n.dart';
import '../theme/app_theme.dart';
import '../theme/app_tokens.dart';
import 'app_button.dart';
import 'app_card.dart';

final RegExp _myanmarScriptPattern = RegExp(r'[\u1000-\u109F\uAA60-\uAA7F\uA9E0-\uA9FF]');

class AppLoadingState extends StatelessWidget {
  const AppLoadingState({super.key, this.message});

  final String? message;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final resolvedMessage = message ?? context.l10n.loadingLabel;
    final hasMyanmar = context.isMyanmarLocale || _myanmarScriptPattern.hasMatch(resolvedMessage);
    final reducedMotion = AppMotion.shouldReduceMotion(context);
    return Center(
      child: Semantics(
        container: true,
        liveRegion: true,
        label: resolvedMessage,
        child: ExcludeSemantics(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              CircularProgressIndicator(color: colors.accent, value: reducedMotion ? 0.75 : null),
              const SizedBox(height: AppSpacing.md),
              Text(
                resolvedMessage,
                textAlign: TextAlign.center,
                style: AppTypography.body(colors.textSecondary, myanmar: hasMyanmar),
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
    final titleMyanmar = isMyanmar || _myanmarScriptPattern.hasMatch(title);
    final messageMyanmar = isMyanmar || _myanmarScriptPattern.hasMatch(message);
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
              style: AppTypography.sectionTitle(colors.textPrimary, myanmar: titleMyanmar),
            ),
            const SizedBox(height: AppSpacing.xs),
            Text(
              message,
              textAlign: TextAlign.center,
              style: AppTypography.body(colors.textSecondary, myanmar: messageMyanmar),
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
    final hasMyanmar = context.isMyanmarLocale || _myanmarScriptPattern.hasMatch(message);
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final bannerBg = Color.alphaBlend(
      colors.danger.withValues(alpha: isDark ? 0.07 : 0.045),
      colors.surface,
    );
    final bannerBorder = Color.alphaBlend(
      colors.danger.withValues(alpha: isDark ? 0.24 : 0.20),
      colors.border,
    );
    final iconWellBg = colors.danger.withValues(alpha: isDark ? 0.15 : 0.11);
    final iconWellBorder = colors.danger.withValues(alpha: isDark ? 0.24 : 0.18);

    return AppCard(
      backgroundColor: bannerBg,
      borderColor: bannerBorder,
      padding: const EdgeInsets.all(12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              Container(
                width: 28,
                height: 28,
                decoration: BoxDecoration(
                  color: iconWellBg,
                  borderRadius: BorderRadius.circular(9),
                  border: Border.all(color: iconWellBorder, width: 1),
                ),
                alignment: Alignment.center,
                child: Icon(Icons.error_rounded, color: colors.danger, size: 16),
              ),
              const SizedBox(width: AppSpacing.sm),
              Expanded(
                child: Padding(
                  padding: const EdgeInsets.only(top: 3),
                  child: Semantics(
                    container: true,
                    liveRegion: true,
                    child: Text(
                      message,
                      style: AppTypography.withMyanmarSafety(
                        AppTypography.bodyStrong(colors.textPrimary, myanmar: hasMyanmar),
                        forceLineHeight: hasMyanmar,
                      ),
                    ),
                  ),
                ),
              ),
              if (onDismiss != null)
                IconButton(
                  icon: Icon(Icons.close, size: 18, color: colors.textSecondary),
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
