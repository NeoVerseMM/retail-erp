import 'package:material_ui/material_ui.dart';

import '../l10n/app_l10n.dart';
import '../theme/app_theme.dart';
import '../theme/app_tokens.dart';
import 'app_layout_primitives.dart';

/// Opens a standard opaque native Material 3 modal bottom sheet (`28 dp` top
/// corners, `colors.surfaceElevated`, zero `BackdropFilter`) on the root navigator.
Future<T?> showAppModalBottomSheet<T>({
  required BuildContext context,
  required WidgetBuilder builder,
  bool useRootNavigator = true,
}) {
  final colors = context.appColors;
  final isDark = Theme.of(context).brightness == Brightness.dark;
  return showModalBottomSheet<T>(
    context: context,
    useRootNavigator: useRootNavigator,
    isScrollControlled: true,
    useSafeArea: true,
    backgroundColor: colors.surfaceElevated,
    barrierColor: isDark ? AppPalette.darkScrim : AppPalette.lightScrim,
    elevation: 0,
    clipBehavior: Clip.antiAlias,
    shape: const RoundedRectangleBorder(
      borderRadius: BorderRadius.vertical(top: Radius.circular(AppRadius.sheet)),
    ),
    sheetAnimationStyle: AppMotion.sheetAnimationStyle(context),
    builder: builder,
  );
}

/// Shared opaque Material 3 modal bottom sheet frame encapsulating a solid
/// `colors.surfaceElevated` surface, crisp `1 dp` border, [AppSheetDragHandle],
/// accessible header, `48 dp` Close action, keyboard inset scroll handling,
/// and optional [SelectionArea].
class AppBottomSheetScaffold extends StatelessWidget {
  const AppBottomSheetScaffold({
    super.key,
    required this.child,
    this.title,
    this.titleWidget,
    this.footer,
    this.onClose,
    this.enableSelectionArea = false,
    this.bottomPadding = AppSpacing.xl,
  }) : assert(title != null || titleWidget != null, 'Provide title or titleWidget');

  static final RegExp _myanmarScriptPattern = RegExp(r'[\u1000-\u109F\uAA60-\uAA7F\uA9E0-\uA9FF]');

  final Widget child;
  final String? title;
  final Widget? titleWidget;
  final Widget? footer;
  final VoidCallback? onClose;
  final bool enableSelectionArea;
  final double bottomPadding;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final colors = context.appColors;
    final highContrast = context.isHighContrast;
    final isMyanmar = context.isMyanmarLocale;
    final titleMyanmar = isMyanmar || (title != null && _myanmarScriptPattern.hasMatch(title!));
    final viewInsetBottom = MediaQuery.viewInsetsOf(context).bottom;
    final isLargeText = MediaQuery.textScalerOf(context).scale(1) > 1.35;
    final pinFooter = footer != null && !isLargeText;

    final header = Padding(
      padding: const EdgeInsets.fromLTRB(AppSpacing.lg, 10, AppSpacing.lg, 4),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          const AppSheetDragHandle(),
          Row(
            crossAxisAlignment: titleWidget != null
                ? CrossAxisAlignment.start
                : CrossAxisAlignment.center,
            children: <Widget>[
              Expanded(
                child: Semantics(
                  header: true,
                  child:
                      titleWidget ??
                      Text(
                        title!,
                        style: AppTypography.pageTitle(colors.textPrimary, myanmar: titleMyanmar),
                      ),
                ),
              ),
              IconButton(
                tooltip: l10n.closeTooltip,
                constraints: const BoxConstraints(
                  minWidth: AppTouchTarget.minSize,
                  minHeight: AppTouchTarget.minSize,
                ),
                onPressed: onClose ?? () => Navigator.of(context).pop(),
                icon: const Icon(Icons.close),
              ),
            ],
          ),
        ],
      ),
    );

    final effectiveBottomPadding = pinFooter ? AppSpacing.md : bottomPadding + viewInsetBottom;
    final scrollBody = Flexible(
      child: SingleChildScrollView(
        padding: EdgeInsets.fromLTRB(AppSpacing.lg, 4, AppSpacing.lg, effectiveBottomPadding),
        child: isLargeText && footer != null
            ? Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: <Widget>[
                  child,
                  const SizedBox(height: AppSpacing.md),
                  footer!,
                ],
              )
            : child,
      ),
    );

    final sheetColumn = Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        header,
        scrollBody,
        if (pinFooter)
          DecoratedBox(
            decoration: BoxDecoration(
              border: Border(top: BorderSide(color: colors.border, width: 1)),
            ),
            child: SafeArea(
              top: false,
              minimum: EdgeInsets.fromLTRB(
                AppSpacing.lg,
                AppSpacing.sm,
                AppSpacing.lg,
                viewInsetBottom > 0 ? viewInsetBottom + AppSpacing.sm : AppSpacing.md,
              ),
              child: footer!,
            ),
          ),
      ],
    );

    final Color borderColor = highContrast ? colors.controlBorder : colors.border;
    return Material(
      color: colors.surfaceElevated,
      surfaceTintColor: Colors.transparent,
      elevation: 0,
      clipBehavior: Clip.antiAlias,
      shape: RoundedRectangleBorder(
        borderRadius: const BorderRadius.vertical(top: Radius.circular(AppRadius.sheet)),
        side: BorderSide(color: borderColor, width: 1),
      ),
      child: enableSelectionArea ? SelectionArea(child: sheetColumn) : sheetColumn,
    );
  }
}
