import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import '../l10n/app_l10n.dart';
import '../theme/app_theme.dart';
import '../theme/app_tokens.dart';
import 'app_bilingual_name.dart';
import 'app_layout_primitives.dart';

/// Returns a trimmed [candidate] string only when it is non-empty and not a
/// case-insensitive duplicate of any value already in [existing].
String? dedupDistinctText(String? candidate, Iterable<String?> existing) {
  final trimmed = candidate?.trim();
  if (trimmed == null || trimmed.isEmpty) {
    return null;
  }
  final normalized = trimmed.toLowerCase();
  for (final item in existing) {
    if (item != null && item.trim().toLowerCase() == normalized) {
      return null;
    }
  }
  return trimmed;
}

final RegExp _myanmarScriptPattern = RegExp(r'[\u1000-\u109F\uAA60-\uAA7F\uA9E0-\uA9FF]');

class AppReceiptShopHeader extends StatelessWidget {
  const AppReceiptShopHeader({
    super.key,
    required this.shopTitle,
    this.shopSecondary,
    this.tagline,
    this.headerNote,
    this.phone,
    this.address,
  });

  final String shopTitle;
  final String? shopSecondary;
  final String? tagline;
  final String? headerNote;
  final String? phone;
  final String? address;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final highContrast = context.isHighContrast;
    final l10n = context.l10n;
    final isMyanmar = context.isMyanmarLocale;

    final distinctTagline = dedupDistinctText(tagline, <String?>[shopTitle, shopSecondary]);
    final cleanPhone = dedupDistinctText(phone, const <String?>[]);
    final cleanAddress = dedupDistinctText(address, const <String?>[]);
    final cleanHeaderNote = dedupDistinctText(headerNote, <String?>[
      shopTitle,
      shopSecondary,
      distinctTagline,
    ]);
    final addressMyanmar =
        cleanAddress != null && (isMyanmar || _myanmarScriptPattern.hasMatch(cleanAddress));

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        AppBilingualName(
          primary: shopTitle,
          secondary: shopSecondary,
          primaryStyle: AppTypography.bodyStrong(colors.textPrimary, myanmar: true),
          secondaryStyle: AppTypography.caption(colors.textMuted, myanmar: true),
        ),
        if (distinctTagline != null) ...[
          const SizedBox(height: 2),
          Text(distinctTagline, style: AppTypography.caption(colors.textSecondary, myanmar: true)),
        ],
        if (cleanPhone != null) ...[
          const SizedBox(height: AppSpacing.xs),
          AppKeyValueRow(label: l10n.shopPhoneLabel, value: cleanPhone),
        ],
        if (cleanAddress != null) ...[
          const SizedBox(height: 2),
          Text(
            '${l10n.shopAddressLabel}: $cleanAddress',
            style: AppTypography.withMyanmarSafety(
              AppTypography.caption(colors.textMuted, myanmar: addressMyanmar),
              forceLineHeight: addressMyanmar,
            ),
          ),
        ],
        if (cleanHeaderNote != null) ...[
          const SizedBox(height: AppSpacing.sm),
          Container(
            width: double.infinity,
            padding: const EdgeInsets.symmetric(horizontal: AppSpacing.md, vertical: AppSpacing.sm),
            decoration: BoxDecoration(
              color: colors.surfaceSubtle,
              borderRadius: BorderRadius.circular(AppRadius.metricIcon),
              border: highContrast ? Border.all(color: colors.controlBorder) : null,
            ),
            child: Text(
              cleanHeaderNote,
              style: AppTypography.caption(colors.textSecondary, myanmar: true),
            ),
          ),
        ],
      ],
    );
  }
}

class AppReceiptWalletCard extends StatelessWidget {
  const AppReceiptWalletCard({
    super.key,
    this.title,
    this.kbzPayPhone,
    this.kbzPayName,
    this.wavePayPhone,
    this.wavePayName,
  });

  final String? title;
  final String? kbzPayPhone;
  final String? kbzPayName;
  final String? wavePayPhone;
  final String? wavePayName;

  String _formatWalletValue(String phone, String? accountName) {
    final trimmedName = accountName?.trim();
    if (trimmedName == null || trimmedName.isEmpty) {
      return phone.trim();
    }
    return '${phone.trim()} ($trimmedName)';
  }

