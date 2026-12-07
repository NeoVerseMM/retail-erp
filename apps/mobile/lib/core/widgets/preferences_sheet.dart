import 'package:flutter/foundation.dart' show kReleaseMode;
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../features/auth/domain/auth_models.dart';
import '../../features/auth/presentation/auth_controller.dart';
import '../l10n/app_l10n.dart';
import '../preferences/preferences_controller.dart';
import '../preferences/preferences_models.dart';
import '../theme/app_theme.dart';
import '../theme/app_tokens.dart';
import 'app_bottom_sheet_scaffold.dart';
import 'app_button.dart';
import 'app_feedback.dart';
import 'diagnostics_sheet.dart';

/// Accessible AppBar icon button (`>= 48 x 48 dp`) opening [PreferencesSheet].
class PreferencesAppBarButton extends StatelessWidget {
  const PreferencesAppBarButton({super.key, this.isReleaseMode = kReleaseMode});

  final bool isReleaseMode;

  @override
  Widget build(BuildContext context) {
    return IconButton(
      tooltip: context.l10n.preferencesTooltip,
      constraints: const BoxConstraints(
        minWidth: AppTouchTarget.minSize,
        minHeight: AppTouchTarget.minSize,
      ),
      onPressed: () => showPreferencesSheet(context, isReleaseMode: isReleaseMode),
      icon: const Icon(Icons.tune_outlined),
    );
  }
}

Future<void> showPreferencesSheet(BuildContext context, {bool isReleaseMode = kReleaseMode}) {
  return showAppGlassModalBottomSheet<void>(
    context: context,
    builder: (_) => PreferencesSheet(isReleaseMode: isReleaseMode),
  );
}

/// Shared modal sheet allowing Customer Portal users to update
/// server-persisted Appearance (`LIGHT` / `DARK` / `SYSTEM`), Language (`EN` / `MY`),
/// inspect support/diagnostics, and safely Sign Out without accidental 1-tap toolbar logouts.
class PreferencesSheet extends ConsumerWidget {
  const PreferencesSheet({super.key, this.isReleaseMode = kReleaseMode});

  final bool isReleaseMode;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final prefs = ref.watch(preferencesControllerProvider);
    final session = ref.watch(authControllerProvider).asData?.value;
    final hasActiveSession = session != null && session.actorType == AppActorType.customer;
    final l10n = context.l10n;
    final colors = context.appColors;
    final isMyanmar = context.isMyanmarLocale;

    final String? accountName = hasActiveSession
        ? ((session.customer?.name.trim().isNotEmpty ?? false)
              ? session.customer!.name.trim()
              : session.user.fullName.trim())
        : null;
    final List<String> accountMetaParts = hasActiveSession
        ? <String>[
            if (session.customer?.code.trim().isNotEmpty ?? false) session.customer!.code.trim(),
            if ((session.customer?.phone ?? session.user.phone ?? '').trim().isNotEmpty)
              (session.customer?.phone ?? session.user.phone)!.trim(),
          ]
        : const <String>[];

