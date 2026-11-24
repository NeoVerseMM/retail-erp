import 'package:material_ui/material_ui.dart';

import '../theme/app_theme.dart';
import '../theme/app_tokens.dart';

/// Accessible pill-shaped quantity stepper with `48 dp` decrement/increment icon buttons,
/// exact numeric edit pill button, and tabular numeral styling.
class AppQuantityStepper extends StatelessWidget {
  const AppQuantityStepper({
    super.key,
    required this.quantityLabel,
    required this.decreaseTooltip,
    required this.increaseTooltip,
    required this.editSemanticLabel,
    required this.onDecrement,
    required this.onEditQuantity,
    required this.onIncrement,
    this.valueBackgroundColor,
    this.trailing,
  });

  final String quantityLabel;
  final String decreaseTooltip;
  final String increaseTooltip;
  final String editSemanticLabel;
  final VoidCallback? onDecrement;
  final VoidCallback? onEditQuantity;
  final VoidCallback? onIncrement;
  final Color? valueBackgroundColor;
  final Widget? trailing;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;

    return Wrap(
      spacing: 6,
      runSpacing: 4,
      crossAxisAlignment: WrapCrossAlignment.center,
      children: <Widget>[
        Container(
          decoration: BoxDecoration(
            color: colors.surfaceSubtle,
            borderRadius: BorderRadius.circular(AppRadius.pill),
            border: Border.all(color: colors.border, width: 1),
          ),
          padding: const EdgeInsets.symmetric(horizontal: 2),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              IconButton(
                tooltip: decreaseTooltip,
                padding: EdgeInsets.zero,
                constraints: const BoxConstraints(
                  minWidth: AppTouchTarget.minSize,
                  minHeight: AppTouchTarget.minSize,
                ),
                onPressed: onDecrement,
                icon: const Icon(Icons.remove_circle_outline, size: 20),
              ),
              OutlinedButton(
                style: OutlinedButton.styleFrom(
                  minimumSize: const Size(44, 34),
                  tapTargetSize: MaterialTapTargetSize.padded,
                  padding: const EdgeInsets.symmetric(horizontal: 12),
                  side: BorderSide(color: colors.border),
                  backgroundColor: valueBackgroundColor ?? colors.surface,
                  shape: AppRadius.pillShape,
                ),
                onPressed: onEditQuantity,
                child: Semantics(
                  label: editSemanticLabel,
                  child: ExcludeSemantics(
                    child: Text(
                      quantityLabel,
                      style: AppTypography.bodyStrong(colors.textPrimary)
                          .copyWith(fontFeatures: AppTypography.tabularFeatures),
                    ),
                  ),
                ),
              ),
              IconButton(
                tooltip: increaseTooltip,
                padding: EdgeInsets.zero,
                constraints: const BoxConstraints(
                  minWidth: AppTouchTarget.minSize,
                  minHeight: AppTouchTarget.minSize,
                ),
                onPressed: onIncrement,
                icon: const Icon(Icons.add_circle_outline, size: 20),
              ),
            ],
          ),
        ),
        ?trailing,
      ],
    );
  }
}
