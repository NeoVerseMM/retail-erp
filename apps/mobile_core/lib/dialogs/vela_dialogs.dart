import 'package:material_ui/material_ui.dart';

import '../constants/vela_constants.dart';
import '../enums/vela_enums.dart';
import '../responsive/vela_responsive.dart';
import '../theme/app_theme.dart';
import '../theme/app_tokens.dart';
import '../widgets/vela_button.dart';

({Color bg, Color fg, IconData defaultIcon}) _dialogToneSpec(
  AppSemanticColors colors,
  VelaDialogTone tone,
) => switch (tone) {
  VelaDialogTone.neutral => (
    bg: colors.surfaceSubtle,
    fg: colors.textPrimary,
    defaultIcon: Icons.help_outline_rounded,
  ),
  VelaDialogTone.info => (
    bg: colors.accentSoft,
    fg: colors.accent,
    defaultIcon: Icons.info_outline_rounded,
  ),
  VelaDialogTone.warning => (
    bg: colors.warningSoft,
    fg: colors.warning,
    defaultIcon: Icons.warning_amber_rounded,
  ),
  VelaDialogTone.danger => (
    bg: colors.dangerSoft,
    fg: colors.danger,
    defaultIcon: Icons.error_outline_rounded,
  ),
};

Widget _buildDialogFrame({required BuildContext context, required Widget child}) {
  final colors = context.appColors;
  final highContrast = context.isHighContrast;
  final responsive = context.velaResponsive;
  return Dialog(
    backgroundColor: colors.surface,
    surfaceTintColor: Colors.transparent,
    elevation: VelaConstants.elevationDialog,
    insetPadding: EdgeInsets.symmetric(
      horizontal: responsive.pagePadding,
      vertical: AppSpacing.xxl,
    ),
    shape: RoundedRectangleBorder(
      borderRadius: BorderRadius.circular(AppRadius.dialog),
      side: highContrast
          ? BorderSide(color: colors.controlBorder, width: VelaConstants.borderWidthHighContrast)
          : BorderSide(color: colors.border, width: VelaConstants.borderWidthHairline),
    ),
    child: ConstrainedBox(
      constraints: const BoxConstraints(maxWidth: VelaConstants.maxDialogWidth),
      child: Padding(
        padding: EdgeInsets.all(responsive.isCompactPhone ? AppSpacing.lg : AppSpacing.xl),
        child: SingleChildScrollView(child: child),
      ),
    ),
  );
}

Widget _buildDialogIconBadge({
  required BuildContext context,
  required VelaDialogTone tone,
  IconData? icon,
}) {
  final colors = context.appColors;
  final responsive = context.velaResponsive;
  final spec = _dialogToneSpec(colors, tone);
  final double boxSize = responsive.isCompactPhone ? 44 : 48;
  return Container(
    width: boxSize,
    height: boxSize,
    decoration: BoxDecoration(color: spec.bg, borderRadius: BorderRadius.circular(AppRadius.md)),
    alignment: Alignment.center,
    child: Icon(
      icon ?? spec.defaultIcon,
      size: responsive.iconSize(VelaConstants.iconLg),
      color: spec.fg,
    ),
  );
}

Widget _buildTwoActionBar({
  required BuildContext context,
  required Widget cancelButton,
  required Widget confirmButton,
}) {
  final responsive = context.velaResponsive;
  if (responsive.isLargeTextScale) {
    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        confirmButton,
        const SizedBox(height: AppSpacing.sm),
        cancelButton,
      ],
    );
  }
  return Row(
    children: <Widget>[
      Expanded(child: cancelButton),
      const SizedBox(width: AppSpacing.sm),
      Expanded(child: confirmButton),
    ],
  );
}

