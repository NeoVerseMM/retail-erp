import 'dart:math' as math;

import 'package:material_ui/material_ui.dart';

import '../constants/vela_constants.dart';
import '../enums/vela_enums.dart';
import '../responsive/vela_responsive.dart';
import '../theme/app_theme.dart';
import '../theme/app_tokens.dart';

/// Immutable operational KPI item rendered inside a [VelaMetricStrip].
@immutable
class VelaMetricItem {
  const VelaMetricItem({
    required this.label,
    required this.value,
    this.unitSuffix,
    this.detail,
    this.icon,
    this.tone = VelaStatusTone.neutral,
    this.progress,
    this.onTap,
    this.key,
  });

  final String label;
  final String value;
  final String? unitSuffix;
  final String? detail;
  final IconData? icon;
  final VelaStatusTone tone;
  final double? progress;
  final VoidCallback? onTap;
  final Key? key;
}

/// Hairline-divided operational KPI strip built with 100% opaque native
/// Material 3 (`ADR-0023` / `ADR-0027`, zero `BackdropFilter`).
///
/// Consolidates related metrics into a single unified [AppRadius.card] container
/// separated by crisp `1 px` hairline dividers instead of repetitive nested
/// bordered cards. Adapts responsively from `2` columns on phones up to
/// `min(items.length, 4)` columns on tablets/wide screens, enforces tabular
/// numerals, Myanmar Unicode line-height safety, exception-only warning/danger
/// value emphasis, and `>= 48 dp` interactive height for tappable cells.
class VelaMetricStrip extends StatelessWidget {
  const VelaMetricStrip({
    super.key,
    required this.items,
    this.columns,
    this.isMyanmar = false,
    this.semanticLabel,
  }) : assert(columns == null || columns >= 1, 'columns must be >= 1 when specified.');

  final List<VelaMetricItem> items;
  final int? columns;
  final bool isMyanmar;
  final String? semanticLabel;

  int _resolveColumns(VelaResponsiveData responsive) {
    if (columns != null) {
      return columns!.clamp(1, items.length);
    }
    if (items.length <= 1) {
      return 1;
    }
    if (responsive.isPhone) {
      return math.min(items.length, 2);
    }
    return math.min(items.length, 4);
  }

  @override
  Widget build(BuildContext context) {
    if (items.isEmpty) {
      return const SizedBox.shrink();
    }

    final colors = context.appColors;
    final responsive = context.velaResponsive;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final highContrast = context.isHighContrast;
    final myLocale = isMyanmar || context.isMyanmarLocale;
    final int resolvedColumns = _resolveColumns(responsive);

    final Color dividerColor = highContrast ? colors.controlBorder : colors.border;
    final double borderWidth = highContrast
        ? VelaConstants.borderWidthHighContrast
        : VelaConstants.borderWidthHairline;
    final BorderRadius cardRadius = BorderRadius.circular(AppRadius.card);

    final List<Widget> rows = <Widget>[];
    for (var rowStart = 0; rowStart < items.length; rowStart += resolvedColumns) {
      if (rowStart > 0) {
        rows.add(Divider(height: 1, thickness: borderWidth, color: dividerColor));
      }

      final List<Widget> rowChildren = <Widget>[];
      for (var col = 0; col < resolvedColumns; col++) {
        if (col > 0) {
          rowChildren.add(VerticalDivider(width: 1, thickness: borderWidth, color: dividerColor));
        }
        final int index = rowStart + col;
        if (index < items.length) {
          rowChildren.add(
            Expanded(
              child: _VelaMetricCell(item: items[index], isMyanmar: myLocale),
            ),
          );
        } else {
          rowChildren.add(const Expanded(child: SizedBox.shrink()));
        }
      }

      rows.add(
        IntrinsicHeight(
          child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: rowChildren),
        ),
      );
    }

    Widget card = Material(
      color: colors.surface,
      elevation: VelaConstants.elevationNone,
      surfaceTintColor: Colors.transparent,
      clipBehavior: Clip.antiAlias,
      shape: RoundedRectangleBorder(
        borderRadius: cardRadius,
        side: BorderSide(color: dividerColor, width: borderWidth),
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: rows,
      ),
    );

    if (!isDark && !highContrast) {
      card = DecoratedBox(
        decoration: BoxDecoration(
          borderRadius: cardRadius,
          boxShadow: const <BoxShadow>[
            BoxShadow(color: Color(0x0D111625), blurRadius: 16, offset: Offset(0, 4)),
            BoxShadow(color: Color(0x06111625), blurRadius: 3, offset: Offset(0, 1)),
          ],
        ),
        child: card,
      );
    }

    if (semanticLabel != null) {
      card = Semantics(container: true, label: semanticLabel, child: card);
    }

    return card;
  }
}

class _VelaMetricCell extends StatelessWidget {
  const _VelaMetricCell({required this.item, required this.isMyanmar});

  static const Color _lightTealSoft = Color(0xFFE6F6F8);
  static const Color _darkTealSoft = Color(0xFF102A2E);

  final VelaMetricItem item;
  final bool isMyanmar;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final responsive = context.velaResponsive;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final highContrast = context.isHighContrast;

    final bool labelMyanmar = isMyanmar || VelaConstants.containsMyanmar(item.label);
    final bool valueMyanmar = VelaConstants.containsMyanmar(item.value);
    final bool unitMyanmar =
        item.unitSuffix != null && (isMyanmar || VelaConstants.containsMyanmar(item.unitSuffix!));
    final bool detailMyanmar =
        item.detail != null && (isMyanmar || VelaConstants.containsMyanmar(item.detail!));

