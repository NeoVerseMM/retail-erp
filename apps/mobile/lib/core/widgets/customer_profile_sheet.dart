import 'dart:async';

import 'package:decimal/decimal.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart' hide VelaBrandMark;

import '../../features/auth/domain/auth_models.dart';
import '../../features/auth/presentation/auth_controller.dart';
import '../../features/portal/domain/portal_models.dart';
import '../../features/portal/presentation/portal_providers.dart';
import '../errors/app_failure.dart';
import '../l10n/app_l10n.dart';
import '../preferences/preferences_controller.dart';
import 'app_bilingual_name.dart';
import 'app_bottom_sheet_scaffold.dart';
import 'app_button.dart';
import 'app_feedback.dart';
import 'app_layout_primitives.dart';
import 'app_status_badge.dart';
import 'member_pass_sheet.dart';

String _profileInitials(String? fullName) {
  final trimmed = fullName?.trim();
  if (trimmed == null || trimmed.isEmpty) {
    return '';
  }
  final parts = trimmed.split(RegExp(r'\s+')).where((p) => p.isNotEmpty).toList(growable: false);
  if (parts.isEmpty) {
    return '';
  }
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

/// Builds an offline-safe [PortalProfile] fallback from an authenticated
/// customer [AuthSession] when full `/api/v1/portal/me` data has not loaded yet.
PortalProfile fallbackPortalProfileFromSession(AuthSession session) {
  final tenant = session.tenant;
  final customer = session.customer;
  return PortalProfile(
    customerId: customer?.id ?? '',
    customerUserId: session.user.id,
    tenantId: tenant?.id ?? '',
    tenantSlug: tenant?.slug ?? '',
    tenantName: tenant?.name ?? '',
    tenantNameSecondary: tenant?.nameSecondary,
    defaultCurrency: tenant?.defaultCurrency ?? 'MMK',
    currencyScale: tenant?.currencyScale ?? MoneyFormatter.defaultMoneyScale,
    code: customer?.code ?? '',
    name: (customer?.name.trim().isNotEmpty ?? false)
        ? customer!.name.trim()
        : session.user.fullName.trim(),
    nameSecondary: customer?.nameSecondary,
    phone: (customer?.phone.trim().isNotEmpty ?? false)
        ? customer!.phone.trim()
        : (session.user.phone ?? '').trim(),
    email: session.user.email,
    outstandingArBalance: '0',
    loyaltyBalance: '0',
    isActive: true,
    preferences: session.portalPreferences,
  );
}

Future<void> showCustomerProfileSheet(BuildContext context) {
  return showAppModalBottomSheet<void>(
    context: context,
    builder: (_) => const CustomerProfileSheet(),
  );
}

/// Navigates to the full-page Customer Profile screen (`/portal/profile`) when
/// a [GoRouter] is in scope, falling back to [showCustomerProfileSheet] in
/// isolated widget tests.
void openCustomerProfile(BuildContext context) {
  final router = GoRouter.maybeOf(context);
  if (router != null) {
    unawaited(router.push('/portal/profile'));
    return;
  }
  unawaited(showCustomerProfileSheet(context));
}

/// Rich opaque Material 3 modal sheet displaying the signed-in customer's
/// full profile, copyable member code, Member Pass QR launch, contact details,
/// active shop standing, and 1-tap refresh.
class CustomerProfileSheet extends StatelessWidget {
  const CustomerProfileSheet({super.key});

  @override
  Widget build(BuildContext context) {
    return AppBottomSheetScaffold(
      title: context.l10n.customerProfileTitle,
      child: const CustomerProfileBody(isSheet: true),
    );
  }
}

/// Reusable Customer Profile content shared by [CustomerProfileScreen] and
/// [CustomerProfileSheet].
class CustomerProfileBody extends ConsumerStatefulWidget {
  const CustomerProfileBody({super.key, this.isSheet = false});

  final bool isSheet;

  @override
  ConsumerState<CustomerProfileBody> createState() => _CustomerProfileBodyState();
}

class _CustomerProfileBodyState extends ConsumerState<CustomerProfileBody> {
  bool _isRefreshing = false;

  Future<void> _copyMemberCode(String code) async {
    final trimmed = code.trim();
    if (trimmed.isEmpty) {
      return;
    }
    final hapticsEnabled = ref.read(preferencesControllerProvider.select((s) => s.hapticsEnabled));
    if (hapticsEnabled) {
      unawaited(HapticFeedback.selectionClick());
    }
    await Clipboard.setData(ClipboardData(text: trimmed));
    if (!mounted) {
      return;
    }
    final l10n = context.l10n;
    VelaToast.show(
      context,
      title: l10n.memberCodeCopiedMessage,
      tone: VelaStatusTone.success,
      isMyanmar: context.isMyanmarLocale,
    );
  }

  Future<void> _refreshProfile() async {
    if (_isRefreshing) {
      return;
    }
    final hapticsEnabled = ref.read(preferencesControllerProvider.select((s) => s.hapticsEnabled));
    if (hapticsEnabled) {
      unawaited(HapticFeedback.selectionClick());
    }
    setState(() => _isRefreshing = true);
    try {
      final failure = await ref.read(portalProfileProvider.notifier).refresh();
      if (!mounted) {
        return;
      }
      if (failure != null) {
        showSafeRefreshErrorSnackBar(context, failure);
      } else {
        VelaToast.show(
          context,
          title: context.l10n.profileRefreshedMessage,
          tone: VelaStatusTone.success,
          isMyanmar: context.isMyanmarLocale,
        );
      }
    } on AppFailure catch (failure) {
      if (mounted) {
        showSafeRefreshErrorSnackBar(context, failure);
      }
    } catch (_) {
      if (mounted) {
        showSafeRefreshErrorSnackBar(
          context,
          ServerFailure(message: context.l10n.refreshFailedFallback),
        );
      }
    } finally {
      if (mounted) {
        setState(() => _isRefreshing = false);
      }
    }
  }

  void _openMemberPass(PortalProfile profile) {
    final hapticsEnabled = ref.read(preferencesControllerProvider.select((s) => s.hapticsEnabled));
    if (hapticsEnabled) {
      unawaited(HapticFeedback.selectionClick());
    }
    if (widget.isSheet && Navigator.of(context).canPop()) {
      Navigator.of(context).pop();
    }
    unawaited(showMemberPassSheet(context, profile: profile));
  }

  Future<void> _confirmSignOut() async {
    final hapticsEnabled = ref.read(preferencesControllerProvider.select((s) => s.hapticsEnabled));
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
    if (!confirmed || !mounted) {
      return;
    }
    await ref.read(authControllerProvider.notifier).logout();
    if (mounted) {
      GoRouter.maybeOf(context)?.go('/login');
    }
  }

  @override
  Widget build(BuildContext context) {
    final profileAsync = ref.watch(portalProfileProvider);
    final session = ref.watch(authControllerProvider).asData?.value;
    final colors = context.appColors;
    final highContrast = context.isHighContrast;
    final l10n = context.l10n;
    final isMyanmar = context.isMyanmarLocale;
    final responsive = context.velaResponsive;
    final dividerColor = highContrast ? colors.controlBorder : colors.border;

    final PortalProfile? loadedProfile = profileAsync.asData?.value;
    final PortalProfile? fallbackProfile =
        session != null && session.actorType == AppActorType.customer
        ? fallbackPortalProfileFromSession(session)
        : null;
    final PortalProfile? identity = loadedProfile ?? fallbackProfile;

    final String displayName = identity?.name.trim() ?? '';
    final String? secondaryName = identity?.nameSecondary?.trim();
    final String memberCode = identity?.code.trim() ?? '';
    final String phone = identity?.phone.trim() ?? '';
    final String? email = identity?.email?.trim();
    final String? address = identity?.address?.trim();
    final String initials = _profileInitials(displayName);
    final String domainCode = session?.tenant?.domainCode.trim().toUpperCase() ?? '';
    final double avatarSize = responsive.isCompactPhone ? 44 : 48;

    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        SizedBox(height: responsive.spacing(AppSpacing.xs)),
        if (identity != null) ...<Widget>[
          _ProfileSectionBox(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: <Widget>[
                Row(
                  crossAxisAlignment: CrossAxisAlignment.center,
                  children: <Widget>[
                    ExcludeSemantics(
                      child: Container(
                        width: avatarSize,
                        height: avatarSize,
                        decoration: BoxDecoration(
                          color: colors.accentSoft,
                          shape: BoxShape.circle,
                          border: highContrast ? Border.all(color: colors.accent, width: 1) : null,
                        ),
                        alignment: Alignment.center,
                        child: initials.isNotEmpty
                            ? Text(
                                initials,
                                style: AppTypography.sectionTitle(colors.accent)
                                    .copyWith(fontSize: context.velaFont(16, min: 14, max: 19)),
                              )
                            : Icon(
                                Icons.person_rounded,
                                size: context.velaIcon(24, min: 20, max: 28),
                                color: colors.accent,
                              ),
                      ),
                    ),
                    const SizedBox(width: AppSpacing.md),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: <Widget>[
                          AppBilingualName(
                            primary: displayName.isNotEmpty
                                ? displayName
                                : l10n.customerPortalDefaultTitle,
                            secondary: secondaryName,
                            primaryStyle: AppTypography.sectionTitle(
                              colors.textPrimary,
                              myanmar: true,
                            ).copyWith(fontSize: context.velaFont(16, min: 14, max: 19)),
                          ),
                          const SizedBox(height: AppSpacing.xs),
                          AppStatusBadge.fromStatus(
                            identity.isActive ? 'ACTIVE' : 'INACTIVE',
                            l10n: l10n,
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
                if (memberCode.isNotEmpty) ...<Widget>[
                  const SizedBox(height: AppSpacing.md),
                  Divider(height: 1, thickness: 1, color: dividerColor),
                  const SizedBox(height: AppSpacing.sm),
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.center,
                    children: <Widget>[
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: <Widget>[
                            Text(
                              l10n.memberCodeLabel,
                              style: AppTypography.caption(colors.textMuted, myanmar: isMyanmar),
                            ),
                            const SizedBox(height: 2),
                            Text(
                              memberCode,
                              style: AppTypography.bodyStrong(
                                colors.textPrimary,
                                myanmar: isMyanmar,
                              ).copyWith(fontFeatures: AppTypography.tabularFeatures),
                            ),
                          ],
                        ),
                      ),
                      IconButton(
                        key: const ValueKey<String>('vela-profile-copy-code'),
                        tooltip: l10n.copyMemberCodeAction,
                        constraints: const BoxConstraints(
                          minWidth: AppTouchTarget.minSize,
                          minHeight: AppTouchTarget.minSize,
                        ),
                        onPressed: () => _copyMemberCode(memberCode),
                        icon: Icon(
                          Icons.content_copy_outlined,
                          size: context.velaIcon(20, min: 18, max: 22),
                          color: colors.accent,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: AppSpacing.sm),
                  AppButton(
                    key: const ValueKey<String>('vela-profile-member-pass-btn'),
                    label: l10n.showMemberPassQrAction,
                    icon: Icons.qr_code_2_rounded,
                    variant: AppButtonVariant.primary,
                    fullWidth: true,
                    onPressed: () => _openMemberPass(identity),
                  ),
                ],
              ],
            ),
          ),
          SizedBox(height: responsive.sectionGap),
          Semantics(
            header: true,
            child: Text(
              l10n.contactDetailsTitle,
              style: AppTypography.sectionTitle(
                colors.textPrimary,
                myanmar: isMyanmar,
              ).copyWith(fontSize: context.velaFont(16, min: 14, max: 19)),
            ),
          ),
          const SizedBox(height: AppSpacing.xs + 2),
          _ProfileSectionBox(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: <Widget>[
                AppKeyValueRow(
                  label: l10n.phoneNumberLabel,
                  value: phone.isNotEmpty ? phone : '-',
                  padding: const EdgeInsets.symmetric(vertical: 4),
                ),
                if (email != null && email.isNotEmpty) ...<Widget>[
                  Divider(height: 12, thickness: 1, color: dividerColor),
                  AppKeyValueRow(
                    label: l10n.emailLabel,
                    value: email,
                    padding: const EdgeInsets.symmetric(vertical: 4),
                  ),
                ],
                if (address != null && address.isNotEmpty) ...<Widget>[
                  Divider(height: 12, thickness: 1, color: dividerColor),
                  AppKeyValueRow(
                    label: l10n.addressLabel,
                    value: address,
                    padding: const EdgeInsets.symmetric(vertical: 4),
                  ),
                ],
              ],
            ),
          ),
          SizedBox(height: responsive.sectionGap),
        ],
        Semantics(
          header: true,
          child: Text(
            l10n.activeShopAndStandingTitle,
            style: AppTypography.sectionTitle(
              colors.textPrimary,
              myanmar: isMyanmar,
            ).copyWith(fontSize: context.velaFont(16, min: 14, max: 19)),
          ),
        ),
        const SizedBox(height: AppSpacing.xs + 2),
        profileAsync.when(
          loading: () => Semantics(
            container: true,
            liveRegion: true,
            label: l10n.loadingProfileDetails,
            child: const VelaCardSkeleton(lines: 3),
          ),
          error: (err, _) => AppErrorBanner(
            message: localizeError(err, l10n, fallback: l10n.failedLoadProfile),
            requestId: extractErrorRequestId(err),
            onRetry: _refreshProfile,
          ),
          data: (profile) {
            final hasBalance = MoneyFormatter.isGreaterThanZero(profile.outstandingArBalance);
            final hasCreditLimit =
                profile.creditLimit != null && profile.creditLimit!.trim().isNotEmpty;
            final Decimal? creditLimitDec = hasCreditLimit
                ? MoneyFormatter.tryParse(profile.creditLimit)
                : null;
            final Decimal outstandingDec = MoneyFormatter.parseOrZero(profile.outstandingArBalance);
            final Decimal? rawAvailableCredit = creditLimitDec != null
                ? creditLimitDec - outstandingDec
                : null;
            final Decimal? availableCredit = rawAvailableCredit == null
                ? null
                : (rawAvailableCredit < Decimal.zero ? Decimal.zero : rawAvailableCredit);

            return _ProfileSectionBox(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: <Widget>[
                  AppResponsiveHeader(
                    minHorizontalWidth: 220,
                    rowCrossAxisAlignment: CrossAxisAlignment.center,
                    leading: AppBilingualName(
                      primary: profile.tenantName.trim().isNotEmpty
                          ? profile.tenantName
                          : l10n.activeShopLabel,
                      secondary: profile.tenantNameSecondary,
                      primaryStyle: AppTypography.bodyStrong(colors.textPrimary, myanmar: true),
                    ),
                    trailing: domainCode.isNotEmpty
                        ? AppStatusBadge(
                            label: domainCode,
                            icon: Icons.storefront_outlined,
                            tone: AppStatusTone.info,
                          )
                        : null,
                  ),
                  Divider(height: 20, thickness: 1, color: dividerColor),
                  AppKeyValueRow(
                    label: l10n.outstandingBalanceLabel,
                    value: MoneyFormatter.formatMoney(
                      profile.outstandingArBalance,
                      scale: profile.currencyScale,
                      currency: profile.defaultCurrency,
                    ),
                    valueStyle: AppTypography.financialAmount(
                      hasBalance ? colors.danger : colors.success,
                      myanmar: isMyanmar,
                    ),
                    padding: const EdgeInsets.symmetric(vertical: 4),
                  ),
                  Divider(height: 12, thickness: 1, color: dividerColor),
                  AppKeyValueRow(
                    label: l10n.creditLimitLabel,
                    value: hasCreditLimit
                        ? MoneyFormatter.formatMoney(
                            profile.creditLimit!,
                            scale: profile.currencyScale,
                            currency: profile.defaultCurrency,
                          )
                        : l10n.noCreditLimitLabel,
                    padding: const EdgeInsets.symmetric(vertical: 4),
                  ),
                  if (availableCredit != null) ...<Widget>[
                    Divider(height: 12, thickness: 1, color: dividerColor),
                    AppKeyValueRow(
                      label: l10n.availableCreditLabel,
                      value: MoneyFormatter.formatMoney(
                        availableCredit.toString(),
                        scale: profile.currencyScale,
                        currency: profile.defaultCurrency,
                      ),
                      padding: const EdgeInsets.symmetric(vertical: 4),
                    ),
                  ],
                  Divider(height: 12, thickness: 1, color: dividerColor),
                  AppKeyValueRow(
                    label: l10n.loyaltyPointsLabel,
                    value: MoneyFormatter.formatPoints(
                      profile.loyaltyBalance,
                      unitLabel: l10n.pointsUnitLabel,
                    ),
                    valueStyle: AppTypography.financialAmount(colors.loyalty, myanmar: isMyanmar),
                    padding: const EdgeInsets.symmetric(vertical: 4),
                  ),
                  if (profile.lastLoginAt != null &&
                      profile.lastLoginAt!.trim().isNotEmpty) ...<Widget>[
                    Divider(height: 12, thickness: 1, color: dividerColor),
                    AppKeyValueRow(
                      label: l10n.lastLoginLabel,
                      value: DateFormatter.formatDateTime(profile.lastLoginAt!),
                      valueStyle: AppTypography.caption(colors.textSecondary, myanmar: isMyanmar),
                      padding: const EdgeInsets.symmetric(vertical: 4),
                    ),
                  ],
                ],
              ),
            );
          },
        ),
        SizedBox(height: responsive.sectionGap),
        AppButton(
          key: const ValueKey<String>('vela-profile-refresh-btn'),
          label: l10n.refreshProfileAction,
          icon: Icons.refresh_rounded,
          variant: AppButtonVariant.secondary,
          isLoading: _isRefreshing,
          fullWidth: true,
          onPressed: _refreshProfile,
        ),
        if (!widget.isSheet &&
            session != null &&
            session.actorType == AppActorType.customer) ...<Widget>[
          const SizedBox(height: AppSpacing.sm),
          AppButton(
            key: const ValueKey<String>('vela-profile-sign-out-btn'),
            label: l10n.signOutLabel,
            icon: Icons.logout_rounded,
            variant: AppButtonVariant.softDanger,
            fullWidth: true,
            onPressed: _confirmSignOut,
          ),
        ],
      ],
    );
  }
}

class _ProfileSectionBox extends StatelessWidget {
  const _ProfileSectionBox({required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final highContrast = context.isHighContrast;
    return DecoratedBox(
      decoration: BoxDecoration(
        color: colors.surfaceSubtle,
        borderRadius: BorderRadius.circular(AppRadius.control),
        border: highContrast ? Border.all(color: colors.controlBorder, width: 1) : null,
      ),
      child: Padding(padding: const EdgeInsets.all(AppSpacing.md + 2), child: child),
    );
  }
}