/// Shows an opaque Material 3 confirmation dialog with a semantic [VelaDialogTone]
/// badge and `>= 48 dp` action buttons. Returns `true` when confirmed, `false` otherwise.
Future<bool> showVelaConfirmDialog({
  required BuildContext context,
  required String title,
  required String message,
  required String confirmLabel,
  String? cancelLabel,
  VelaDialogTone tone = VelaDialogTone.neutral,
  IconData? icon,
  bool isMyanmar = false,
  bool barrierDismissible = true,
}) async {
  final result = await showDialog<bool>(
    context: context,
    barrierDismissible: barrierDismissible,
    builder: (BuildContext dialogContext) {
      final colors = dialogContext.appColors;
      final responsive = dialogContext.velaResponsive;
      final myLocale = isMyanmar || dialogContext.isMyanmarLocale;
      final titleMyanmar = myLocale || VelaConstants.containsMyanmar(title);
      final messageMyanmar = myLocale || VelaConstants.containsMyanmar(message);
      final resolvedCancel = cancelLabel ?? (myLocale ? 'မလုပ်တော့ပါ' : 'Cancel');

      return _buildDialogFrame(
        context: dialogContext,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: <Widget>[
            Align(
              alignment: Alignment.centerLeft,
              child: _buildDialogIconBadge(context: dialogContext, tone: tone, icon: icon),
            ),
            const SizedBox(height: AppSpacing.md),
            Text(
              title,
              style: AppTypography.withMyanmarSafety(
                AppTypography.sectionTitle(
                  colors.textPrimary,
                  myanmar: titleMyanmar,
                ).copyWith(fontSize: responsive.fontSize(18, min: 16, max: 22)),
                forceLineHeight: titleMyanmar,
              ),
            ),
            const SizedBox(height: AppSpacing.sm),
            Text(
              message,
              style: AppTypography.withMyanmarSafety(
                AppTypography.body(
                  colors.textSecondary,
                  myanmar: messageMyanmar,
                ).copyWith(fontSize: responsive.fontSize(14.5, min: 13, max: 17)),
                forceLineHeight: messageMyanmar,
              ),
            ),
            const SizedBox(height: AppSpacing.xl),
            _buildTwoActionBar(
              context: dialogContext,
              cancelButton: VelaButton(
                label: resolvedCancel,
                variant: VelaButtonVariant.secondary,
                size: VelaButtonSize.compact,
                fullWidth: true,
                isMyanmar: myLocale,
                onPressed: () => Navigator.of(dialogContext).pop(false),
              ),
              confirmButton: VelaButton(
                label: confirmLabel,
                variant: tone == VelaDialogTone.danger
                    ? VelaButtonVariant.danger
                    : VelaButtonVariant.primary,
                size: VelaButtonSize.compact,
                fullWidth: true,
                isMyanmar: myLocale,
                onPressed: () => Navigator.of(dialogContext).pop(true),
              ),
            ),
          ],
        ),
      );
    },
  );
  return result ?? false;
}

/// Shows an opaque Material 3 informational or warning alert dialog with a single
/// `>= 48 dp` acknowledgement button.
Future<void> showVelaAlertDialog({
  required BuildContext context,
  required String title,
  required String message,
  String? okLabel,
  VelaDialogTone tone = VelaDialogTone.info,
  IconData? icon,
  bool isMyanmar = false,
  bool barrierDismissible = true,
}) {
  return showDialog<void>(
    context: context,
    barrierDismissible: barrierDismissible,
    builder: (BuildContext dialogContext) {
      final colors = dialogContext.appColors;
      final responsive = dialogContext.velaResponsive;
      final myLocale = isMyanmar || dialogContext.isMyanmarLocale;
      final titleMyanmar = myLocale || VelaConstants.containsMyanmar(title);
      final messageMyanmar = myLocale || VelaConstants.containsMyanmar(message);
      final resolvedOk = okLabel ?? (myLocale ? 'အိုကေ' : 'OK');

      return _buildDialogFrame(
        context: dialogContext,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: <Widget>[
            Align(
              alignment: Alignment.centerLeft,
              child: _buildDialogIconBadge(context: dialogContext, tone: tone, icon: icon),
            ),
            const SizedBox(height: AppSpacing.md),
            Text(
              title,
              style: AppTypography.withMyanmarSafety(
                AppTypography.sectionTitle(
                  colors.textPrimary,
                  myanmar: titleMyanmar,
                ).copyWith(fontSize: responsive.fontSize(18, min: 16, max: 22)),
                forceLineHeight: titleMyanmar,
              ),
            ),
            const SizedBox(height: AppSpacing.sm),
            Text(
              message,
              style: AppTypography.withMyanmarSafety(
                AppTypography.body(
                  colors.textSecondary,
                  myanmar: messageMyanmar,
                ).copyWith(fontSize: responsive.fontSize(14.5, min: 13, max: 17)),
                forceLineHeight: messageMyanmar,
              ),
            ),
            const SizedBox(height: AppSpacing.xl),
            VelaButton(
              label: resolvedOk,
              variant: tone == VelaDialogTone.danger
                  ? VelaButtonVariant.danger
                  : VelaButtonVariant.primary,
              size: VelaButtonSize.standard,
              fullWidth: true,
              isMyanmar: myLocale,
              onPressed: () => Navigator.of(dialogContext).pop(),
            ),
          ],
        ),
      );
    },
  );
}

