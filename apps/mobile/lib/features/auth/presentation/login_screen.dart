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

/// Normalizes Unicode Myanmar digits (`၀`–`၉`) to ASCII (`0`–`9`) on input
/// while preserving all other characters and cursor offsets.
class MyanmarDigitsNormalizingFormatter extends TextInputFormatter {
  const MyanmarDigitsNormalizingFormatter();

  @override
  TextEditingValue formatEditUpdate(TextEditingValue oldValue, TextEditingValue newValue) {
    final normalized = normalizeMyanmarDigits(newValue.text);
    if (normalized == newValue.text) {
      return newValue;
    }
    return newValue.copyWith(text: normalized, composing: TextRange.empty);
  }
}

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

  bool _obscureSecret = true;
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
                      crossAxisAlignment: CrossAxisAlignment.center,
                      children: <Widget>[
                        Expanded(
                          child: Wrap(
                            spacing: AppSpacing.sm,
                            runSpacing: AppSpacing.xs,
                            children: <Widget>[
                              ChoiceChip(
                                tooltip: l10n.languageEnglish,
                                label: Text(
                                  'EN',
                                  style: AppTypography.withMyanmarSafety(
                                    AppTypography.label(
                                      activeLocale == AppLocaleCode.en
                                          ? colors.accent
                                          : colors.textPrimary,
                                      myanmar: true,
                                    ),
                                  ),
                                ),
                                selected: activeLocale == AppLocaleCode.en,
                                showCheckmark: false,
                                padding: const EdgeInsets.symmetric(
                                  horizontal: AppSpacing.md,
                                  vertical: 6,
                                ),
                                materialTapTargetSize: MaterialTapTargetSize.padded,
                                onSelected: isBusy
                                    ? null
                                    : (_) => ref
                                          .read(preferencesControllerProvider.notifier)
                                          .updatePreferences(locale: AppLocaleCode.en),
                              ),
                              ChoiceChip(
                                tooltip: isMyanmar ? null : 'Myanmar (မြန်မာ)',
                                label: Text(
                                  'မြန်မာ',
                                  style: AppTypography.withMyanmarSafety(
                                    AppTypography.label(
                                      activeLocale == AppLocaleCode.my
                                          ? colors.accent
                                          : colors.textPrimary,
                                      myanmar: true,
                                    ),
                                  ),
                                ),
                                selected: activeLocale == AppLocaleCode.my,
                                showCheckmark: false,
                                padding: const EdgeInsets.symmetric(
                                  horizontal: AppSpacing.md,
                                  vertical: 6,
                                ),
                                materialTapTargetSize: MaterialTapTargetSize.padded,
                                onSelected: isBusy
                                    ? null
                                    : (_) => ref
                                          .read(preferencesControllerProvider.notifier)
                                          .updatePreferences(locale: AppLocaleCode.my),
                              ),
                            ],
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
                      Semantics(
                        container: true,
                        liveRegion: true,
                        child: Container(
                          padding: const EdgeInsets.all(AppSpacing.md),
                          decoration: BoxDecoration(
                            color: colors.successSoft,
                            borderRadius: BorderRadius.circular(AppRadius.control),
                            border: Border.all(color: colors.successBorder, width: 1),
                          ),
                          child: Row(
                            children: <Widget>[
                              Icon(Icons.check_circle_outline, size: 18, color: colors.success),
                              const SizedBox(width: AppSpacing.sm),
                              Expanded(
                                child: Text(
                                  actionNotice,
                                  style: AppTypography.withMyanmarSafety(
                                    AppTypography.caption(colors.textPrimary, myanmar: isMyanmar),
                                  ),
                                ),
                              ),
                              IconButton(
                                tooltip: l10n.dismissErrorTooltip,
                                constraints: const BoxConstraints(
                                  minWidth: AppTouchTarget.minSize,
                                  minHeight: AppTouchTarget.minSize,
                                ),
                                onPressed: () =>
                                    ref.read(authControllerProvider.notifier).clearNotice(),
                                icon: Icon(Icons.close, size: 18, color: colors.textSecondary),
                              ),
                            ],
                          ),
                        ),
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
                        label: l10n.shopCodeLabel,
                        hintText: l10n.shopCodeHint,
                        controller: _shopCodeController,
                        enabled: !isBusy,
                        textInputAction: TextInputAction.next,
                        inputFormatters: <TextInputFormatter>[
                          const MyanmarDigitsNormalizingFormatter(),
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
                      const SizedBox(height: AppSpacing.lg),
                    ],
                    AppTextField(
                      label: l10n.phoneNumberLabel,
                      hintText: l10n.phoneNumberHint,
                      controller: _phoneController,
                      enabled: !isBusy,
                      keyboardType: TextInputType.phone,
                      textInputAction: TextInputAction.next,
                      inputFormatters: <TextInputFormatter>[
                        const MyanmarDigitsNormalizingFormatter(),
                        LengthLimitingTextInputFormatter(32),
                      ],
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
                    const SizedBox(height: AppSpacing.lg),
                    AppTextField(
                      label: l10n.passcodeLabel,
                      hintText: l10n.passcodeHint,
                      controller: _passcodeController,
                      enabled: !isBusy,
                      obscureText: _obscureSecret,
                      keyboardType: TextInputType.number,
                      textInputAction: TextInputAction.done,
                      inputFormatters: <TextInputFormatter>[
                        const MyanmarDigitsNormalizingFormatter(),
                        FilteringTextInputFormatter.digitsOnly,
                        LengthLimitingTextInputFormatter(12),
                      ],
                      prefixIcon: const Icon(Icons.pin_outlined, size: 20),
                      suffixIcon: IconButton(
                        tooltip: _obscureSecret
                            ? l10n.showPasscodeTooltip
                            : l10n.hidePasscodeTooltip,
                        constraints: const BoxConstraints(
                          minWidth: AppTouchTarget.minSize,
                          minHeight: AppTouchTarget.minSize,
                        ),
                        onPressed: () {
                          setState(() {
                            _obscureSecret = !_obscureSecret;
                          });
                        },
                        icon: Icon(
                          _obscureSecret
                              ? Icons.visibility_outlined
                              : Icons.visibility_off_outlined,
                          size: 20,
                        ),
                      ),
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
