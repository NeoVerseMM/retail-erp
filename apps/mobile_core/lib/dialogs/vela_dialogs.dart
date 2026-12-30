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

/// Shared semantic tone tokens for porcelain-disc toasts and snackbars.
({Color accent, Color discGlyph, Color hcBorder, IconData icon}) _toastToneSpec(
  AppSemanticColors colors,
  VelaStatusTone tone,
  bool highContrast,
) => switch (tone) {
  VelaStatusTone.neutral => (
    accent: const Color(0xFF475166),
    discGlyph: highContrast ? colors.textPrimary : const Color(0xFF475166),
    hcBorder: colors.controlBorder,
    icon: Icons.notifications_rounded,
  ),
  VelaStatusTone.info || VelaStatusTone.accent => (
    accent: const Color(0xFF007AFF),
    discGlyph: highContrast ? colors.accent : const Color(0xFF007AFF),
    hcBorder: colors.accent,
    icon: Icons.info_rounded,
  ),
  VelaStatusTone.success => (
    accent: const Color(0xFF34C759),
    discGlyph: highContrast ? colors.success : const Color(0xFF34C759),
    hcBorder: colors.success,
    icon: Icons.check_circle_rounded,
  ),
  VelaStatusTone.warning => (
    accent: const Color(0xFFFF9500),
    discGlyph: highContrast ? colors.warning : const Color(0xFFFF9500),
    hcBorder: colors.warning,
    icon: Icons.warning_rounded,
  ),
  VelaStatusTone.danger => (
    accent: const Color(0xFFFF3B30),
    discGlyph: highContrast ? colors.danger : const Color(0xFFFF3B30),
    hcBorder: colors.danger,
    icon: Icons.error_rounded,
  ),
};

/// Crisp `34×34` opaque porcelain white circular icon disc with semantic halo
/// ring and vibrant filled glyph (matching Web `.erp-toast-icon-well`, zero blur).
class _VelaPorcelainIconDisc extends StatelessWidget {
  const _VelaPorcelainIconDisc({required this.tone});

  final VelaStatusTone tone;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final highContrast = context.isHighContrast;
    final spec = _toastToneSpec(colors, tone, highContrast);

    return ExcludeSemantics(
      child: Container(
        key: const ValueKey<String>('vela_porcelain_icon_disc'),
        width: 34,
        height: 34,
        decoration: BoxDecoration(
          shape: BoxShape.circle,
          gradient: const LinearGradient(
            begin: Alignment.topCenter,
            end: Alignment.bottomCenter,
            colors: <Color>[Color(0xFFFFFFFF), Color(0xFFF3F5FA)],
          ),
          border: Border.all(
            color: highContrast
                ? colors.controlBorder
                : (isDark
                      ? Colors.white.withValues(alpha: 0.92)
                      : const Color(0xFF0D1B31).withValues(alpha: 0.08)),
            width: highContrast
                ? VelaConstants.borderWidthHighContrast
                : VelaConstants.borderWidthHairline,
          ),
          boxShadow: highContrast
              ? null
              : <BoxShadow>[
                  BoxShadow(
                    color: isDark
                        ? Colors.black.withValues(alpha: 0.34)
                        : const Color(0xFF0D1B31).withValues(alpha: 0.12),
                    blurRadius: isDark ? 10 : 8,
                    spreadRadius: -2,
                    offset: const Offset(0, 3),
                  ),
                  BoxShadow(
                    color: spec.accent.withValues(alpha: isDark ? 0.18 : 0.14),
                    blurRadius: 0,
                    spreadRadius: 2.5,
                    offset: Offset.zero,
                  ),
                ],
        ),
        alignment: Alignment.center,
        child: Icon(spec.icon, size: 19, color: spec.discGlyph),
      ),
    );
  }
}

/// Opaque `18 dp`-rounded floating toast card with corner `RadialGradient`
/// semantic glow (zero `BackdropFilter`), porcelain icon disc, optional
/// description, monospace `requestId`, Indigo soft pill action CTA, and
/// circular dismiss button.
class _VelaToastCard extends StatelessWidget {
  const _VelaToastCard({
    required this.title,
    this.description,
    this.requestId,
    required this.tone,
    this.actionLabel,
    this.onAction,
    required this.showDismiss,
    required this.isMyanmar,
    required this.onDismiss,
  });

  final String title;
  final String? description;
  final String? requestId;
  final VelaStatusTone tone;
  final String? actionLabel;
  final VoidCallback? onAction;
  final bool showDismiss;
  final bool isMyanmar;
  final VoidCallback onDismiss;

  static const double _cardRadius = 18;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final responsive = context.velaResponsive;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final highContrast = context.isHighContrast;
    final spec = _toastToneSpec(colors, tone, highContrast);

