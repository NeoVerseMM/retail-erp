import 'package:material_ui/material_ui.dart';

import '../errors/app_failure.dart';
import '../l10n/app_l10n.dart';
import '../theme/app_theme.dart';
import '../theme/app_tokens.dart';
import 'app_button.dart';
import 'app_layout_primitives.dart';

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

class _PorcelainFloatingDisc extends StatelessWidget {
  const _PorcelainFloatingDisc({
    required this.icon,
    required this.glyphColor,
    required this.haloColor,
    required this.isDark,
    required this.highContrast,
    this.size = 34,
    this.iconSize = 19,
  });

  final IconData icon;
  final Color glyphColor;
  final Color haloColor;
  final bool isDark;
  final bool highContrast;
  final double size;
  final double iconSize;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        shape: BoxShape.circle,
        gradient: const LinearGradient(
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
          colors: <Color>[Color(0xFFFFFFFF), Color(0xFFF3F5FA)],
        ),
        border: Border.all(
          color: highContrast
              ? glyphColor
              : (isDark ? const Color(0xEBFFFFFF) : const Color(0x140D1B31)),
          width: 1,
        ),
        boxShadow: highContrast
            ? const <BoxShadow>[]
            : <BoxShadow>[
                BoxShadow(
                  color: haloColor.withValues(alpha: isDark ? 0.16 : 0.12),
                  spreadRadius: 3,
                  blurRadius: 0,
                ),
                BoxShadow(
                  color: isDark ? const Color(0x9E000000) : const Color(0x280D1B31),
                  offset: const Offset(0, 6),
                  blurRadius: 14,
                  spreadRadius: -3,
                ),
              ],
      ),
      alignment: Alignment.center,
      child: Icon(icon, color: glyphColor, size: iconSize),
    );
  }
}

class _SignatureFeedbackChamber extends StatelessWidget {
  const _SignatureFeedbackChamber({
    required this.accentColor,
    required this.padding,
    required this.child,
  });

  final Color accentColor;
  final EdgeInsetsGeometry padding;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final highContrast = MediaQuery.highContrastOf(context);
    final borderColor = highContrast
        ? accentColor
        : Color.alphaBlend(accentColor.withValues(alpha: isDark ? 0.28 : 0.26), colors.border);
    const borderRadius = BorderRadius.all(Radius.circular(AppRadius.card));

    return DecoratedBox(
      decoration: BoxDecoration(
        color: colors.surface,
        borderRadius: borderRadius,
        border: Border.all(color: borderColor, width: 1),
        boxShadow: highContrast
            ? const <BoxShadow>[]
            : <BoxShadow>[
                BoxShadow(
                  color: isDark ? const Color(0x8A000000) : const Color(0x140D1B31),
                  offset: const Offset(0, 8),
                  blurRadius: 20,
                  spreadRadius: -10,
                ),
              ],
      ),
      child: ClipRRect(
        borderRadius: borderRadius,
        child: Stack(
          children: <Widget>[
            if (!highContrast)
              Positioned(
                left: -52,
                top: -52,
                width: 168,
                height: 168,
                child: IgnorePointer(
                  child: DecoratedBox(
                    decoration: BoxDecoration(
                      gradient: RadialGradient(
                        colors: <Color>[
                          accentColor.withValues(alpha: isDark ? 0.16 : 0.12),
                          accentColor.withValues(alpha: 0),
                        ],
                      ),
                    ),
                  ),
                ),
              ),
            Padding(padding: padding, child: child),
          ],
        ),
      ),
    );
  }
}

class AppErrorBanner extends StatelessWidget {
  const AppErrorBanner({
    super.key,
    required this.message,
    this.requestId,
    this.onRetry,
    this.onDismiss,
  });

  final String message;
  final String? requestId;
  final VoidCallback? onRetry;
  final VoidCallback? onDismiss;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final l10n = context.l10n;
    final isMyanmar = context.isMyanmarLocale;
    final hasMyanmar = isMyanmar || _myanmarScriptPattern.hasMatch(message);
    final trimmedRequestId = requestId?.trim();
    final hasRequestId = trimmedRequestId != null && trimmedRequestId.isNotEmpty;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final highContrast = MediaQuery.highContrastOf(context);
    final discGlyphColor = highContrast ? const Color(0xFFD70015) : const Color(0xFFFF3B30);

