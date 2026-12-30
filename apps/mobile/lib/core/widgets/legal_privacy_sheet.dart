import 'dart:async';

import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart' hide VelaBrandMark;

import '../../features/auth/presentation/auth_controller.dart';
import '../di/core_providers.dart';
import '../errors/app_failure.dart';
import '../l10n/app_l10n.dart';
import '../security/shop_wallet_store.dart';
import 'app_bottom_sheet_scaffold.dart';
import 'app_button.dart';
import 'app_card.dart';
import 'app_feedback.dart';
import 'app_status_badge.dart';
import 'app_text_field.dart';

Future<void> showHowToGetAccessSheet(BuildContext context) {
  return showAppModalBottomSheet<void>(
    context: context,
    builder: (_) => const _HowToGetAccessSheet(),
  );
}

Future<void> showPrivacyAndLegalSheet(BuildContext context) {
  return showAppModalBottomSheet<void>(
    context: context,
    builder: (_) => const _PrivacyAndLegalSheet(),
  );
}

/// Alias preserved for callers importing `showLegalPrivacySheet`.
Future<void> showLegalPrivacySheet(BuildContext context) => showPrivacyAndLegalSheet(context);

/// Navigates to the full-page Privacy & Legal route when a [GoRouter] is in
/// scope, falling back to [showPrivacyAndLegalSheet] in isolated test harnesses.
void openCustomerLegal(BuildContext context, {bool authenticated = false}) {
  final router = GoRouter.maybeOf(context);
  if (router != null) {
    unawaited(router.push(authenticated ? '/portal/legal' : '/legal'));
    return;
  }
  unawaited(showPrivacyAndLegalSheet(context));
}

Future<void> showDeactivateAccessSheet(BuildContext context) {
  return showAppModalBottomSheet<void>(
    context: context,
    builder: (_) => const _DeactivateAccessSheet(),
  );
}

Future<void> showShopSwitcherSheet(BuildContext context) {
  return showAppModalBottomSheet<void>(
    context: context,
    builder: (_) => const _ShopSwitcherSheet(),
  );
}

class _HowToGetAccessSheet extends StatelessWidget {
  const _HowToGetAccessSheet();

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final l10n = context.l10n;
    final isMyanmar = context.isMyanmarLocale;

    return AppBottomSheetScaffold(
      title: l10n.howToGetAccessTitle,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          const SizedBox(height: AppSpacing.sm),
          AppCard(
            padding: const EdgeInsets.all(AppSpacing.lg),
            child: Text(
              l10n.howToGetAccessBody,
              style: AppTypography.withMyanmarSafety(
                AppTypography.body(colors.textPrimary, myanmar: isMyanmar),
              ),
            ),
          ),
          const SizedBox(height: AppSpacing.lg),
          AppButton(
            label: l10n.closeTooltip,
            variant: AppButtonVariant.secondary,
            fullWidth: true,
            onPressed: () => Navigator.of(context).pop(),
          ),
        ],
      ),
    );
  }
}

class _PrivacyAndLegalSheet extends StatelessWidget {
  const _PrivacyAndLegalSheet();

  @override
  Widget build(BuildContext context) {
    return AppBottomSheetScaffold(
      title: context.l10n.privacyAndLegalTitle,
      enableSelectionArea: true,
      child: const CustomerLegalBody(showCloseButton: true),
    );
  }
}

/// Reusable Privacy & Legal content shared by [CustomerLegalScreen] and
/// [showPrivacyAndLegalSheet].
class CustomerLegalBody extends ConsumerWidget {
  const CustomerLegalBody({super.key, this.showCloseButton = false});

  final bool showCloseButton;

  Future<void> _copyLink(BuildContext context, String url) async {
    final l10n = context.l10n;
    await Clipboard.setData(ClipboardData(text: url));
    if (!context.mounted) {
      return;
    }
    ScaffoldMessenger.maybeOf(context)
      ?..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(l10n.urlCopiedMessage)));
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final config = ref.watch(appConfigProvider);
    final colors = context.appColors;
    final l10n = context.l10n;
    final isMyanmar = context.isMyanmarLocale;
    final responsive = context.velaResponsive;

    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        SizedBox(height: responsive.spacing(AppSpacing.xs)),
        AppCard(
          padding: EdgeInsets.all(responsive.cardPadding),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              Text(
                l10n.privacySummaryBody,
                style: AppTypography.withMyanmarSafety(
                  AppTypography.body(
                    colors.textPrimary,
                    myanmar: isMyanmar,
                  ).copyWith(fontSize: context.velaFont(14.5, min: 13, max: 17)),
                ),
              ),
              SizedBox(height: responsive.spacing(AppSpacing.md)),
              Text(
                '${l10n.appVersionLabel}: ${config.appVersion}',
                style: AppTypography.caption(
                  colors.textSecondary,
                  myanmar: isMyanmar,
                ).copyWith(fontSize: context.velaFont(12.5, min: 11.5, max: 15)),
              ),
            ],
          ),
        ),
        if (config.privacyPolicyUrl.isNotEmpty) ...<Widget>[
          SizedBox(height: responsive.spacing(AppSpacing.md)),
          _CopyableLinkTile(
            label: l10n.privacyPolicyUrlLabel,
            url: config.privacyPolicyUrl,
            tooltip: l10n.copyUrlTooltip,
            onCopy: () => _copyLink(context, config.privacyPolicyUrl),
          ),
        ],
        if (config.supportUrl.isNotEmpty) ...<Widget>[
          SizedBox(height: responsive.spacing(AppSpacing.sm)),
          _CopyableLinkTile(
            label: l10n.supportUrlLabel,
            url: config.supportUrl,
            tooltip: l10n.copyUrlTooltip,
            onCopy: () => _copyLink(context, config.supportUrl),
          ),
        ],
        if (showCloseButton) ...<Widget>[
          SizedBox(height: responsive.sectionGap),
          AppButton(
            label: l10n.closeTooltip,
            variant: AppButtonVariant.secondary,
            fullWidth: true,
            onPressed: () => Navigator.of(context).pop(),
          ),
        ],
      ],
    );
  }
}

