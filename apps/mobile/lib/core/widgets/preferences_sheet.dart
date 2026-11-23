import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../l10n/app_l10n.dart';
import '../preferences/preferences_controller.dart';
import '../preferences/preferences_models.dart';
import '../theme/app_theme.dart';
import '../theme/app_tokens.dart';
import 'app_button.dart';
import 'app_feedback.dart';
import 'app_layout_primitives.dart';
import 'diagnostics_sheet.dart';

/// Accessible AppBar icon button (`>= 48 x 48 dp`) opening [PreferencesSheet].
class PreferencesAppBarButton extends StatelessWidget {
  const PreferencesAppBarButton({super.key});

  @override
  Widget build(BuildContext context) {
    return IconButton(
      tooltip: context.l10n.preferencesTooltip,
      constraints: const BoxConstraints(
        minWidth: AppTouchTarget.minSize,
        minHeight: AppTouchTarget.minSize,
      ),
      onPressed: () => showPreferencesSheet(context),
      icon: const Icon(Icons.tune_outlined),
    );
  }
}

Future<void> showPreferencesSheet(BuildContext context) {
  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    builder: (_) => const PreferencesSheet(),
  );
}

/// Shared modal sheet allowing Customer Portal and Staff Mobile users to update
/// server-persisted Appearance (`LIGHT` / `DARK` / `SYSTEM`) and Language (`EN` / `MY`).
class PreferencesSheet extends ConsumerWidget {
  const PreferencesSheet({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final prefs = ref.watch(preferencesControllerProvider);
    final l10n = context.l10n;
    final colors = context.appColors;
    final isMyanmar = context.isMyanmarLocale;
    final bottomPadding = MediaQuery.viewInsetsOf(context).bottom + AppSpacing.xl;

    return SingleChildScrollView(
      padding: EdgeInsets.fromLTRB(AppSpacing.lg, 10, AppSpacing.lg, bottomPadding),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          const AppSheetDragHandle(),
          Row(
            children: <Widget>[
              Expanded(
                child: Semantics(
                  header: true,
                  child: Text(
                    l10n.preferencesTitle,
                    style: AppTypography.pageTitle(colors.textPrimary, myanmar: isMyanmar),
                  ),
                ),
              ),
              IconButton(
                tooltip: l10n.closeTooltip,
                constraints: const BoxConstraints(
                  minWidth: AppTouchTarget.minSize,
                  minHeight: AppTouchTarget.minSize,
                ),
                onPressed: () => Navigator.of(context).pop(),
                icon: const Icon(Icons.close),
              ),
            ],
          ),
          if (prefs.isUpdating) ...<Widget>[
            const SizedBox(height: AppSpacing.sm),
            const LinearProgressIndicator(),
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
          AppButton(
            label: l10n.serverAndErrorLogsLabel,
            icon: Icons.bug_report_outlined,
            variant: AppButtonVariant.secondary,
            fullWidth: true,
            onPressed: () => showDiagnosticsSheet(context),
          ),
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
