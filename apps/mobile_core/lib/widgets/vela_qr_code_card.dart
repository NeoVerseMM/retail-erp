import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'package:qr_flutter/qr_flutter.dart';

import '../constants/vela_constants.dart';
import '../dialogs/vela_dialogs.dart';
import '../enums/vela_enums.dart';
import '../format/myanmar_search.dart';
import '../responsive/vela_responsive.dart';
import '../theme/app_theme.dart';
import '../theme/app_tokens.dart';
import 'vela_button.dart';
import 'vela_card.dart';

/// Scannable Member Pass QR Code card (`ADR-0027`) shared across Vela and Vela POS.
///
/// Always renders crisp dark `#0F172A` QR modules (`QrErrorCorrectLevel.M`) on a
/// guaranteed-opaque pure `#FFFFFF` quiet-zone pad so optical POS scanners read
/// reliably in Light, Dark, and High-Contrast modes.
class VelaQrCodeCard extends StatelessWidget {
  const VelaQrCodeCard({
    super.key,
    required this.data,
    required this.displayCode,
    this.title,
    this.subtitle,
    this.qrSize,
    this.showCopyAction = true,
    this.copyLabel,
    this.copiedMessage,
    this.onCopied,
    this.semanticLabel,
    this.isMyanmar = false,
  });

  /// Encodes a customer code into the canonical Vela Member Pass QR URI
  /// (`vela://member/<CUST-CODE>`), 100% compatible with Vela POS `ScanResultParser`.
  ///
  /// Returns an empty string when [customerCode] has no non-whitespace characters.
  static String buildMemberQrPayload(String customerCode) {
    final normalized = normalizeMyanmarDigits(customerCode).trim().toUpperCase();
    if (normalized.isEmpty) {
      return '';
    }
    return '${VelaConstants.memberQrUriPrefix}${Uri.encodeComponent(normalized)}';
  }

  final String data;
  final String displayCode;
  final String? title;
  final String? subtitle;
  final double? qrSize;
  final bool showCopyAction;
  final String? copyLabel;
  final String? copiedMessage;
  final VoidCallback? onCopied;
  final String? semanticLabel;
  final bool isMyanmar;

  Future<void> _copyCode(BuildContext context, bool myLocale) async {
    await Clipboard.setData(ClipboardData(text: displayCode));
    onCopied?.call();
    if (!context.mounted) {
      return;
    }
    VelaSnackBar.show(
      context,
      message: copiedMessage ?? (myLocale ? 'အဖွဲ့ဝင်ကုဒ် ကူးယူပြီးပါပြီ' : 'Member code copied'),
      tone: VelaStatusTone.success,
      isMyanmar: myLocale,
    );
  }

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final responsive = context.velaResponsive;
    final myLocale = isMyanmar || context.isMyanmarLocale;
    final resolvedQrSize = qrSize ?? responsive.qrSize();
    final resolvedCopyLabel = copyLabel ?? (myLocale ? 'ကုဒ်ကူးယူမည်' : 'Copy Code');
    final codeHasMyanmar = VelaConstants.containsMyanmar(displayCode);

    return VelaCard(
      padding: EdgeInsets.all(responsive.isCompactPhone ? AppSpacing.md : AppSpacing.lg),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.center,
        children: <Widget>[
          if (title != null && title!.trim().isNotEmpty) ...<Widget>[
            Text(
              title!,
              textAlign: TextAlign.center,
              style: AppTypography.withMyanmarSafety(
                AppTypography.sectionTitle(
                  colors.textPrimary,
                  myanmar: myLocale || VelaConstants.containsMyanmar(title!),
                ).copyWith(fontSize: responsive.fontSize(16, min: 14, max: 20)),
                forceLineHeight: myLocale || VelaConstants.containsMyanmar(title!),
              ),
            ),
            const SizedBox(height: AppSpacing.md),
          ],
          Semantics(
            image: true,
            label: semanticLabel ?? 'QR Code: $displayCode',
            child: Container(
              key: const ValueKey<String>('vela_qr_quiet_zone'),
              padding: const EdgeInsets.all(VelaConstants.qrQuietZonePadding),
              decoration: BoxDecoration(
                color: VelaConstants.qrQuietZoneBackground,
                borderRadius: BorderRadius.circular(AppRadius.md),
                border: Border.all(
                  color: context.isHighContrast ? colors.controlBorder : colors.border,
                  width: VelaConstants.borderWidthHairline,
                ),
              ),
              child: QrImageView(
                data: data,
                version: QrVersions.auto,
                size: resolvedQrSize,
                gapless: true,
                backgroundColor: VelaConstants.qrQuietZoneBackground,
                errorCorrectionLevel: QrErrorCorrectLevel.M,
                eyeStyle: const QrEyeStyle(
                  eyeShape: QrEyeShape.square,
                  color: VelaConstants.qrModuleColor,
                ),
                dataModuleStyle: const QrDataModuleStyle(
                  dataModuleShape: QrDataModuleShape.square,
                  color: VelaConstants.qrModuleColor,
                ),
              ),
            ),
          ),
          const SizedBox(height: AppSpacing.md),
          Text(
            displayCode,
            textAlign: TextAlign.center,
            style: AppTypography.withMyanmarSafety(
              AppTypography.bodyStrong(colors.textPrimary, myanmar: codeHasMyanmar).copyWith(
                fontSize: responsive.fontSize(16, min: 14, max: 20),
                letterSpacing: codeHasMyanmar ? 0 : 1.4,
                fontFeatures: AppTypography.tabularFeatures,
              ),
              forceLineHeight: codeHasMyanmar,
            ),
          ),
          if (subtitle != null && subtitle!.trim().isNotEmpty) ...<Widget>[
            const SizedBox(height: AppSpacing.xs),
            Text(
              subtitle!,
              textAlign: TextAlign.center,
              style: AppTypography.withMyanmarSafety(
                AppTypography.caption(
                  colors.textSecondary,
                  myanmar: myLocale || VelaConstants.containsMyanmar(subtitle!),
                ).copyWith(fontSize: responsive.fontSize(12.5, min: 11.5, max: 15)),
                forceLineHeight: myLocale || VelaConstants.containsMyanmar(subtitle!),
              ),
            ),
          ],
          if (showCopyAction) ...<Widget>[
            const SizedBox(height: AppSpacing.md),
            VelaButton(
              label: resolvedCopyLabel,
              icon: Icons.content_copy_rounded,
              variant: VelaButtonVariant.tonal,
              size: VelaButtonSize.compact,
              isMyanmar: myLocale,
              onPressed: () => _copyCode(context, myLocale),
            ),
          ],
        ],
      ),
    );
  }
}