    final ({Color iconBg, Color iconFg, Color progress, Color? exceptionDot}) tonePalette =
        switch (item.tone) {
          VelaStatusTone.neutral => (
            iconBg: colors.surfaceSubtle,
            iconFg: colors.textSecondary,
            progress: colors.accentTeal,
            exceptionDot: null,
          ),
          VelaStatusTone.info => (
            iconBg: colors.accentSoft,
            iconFg: colors.accent,
            progress: colors.accent,
            exceptionDot: null,
          ),
          VelaStatusTone.accent => (
            iconBg: highContrast ? colors.accentSoft : (isDark ? _darkTealSoft : _lightTealSoft),
            iconFg: highContrast ? colors.iconTeal : colors.accentTeal,
            progress: colors.accentTeal,
            exceptionDot: null,
          ),
          VelaStatusTone.success => (
            iconBg: colors.successSoft,
            iconFg: colors.success,
            progress: colors.success,
            exceptionDot: null,
          ),
          VelaStatusTone.warning => (
            iconBg: colors.warningSoft,
            iconFg: colors.warning,
            progress: colors.warning,
            exceptionDot: colors.warning,
          ),
          VelaStatusTone.danger => (
            iconBg: colors.dangerSoft,
            iconFg: colors.danger,
            progress: colors.danger,
            exceptionDot: colors.danger,
          ),
        };

    final Color valueColor = switch (item.tone) {
      VelaStatusTone.warning => colors.warning,
      VelaStatusTone.danger => colors.danger,
      _ => colors.textPrimary,
    };

    final bool showExceptionDot = item.icon == null && tonePalette.exceptionDot != null;
    final String? trimmedUnit = item.unitSuffix?.trim();
    final bool hasUnit = trimmedUnit != null && trimmedUnit.isNotEmpty;
    final String? trimmedDetail = item.detail?.trim();
    final bool hasDetail = trimmedDetail != null && trimmedDetail.isNotEmpty;
    final double? clampedProgress = item.progress?.clamp(0.0, 1.0);

    final TextStyle valueStyle = AppTypography.withMyanmarSafety(
      AppTypography.financialAmount(valueColor, myanmar: valueMyanmar).copyWith(
        fontSize: responsive.fontSize(16.5, min: 14.5, max: 20),
        fontFeatures: AppTypography.tabularFeatures,
      ),
      forceLineHeight: valueMyanmar,
    );

    final Widget content = ConstrainedBox(
      constraints: const BoxConstraints(minHeight: VelaConstants.minTouchTarget),
      child: Padding(
        padding: EdgeInsets.symmetric(
          horizontal: responsive.isCompactPhone ? 12 : 16,
          vertical: responsive.isCompactPhone ? 12 : 14,
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: <Widget>[
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: <Widget>[
                if (showExceptionDot)
                  Padding(
                    padding: const EdgeInsets.only(top: 5, right: 6),
                    child: Container(
                      key: const ValueKey<String>('vela_metric_exception_dot'),
                      width: 7,
                      height: 7,
                      decoration: BoxDecoration(
                        color: tonePalette.exceptionDot,
                        shape: BoxShape.circle,
                      ),
                    ),
                  ),
                Expanded(
                  child: Text(
                    item.label,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: AppTypography.withMyanmarSafety(
                      AppTypography.label(
                        colors.textSecondary,
                        myanmar: labelMyanmar,
                      ).copyWith(fontSize: responsive.fontSize(12, min: 11, max: 14)),
                      forceLineHeight: labelMyanmar,
                    ),
                  ),
                ),
                if (item.icon != null) ...<Widget>[
                  const SizedBox(width: 8),
                  Container(
                    width: 24,
                    height: 24,
                    decoration: BoxDecoration(
                      color: tonePalette.iconBg,
                      borderRadius: BorderRadius.circular(AppRadius.xs),
                    ),
                    alignment: Alignment.center,
                    child: Icon(item.icon, size: 14, color: tonePalette.iconFg),
                  ),
                ],
              ],
            ),
            const SizedBox(height: 8),
            Text.rich(
              TextSpan(
                text: item.value,
                style: valueStyle,
                children: hasUnit
                    ? <InlineSpan>[
                        TextSpan(
                          text: ' $trimmedUnit',
                          style: AppTypography.withMyanmarSafety(
                            AppTypography.caption(colors.textMuted, myanmar: unitMyanmar).copyWith(
                              fontSize: responsive.fontSize(12, min: 11, max: 14),
                              fontWeight: FontWeight.w500,
                            ),
                            forceLineHeight: unitMyanmar,
                          ),
                        ),
                      ]
                    : const <InlineSpan>[],
              ),
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
            ),
            if (clampedProgress != null) ...<Widget>[
              const SizedBox(height: 8),
              ClipRRect(
                borderRadius: BorderRadius.circular(AppRadius.pill),
                child: SizedBox(
                  height: 6,
                  child: LinearProgressIndicator(
                    value: clampedProgress,
                    backgroundColor: colors.surfaceSubtle,
                    valueColor: AlwaysStoppedAnimation<Color>(tonePalette.progress),
                  ),
                ),
              ),
            ],
            if (hasDetail) ...<Widget>[
              SizedBox(height: clampedProgress != null ? 5 : 6),
              Text(
                trimmedDetail,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: AppTypography.withMyanmarSafety(
                  AppTypography.caption(
                    colors.textMuted,
                    myanmar: detailMyanmar,
                  ).copyWith(fontSize: responsive.fontSize(11.5, min: 11, max: 13.5)),
                  forceLineHeight: detailMyanmar,
                ),
              ),
            ],
          ],
        ),
      ),
    );

    if (item.onTap == null) {
      return MergeSemantics(key: item.key, child: content);
    }

    return MergeSemantics(
      child: Semantics(
        button: true,
        enabled: true,
        child: InkWell(key: item.key, onTap: item.onTap, child: content),
      ),
    );
  }
}
