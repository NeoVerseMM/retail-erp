import 'package:flutter/foundation.dart' show kReleaseMode;
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart' hide VelaBrandMark;

import '../../../core/di/core_providers.dart';
import '../../../core/errors/app_failure.dart';
import '../../../core/l10n/app_l10n.dart';
import '../../../core/preferences/preferences_controller.dart';
import '../../../core/security/shop_wallet_store.dart';
import '../../../core/widgets/app_widgets.dart';
import 'auth_controller.dart';

/// Alias preserving the historical formatter symbol while delegating live
/// Myanmar digit (`၀`–`၉` -> `0`–`9`) normalization to `vela_mobile_core`.
typedef MyanmarDigitsNormalizingFormatter = MyanmarDigitTextInputFormatter;

class LoginScreen extends ConsumerStatefulWidget {
  const LoginScreen({super.key, this.isReleaseMode = kReleaseMode});

  final bool isReleaseMode;

  @override
  ConsumerState<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends ConsumerState<LoginScreen> {
  static final RegExp _passcodePattern = RegExp(r'^\d{6,12}$');
  static final RegExp _shopCodePattern = RegExp(r'^[A-Za-z0-9][A-Za-z0-9_-]{1,31}$');

  final _formKey = GlobalKey<FormState>();

  final _shopCodeController = TextEditingController();
  final _phoneController = TextEditingController();
  final _passcodeController = TextEditingController();

  bool _initializedFromConfig = false;

  @override
  void dispose() {
    _shopCodeController.dispose();
    _phoneController.dispose();
    _passcodeController.dispose();
    super.dispose();
  }

  void _syncInitialPrefill() {
    if (_initializedFromConfig) {
      return;
    }
    _initializedFromConfig = true;
    final config = ref.read(appConfigProvider);
    final wallet = ref.read(shopWalletControllerProvider);
    if (wallet.prefillTenantCode != null && wallet.prefillTenantCode!.isNotEmpty) {
      _shopCodeController.text = wallet.prefillTenantCode!;
    } else if (!config.isWhiteLabelLocked && config.tenantCode.trim().isNotEmpty) {
      _shopCodeController.text = config.tenantCode.trim().toUpperCase();
    }
    if (wallet.prefillPhone != null && wallet.prefillPhone!.isNotEmpty) {
      _phoneController.text = wallet.prefillPhone!;
    }
  }

  Future<void> _submit() async {
    final form = _formKey.currentState;
    if (form == null || !form.validate()) {
      return;
    }
    FocusScope.of(context).unfocus();
    final config = ref.read(appConfigProvider);
    final normalizedShopCode = config.isWhiteLabelLocked
        ? config.effectiveLockedTenantCode
        : normalizeMyanmarDigits(_shopCodeController.text).trim().toUpperCase();
    final normalizedPhone = normalizeMyanmarDigits(_phoneController.text).trim();
    final normalizedPasscode = normalizeMyanmarDigits(_passcodeController.text).trim();
    await ref
        .read(authControllerProvider.notifier)
        .portalLogin(
          tenantCode: normalizedShopCode,
          phone: normalizedPhone,
          passcode: normalizedPasscode,
        );
  }

  Future<void> _selectSavedShop(LinkedShopProfile shop) async {
    _shopCodeController.text = shop.tenantCode;
    if (shop.phone.isNotEmpty) {
      _phoneController.text = shop.phone;
    }
    await ref.read(authControllerProvider.notifier).switchToLinkedShop(shop.tenantCode);
  }

  @override
  Widget build(BuildContext context) {
    _syncInitialPrefill();
    final config = ref.watch(appConfigProvider);
    final wallet = ref.watch(shopWalletControllerProvider);
    final colors = context.appColors;
    final l10n = context.l10n;
    final isMyanmar = context.isMyanmarLocale;
    final activeLocale = ref.watch(preferencesControllerProvider.select((s) => s.locale));
    final isBusy = ref.watch(authBusyProvider);
    final actionFailure = ref.watch(authActionFailureProvider);
    final actionError = ref.watch(authActionErrorProvider);
    final actionNotice = ref.watch(authActionNoticeProvider);
    final resolvedActionError = actionFailure != null
        ? actionFailure.localizedMessage(l10n, fallback: l10n.authFailedFallback)
        : (actionError == AppL10n.en.authFailedFallback ? l10n.authFailedFallback : actionError);
    final responsive = context.velaResponsive;
    final horizontalPadding = responsive.isCompactPhone
        ? AppSpacing.md
        : (responsive.isTabletUp ? AppSpacing.xxl : AppSpacing.xl);

    return Scaffold(
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            child: VelaResponsiveContainer(
              maxWidth: 440,
              padding: EdgeInsets.symmetric(
                horizontal: horizontalPadding,
                vertical: responsive.spacing(AppSpacing.lg),
              ),
              child: Form(
                key: _formKey,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  mainAxisSize: MainAxisSize.min,
                  children: <Widget>[
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      crossAxisAlignment: CrossAxisAlignment.center,
                      children: <Widget>[
                        Flexible(
                          child: Builder(
                            builder: (BuildContext segContext) {
                              final theme = Theme.of(segContext);
                              final isLight = theme.brightness == Brightness.light;
                              final highContrast = segContext.isHighContrast;
                              final segment = VelaSegmentedControl<AppLocaleCode>(
                                key: const ValueKey<String>('vela-login-locale-segment'),
                                semanticLabel: l10n.languageLabel,
                                expand: false,
                                selectedValue: activeLocale,
                                isMyanmar: isMyanmar,
                                onChanged: isBusy
                                    ? null
                                    : (AppLocaleCode next) => ref
                                          .read(preferencesControllerProvider.notifier)
                                          .updatePreferences(locale: next),
                                options: const <VelaSegmentOption<AppLocaleCode>>[
                                  VelaSegmentOption<AppLocaleCode>(
                                    key: ValueKey<String>('vela-locale-en'),
                                    value: AppLocaleCode.en,
                                    label: 'EN',
                                  ),
                                  VelaSegmentOption<AppLocaleCode>(
                                    key: ValueKey<String>('vela-locale-my'),
                                    value: AppLocaleCode.my,
                                    label: 'မြန်မာ',
                                  ),
                                ],
                              );
                              if (!isLight || highContrast) {
                                return segment;
                              }
                              // Ensure crisp WCAG AA >= 4.5:1 contrast for compact 11dp
                              // Burmese glyphs on the cool-mist recessed track at 1.0x DPR.
                              final crispColors = colors.copyWith(
                                textSecondary: colors.textPrimary,
                              );
                              final extensions = Map<Object, ThemeExtension<dynamic>>.of(
                                theme.extensions,
                              )..[AppSemanticColors] = crispColors;
                              return Theme(
                                data: theme.copyWith(extensions: extensions.values),
                                child: segment,
                              );
                            },
                          ),
                        ),
                        const SizedBox(width: AppSpacing.sm),
                        PreferencesAppBarButton(isReleaseMode: widget.isReleaseMode),
                      ],
                    ),
                    SizedBox(height: responsive.sectionGap),
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      mainAxisSize: MainAxisSize.min,
                      children: <Widget>[
                        VelaBrandMark(size: responsive.isCompactPhone ? 52 : 64),
                        SizedBox(height: responsive.spacing(AppSpacing.lg)),
                        Semantics(
                          header: true,
                          child: Text(
                            l10n.appTitle,
                            style: AppTypography.withMyanmarSafety(
                              AppTypography.pageTitle(
                                colors.textPrimary,
                                myanmar: isMyanmar,
                              ).copyWith(fontSize: context.velaFont(22, min: 19, max: 26)),
                            ),
                          ),
                        ),
                        const SizedBox(height: AppSpacing.xs),
                        Text(
                          l10n.customerPortalSignIn,
                          style: AppTypography.withMyanmarSafety(
                            AppTypography.subsectionTitle(
                              colors.textSecondary,
                              myanmar: isMyanmar,
                            ).copyWith(fontSize: context.velaFont(14.5, min: 13, max: 17)),
                          ),
                        ),
                        const SizedBox(height: AppSpacing.xs),
                        Text(
                          l10n.loginBrandSubtitle,
                          style: AppTypography.withMyanmarSafety(
                            AppTypography.caption(
                              colors.textMuted,
                              myanmar: isMyanmar,
                            ).copyWith(fontSize: context.velaFont(12.5, min: 11.5, max: 15)),
                          ),
                        ),
                      ],
                    ),
                    if (!config.isWhiteLabelLocked && wallet.shops.isNotEmpty) ...<Widget>[
                      const SizedBox(height: AppSpacing.lg),
                      Semantics(
                        header: true,
                        child: Text(
                          l10n.linkedShopsTitle,
                          style: AppTypography.withMyanmarSafety(
                            AppTypography.label(colors.textSecondary, myanmar: isMyanmar),
                          ),
                        ),
                      ),
                      const SizedBox(height: AppSpacing.xs),
                      Wrap(
                        spacing: AppSpacing.sm,
                        runSpacing: AppSpacing.xs,
                        children: <Widget>[
                          for (final shop in wallet.shops)
                            ActionChip(
                              avatar: Icon(
                                Icons.storefront_outlined,
                                size: 16,
                                color: colors.accent,
                              ),
                              label: Text(
                                '${shop.shopName} (${shop.tenantCode})',
                                style: AppTypography.withMyanmarSafety(
                                  AppTypography.label(colors.textPrimary, myanmar: true),
                                ),
                              ),
                              materialTapTargetSize: MaterialTapTargetSize.padded,
                              onPressed: isBusy ? null : () => _selectSavedShop(shop),
                            ),
                        ],
                      ),
                    ],
                    const SizedBox(height: AppSpacing.xl),
                    if (actionNotice != null && actionNotice.isNotEmpty) ...<Widget>[
                      Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: <Widget>[
                          Expanded(
                            child: Semantics(
                              container: true,
                              liveRegion: true,
                              child: VelaAlert(
                                title: actionNotice,
                                tone: VelaStatusTone.success,
                                isMyanmar: isMyanmar,
                              ),
                            ),
                          ),
                          const SizedBox(width: AppSpacing.xs),
                          IconButton(
                            tooltip: l10n.dismissErrorTooltip,
                            constraints: const BoxConstraints(
                              minWidth: AppTouchTarget.minSize,
                              minHeight: AppTouchTarget.minSize,
                            ),
                            onPressed: () =>
                                ref.read(authControllerProvider.notifier).clearNotice(),
                            icon: Icon(Icons.close_rounded, size: 18, color: colors.textSecondary),
                          ),
                        ],
                      ),
                      const SizedBox(height: AppSpacing.lg),
                    ],
                    if (resolvedActionError != null && resolvedActionError.isNotEmpty) ...<Widget>[
                      AppErrorBanner(
                        message: resolvedActionError,
                        requestId: extractErrorRequestId(actionFailure),
                        onDismiss: () => ref.read(authControllerProvider.notifier).clearError(),
                      ),
                      const SizedBox(height: AppSpacing.sm),
                      AppButton(
                        label: widget.isReleaseMode
                            ? l10n.viewSupportInfoLabel
                            : l10n.viewErrorLogsAndServerSettings,
                        icon: widget.isReleaseMode ? Icons.help_outline : Icons.bug_report_outlined,
                        variant: AppButtonVariant.secondary,
                        compact: true,
                        fullWidth: true,
                        onPressed: () =>
                            openCustomerDiagnostics(context, isReleaseMode: widget.isReleaseMode),
                      ),
                      const SizedBox(height: AppSpacing.lg),
                    ],
                    if (!config.isWhiteLabelLocked) ...<Widget>[
                      AppTextField(
                        fieldKey: const ValueKey<String>('vela-login-shop-code-field'),
                        label: l10n.shopCodeLabel,
                        hintText: l10n.shopCodeHint,
                        controller: _shopCodeController,
                        enabled: !isBusy,
                        normalizeMyanmarDigits: true,
                        textInputAction: TextInputAction.next,
                        inputFormatters: <TextInputFormatter>[
                          FilteringTextInputFormatter.allow(RegExp(r'[A-Za-z0-9_-]')),
                          LengthLimitingTextInputFormatter(32),
                        ],
                        prefixIcon: const Icon(Icons.storefront_outlined, size: 20),
                        validator: (value) {
                          final trimmed = normalizeMyanmarDigits(value ?? '').trim();
                          if (!_shopCodePattern.hasMatch(trimmed)) {
                            return l10n.shopCodeInvalidError;
                          }
                          return null;
                        },
                      ),
                      const SizedBox(height: AppSpacing.md),
                    ],
                    AppTextField(
                      fieldKey: const ValueKey<String>('vela-login-phone-field'),
                      label: l10n.phoneNumberLabel,
                      hintText: l10n.phoneNumberHint,
                      controller: _phoneController,
                      enabled: !isBusy,
                      normalizeMyanmarDigits: true,
                      keyboardType: TextInputType.phone,
                      textInputAction: TextInputAction.next,
                      inputFormatters: <TextInputFormatter>[LengthLimitingTextInputFormatter(32)],
                      prefixIcon: const Icon(Icons.phone_outlined, size: 20),
                      autofillHints: const <String>[AutofillHints.telephoneNumber],
                      validator: (value) {
                        final trimmed = normalizeMyanmarDigits(value ?? '').trim();
                        if (trimmed.length < 6 || trimmed.length > 32) {
                          return l10n.phoneInvalidError;
                        }
                        return null;
                      },
                    ),
                    const SizedBox(height: AppSpacing.md),
                    AppTextField(
                      fieldKey: const ValueKey<String>('vela-login-passcode-field'),
                      label: l10n.passcodeLabel,
                      hintText: l10n.passcodeHint,
                      controller: _passcodeController,
                      enabled: !isBusy,
                      isPassword: true,
                      normalizeMyanmarDigits: true,
                      keyboardType: TextInputType.number,
                      textInputAction: TextInputAction.done,
                      inputFormatters: <TextInputFormatter>[
                        FilteringTextInputFormatter.digitsOnly,
                        LengthLimitingTextInputFormatter(12),
                      ],
                      prefixIcon: const Icon(Icons.pin_outlined, size: 20),
                      onFieldSubmitted: (_) => _submit(),
                      validator: (value) {
                        final trimmed = normalizeMyanmarDigits(value ?? '').trim();
                        if (trimmed.length < 6 ||
                            trimmed.length > 12 ||
                            !_passcodePattern.hasMatch(trimmed)) {
                          return l10n.passcodeInvalidError;
                        }
                        return null;
                      },
                    ),
                    const SizedBox(height: AppSpacing.xxl),
                    AppButton(
                      label: l10n.signInCustomerPortal,
                      icon: Icons.arrow_forward_rounded,
                      isLoading: isBusy,
                      fullWidth: true,
                      onPressed: _submit,
                    ),
                    const SizedBox(height: AppSpacing.md),
                    Wrap(
                      alignment: WrapAlignment.center,
                      spacing: AppSpacing.sm,
                      runSpacing: AppSpacing.xs,
                      children: <Widget>[
                        AppButton(
                          label: l10n.howToGetAccessLabel,
                          icon: Icons.help_outline_rounded,
                          variant: AppButtonVariant.ghost,
                          compact: true,
                          onPressed: () => showHowToGetAccessSheet(context),
                        ),
                        AppButton(
                          label: l10n.privacyAndLegalLabel,
                          icon: Icons.shield_outlined,
                          variant: AppButtonVariant.ghost,
                          compact: true,
                          onPressed: () => openCustomerLegal(context),
                        ),
                      ],
                    ),
                    if (!widget.isReleaseMode) ...<Widget>[
                      const SizedBox(height: AppSpacing.sm),
                      Center(
                        child: ActionChip(
                          avatar: Icon(
                            Icons.dns_outlined,
                            size: context.velaIcon(15, min: 14, max: 18),
                            color: colors.textSecondary,
                          ),
                          label: Text(
                            Uri.tryParse(config.apiBaseUrl)?.authority.isNotEmpty == true
                                ? Uri.parse(config.apiBaseUrl).authority
                                : config.apiBaseUrl,
                            style: AppTypography.caption(colors.textSecondary),
                          ),
                          materialTapTargetSize: MaterialTapTargetSize.padded,
                          onPressed: () =>
                              openCustomerDiagnostics(context, isReleaseMode: widget.isReleaseMode),
                        ),
                      ),
                    ],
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