/// Shows an opaque Material 3 text-prompt dialog backed by a dedicated
/// [StatefulWidget] that cleanly disposes its [TextEditingController].
/// Returns the validated input string, or `null` if canceled/dismissed.
Future<String?> showVelaPromptDialog({
  required BuildContext context,
  required String title,
  String? message,
  required String fieldLabel,
  String? initialValue,
  String? hintText,
  required String confirmLabel,
  String? cancelLabel,
  String? Function(String)? validator,
  bool obscureText = false,
  TextInputType? keyboardType,
  int maxLines = 1,
  VelaDialogTone tone = VelaDialogTone.info,
  IconData? icon,
  bool isMyanmar = false,
  bool barrierDismissible = true,
}) {
  return showDialog<String>(
    context: context,
    barrierDismissible: barrierDismissible,
    builder: (BuildContext dialogContext) => _VelaPromptDialog(
      title: title,
      message: message,
      fieldLabel: fieldLabel,
      initialValue: initialValue,
      hintText: hintText,
      confirmLabel: confirmLabel,
      cancelLabel: cancelLabel,
      validator: validator,
      obscureText: obscureText,
      keyboardType: keyboardType,
      maxLines: maxLines,
      tone: tone,
      icon: icon,
      isMyanmar: isMyanmar,
    ),
  );
}

class _VelaPromptDialog extends StatefulWidget {
  const _VelaPromptDialog({
    required this.title,
    this.message,
    required this.fieldLabel,
    this.initialValue,
    this.hintText,
    required this.confirmLabel,
    this.cancelLabel,
    this.validator,
    required this.obscureText,
    this.keyboardType,
    required this.maxLines,
    required this.tone,
    this.icon,
    required this.isMyanmar,
  });

  final String title;
  final String? message;
  final String fieldLabel;
  final String? initialValue;
  final String? hintText;
  final String confirmLabel;
  final String? cancelLabel;
  final String? Function(String)? validator;
  final bool obscureText;
  final TextInputType? keyboardType;
  final int maxLines;
  final VelaDialogTone tone;
  final IconData? icon;
  final bool isMyanmar;

  @override
  State<_VelaPromptDialog> createState() => _VelaPromptDialogState();
}

class _VelaPromptDialogState extends State<_VelaPromptDialog> {
  late final TextEditingController _controller;
  String? _errorText;

