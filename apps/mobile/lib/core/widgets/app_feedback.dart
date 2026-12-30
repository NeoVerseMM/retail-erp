import 'package:material_ui/material_ui.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart' hide VelaBrandMark;

import '../errors/app_failure.dart';
import '../l10n/app_l10n.dart';
import 'app_button.dart';

final RegExp _myanmarScriptPattern = RegExp(r'[\u1000-\u109F\uAA60-\uAA7F\uA9E0-\uA9FF]');

class AppLoadingState extends StatelessWidget {
  const AppLoadingState({super.key, this.message});

  final String? message;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final resolvedMessage = message ?? context.l10n.loadingLabel;
    final hasMyanmar = context.isMyanmarLocale || _myanmarScriptPattern.hasMatch(resolvedMessage);
    final reduceMotion = AppMotion.shouldReduceMotion(context);
    return Center(
      child: Semantics(
        container: true,
        liveRegion: true,
        label: resolvedMessage,
        child: ExcludeSemantics(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              CircularProgressIndicator(value: reduceMotion ? 0.72 : null, color: colors.accent),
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

/// Inline danger alert banner delegating directly to [VelaAlert] (`ADR-0023` &
/// `ADR-0027`) with porcelain status disc, copyable `requestId` support chip,
/// optional Retry pill CTA, and optional `>= 48 dp` dismiss button.
class AppErrorBanner extends StatelessWidget {
  const AppErrorBanner({
    super.key,
    required this.message,
    this.description,
    this.requestId,
    this.actionLabel,
    this.onRetry,
    this.onDismiss,
  });

  final String message;
  final String? description;
  final String? requestId;
  final String? actionLabel;
  final VoidCallback? onRetry;
  final VoidCallback? onDismiss;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final l10n = context.l10n;
    final isMyanmar = context.isMyanmarLocale;
    final trimmedRequestId = requestId?.trim();
    final hasRequestId = trimmedRequestId != null && trimmedRequestId.isNotEmpty;

    final Widget alert = VelaAlert(
      title: message,
      description: description,
      requestId: hasRequestId ? trimmedRequestId : null,
      tone: VelaStatusTone.danger,
      actionLabel: onRetry != null ? (actionLabel ?? l10n.retryLabel) : null,
      onAction: onRetry,
      requestIdCopiedMessage: l10n.referenceIdCopiedMessage,
      isMyanmar: isMyanmar,
    );

    if (onDismiss == null) {
      return alert;
    }

    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: <Widget>[
        Expanded(child: alert),
        const SizedBox(width: AppSpacing.xs),
        IconButton(
          icon: Icon(Icons.close_rounded, size: 18, color: colors.textSecondary),
          tooltip: l10n.dismissErrorTooltip,
          onPressed: onDismiss,
          constraints: const BoxConstraints(
            minWidth: AppTouchTarget.minSize,
            minHeight: AppTouchTarget.minSize,
          ),
        ),
      ],
    );
  }
}

/// Non-blocking opaque offline/reconnecting strip delegating to [VelaAlert]
/// (`tone: VelaStatusTone.warning`) inside [PortalShellScreen] without
/// obstructing cached tab navigation or growing overly tall on compact phones.
class AppOfflineBanner extends StatelessWidget {
  const AppOfflineBanner({super.key, required this.onReconnect, this.isReconnecting = false});

  final VoidCallback onReconnect;
  final bool isReconnecting;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final isMyanmar = context.isMyanmarLocale;

    return Semantics(
      container: true,
      liveRegion: true,
      child: VelaAlert(
        title: l10n.offlineBannerMessage,
        tone: VelaStatusTone.warning,
        icon: Icons.cloud_off_rounded,
        actionLabel: isReconnecting ? l10n.loadingLabel : l10n.reconnectActionLabel,
        onAction: isReconnecting ? () {} : onReconnect,
        isMyanmar: isMyanmar,
      ),
    );
  }
}

/// Displays a floating [VelaToast] when a background pull-to-refresh or
/// pagination load-more fails while keeping previously rendered items visible.
void showSafeRefreshErrorSnackBar(
  BuildContext context,
  AppFailure failure, {
  VoidCallback? onRetry,
}) {
  if (!context.mounted) {
    return;
  }
  final l10n = context.l10n;
  final text = failure.localizedMessage(l10n, fallback: l10n.refreshFailedFallback);
  VelaToast.show(
    context,
    title: text,
    requestId: failure.requestId,
    tone: VelaStatusTone.danger,
    actionLabel: onRetry != null ? l10n.retryLabel : null,
    onAction: onRetry,
    isMyanmar: context.isMyanmarLocale,
  );
}
