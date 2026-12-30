import 'dart:async';

import 'package:flutter/foundation.dart' show kReleaseMode;
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart' hide VelaBrandMark;

import '../../features/auth/domain/auth_models.dart';
import '../../features/auth/presentation/auth_controller.dart';
import '../../features/portal/presentation/portal_providers.dart';
import '../di/core_providers.dart';
import '../l10n/app_l10n.dart';
import '../preferences/preferences_controller.dart';
import 'app_bottom_sheet_scaffold.dart';
import 'app_button.dart';
import 'app_feedback.dart';
import 'app_layout_primitives.dart';
import 'customer_profile_sheet.dart';
import 'diagnostics_sheet.dart';
import 'legal_privacy_sheet.dart';
import 'member_pass_sheet.dart';

String _extractInitials(String? fullName) {
  final trimmed = fullName?.trim();
  if (trimmed == null || trimmed.isEmpty) {
    return '';
  }
  final parts = trimmed.split(RegExp(r'\s+')).where((p) => p.isNotEmpty).toList(growable: false);
  if (parts.isEmpty) return '';
  final latin = RegExp(r'[A-Za-z0-9]');
  final latinLetters = parts
      .map((p) => p.split('').firstWhere((ch) => latin.hasMatch(ch), orElse: () => ''))
      .where((c) => c.isNotEmpty)
      .toList(growable: false);
  if (latinLetters.length >= 2) {
    return '${latinLetters.first}${latinLetters.last}'.toUpperCase();
  }
  if (latinLetters.length == 1) {
    return latinLetters.first.toUpperCase();
  }
  return '';
}

/// Navigates to the full-page Customer Settings screen (`/portal/settings` or
/// `/settings`) when a [GoRouter] is in scope, falling back to
/// [showPreferencesSheet] in isolated widget tests without a router.
void openCustomerSettings(
  BuildContext context, {
  bool isReleaseMode = kReleaseMode,
  bool authenticated = false,
}) {
  final router = GoRouter.maybeOf(context);
  if (router != null) {
    unawaited(router.push(authenticated ? '/portal/settings' : '/settings', extra: isReleaseMode));
    return;
  }
  unawaited(showPreferencesSheet(context, isReleaseMode: isReleaseMode));
}

/// Accessible AppBar icon button (`>= 48 x 48 dp`) opening full-page Settings
/// (`/portal/settings` or `/settings`) via [GoRouter], with graceful fallback to
/// [PreferencesSheet] when no router is mounted.
/// When [monogramName] yields Latin initials, renders a clean circular avatar
/// badge (`accentSoft` / `accent`, `>= 6.3:1` contrast); otherwise renders a
/// clean circular tune icon button on `colors.surface`.
class PreferencesAppBarButton extends ConsumerWidget {
  const PreferencesAppBarButton({super.key, this.isReleaseMode = kReleaseMode, this.monogramName});

  final bool isReleaseMode;
  final String? monogramName;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final colors = context.appColors;
    final highContrast = context.isHighContrast;
    final session = ref.watch(authControllerProvider).asData?.value;
    final hasActiveSession = session != null && session.actorType == AppActorType.customer;
    final hasAccountBadge = monogramName != null && monogramName!.trim().isNotEmpty;
    final initials = _extractInitials(monogramName);

    return Padding(
      padding: const EdgeInsetsDirectional.only(end: AppSpacing.xs),
      child: IconButton(
        tooltip: context.l10n.preferencesTooltip,
        constraints: const BoxConstraints(
          minWidth: AppTouchTarget.minSize,
          minHeight: AppTouchTarget.minSize,
        ),
        padding: EdgeInsets.zero,
        onPressed: () => openCustomerSettings(
          context,
          isReleaseMode: isReleaseMode,
          authenticated: hasActiveSession,
        ),
        icon: Container(
          width: 40,
          height: 40,
          decoration: BoxDecoration(
            color: hasAccountBadge ? colors.accentSoft : colors.surface,
            shape: BoxShape.circle,
            border: Border.all(
              color: highContrast
                  ? (hasAccountBadge ? colors.accent : colors.controlBorder)
                  : (hasAccountBadge ? colors.accentSoftBorder : colors.border),
              width: 1,
            ),
          ),
          alignment: Alignment.center,
          child: initials.isNotEmpty
              ? Text(initials, style: AppTypography.label(colors.accent))
              : Icon(
                  hasAccountBadge ? Icons.person_rounded : Icons.tune_outlined,
                  size: context.velaIcon(20, min: 18, max: 22),
                  color: hasAccountBadge ? colors.accent : colors.textPrimary,
                ),
        ),
      ),
    );
  }
}

