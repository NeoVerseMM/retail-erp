import 'package:flutter/foundation.dart' show kReleaseMode;
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/errors/app_failure.dart';
import '../../../core/l10n/app_l10n.dart';
import '../../../core/preferences/preferences_controller.dart';
import '../../../core/preferences/preferences_models.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../core/widgets/app_widgets.dart';
import 'auth_controller.dart';

class LoginScreen extends ConsumerStatefulWidget {
  const LoginScreen({super.key, this.isReleaseMode = kReleaseMode});

  final bool isReleaseMode;

  @override
  ConsumerState<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends ConsumerState<LoginScreen> {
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
    await ref
        .read(authControllerProvider.notifier)
        .portalLogin(phone: _phoneController.text, passcode: _passcodeController.text);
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
                  children: [
                    Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Container(
                          width: 48,
                          height: 48,
                          decoration: BoxDecoration(
                            color: colors.accentSoft,
                            border: Border.all(color: colors.accentSoftBorder),
                            borderRadius: BorderRadius.circular(AppRadius.lg),
                          ),
                          child: Icon(Icons.storefront_outlined, color: colors.accent, size: 24),
                        ),
                        const SizedBox(width: AppSpacing.md),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Semantics(
                                header: true,
                                child: Text(
                                  l10n.appTitle,
                                  style: AppTypography.withMyanmarSafety(
                                    AppTypography.pageTitle(colors.textPrimary, myanmar: isMyanmar),
                                  ),
                                ),
                              ),
                              const SizedBox(height: 1),
                              Text(
                                l10n.customerPortalSignIn,
                                style: AppTypography.withMyanmarSafety(
                                  AppTypography.subsectionTitle(
                                    colors.textSecondary,
                                    myanmar: isMyanmar,
                                  ),
                                ),
                              ),
                              const SizedBox(height: 1),
                              Text(
                                l10n.loginBrandSubtitle,
                                style: AppTypography.withMyanmarSafety(
                                  AppTypography.helperText(colors.textMuted, myanmar: isMyanmar),
                                ),
                              ),
                            ],
                          ),
                        ),
                        PreferencesAppBarButton(isReleaseMode: widget.isReleaseMode),
                      ],
                    ),
                    const SizedBox(height: AppSpacing.sm),
                    Wrap(
                      spacing: 6,
                      runSpacing: AppSpacing.xs,
                      children: [
                        ChoiceChip(
                          tooltip: l10n.languageEnglish,
                          avatar: Icon(
                            activeLocale == AppLocaleCode.en
                                ? Icons.check_circle
                                : Icons.translate_outlined,
                            size: 16,
                            color: activeLocale == AppLocaleCode.en
                                ? colors.accent
                                : colors.textSecondary,
                          ),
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
                          materialTapTargetSize: MaterialTapTargetSize.padded,
                          onSelected: isBusy
                              ? null
                              : (_) => ref
                                    .read(preferencesControllerProvider.notifier)
                                    .updatePreferences(locale: AppLocaleCode.en),
                        ),
                        ChoiceChip(
                          tooltip: l10n.languageMyanmar,
                          avatar: Icon(
                            activeLocale == AppLocaleCode.my
                                ? Icons.check_circle
                                : Icons.translate_outlined,
                            size: 16,
                            color: activeLocale == AppLocaleCode.my
                                ? colors.accent
                                : colors.textSecondary,
                          ),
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
                          materialTapTargetSize: MaterialTapTargetSize.padded,
                          onSelected: isBusy
                              ? null
                              : (_) => ref
                                    .read(preferencesControllerProvider.notifier)
                                    .updatePreferences(locale: AppLocaleCode.my),
                        ),
                      ],
                    ),
                    if (resolvedActionError != null && resolvedActionError.isNotEmpty) ...[
                      const SizedBox(height: AppSpacing.sm),
                      AppErrorBanner(
                        message: resolvedActionError,
                        requestId: extractErrorRequestId(actionFailure),
                        onDismiss: () => ref.read(authControllerProvider.notifier).clearError(),
                      ),
                      const SizedBox(height: 6),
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
                    ],
                    const SizedBox(height: AppSpacing.sm),
                    AppCard(
                      padding: const EdgeInsets.all(14),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          AppTextField(
                            label: l10n.phoneNumberLabel,
                            hintText: l10n.phoneNumberHint,
                            controller: _phoneController,
                            enabled: !isBusy,
                            keyboardType: TextInputType.phone,
                            textInputAction: TextInputAction.next,
                            prefixIcon: const Icon(Icons.phone_outlined, size: 18),
                            autofillHints: const [AutofillHints.telephoneNumber],
                            validator: (value) {
                              final trimmed = value?.trim() ?? '';
                              if (trimmed.length < 6) {
                                return l10n.phoneInvalidError;
                              }
                              return null;
                            },
                          ),
                          const SizedBox(height: 10),
                          AppTextField(
                            label: l10n.passcodeLabel,
                            hintText: l10n.passcodeHint,
                            controller: _passcodeController,
                            enabled: !isBusy,
                            obscureText: _obscureSecret,
                            keyboardType: TextInputType.number,
                            textInputAction: TextInputAction.done,
                            inputFormatters: [FilteringTextInputFormatter.digitsOnly],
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
                              final trimmed = value?.trim() ?? '';
                              if (trimmed.length < 6) {
                                return l10n.passcodeInvalidError;
                              }
                              return null;
                            },
                          ),
                          const SizedBox(height: AppSpacing.md),
                          AppButton(
                            label: l10n.signInCustomerPortal,
                            icon: Icons.login,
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