class _CopyableLinkTile extends StatelessWidget {
  const _CopyableLinkTile({
    required this.label,
    required this.url,
    required this.tooltip,
    required this.onCopy,
  });

  final String label;
  final String url;
  final String tooltip;
  final VoidCallback onCopy;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final isMyanmar = context.isMyanmarLocale;
    return AppCard(
      padding: const EdgeInsets.symmetric(horizontal: AppSpacing.md, vertical: AppSpacing.sm),
      child: Row(
        children: <Widget>[
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: <Widget>[
                Text(label, style: AppTypography.caption(colors.textSecondary, myanmar: isMyanmar)),
                const SizedBox(height: 2),
                Text(url, style: AppTypography.bodyStrong(colors.accent)),
              ],
            ),
          ),
          IconButton(
            tooltip: tooltip,
            constraints: const BoxConstraints(
              minWidth: AppTouchTarget.minSize,
              minHeight: AppTouchTarget.minSize,
            ),
            onPressed: onCopy,
            icon: Icon(Icons.content_copy_outlined, size: 18, color: colors.textSecondary),
          ),
        ],
      ),
    );
  }
}

class _DeactivateAccessSheet extends ConsumerStatefulWidget {
  const _DeactivateAccessSheet();

  @override
  ConsumerState<_DeactivateAccessSheet> createState() => _DeactivateAccessSheetState();
}

class _DeactivateAccessSheetState extends ConsumerState<_DeactivateAccessSheet> {
  static final RegExp _passcodePattern = RegExp(r'^\d{6,12}$');

  final _formKey = GlobalKey<FormState>();
  final _passcodeController = TextEditingController();
  bool _obscurePasscode = true;
  bool _submitting = false;
  AppFailure? _failure;

  @override
  void dispose() {
    _passcodeController.dispose();
    super.dispose();
  }

  Future<void> _confirmDeactivate() async {
    final form = _formKey.currentState;
    if (form == null || !form.validate() || _submitting) {
      return;
    }
    FocusScope.of(context).unfocus();
    setState(() {
      _submitting = true;
      _failure = null;
    });
    final l10n = context.l10n;
    final normalized = normalizeMyanmarDigits(_passcodeController.text).trim();
    final failure = await ref
        .read(authControllerProvider.notifier)
        .deactivateOwnAccess(
          passcode: normalized,
          successNotice: l10n.deactivateAccessSuccessNotice,
        );
    if (!mounted) {
      return;
    }
    if (failure != null) {
      setState(() {
        _submitting = false;
        _failure = failure;
      });
      return;
    }
    Navigator.of(context).pop();
  }

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final l10n = context.l10n;
    final isMyanmar = context.isMyanmarLocale;