  @override
  void initState() {
    super.initState();
    _controller = TextEditingController(text: widget.initialValue ?? '');
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  void _submit() {
    final value = _controller.text;
    final error = widget.validator?.call(value);
    if (error != null && error.trim().isNotEmpty) {
      setState(() => _errorText = error);
      return;
    }
    Navigator.of(context).pop(value);
  }

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final responsive = context.velaResponsive;
    final myLocale = widget.isMyanmar || context.isMyanmarLocale;
    final titleMyanmar = myLocale || VelaConstants.containsMyanmar(widget.title);
    final labelMyanmar = myLocale || VelaConstants.containsMyanmar(widget.fieldLabel);
    final resolvedCancel = widget.cancelLabel ?? (myLocale ? 'မလုပ်တော့ပါ' : 'Cancel');

    return _buildDialogFrame(
      context: context,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          Align(
            alignment: Alignment.centerLeft,
            child: _buildDialogIconBadge(context: context, tone: widget.tone, icon: widget.icon),
          ),
          const SizedBox(height: AppSpacing.md),
          Text(
            widget.title,
            style: AppTypography.withMyanmarSafety(
              AppTypography.sectionTitle(
                colors.textPrimary,
                myanmar: titleMyanmar,
              ).copyWith(fontSize: responsive.fontSize(18, min: 16, max: 22)),
              forceLineHeight: titleMyanmar,
            ),
          ),
          if (widget.message != null && widget.message!.trim().isNotEmpty) ...<Widget>[
            const SizedBox(height: AppSpacing.xs),
            Text(
              widget.message!,
              style: AppTypography.withMyanmarSafety(
                AppTypography.body(
                  colors.textSecondary,
                  myanmar: myLocale || VelaConstants.containsMyanmar(widget.message!),
                ).copyWith(fontSize: responsive.fontSize(14, min: 12.5, max: 16)),
                forceLineHeight: myLocale || VelaConstants.containsMyanmar(widget.message!),
              ),
            ),
          ],
          const SizedBox(height: AppSpacing.lg),
          Text(
            widget.fieldLabel,
            style: AppTypography.withMyanmarSafety(
              AppTypography.label(colors.textSecondary, myanmar: labelMyanmar),
              forceLineHeight: labelMyanmar,
            ),
          ),
          const SizedBox(height: AppSpacing.xs),
          TextField(
            controller: _controller,
            obscureText: widget.obscureText,
            keyboardType: widget.keyboardType,
            maxLines: widget.obscureText ? 1 : widget.maxLines,
            autofocus: true,
            textInputAction: TextInputAction.done,
            onChanged: (_) {
              if (_errorText != null) {
                setState(() => _errorText = null);
              }
            },
            onSubmitted: (_) => _submit(),
            style: AppTypography.withMyanmarSafety(
              AppTypography.bodyLarge(colors.textPrimary, myanmar: myLocale),
              forceLineHeight: myLocale,
            ),
            decoration: InputDecoration(
              hintText: widget.hintText,
              errorText: _errorText,
              errorMaxLines: 3,
              errorStyle: AppTypography.withMyanmarSafety(
                AppTypography.helperText(
                  colors.danger,
                  myanmar:
                      myLocale ||
                      (_errorText != null && VelaConstants.containsMyanmar(_errorText!)),
                ),
                forceLineHeight:
                    myLocale || (_errorText != null && VelaConstants.containsMyanmar(_errorText!)),
              ),
            ),
          ),
          const SizedBox(height: AppSpacing.xl),
          _buildTwoActionBar(
            context: context,
            cancelButton: VelaButton(
              label: resolvedCancel,
              variant: VelaButtonVariant.secondary,
              size: VelaButtonSize.compact,
              fullWidth: true,
              isMyanmar: myLocale,
              onPressed: () => Navigator.of(context).pop(null),
            ),
            confirmButton: VelaButton(
              label: widget.confirmLabel,
              variant: widget.tone == VelaDialogTone.danger
                  ? VelaButtonVariant.danger
                  : VelaButtonVariant.primary,
              size: VelaButtonSize.compact,
              fullWidth: true,
              isMyanmar: myLocale,
              onPressed: _submit,
            ),
          ),
        ],
      ),
    );
  }
}

