import 'package:flutter/foundation.dart' show kReleaseMode;
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/errors/app_failure.dart';
import '../../../core/format/myanmar_search.dart';
import '../../../core/l10n/app_l10n.dart';
import '../../../core/preferences/preferences_controller.dart';
import '../../../core/preferences/preferences_models.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/theme/app_tokens.dart';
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

  final _formKey = GlobalKey<FormState>();

  final _phoneController = TextEditingController();
  final _passcodeController = TextEditingController();

  bool _obscureSecret = true;

  @override
  void dispose() {
    _phoneController.dispose();
    _passcodeController.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    final form = _formKey.currentState;
    if (form == null || !form.validate()) {
      return;
    }
    FocusScope.of(context).unfocus();
    final normalizedPhone = normalizeMyanmarDigits(_phoneController.text).trim();
    final normalizedPasscode = normalizeMyanmarDigits(_passcodeController.text).trim();
    await ref
        .read(authControllerProvider.notifier)
        .portalLogin(phone: normalizedPhone, passcode: normalizedPasscode);
  }

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final l10n = context.l10n;
    final isMyanmar = context.isMyanmarLocale;
    final activeLocale = ref.watch(preferencesControllerProvider.select((s) => s.locale));
    final isBusy = ref.watch(authBusyProvider);
    final actionFailure = ref.watch(authActionFailureProvider);
    final actionError = ref.watch(authActionErrorProvider);
    final resolvedActionError = actionFailure != null
        ? actionFailure.localizedMessage(l10n, fallback: l10n.authFailedFallback)
        : (actionError == AppL10n.en.authFailedFallback ? l10n.authFailedFallback : actionError);
    final horizontalPadding = AppBreakpoints.isTabletOrWider(MediaQuery.sizeOf(context).width)
        ? AppSpacing.xxl
        : AppSpacing.md;

    return Scaffold(
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: EdgeInsets.symmetric(horizontal: horizontalPadding, vertical: AppSpacing.md),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 440),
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
                    const SizedBox(height: AppSpacing.lg),
                    Column(
                      mainAxisSize: MainAxisSize.min,
                      children: <Widget>[
                        ExcludeSemantics(
                          child: Container(
                            width: 52,
                            height: 52,
                            decoration: BoxDecoration(
                              color: colors.accentSoft,
                              border: Border.all(color: colors.accentSoftBorder, width: 1),
                              borderRadius: BorderRadius.circular(AppRadius.lg),
                            ),
                            child: Icon(Icons.storefront_rounded, color: colors.accent, size: 26),
                          ),
                        ),
                        const SizedBox(height: AppSpacing.md),
                        Semantics(
                          header: true,
                          child: Text(
                            l10n.appTitle,
                            textAlign: TextAlign.center,
                            style: AppTypography.withMyanmarSafety(
                              AppTypography.pageTitle(colors.textPrimary, myanmar: isMyanmar),
                            ),
                          ),
                        ),
                        const SizedBox(height: AppSpacing.xs),
                        Text(
                          l10n.customerPortalSignIn,
                          textAlign: TextAlign.center,
                          style: AppTypography.withMyanmarSafety(
                            AppTypography.subsectionTitle(colors.textSecondary, myanmar: isMyanmar),
                          ),
                        ),
                        const SizedBox(height: AppSpacing.xs),
                        Text(
                          l10n.loginBrandSubtitle,
                          textAlign: TextAlign.center,
                          style: AppTypography.withMyanmarSafety(
                            AppTypography.caption(colors.textMuted, myanmar: isMyanmar),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: AppSpacing.lg),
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
                            showDiagnosticsSheet(context, isReleaseMode: widget.isReleaseMode),
                      ),
                      const SizedBox(height: AppSpacing.md),
                    ],
                    AppCard(
                      padding: const EdgeInsets.all(AppSpacing.lg),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        mainAxisSize: MainAxisSize.min,
                        children: <Widget>[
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
                            prefixIcon: const Icon(Icons.phone_outlined, size: 18),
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
                            prefixIcon: const Icon(Icons.pin_outlined, size: 18),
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
                                size: 18,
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
                          const SizedBox(height: AppSpacing.lg),
                          AppButton(
                            label: l10n.signInCustomerPortal,
                            isLoading: isBusy,
                            fullWidth: true,
                            onPressed: _submit,
                          ),
                        ],
                      ),
                    ),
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