    return AppBottomSheetScaffold(
      title: l10n.deactivateAccessTitle,
      child: Form(
        key: _formKey,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: <Widget>[
            const SizedBox(height: AppSpacing.sm),
            Text(
              l10n.deactivateAccessDescription,
              style: AppTypography.withMyanmarSafety(
                AppTypography.body(colors.textSecondary, myanmar: isMyanmar),
              ),
            ),
            if (_failure != null) ...<Widget>[
              const SizedBox(height: AppSpacing.md),
              AppErrorBanner(
                message: _failure!.localizedMessage(l10n, fallback: l10n.errorServerUnexpected),
                requestId: _failure!.requestId,
                onDismiss: () => setState(() => _failure = null),
              ),
            ],
            const SizedBox(height: AppSpacing.lg),
            AppTextField(
              label: l10n.passcodeLabel,
              hintText: l10n.passcodeHint,
              controller: _passcodeController,
              enabled: !_submitting,
              obscureText: _obscurePasscode,
              keyboardType: TextInputType.number,
              textInputAction: TextInputAction.done,
              inputFormatters: <TextInputFormatter>[
                FilteringTextInputFormatter.allow(RegExp(r'[0-9\u1040-\u1049]')),
                LengthLimitingTextInputFormatter(12),
              ],
              prefixIcon: const Icon(Icons.lock_outline_rounded, size: 20),
              suffixIcon: IconButton(
                tooltip: _obscurePasscode ? l10n.showPasscodeTooltip : l10n.hidePasscodeTooltip,
                constraints: const BoxConstraints(
                  minWidth: AppTouchTarget.minSize,
                  minHeight: AppTouchTarget.minSize,
                ),
                onPressed: () => setState(() => _obscurePasscode = !_obscurePasscode),
                icon: Icon(
                  _obscurePasscode ? Icons.visibility_outlined : Icons.visibility_off_outlined,
                  size: 20,
                ),
              ),
              onFieldSubmitted: (_) => _confirmDeactivate(),
              validator: (value) {
                final normalized = normalizeMyanmarDigits(value ?? '').trim();
                if (!_passcodePattern.hasMatch(normalized)) {
                  return l10n.passcodeInvalidError;
                }
                return null;
              },
            ),
            const SizedBox(height: AppSpacing.lg),
            AppButton(
              label: l10n.deactivateAccessConfirmAction,
              icon: Icons.person_off_outlined,
              variant: AppButtonVariant.softDanger,
              isLoading: _submitting,
              fullWidth: true,
              onPressed: _confirmDeactivate,
            ),
            const SizedBox(height: AppSpacing.sm),
            AppButton(
              label: l10n.closeTooltip,
              variant: AppButtonVariant.ghost,
              fullWidth: true,
              onPressed: _submitting ? null : () => Navigator.of(context).pop(),
            ),
          ],
        ),
      ),
    );
  }
}

class _ShopSwitcherSheet extends ConsumerWidget {
  const _ShopSwitcherSheet();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final wallet = ref.watch(shopWalletControllerProvider);
    final session = ref.watch(authControllerProvider).asData?.value;
    final activeCode = session?.tenant?.domainCode.trim().toUpperCase() ?? '';
    final isBusy = ref.watch(authBusyProvider);
    final colors = context.appColors;
    final l10n = context.l10n;
    final isMyanmar = context.isMyanmarLocale;

    return AppBottomSheetScaffold(
      title: l10n.linkedShopsTitle,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          const SizedBox(height: AppSpacing.sm),
          for (var i = 0; i < wallet.shops.length; i++) ...<Widget>[
            Builder(
              builder: (context) {
                final shop = wallet.shops[i];
                final isCurrent = shop.tenantCode == activeCode;
                return Padding(
                  padding: const EdgeInsets.only(bottom: AppSpacing.sm),
                  child: AppCard(
                    padding: const EdgeInsets.symmetric(
                      horizontal: AppSpacing.md,
                      vertical: AppSpacing.sm,
                    ),
                    onTap: isBusy || isCurrent
                        ? null
                        : () async {
                            Navigator.of(context).pop();
                            await ref
                                .read(authControllerProvider.notifier)
                                .switchToLinkedShop(shop.tenantCode);
                          },
                    child: Row(
                      children: <Widget>[
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: <Widget>[
                              Text(
                                shop.shopName,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: AppTypography.withMyanmarSafety(
                                  AppTypography.bodyStrong(colors.textPrimary, myanmar: true),
                                ),
                              ),
                              const SizedBox(height: 2),
                              Text(
                                '${shop.tenantCode}${shop.phone.isNotEmpty ? ' • ${shop.phone}' : ''}',
                                style: AppTypography.caption(
                                  colors.textSecondary,
                                  myanmar: isMyanmar,
                                ),
                              ),
                            ],
                          ),
                        ),
                        if (isCurrent)
                          AppStatusBadge(
                            label: l10n.activeShopBadgeLabel,
                            icon: Icons.check_circle_outline,
                            tone: AppStatusTone.success,
                          )
                        else
                          IconButton(
                            tooltip: l10n.removeShopTooltip,
                            constraints: const BoxConstraints(
                              minWidth: AppTouchTarget.minSize,
                              minHeight: AppTouchTarget.minSize,
                            ),
                            onPressed: isBusy
                                ? null
                                : () => ref
                                      .read(authControllerProvider.notifier)
                                      .removeLinkedShop(shop.tenantCode),
                            icon: Icon(Icons.close_rounded, size: 18, color: colors.textMuted),
                          ),
                      ],
                    ),
                  ),
                );
              },
            ),
          ],
          const SizedBox(height: AppSpacing.sm),
          AppButton(
            label: l10n.addAnotherShopLabel,
            icon: Icons.add_business_outlined,
            variant: AppButtonVariant.primary,
            fullWidth: true,
            isLoading: isBusy,
            onPressed: () async {
              Navigator.of(context).pop();
              await ref.read(authControllerProvider.notifier).openAddShopSignIn();
            },
          ),
        ],
      ),
    );
  }
}