  Future<void> _copyWalletPhone(BuildContext context, String phone) async {
    await Clipboard.setData(ClipboardData(text: phone.trim()));
    if (!context.mounted) return;
    await HapticFeedback.lightImpact();
    if (!context.mounted) return;
    final messenger = ScaffoldMessenger.maybeOf(context);
    if (messenger == null) return;
    final l10n = context.l10n;
    final colors = context.appColors;
    messenger
      ..hideCurrentSnackBar()
      ..showSnackBar(
        SnackBar(
          content: Text(
            l10n.walletCopiedMessage,
            style: AppTypography.withMyanmarSafety(
              AppTypography.body(colors.textPrimary, myanmar: context.isMyanmarLocale),
              forceLineHeight: context.isMyanmarLocale,
            ),
          ),
        ),
      );
  }

  @override
  Widget build(BuildContext context) {
    final kbz = kbzPayPhone?.trim();
    final wave = wavePayPhone?.trim();
    final hasKbz = kbz != null && kbz.isNotEmpty;
    final hasWave = wave != null && wave.isNotEmpty;
    if (!hasKbz && !hasWave) {
      return const SizedBox.shrink();
    }

    final colors = context.appColors;
    final highContrast = context.isHighContrast;
    final l10n = context.l10n;
    final titleText = title ?? l10n.walletInfoTitle;
    final titleMyanmar = context.isMyanmarLocale || _myanmarScriptPattern.hasMatch(titleText);

    return Container(
      decoration: BoxDecoration(
        color: colors.surfaceSubtle,
        borderRadius: BorderRadius.circular(AppRadius.control),
        border: highContrast ? Border.all(color: colors.controlBorder, width: 1) : null,
      ),
      clipBehavior: Clip.antiAlias,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(AppSpacing.lg, AppSpacing.md, AppSpacing.lg, 6),
            child: Text(
              titleText,
              style: AppTypography.withMyanmarSafety(
                AppTypography.subsectionTitle(colors.textPrimary, myanmar: titleMyanmar),
                forceLineHeight: titleMyanmar,
              ),
            ),
          ),
          if (hasKbz)
            _WalletCopyRow(
              badgeLetter: 'K',
              badgeBg: colors.accentSoft,
              badgeFg: colors.accent,
              label: l10n.kbzPayLabel,
              formattedValue: _formatWalletValue(kbz, kbzPayName),
              tooltip: l10n.copyWalletTooltip,
              onTap: () => _copyWalletPhone(context, kbz),
            ),
          if (hasKbz && hasWave)
            Divider(
              height: 1,
              thickness: 1,
              indent: 60,
              endIndent: AppSpacing.lg,
              color: highContrast ? colors.controlBorder : colors.border,
            ),
          if (hasWave)
            _WalletCopyRow(
              badgeLetter: 'W',
              badgeBg: colors.warningSoft,
              badgeFg: colors.warning,
              label: l10n.wavePayLabel,
              formattedValue: _formatWalletValue(wave, wavePayName),
              tooltip: l10n.copyWalletTooltip,
              onTap: () => _copyWalletPhone(context, wave),
            ),
        ],
      ),
    );
  }
}

class _WalletCopyRow extends StatelessWidget {
  const _WalletCopyRow({
    required this.badgeLetter,
    required this.badgeBg,
    required this.badgeFg,
    required this.label,
    required this.formattedValue,
    required this.tooltip,
    required this.onTap,
  });

  final String badgeLetter;
  final Color badgeBg;
  final Color badgeFg;
  final String label;
  final String formattedValue;
  final String tooltip;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final isMyanmar = context.isMyanmarLocale;
    final valueMyanmar = isMyanmar || _myanmarScriptPattern.hasMatch(formattedValue);

    return MergeSemantics(
      child: Semantics(
        button: true,
        enabled: true,
        hint: tooltip,
        child: InkWell(
          onTap: onTap,
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: AppTouchTarget.minSize),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg, vertical: 10),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.center,
                children: <Widget>[
                  ExcludeSemantics(
                    child: Container(
                      width: 34,
                      height: 34,
                      decoration: BoxDecoration(color: badgeBg, shape: BoxShape.circle),
                      alignment: Alignment.center,
                      child: Text(badgeLetter, style: AppTypography.label(badgeFg)),
                    ),
                  ),
                  const SizedBox(width: AppSpacing.md),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: <Widget>[
                        Text(
                          label,
                          style: AppTypography.caption(colors.textMuted, myanmar: isMyanmar),
                        ),
                        Text(
                          formattedValue,
                          style: AppTypography.withMyanmarSafety(
                            AppTypography.bodyStrong(colors.textPrimary, myanmar: valueMyanmar),
                            forceLineHeight: valueMyanmar,
                          ).copyWith(fontFeatures: AppTypography.tabularFeatures),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: AppSpacing.sm),
                  ExcludeSemantics(
                    child: Icon(Icons.content_copy_rounded, size: 17, color: colors.accent),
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