    final bool myLocale = isMyanmar || context.isMyanmarLocale;
    final bool titleMyanmar = myLocale || VelaConstants.containsMyanmar(title);
    final String? trimmedDescription = description?.trim();
    final bool hasDescription = trimmedDescription != null && trimmedDescription.isNotEmpty;
    final bool descriptionMyanmar =
        hasDescription && (myLocale || VelaConstants.containsMyanmar(trimmedDescription));
    final String? trimmedRequestId = requestId?.trim();
    final bool hasRequestId = trimmedRequestId != null && trimmedRequestId.isNotEmpty;
    final bool hasAction =
        actionLabel != null && actionLabel!.trim().isNotEmpty && onAction != null;
    final bool actionMyanmar =
        hasAction && (myLocale || VelaConstants.containsMyanmar(actionLabel!));
    final bool stackActionBelow =
        hasAction &&
        (responsive.isLargeTextScale || (responsive.isCompactPhone && actionLabel!.length > 10));

    final Color borderColor = highContrast
        ? spec.hcBorder
        : Color.lerp(colors.border, spec.accent, isDark ? 0.34 : 0.28)!;
    final BorderRadius cardBorderRadius = BorderRadius.circular(_cardRadius);

    Widget buildActionPill() {
      return Semantics(
        button: true,
        label: actionLabel,
        excludeSemantics: true,
        child: Material(
          type: MaterialType.transparency,
          child: InkWell(
            onTap: () {
              onAction!();
              onDismiss();
            },
            customBorder: AppRadius.pillShape,
            splashColor: colors.accent.withValues(alpha: 0.14),
            highlightColor: colors.accent.withValues(alpha: 0.08),
            child: ConstrainedBox(
              constraints: const BoxConstraints(
                minWidth: VelaConstants.minTouchTarget,
                minHeight: VelaConstants.minTouchTarget,
              ),
              child: Center(
                widthFactor: 1,
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 6),
                  decoration: BoxDecoration(
                    color: colors.accentSoft,
                    borderRadius: BorderRadius.circular(AppRadius.pill),
                    border: Border.all(
                      color: highContrast ? colors.accent : colors.accentSoftBorder,
                      width: highContrast
                          ? VelaConstants.borderWidthHighContrast
                          : VelaConstants.borderWidthHairline,
                    ),
                  ),
                  child: Text(
                    actionLabel!,
                    style: AppTypography.withMyanmarSafety(
                      AppTypography.label(colors.accent, myanmar: actionMyanmar).copyWith(
                        fontSize: responsive.fontSize(12.5, min: 11.5, max: 14.5),
                        fontWeight: FontWeight.w600,
                      ),
                      forceLineHeight: actionMyanmar,
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      );
    }

    return Center(
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 460),
        child: Semantics(
          container: true,
          liveRegion: tone == VelaStatusTone.danger,
          child: Container(
            key: const ValueKey<String>('vela_toast_card'),
            decoration: BoxDecoration(
              color: colors.surfaceElevated,
              borderRadius: cardBorderRadius,
              border: Border.all(
                color: borderColor,
                width: highContrast
                    ? VelaConstants.borderWidthHighContrast
                    : VelaConstants.borderWidthHairline,
              ),
              boxShadow: highContrast
                  ? null
                  : <BoxShadow>[
                      BoxShadow(
                        color: isDark
                            ? Colors.black.withValues(alpha: 0.42)
                            : const Color(0xFF0D1B31).withValues(alpha: 0.12),
                        blurRadius: 18,
                        spreadRadius: -4,
                        offset: const Offset(0, 6),
                      ),
                    ],
            ),
            child: ClipRRect(
              borderRadius: BorderRadius.circular(_cardRadius - 1),
              child: Stack(
                children: <Widget>[
                  if (!highContrast)
                    Positioned.fill(
                      child: IgnorePointer(
                        child: DecoratedBox(
                          decoration: BoxDecoration(
                            gradient: RadialGradient(
                              center: const Alignment(-0.84, 0.0),
                              radius: 0.92,
                              colors: <Color>[
                                spec.accent.withValues(alpha: isDark ? 0.22 : 0.16),
                                spec.accent.withValues(alpha: 0.0),
                              ],
                              stops: const <double>[0.0, 0.78],
                            ),
                          ),
                        ),
                      ),
                    ),
                  Padding(
                    padding: EdgeInsets.fromLTRB(14, 10, showDismiss ? 4 : 14, 10),
                    child: Row(
                      crossAxisAlignment: CrossAxisAlignment.center,
                      children: <Widget>[
                        _VelaPorcelainIconDisc(tone: tone),
                        const SizedBox(width: AppSpacing.md),
                        Expanded(
                          child: Padding(
                            padding: const EdgeInsets.symmetric(vertical: 2),
                            child: Column(
                              mainAxisSize: MainAxisSize.min,
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: <Widget>[
                                Text(
                                  title,
                                  style: AppTypography.withMyanmarSafety(
                                    AppTypography.bodyStrong(
                                      colors.textPrimary,
                                      myanmar: titleMyanmar,
                                    ).copyWith(
                                      fontSize: responsive.fontSize(14, min: 12.5, max: 16),
                                    ),
                                    forceLineHeight: titleMyanmar,
                                  ),
                                ),
                                if (hasDescription) ...<Widget>[
                                  const SizedBox(height: 2),
                                  Text(
                                    trimmedDescription,
                                    style: AppTypography.withMyanmarSafety(
                                      AppTypography.helperText(
                                        colors.textSecondary,
                                        myanmar: descriptionMyanmar,
                                      ).copyWith(
                                        fontSize: responsive.fontSize(12.5, min: 11.5, max: 14.5),
                                      ),
                                      forceLineHeight: descriptionMyanmar,
                                    ),
                                  ),
                                ],
                                if (hasRequestId) ...<Widget>[
                                  const SizedBox(height: 3),
                                  Text(
                                    'ID: $trimmedRequestId',
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: TextStyle(
                                      fontFamily: 'monospace',
                                      fontSize: responsive.fontSize(11, min: 10.5, max: 13),
                                      fontWeight: FontWeight.w500,
                                      color: colors.textMuted,
                                      fontFeatures: AppTypography.tabularFeatures,
                                    ),
                                  ),
                                ],
                                if (stackActionBelow) ...<Widget>[
                                  const SizedBox(height: 4),
                                  Align(alignment: Alignment.centerLeft, child: buildActionPill()),
                                ],
                              ],
                            ),
                          ),
                        ),
                        if (hasAction && !stackActionBelow) ...<Widget>[
                          const SizedBox(width: AppSpacing.xs),
                          buildActionPill(),
                        ],
                        if (showDismiss)
                          Semantics(
                            button: true,
                            label: myLocale ? 'ပိတ်မည်' : 'Dismiss',
                            excludeSemantics: true,
                            child: Material(
                              type: MaterialType.transparency,
                              child: InkWell(
                                key: const ValueKey<String>('vela_toast_dismiss_button'),
                                onTap: onDismiss,
                                customBorder: AppRadius.circleShape,
                                splashColor: colors.textMuted.withValues(alpha: 0.16),
                                highlightColor: colors.textMuted.withValues(alpha: 0.08),
                                child: ConstrainedBox(
                                  constraints: const BoxConstraints(
                                    minWidth: VelaConstants.minTouchTarget,
                                    minHeight: VelaConstants.minTouchTarget,
                                  ),
                                  child: Center(
                                    widthFactor: 1,
                                    child: Container(
                                      width: 28,
                                      height: 28,
                                      decoration: BoxDecoration(
                                        color: colors.surfaceSubtle.withValues(
                                          alpha: isDark ? 0.72 : 0.85,
                                        ),
                                        shape: BoxShape.circle,
                                      ),
                                      alignment: Alignment.center,
                                      child: Icon(
                                        Icons.close_rounded,
                                        size: 15,
                                        color: colors.textMuted,
                                      ),
                                    ),
                                  ),
                                ),
                              ),
                            ),
                          ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// Unified opaque floating Material 3 toast helper with porcelain-disc status
/// glyph, radial corner glow (zero blur), optional description/requestId,
/// Indigo soft pill CTA, dismiss button, and Myanmar Unicode line-height safety.
abstract final class VelaToast {
  static void show(
    BuildContext context, {
    required String title,
    String? description,
    String? requestId,
    VelaStatusTone tone = VelaStatusTone.info,
    String? actionLabel,
    VoidCallback? onAction,
    Duration? duration,
    bool isMyanmar = false,
    bool showDismiss = true,
  }) {
    VelaSnackBar.show(
      context,
      message: title,
      description: description,
      requestId: requestId,
      tone: tone,
      actionLabel: actionLabel,
      onAction: onAction,
      duration: duration,
      isMyanmar: isMyanmar,
      showDismiss: showDismiss,
    );
  }
}

/// Unified opaque floating Material 3 snackbar helper backed by the
/// porcelain-disc floating toast renderer (`ADR-0023` & `ADR-0027`).
abstract final class VelaSnackBar {
  static void show(
    BuildContext context, {
    required String message,
    String? description,
    String? requestId,
    VelaStatusTone tone = VelaStatusTone.neutral,
    String? actionLabel,
    VoidCallback? onAction,
    Duration? duration,
    bool isMyanmar = false,
    bool showDismiss = true,
  }) {
    if (!context.mounted) {
      return;
    }
    final messenger = ScaffoldMessenger.maybeOf(context);
    if (messenger == null) {
      return;
    }

    final responsive = context.velaResponsive;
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
          backgroundColor: Colors.transparent,
          elevation: 0,
          padding: EdgeInsets.zero,
          shape: const RoundedRectangleBorder(side: BorderSide.none),
          margin: EdgeInsets.fromLTRB(
            responsive.pagePadding,
            0,
            responsive.pagePadding,
            AppSpacing.lg,
          ),
          content: _VelaToastCard(
            title: message,
            description: description,
            requestId: requestId,
            tone: tone,
            actionLabel: actionLabel,
            onAction: onAction,
            showDismiss: showDismiss,
            isMyanmar: isMyanmar,
            onDismiss: () => messenger.hideCurrentSnackBar(),
          ),
        ),
      );
  }
}