Future<void> showPreferencesSheet(BuildContext context, {bool isReleaseMode = kReleaseMode}) {
  return showAppModalBottomSheet<void>(
    context: context,
    builder: (_) => PreferencesSheet(isReleaseMode: isReleaseMode),
  );
}

/// Grouped Profile & Settings Hub modal fallback allowing Customer Portal users
/// to inspect their profile, sync Appearance (`LIGHT`/`DARK`/`SYSTEM`) &
/// Language (`EN`/`MY`), control device privacy/haptics, launch Member Pass QR,
/// inspect support/diagnostics, and safely Sign Out.
class PreferencesSheet extends StatelessWidget {
  const PreferencesSheet({super.key, this.isReleaseMode = kReleaseMode});

  final bool isReleaseMode;

  @override
  Widget build(BuildContext context) {
    return AppBottomSheetScaffold(
      title: context.l10n.preferencesTitle,
      bottomPadding: AppSpacing.md,
      footer: const CustomerSettingsFooter(isSheet: true),
      child: CustomerSettingsBody(isReleaseMode: isReleaseMode, isSheet: true),
    );
  }
}

/// Reusable Sign Out + app version footer shared by [CustomerSettingsScreen]
/// and [PreferencesSheet].
class CustomerSettingsFooter extends ConsumerWidget {
  const CustomerSettingsFooter({super.key, this.isSheet = false});

  final bool isSheet;

  Future<void> _handleSignOut(BuildContext context, WidgetRef ref, bool hapticsEnabled) async {
    if (hapticsEnabled) {
      unawaited(HapticFeedback.selectionClick());
    }
    final l10n = context.l10n;
    final confirmed = await showVelaConfirmDialog(
      context: context,
      title: l10n.signOutConfirmTitle,
      message: l10n.signOutConfirmMessage,
      confirmLabel: l10n.signOutLabel,
      cancelLabel: l10n.cancelLabel,
      tone: VelaDialogTone.danger,
      icon: Icons.logout_rounded,
      isMyanmar: context.isMyanmarLocale,
    );
    if (!confirmed || !context.mounted) {
      return;
    }
    if (isSheet && Navigator.of(context).canPop()) {
      Navigator.of(context).pop();
    }
    await ref.read(authControllerProvider.notifier).logout();
    if (context.mounted) {
      GoRouter.maybeOf(context)?.go('/login');
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final config = ref.watch(appConfigProvider);
    final hapticsEnabled = ref.watch(preferencesControllerProvider.select((s) => s.hapticsEnabled));
    final session = ref.watch(authControllerProvider).asData?.value;
    final hasActiveSession = session != null && session.actorType == AppActorType.customer;
    final l10n = context.l10n;
    final colors = context.appColors;
    final isMyanmar = context.isMyanmarLocale;

    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        if (hasActiveSession) ...<Widget>[
          AppButton(
            key: const ValueKey<String>('vela-settings-sign-out-btn'),
            label: l10n.signOutLabel,
            icon: Icons.logout_rounded,
            variant: AppButtonVariant.softDanger,
            compact: isSheet,
            fullWidth: true,
            onPressed: () => _handleSignOut(context, ref, hapticsEnabled),
          ),
          const SizedBox(height: AppSpacing.xs + 2),
        ],
        Text(
          '${l10n.appTitle} · v${config.appVersion}',
          textAlign: TextAlign.center,
          style: AppTypography.caption(colors.textMuted, myanmar: isMyanmar),
        ),
      ],
    );
  }
}

/// Reusable grouped Profile & Settings body shared by [CustomerSettingsScreen]
/// and [PreferencesSheet].
class CustomerSettingsBody extends ConsumerWidget {
  const CustomerSettingsBody({super.key, this.isReleaseMode = kReleaseMode, this.isSheet = false});

  final bool isReleaseMode;
  final bool isSheet;