    return AppBottomSheetScaffold(
      title: l10n.preferencesTitle,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          if (prefs.isUpdating) ...<Widget>[
            const SizedBox(height: AppSpacing.sm),
            ExcludeSemantics(
              child: LinearProgressIndicator(
                value: AppMotion.shouldReduceMotion(context) ? 0.72 : null,
              ),
            ),
            const SizedBox(height: AppSpacing.xs),
            Semantics(
              container: true,
              liveRegion: true,
              child: Text(
                l10n.savingPreferences,
                style: AppTypography.caption(colors.textSecondary, myanmar: isMyanmar),
              ),
            ),
          ],
          if (prefs.errorMessage != null && prefs.errorMessage!.isNotEmpty) ...<Widget>[
            const SizedBox(height: AppSpacing.md),
            AppErrorBanner(
              message: prefs.errorMessage!,
              requestId: prefs.errorRequestId,
              onDismiss: () => ref.read(preferencesControllerProvider.notifier).clearError(),
            ),
          ],
          const SizedBox(height: AppSpacing.sm),
          Semantics(
            header: true,
            child: Text(
              l10n.appearanceLabel,
              style: AppTypography.sectionTitle(colors.textPrimary, myanmar: isMyanmar),
            ),
          ),
          const SizedBox(height: 6),
          Wrap(
            spacing: AppSpacing.sm,
            runSpacing: AppSpacing.sm,
            children: <Widget>[
              _PreferenceChoiceChip(
                label: l10n.themeLight,
                icon: Icons.light_mode_outlined,
                selected: prefs.themeMode == AppThemePreference.light,
                enabled: !prefs.isUpdating,
                onSelected: () => ref
                    .read(preferencesControllerProvider.notifier)
                    .updatePreferences(themeMode: AppThemePreference.light),
              ),
              _PreferenceChoiceChip(
                label: l10n.themeDark,
                icon: Icons.dark_mode_outlined,
                selected: prefs.themeMode == AppThemePreference.dark,
                enabled: !prefs.isUpdating,
                onSelected: () => ref
                    .read(preferencesControllerProvider.notifier)
                    .updatePreferences(themeMode: AppThemePreference.dark),
              ),
              _PreferenceChoiceChip(
                label: l10n.themeSystem,
                icon: Icons.settings_suggest_outlined,
                selected: prefs.themeMode == AppThemePreference.system,
                enabled: !prefs.isUpdating,
                onSelected: () => ref
                    .read(preferencesControllerProvider.notifier)
                    .updatePreferences(themeMode: AppThemePreference.system),
              ),
            ],
          ),
          const SizedBox(height: AppSpacing.md),
          Semantics(
            header: true,
            child: Text(
              l10n.languageLabel,
              style: AppTypography.sectionTitle(colors.textPrimary, myanmar: isMyanmar),
            ),
          ),
          const SizedBox(height: 6),
          Wrap(
            spacing: AppSpacing.sm,
            runSpacing: AppSpacing.sm,
            children: <Widget>[
              _PreferenceChoiceChip(
                label: l10n.languageEnglish,
                icon: Icons.translate_outlined,
                selected: prefs.locale == AppLocaleCode.en,
                enabled: !prefs.isUpdating,
                onSelected: () => ref
                    .read(preferencesControllerProvider.notifier)
                    .updatePreferences(locale: AppLocaleCode.en),
              ),
              _PreferenceChoiceChip(
                label: l10n.languageMyanmar,
                icon: Icons.translate_outlined,
                selected: prefs.locale == AppLocaleCode.my,
                enabled: !prefs.isUpdating,
                onSelected: () => ref
                    .read(preferencesControllerProvider.notifier)
                    .updatePreferences(locale: AppLocaleCode.my),
              ),
            ],
          ),
          const SizedBox(height: AppSpacing.md),
          const Divider(),
          const SizedBox(height: AppSpacing.sm),
          if (hasActiveSession && accountName != null && accountName.isNotEmpty) ...<Widget>[
            DecoratedBox(
              decoration: BoxDecoration(
                color: colors.surfaceSubtle,
                borderRadius: BorderRadius.circular(AppRadius.control),
                border: Border.all(color: colors.border, width: 1),
              ),
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: AppSpacing.md, vertical: 10),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.center,
                  children: <Widget>[
                    ExcludeSemantics(
                      child: Container(
                        width: 36,
                        height: 36,
                        decoration: BoxDecoration(
                          color: colors.surface,
                          borderRadius: BorderRadius.circular(AppRadius.metricIcon),
                          border: Border.all(color: colors.border, width: 1),
                        ),
                        child: Icon(
                          Icons.person_outline_rounded,
                          size: 18,
                          color: colors.textSecondary,
                        ),
                      ),
                    ),
                    const SizedBox(width: AppSpacing.sm),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: <Widget>[
                          Text(
                            l10n.accountSectionLabel,
                            style: AppTypography.caption(colors.textMuted, myanmar: isMyanmar),
                          ),
                          Text(
                            accountName,
                            style: AppTypography.withMyanmarSafety(
                              AppTypography.bodyStrong(colors.textPrimary, myanmar: true),
                            ),
                          ),
                          if (accountMetaParts.isNotEmpty)
                            Text(
                              accountMetaParts.join(' • '),
                              style: AppTypography.caption(
                                colors.textSecondary,
                                myanmar: isMyanmar,
                              ),
                            ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: AppSpacing.sm),
          ],
          AppButton(
            label: isReleaseMode ? l10n.supportInfoTitle : l10n.serverAndErrorLogsLabel,
            icon: isReleaseMode ? Icons.help_outline : Icons.bug_report_outlined,
            variant: AppButtonVariant.secondary,
            fullWidth: true,
            onPressed: () => showDiagnosticsSheet(context, isReleaseMode: isReleaseMode),
          ),
          if (hasActiveSession) ...<Widget>[
            const SizedBox(height: AppSpacing.sm),
            AppButton(
              label: l10n.signOutLabel,
              icon: Icons.logout_rounded,
              variant: AppButtonVariant.secondary,
              fullWidth: true,
              onPressed: () {
                Navigator.of(context).pop();
                ref.read(authControllerProvider.notifier).logout();
              },
            ),
          ],
        ],
      ),
    );
  }
}

class _PreferenceChoiceChip extends StatelessWidget {
  const _PreferenceChoiceChip({
    required this.label,
    required this.icon,
    required this.selected,
    required this.enabled,
    required this.onSelected,
  });

  final String label;
  final IconData icon;
  final bool selected;
  final bool enabled;
  final VoidCallback onSelected;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    return ChoiceChip(
      avatar: Icon(
        selected ? Icons.check_circle : icon,
        size: 18,
        color: selected ? colors.accent : colors.textSecondary,
      ),
      label: Text(
        label,
        style: AppTypography.withMyanmarSafety(
          AppTypography.label(selected ? colors.accent : colors.textPrimary, myanmar: true),
        ),
      ),
      selected: selected,
      showCheckmark: false,
      materialTapTargetSize: MaterialTapTargetSize.padded,
      padding: const EdgeInsets.symmetric(horizontal: AppSpacing.md, vertical: AppSpacing.sm),
      onSelected: enabled ? (_) => onSelected() : null,
    );
  }
}
