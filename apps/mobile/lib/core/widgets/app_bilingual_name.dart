import 'package:material_ui/material_ui.dart';

import '../format/myanmar_search.dart';
import '../theme/app_theme.dart';
import '../theme/app_tokens.dart';

/// Renders bilingual master-data titles (`name` primary + optional muted `nameSecondary`)
/// with Myanmar Unicode relaxed line height (`>= 1.55`) and safe wrapping at `2.0x` scale.
class AppBilingualName extends StatelessWidget {
  const AppBilingualName({
    super.key,
    required this.primary,
    this.secondary,
    this.primaryStyle,
    this.secondaryStyle,
    this.primaryMaxLines,
    this.secondaryMaxLines,
    this.overflow,
  });

  final String primary;
  final String? secondary;
  final TextStyle? primaryStyle;
  final TextStyle? secondaryStyle;
  final int? primaryMaxLines;
  final int? secondaryMaxLines;
  final TextOverflow? overflow;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final cleanPrimary = normalizeBilingualText(primary);
    final cleanSecondary = normalizeOptionalBilingualText(secondary);
    final showSecondary = cleanSecondary != null && cleanSecondary != cleanPrimary;

    final resolvedPrimary = AppTypography.withMyanmarSafety(
      primaryStyle ?? AppTypography.bodyStrong(colors.textPrimary, myanmar: true),
    );
    final resolvedSecondary = AppTypography.withMyanmarSafety(
      secondaryStyle ?? AppTypography.caption(colors.textSecondary, myanmar: true),
    );

    return MergeSemantics(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Text(
            cleanPrimary,
            style: resolvedPrimary,
            maxLines: primaryMaxLines,
            overflow: overflow,
            softWrap: true,
          ),
          if (showSecondary) ...<Widget>[
            const SizedBox(height: 2),
            Text(
              cleanSecondary,
              style: resolvedSecondary,
              maxLines: secondaryMaxLines,
              overflow: overflow,
              softWrap: true,
            ),
          ],
        ],
      ),
    );
  }
}

/// Formats inline bilingual text for single-line dropdowns/tooltips when a distinct
/// [secondary] label is present.
String formatInlineBilingual(String primary, String? secondary) {
  final cleanPrimary = normalizeBilingualText(primary);
  final cleanSecondary = normalizeOptionalBilingualText(secondary);
  if (cleanSecondary == null || cleanSecondary == cleanPrimary) {
    return cleanPrimary;
  }
  if (cleanPrimary.isEmpty) {
    return cleanSecondary;
  }
  return '$cleanPrimary • $cleanSecondary';
}
