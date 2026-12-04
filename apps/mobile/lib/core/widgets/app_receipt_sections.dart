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
          primaryStyle: AppTypography.body(colors.textSecondary, myanmar: true),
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
            padding: const EdgeInsets.symmetric(horizontal: AppSpacing.sm, vertical: AppSpacing.xs),
            decoration: BoxDecoration(
              color: colors.surfaceSubtle,
              borderRadius: BorderRadius.circular(AppRadius.control),
              border: Border.all(color: colors.border),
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
    final l10n = context.l10n;
    final titleText = title ?? l10n.walletInfoTitle;
    final titleMyanmar = context.isMyanmarLocale || _myanmarScriptPattern.hasMatch(titleText);

    return Container(
      padding: const EdgeInsets.all(AppSpacing.md),
      decoration: BoxDecoration(
        color: colors.surfaceSubtle,
        borderRadius: BorderRadius.circular(AppRadius.control),
        border: Border.all(color: colors.border, width: 1),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            titleText,
            style: AppTypography.withMyanmarSafety(
              AppTypography.subsectionTitle(colors.textPrimary, myanmar: titleMyanmar),
              forceLineHeight: titleMyanmar,
            ),
          ),
          const SizedBox(height: AppSpacing.xs),
          if (hasKbz)
            AppKeyValueRow(label: l10n.kbzPayLabel, value: _formatWalletValue(kbz, kbzPayName)),
          if (hasWave)
            AppKeyValueRow(label: l10n.wavePayLabel, value: _formatWalletValue(wave, wavePayName)),
        ],
      ),
    );
  }
}