    final messageText = Text(
      message,
      style: AppTypography.withMyanmarSafety(
        AppTypography.bodyStrong(colors.textPrimary, myanmar: hasMyanmar),
        forceLineHeight: hasMyanmar,
      ),
    );

    return _SignatureFeedbackChamber(
      accentColor: colors.iconDanger,
      padding: const EdgeInsets.all(12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              _PorcelainFloatingDisc(
                icon: Icons.dangerous_rounded,
                glyphColor: discGlyphColor,
                haloColor: colors.iconDanger,
                isDark: isDark,
                highContrast: highContrast,
              ),
              const SizedBox(width: AppSpacing.md),
              Expanded(
                child: Padding(
                  padding: const EdgeInsets.only(top: 5),
                  child: Semantics(
                    container: true,
                    liveRegion: true,
                    child: hasRequestId
                        ? Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            mainAxisSize: MainAxisSize.min,
                            children: <Widget>[
                              messageText,
                              const SizedBox(height: AppSpacing.xs),
                              Text(
                                '${l10n.requestIdLabel}: $trimmedRequestId',
                                style: AppTypography.withMyanmarSafety(
                                  AppTypography.caption(colors.textSecondary, myanmar: isMyanmar),
                                  forceLineHeight: isMyanmar,
                                ),
                              ),
                            ],
                          )
                        : messageText,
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

/// Non-blocking opaque Liquid Mist offline/reconnecting strip (`ADR-0011` Wave 3A)
/// displayed inside [PortalShellScreen] without obstructing cached tab navigation.
class AppOfflineBanner extends StatelessWidget {
  const AppOfflineBanner({super.key, required this.onReconnect, this.isReconnecting = false});

  final VoidCallback onReconnect;
  final bool isReconnecting;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final l10n = context.l10n;
    final isMyanmar = context.isMyanmarLocale;
    final message = l10n.offlineBannerMessage;
    final hasMyanmar = isMyanmar || _myanmarScriptPattern.hasMatch(message);
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final highContrast = MediaQuery.highContrastOf(context);
    final discGlyphColor = highContrast ? const Color(0xFFC93400) : const Color(0xFFFF9500);

    return _SignatureFeedbackChamber(
      accentColor: colors.iconWarning,
      padding: const EdgeInsets.symmetric(horizontal: AppSpacing.md, vertical: AppSpacing.sm),
      child: AppResponsiveHeader(
        rowCrossAxisAlignment: CrossAxisAlignment.center,
        minHorizontalWidth: 300,
        leading: Semantics(
          container: true,
          liveRegion: true,
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.center,
            children: <Widget>[
              _PorcelainFloatingDisc(
                icon: Icons.cloud_off_rounded,
                glyphColor: discGlyphColor,
                haloColor: colors.iconWarning,
                isDark: isDark,
                highContrast: highContrast,
                size: 32,
                iconSize: 17,
              ),
              const SizedBox(width: AppSpacing.sm + 2),
              Expanded(
                child: Text(
                  message,
                  style: AppTypography.withMyanmarSafety(
                    AppTypography.bodyStrong(colors.textPrimary, myanmar: hasMyanmar),
                    forceLineHeight: hasMyanmar,
                  ),
                ),
              ),
            ],
          ),
        ),
        trailing: AppButton(
          label: l10n.reconnectActionLabel,
          icon: Icons.refresh_rounded,
          variant: AppButtonVariant.secondary,
          isLoading: isReconnecting,
          onPressed: onReconnect,
        ),
      ),
    );
  }
}

/// Displays a concise localized [SnackBar] when a background pull-to-refresh or
/// pagination load-more fails while keeping previously rendered items visible.
void showSafeRefreshErrorSnackBar(BuildContext context, AppFailure failure) {
  if (!context.mounted) {
    return;
  }
  final messenger = ScaffoldMessenger.maybeOf(context);
  if (messenger == null) {
    return;
  }
  final l10n = context.l10n;
  final colors = context.appColors;
  final text = failure.localizedMessage(l10n, fallback: l10n.refreshFailedFallback);
  final hasMyanmar = context.isMyanmarLocale || _myanmarScriptPattern.hasMatch(text);
  messenger
    ..hideCurrentSnackBar()
    ..showSnackBar(
      SnackBar(
        content: Text(
          text,
          style: AppTypography.withMyanmarSafety(
            AppTypography.body(colors.textPrimary, myanmar: hasMyanmar),
            forceLineHeight: hasMyanmar,
          ),
        ),
      ),
    );
}