  void _maybeHaptic(bool enabled) {
    if (enabled) {
      unawaited(HapticFeedback.selectionClick());
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final config = ref.watch(appConfigProvider);
    final prefs = ref.watch(preferencesControllerProvider);
    final session = ref.watch(authControllerProvider).asData?.value;
    final hasActiveSession = session != null && session.actorType == AppActorType.customer;
    final l10n = context.l10n;
    final colors = context.appColors;
    final highContrast = context.isHighContrast;
    final isMyanmar = context.isMyanmarLocale;
    final responsive = context.velaResponsive;
    final isLargeText = responsive.isLargeTextScale;
    final dividerColor = highContrast ? colors.controlBorder : colors.border;

    final String? accountName = hasActiveSession
        ? ((session.customer?.name.trim().isNotEmpty ?? false)
              ? session.customer!.name.trim()
              : session.user.fullName.trim())
        : null;
    final String accountInitials = _extractInitials(accountName);
    final List<String> accountMetaParts = hasActiveSession
        ? <String>[
            if (session.customer?.code.trim().isNotEmpty ?? false) session.customer!.code.trim(),
            if ((session.customer?.phone ?? session.user.phone ?? '').trim().isNotEmpty)
              (session.customer?.phone ?? session.user.phone)!.trim(),
          ]
        : const <String>[];

    final List<Widget> actionRows = <Widget>[
      if (hasActiveSession)
        _SettingsActionRow(
          key: const ValueKey<String>('vela-prefs-member-pass-row'),
          icon: Icons.qr_code_2_rounded,
          iconColor: colors.accent,
          label: l10n.memberPassQrShortcutLabel,
          onTap: () {
            _maybeHaptic(prefs.hapticsEnabled);
            final profile =
                ref.read(portalProfileProvider).asData?.value ??
                fallbackPortalProfileFromSession(session);
            if (isSheet && Navigator.of(context).canPop()) {
              Navigator.of(context).pop();
            }
            unawaited(showMemberPassSheet(context, profile: profile));
          },
        ),
      _SettingsActionRow(
        icon: isReleaseMode ? Icons.help_outline : Icons.bug_report_outlined,
        label: isReleaseMode ? l10n.supportInfoTitle : l10n.serverAndErrorLogsLabel,
        onTap: () {
          _maybeHaptic(prefs.hapticsEnabled);
          if (isSheet) {
            unawaited(showDiagnosticsSheet(context, isReleaseMode: isReleaseMode));
          } else {
            openCustomerDiagnostics(
              context,
              isReleaseMode: isReleaseMode,
              authenticated: hasActiveSession,
            );
          }
        },
      ),
      if (hasActiveSession && !config.isWhiteLabelLocked)
        _SettingsActionRow(
          icon: Icons.storefront_outlined,
          label: l10n.switchOrAddShopLabel,
          onTap: () {
            _maybeHaptic(prefs.hapticsEnabled);
            if (isSheet && Navigator.of(context).canPop()) {
              Navigator.of(context).pop();
            }
            unawaited(showShopSwitcherSheet(context));
          },
        ),
      _SettingsActionRow(
        icon: Icons.shield_outlined,
        label: l10n.privacyAndLegalLabel,
        onTap: () {
          _maybeHaptic(prefs.hapticsEnabled);
          if (isSheet) {
            unawaited(showPrivacyAndLegalSheet(context));
          } else {
            openCustomerLegal(context, authenticated: hasActiveSession);
          }
        },
      ),
      if (hasActiveSession)
        _SettingsActionRow(
          icon: Icons.person_off_outlined,
          iconColor: colors.textSecondary,
          label: l10n.deactivateAccessLabel,
          onTap: () {
            _maybeHaptic(prefs.hapticsEnabled);
            if (isSheet && Navigator.of(context).canPop()) {
              Navigator.of(context).pop();
            }
            unawaited(showDeactivateAccessSheet(context));
          },
        ),
    ];

    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        if (prefs.isUpdating) ...<Widget>[
          const SizedBox(height: AppSpacing.xs),
          const ExcludeSemantics(child: LinearProgressIndicator()),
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
          const SizedBox(height: AppSpacing.sm),
          AppErrorBanner(
            message: prefs.errorMessage!,
            requestId: prefs.errorRequestId,
            onDismiss: () => ref.read(preferencesControllerProvider.notifier).clearError(),
          ),
        ],
        const SizedBox(height: AppSpacing.xs),
        AppResponsiveHeader(
          minHorizontalWidth: 220,
          rowCrossAxisAlignment: CrossAxisAlignment.center,
          verticalSpacing: AppSpacing.xs,
          leading: Semantics(
            header: true,
            child: Text(
              l10n.appearanceLabel,
              style: AppTypography.sectionTitle(
                colors.textPrimary,
                myanmar: isMyanmar,
              ).copyWith(fontSize: context.velaFont(16, min: 14, max: 19)),
            ),
          ),
          trailing: hasActiveSession
              ? Row(
                  mainAxisSize: MainAxisSize.min,
                  children: <Widget>[
                    Icon(
                      Icons.cloud_done_outlined,
                      size: context.velaIcon(15, min: 14, max: 18),
                      color: colors.success,
                    ),
                    const SizedBox(width: 4),
                    Flexible(
                      child: Text(
                        l10n.syncedWithServerLabel,
                        style: AppTypography.withMyanmarSafety(
                          AppTypography.caption(colors.textSecondary, myanmar: isMyanmar),
                          forceLineHeight: isMyanmar,
                        ),
                      ),
                    ),
                  ],
                )
              : null,
        ),
        const SizedBox(height: AppSpacing.xs),
        Wrap(
          spacing: AppSpacing.sm,
          runSpacing: AppSpacing.xs,
          children: <Widget>[
            _PreferenceChoiceChip(
              label: l10n.themeLight,
              icon: Icons.light_mode_outlined,
              selected: prefs.themeMode == AppThemePreference.light,
              enabled: !prefs.isUpdating,
              onSelected: () {
                _maybeHaptic(prefs.hapticsEnabled);
                unawaited(
                  ref
                      .read(preferencesControllerProvider.notifier)
                      .updatePreferences(themeMode: AppThemePreference.light),
                );
              },
            ),
            _PreferenceChoiceChip(
              label: l10n.themeDark,
              icon: Icons.dark_mode_outlined,
              selected: prefs.themeMode == AppThemePreference.dark,
              enabled: !prefs.isUpdating,
              onSelected: () {
                _maybeHaptic(prefs.hapticsEnabled);
                unawaited(
                  ref
                      .read(preferencesControllerProvider.notifier)
                      .updatePreferences(themeMode: AppThemePreference.dark),
                );
              },
            ),
            _PreferenceChoiceChip(
              label: l10n.themeSystem,
              icon: Icons.settings_suggest_outlined,
              selected: prefs.themeMode == AppThemePreference.system,
              enabled: !prefs.isUpdating,
              onSelected: () {
                _maybeHaptic(prefs.hapticsEnabled);
                unawaited(
                  ref
                      .read(preferencesControllerProvider.notifier)
                      .updatePreferences(themeMode: AppThemePreference.system),
                );
              },
            ),
          ],
        ),
        SizedBox(height: responsive.spacing(AppSpacing.sm + 2)),
        Semantics(
          header: true,
          child: Text(
            l10n.languageLabel,
            style: AppTypography.sectionTitle(
              colors.textPrimary,
              myanmar: isMyanmar,
            ).copyWith(fontSize: context.velaFont(16, min: 14, max: 19)),
          ),
        ),
        const SizedBox(height: AppSpacing.xs),
        Wrap(
          spacing: AppSpacing.sm,
          runSpacing: AppSpacing.xs,
          children: <Widget>[
            _PreferenceChoiceChip(
              label: l10n.languageEnglish,
              icon: Icons.translate_outlined,
              selected: prefs.locale == AppLocaleCode.en,
              enabled: !prefs.isUpdating,
              onSelected: () {
                _maybeHaptic(prefs.hapticsEnabled);
                unawaited(
                  ref
                      .read(preferencesControllerProvider.notifier)
                      .updatePreferences(locale: AppLocaleCode.en),
                );
              },
            ),
            _PreferenceChoiceChip(
              label: l10n.languageMyanmar,
              icon: Icons.translate_outlined,
              selected: prefs.locale == AppLocaleCode.my,
              enabled: !prefs.isUpdating,
              onSelected: () {
                _maybeHaptic(prefs.hapticsEnabled);
                unawaited(
                  ref
                      .read(preferencesControllerProvider.notifier)
                      .updatePreferences(locale: AppLocaleCode.my),
                );
              },
            ),
          ],
        ),
        if (hasActiveSession && accountName != null && accountName.isNotEmpty) ...<Widget>[
          SizedBox(height: responsive.sectionGap),
          _TappableAccountSummaryCard(
            key: const ValueKey<String>('vela-open-profile-card'),
            sectionLabel: l10n.accountSectionLabel,
            accountName: accountName,
            accountMeta: accountMetaParts.join(' • '),
            accountInitials: accountInitials,
            viewProfileLabel: l10n.viewProfileHint,
            isLargeText: isLargeText,
            onTap: () {
              _maybeHaptic(prefs.hapticsEnabled);
              if (isSheet) {
                if (Navigator.of(context).canPop()) {
                  Navigator.of(context).pop();
                }
                unawaited(showCustomerProfileSheet(context));
              } else {
                openCustomerProfile(context);
              }
            },
          ),
        ],
        SizedBox(height: responsive.sectionGap),
        Semantics(
          header: true,
          child: Text(
            l10n.privacyAndExperienceTitle,
            style: AppTypography.sectionTitle(
              colors.textPrimary,
              myanmar: isMyanmar,
            ).copyWith(fontSize: context.velaFont(16, min: 14, max: 19)),
          ),
        ),
        const SizedBox(height: AppSpacing.xs + 2),
        _GroupedSettingsSurface(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              _PreferenceSwitchRow(
                key: const ValueKey<String>('vela-hide-balances-switch'),
                label: l10n.hideBalancesLabel,
                value: prefs.hideBalances,
                onChanged: (value) {
                  _maybeHaptic(prefs.hapticsEnabled);
                  unawaited(
                    ref.read(preferencesControllerProvider.notifier).setHideBalances(value),
                  );
                },
              ),
              Divider(height: 1, thickness: 1, indent: 14, endIndent: 14, color: dividerColor),
              _PreferenceSwitchRow(
                key: const ValueKey<String>('vela-haptics-switch'),
                label: l10n.hapticsEnabledLabel,
                value: prefs.hapticsEnabled,
                onChanged: (value) {
                  if (value) {
                    unawaited(HapticFeedback.selectionClick());
                  }
                  unawaited(
                    ref.read(preferencesControllerProvider.notifier).setHapticsEnabled(value),
                  );
                },
              ),
            ],
          ),
        ),
        SizedBox(height: responsive.spacing(AppSpacing.sm + 2)),
        _GroupedSettingsSurface(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              for (var i = 0; i < actionRows.length; i++) ...<Widget>[
                if (i > 0)
                  Divider(height: 1, thickness: 1, indent: 46, endIndent: 14, color: dividerColor),
                actionRows[i],
              ],
            ],
          ),
        ),
        if (!isSheet) ...<Widget>[
          SizedBox(height: responsive.sectionGap),
          const CustomerSettingsFooter(isSheet: false),
        ],
      ],
    );
  }
}