/// Shows an opaque Material 3 blocking progress dialog that respects OS Reduce Motion.
Future<void> showVelaLoadingDialog({
  required BuildContext context,
  required String message,
  bool isMyanmar = false,
  bool barrierDismissible = false,
}) {
  return showDialog<void>(
    context: context,
    barrierDismissible: barrierDismissible,
    builder: (BuildContext dialogContext) {
      final colors = dialogContext.appColors;
      final responsive = dialogContext.velaResponsive;
      final reduceMotion = AppMotion.shouldReduceMotion(dialogContext);
      final hasMyanmar =
          isMyanmar || dialogContext.isMyanmarLocale || VelaConstants.containsMyanmar(message);

      return PopScope(
        canPop: barrierDismissible,
        child: _buildDialogFrame(
          context: dialogContext,
          child: Semantics(
            liveRegion: true,
            label: message,
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: <Widget>[
                SizedBox(
                  width: responsive.iconSize(VelaConstants.iconLg),
                  height: responsive.iconSize(VelaConstants.iconLg),
                  child: CircularProgressIndicator(
                    value: reduceMotion ? 0.72 : null,
                    strokeWidth: 2.5,
                    color: colors.accent,
                  ),
                ),
                const SizedBox(width: AppSpacing.lg),
                Expanded(
                  child: Text(
                    message,
                    style: AppTypography.withMyanmarSafety(
                      AppTypography.bodyStrong(
                        colors.textPrimary,
                        myanmar: hasMyanmar,
                      ).copyWith(fontSize: responsive.fontSize(14.5, min: 13, max: 17)),
                      forceLineHeight: hasMyanmar,
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      );
    },
  );
}

/// Unified opaque floating Material 3 snackbar helper with semantic status icons
/// and Myanmar Unicode line-height safety.
abstract final class VelaSnackBar {
  static void show(
    BuildContext context, {
    required String message,
    VelaStatusTone tone = VelaStatusTone.neutral,
    String? actionLabel,
    VoidCallback? onAction,
    Duration? duration,
    bool isMyanmar = false,
  }) {
    if (!context.mounted) {
      return;
    }
    final messenger = ScaffoldMessenger.maybeOf(context);
    if (messenger == null) {
      return;
    }

    final colors = context.appColors;
    final responsive = context.velaResponsive;
    final highContrast = context.isHighContrast;
    final hasMyanmar =
        isMyanmar || context.isMyanmarLocale || VelaConstants.containsMyanmar(message);

    final ({Color iconBg, Color iconFg, IconData icon}) badge = switch (tone) {
      VelaStatusTone.neutral => (
        iconBg: colors.surfaceSubtle,
        iconFg: colors.textPrimary,
        icon: Icons.notifications_none_rounded,
      ),
      VelaStatusTone.info || VelaStatusTone.accent => (
        iconBg: colors.accentSoft,
        iconFg: colors.accent,
        icon: Icons.info_outline_rounded,
      ),
      VelaStatusTone.success => (
        iconBg: colors.successSoft,
        iconFg: colors.success,
        icon: Icons.check_circle_outline_rounded,
      ),
      VelaStatusTone.warning => (
        iconBg: colors.warningSoft,
        iconFg: colors.warning,
        icon: Icons.warning_amber_rounded,
      ),
      VelaStatusTone.danger => (
        iconBg: colors.dangerSoft,
        iconFg: colors.danger,
        icon: Icons.error_outline_rounded,
      ),
    };

    final effectiveDuration =
        duration ??
        (tone == VelaStatusTone.danger
            ? VelaConstants.snackBarErrorDuration
            : VelaConstants.snackBarDuration);

    messenger
      ..hideCurrentSnackBar()
      ..showSnackBar(
        SnackBar(
          behavior: SnackBarBehavior.floating,
          duration: effectiveDuration,
          backgroundColor: colors.surfaceElevated,
          elevation: VelaConstants.elevationMenu,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(AppRadius.card),
            side: BorderSide(
              color: highContrast ? colors.controlBorder : colors.border,
              width: highContrast
                  ? VelaConstants.borderWidthHighContrast
                  : VelaConstants.borderWidthHairline,
            ),
          ),
          action: actionLabel != null && onAction != null
              ? SnackBarAction(label: actionLabel, textColor: colors.accent, onPressed: onAction)
              : null,
          content: Row(
            children: <Widget>[
              Container(
                width: 30,
                height: 30,
                decoration: BoxDecoration(color: badge.iconBg, shape: BoxShape.circle),
                alignment: Alignment.center,
                child: Icon(
                  badge.icon,
                  size: responsive.iconSize(VelaConstants.iconSm, min: 15, max: 20),
                  color: badge.iconFg,
                ),
              ),
              const SizedBox(width: AppSpacing.sm),
              Expanded(
                child: Text(
                  message,
                  style: AppTypography.withMyanmarSafety(
                    AppTypography.body(
                      colors.textPrimary,
                      myanmar: hasMyanmar,
                    ).copyWith(fontSize: responsive.fontSize(14, min: 12.5, max: 16)),
                    forceLineHeight: hasMyanmar,
                  ),
                ),
              ),
            ],
          ),
        ),
      );
  }
}