class _TappableAccountSummaryCard extends StatelessWidget {
  const _TappableAccountSummaryCard({
    super.key,
    required this.sectionLabel,
    required this.accountName,
    required this.accountMeta,
    required this.accountInitials,
    required this.viewProfileLabel,
    required this.isLargeText,
    required this.onTap,
  });

  final String sectionLabel;
  final String accountName;
  final String accountMeta;
  final String accountInitials;
  final String viewProfileLabel;
  final bool isLargeText;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final highContrast = context.isHighContrast;
    final isMyanmar = context.isMyanmarLocale;
    final radius = BorderRadius.circular(AppRadius.control);

    return MergeSemantics(
      child: Semantics(
        button: true,
        child: Material(
          color: colors.surfaceSubtle,
          shape: RoundedRectangleBorder(
            borderRadius: radius,
            side: highContrast
                ? BorderSide(color: colors.controlBorder, width: 1)
                : BorderSide.none,
          ),
          clipBehavior: Clip.antiAlias,
          child: InkWell(
            onTap: onTap,
            borderRadius: radius,
            child: ConstrainedBox(
              constraints: const BoxConstraints(minHeight: AppTouchTarget.minSize),
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.center,
                  children: <Widget>[
                    ExcludeSemantics(
                      child: Container(
                        width: 40,
                        height: 40,
                        decoration: BoxDecoration(color: colors.accentSoft, shape: BoxShape.circle),
                        alignment: Alignment.center,
                        child: accountInitials.isNotEmpty
                            ? Text(accountInitials, style: AppTypography.label(colors.accent))
                            : Icon(Icons.person_outline_rounded, size: 20, color: colors.accent),
                      ),
                    ),
                    const SizedBox(width: AppSpacing.md),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: <Widget>[
                          Text(
                            sectionLabel,
                            style: AppTypography.caption(colors.textMuted, myanmar: isMyanmar),
                          ),
                          Text(
                            accountName,
                            style: AppTypography.withMyanmarSafety(
                              AppTypography.bodyStrong(colors.textPrimary, myanmar: true),
                            ),
                          ),
                          if (accountMeta.isNotEmpty)
                            Text(
                              accountMeta,
                              style: AppTypography.caption(
                                colors.textSecondary,
                                myanmar: isMyanmar,
                              ),
                            ),
                        ],
                      ),
                    ),
                    const SizedBox(width: AppSpacing.xs),
                    if (!isLargeText)
                      Text(
                        viewProfileLabel,
                        style: AppTypography.withMyanmarSafety(
                          AppTypography.label(colors.accent, myanmar: isMyanmar),
                          forceLineHeight: isMyanmar,
                        ),
                      ),
                    Icon(Icons.chevron_right_rounded, size: 20, color: colors.accent),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _GroupedSettingsSurface extends StatelessWidget {
  const _GroupedSettingsSurface({required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final highContrast = context.isHighContrast;
    return Material(
      color: colors.surfaceSubtle,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(AppRadius.control),
        side: highContrast ? BorderSide(color: colors.controlBorder, width: 1) : BorderSide.none,
      ),
      clipBehavior: Clip.antiAlias,
      child: child,
    );
  }
}

class _PreferenceSwitchRow extends StatelessWidget {
  const _PreferenceSwitchRow({
    super.key,
    required this.label,
    required this.value,
    required this.onChanged,
  });

  final String label;
  final bool value;
  final ValueChanged<bool> onChanged;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final isMyanmar = context.isMyanmarLocale;

    return MergeSemantics(
      child: Semantics(
        toggled: value,
        child: InkWell(
          onTap: () => onChanged(!value),
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: AppTouchTarget.minSize),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 4),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.center,
                children: <Widget>[
                  Expanded(
                    child: Text(
                      label,
                      style: AppTypography.withMyanmarSafety(
                        AppTypography.bodyStrong(colors.textPrimary, myanmar: isMyanmar),
                        forceLineHeight: isMyanmar,
                      ),
                    ),
                  ),
                  const SizedBox(width: AppSpacing.sm),
                  ExcludeSemantics(
                    child: Switch(
                      value: value,
                      onChanged: onChanged,
                      materialTapTargetSize: MaterialTapTargetSize.shrinkWrap,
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

class _SettingsActionRow extends StatelessWidget {
  const _SettingsActionRow({
    super.key,
    required this.icon,
    required this.label,
    required this.onTap,
    this.iconColor,
  });

  final IconData icon;
  final String label;
  final VoidCallback onTap;
  final Color? iconColor;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final isMyanmar = context.isMyanmarLocale;

    return MergeSemantics(
      child: Semantics(
        button: true,
        child: InkWell(
          onTap: onTap,
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: AppTouchTarget.minSize),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.center,
                children: <Widget>[
                  ExcludeSemantics(
                    child: Icon(icon, size: 20, color: iconColor ?? colors.textSecondary),
                  ),
                  const SizedBox(width: AppSpacing.md),
                  Expanded(
                    child: Text(
                      label,
                      style: AppTypography.withMyanmarSafety(
                        AppTypography.bodyStrong(colors.textPrimary, myanmar: isMyanmar),
                        forceLineHeight: isMyanmar,
                      ),
                    ),
                  ),
                  const SizedBox(width: AppSpacing.xs),
                  ExcludeSemantics(
                    child: Icon(Icons.chevron_right_rounded, size: 20, color: colors.textMuted),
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
      padding: const EdgeInsets.symmetric(horizontal: AppSpacing.md, vertical: AppSpacing.xs + 2),
      onSelected: enabled ? (_) => onSelected() : null,
    );
  }
}
