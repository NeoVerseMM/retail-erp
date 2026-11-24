import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/l10n/app_l10n.dart';
import '../../../core/preferences/preferences_controller.dart';
import '../../../core/preferences/preferences_models.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../core/widgets/app_widgets.dart';
import 'auth_controller.dart';

enum _LoginMode { customer, staff }

class LoginScreen extends ConsumerStatefulWidget {
  const LoginScreen({super.key});

  @override
  ConsumerState<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends ConsumerState<LoginScreen> {
  final _formKey = GlobalKey<FormState>();

  final _tenantSlugController = TextEditingController();
  final _phoneController = TextEditingController();
  final _passcodeController = TextEditingController();
  final _emailController = TextEditingController();
  final _passwordController = TextEditingController();

  _LoginMode _mode = _LoginMode.customer;
  bool _obscureSecret = true;

  @override
  void dispose() {
    _tenantSlugController.dispose();
    _phoneController.dispose();
    _passcodeController.dispose();
    _emailController.dispose();
    _passwordController.dispose();
    super.dispose();
  }

  void _switchMode(_LoginMode mode) {
    if (_mode == mode) {
      return;
    }
    ref.read(authControllerProvider.notifier).clearError();
    setState(() {
      _mode = mode;
      _obscureSecret = true;
    });
  }

  Future<void> _submit() async {
    final form = _formKey.currentState;
    if (form == null || !form.validate()) {
      return;
    }
    FocusScope.of(context).unfocus();
    final controller = ref.read(authControllerProvider.notifier);

    if (_mode == _LoginMode.customer) {
      await controller.portalLogin(
        tenantSlug: _tenantSlugController.text,
        phone: _phoneController.text,
        passcode: _passcodeController.text,
      );
      return;
    }

    final slug = _tenantSlugController.text.trim();
    await controller.staffLogin(
      email: _emailController.text,
      password: _passwordController.text,
      tenantSlug: slug.isEmpty ? null : slug,
    );
  }

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final l10n = context.l10n;
    final isMyanmar = context.isMyanmarLocale;
    final activeLocale = ref.watch(preferencesControllerProvider.select((s) => s.locale));
    final isBusy = ref.watch(authBusyProvider);
    final actionError = ref.watch(authActionErrorProvider);

    return Scaffold(
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: AppSpacing.md),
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
                                _mode == _LoginMode.customer
                                    ? l10n.customerPortalSignIn
                                    : l10n.staffMobileWorkspace,
                                style: AppTypography.withMyanmarSafety(
                                  AppTypography.bodyStrong(colors.accent, myanmar: isMyanmar),
                                ),
                              ),
                              const SizedBox(height: 1),
                              Text(
                                l10n.loginBrandSubtitle,
                                style: AppTypography.withMyanmarSafety(
                                  AppTypography.caption(colors.textMuted, myanmar: isMyanmar),
                                ),
                              ),
                            ],
                          ),
                        ),
                        const PreferencesAppBarButton(),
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
                    const SizedBox(height: AppSpacing.sm),
                    SegmentedButton<_LoginMode>(
                      showSelectedIcon: false,
                      style: SegmentedButton.styleFrom(
                        minimumSize: const Size(0, 44),
                        tapTargetSize: MaterialTapTargetSize.padded,
                      ),
                      segments: [
                        ButtonSegment<_LoginMode>(
                          value: _LoginMode.customer,
                          icon: const Icon(Icons.person_outline, size: 18),
                          label: Text(l10n.customerRoleTab),
                        ),
                        ButtonSegment<_LoginMode>(
                          value: _LoginMode.staff,
                          icon: const Icon(Icons.badge_outlined, size: 18),
                          label: Text(l10n.staffRoleTab),
                        ),
                      ],
                      selected: <_LoginMode>{_mode},
                      onSelectionChanged: isBusy
                          ? null
                          : (selection) {
                              if (selection.isNotEmpty) {
                                _switchMode(selection.first);
                              }
                            },
                    ),
                    if (actionError != null && actionError.isNotEmpty) ...[
                      const SizedBox(height: AppSpacing.sm),
                      AppErrorBanner(
                        message: actionError,
                        onDismiss: () => ref.read(authControllerProvider.notifier).clearError(),
                      ),
                      const SizedBox(height: 6),
                      AppButton(
                        label: l10n.viewErrorLogsAndServerSettings,
                        icon: Icons.bug_report_outlined,
                        variant: AppButtonVariant.secondary,
                        compact: true,
                        fullWidth: true,
                        onPressed: () => showDiagnosticsSheet(context),
                      ),
                    ],
                    const SizedBox(height: AppSpacing.sm),
                    AppCard(
                      padding: const EdgeInsets.all(14),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          if (_mode == _LoginMode.customer) ...[
                            AppTextField(
                              label: l10n.shopCodeLabel,
                              hintText: l10n.shopCodeHint,
                              controller: _tenantSlugController,
                              enabled: !isBusy,
                              prefixIcon: const Icon(Icons.store_outlined, size: 18),
                              textInputAction: TextInputAction.next,
                              validator: (value) {
                                if (value == null || value.trim().isEmpty) {
                                  return l10n.shopCodeRequired;
                                }
                                return null;
                              },
                            ),
                            const SizedBox(height: 10),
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
                                if (trimmed.length < 4) {
                                  return l10n.passcodeInvalidError;
                                }
                                return null;
                              },
                            ),
                          ] else ...[
                            AppTextField(
                              label: l10n.workEmailLabel,
                              hintText: l10n.workEmailHint,
                              controller: _emailController,
                              enabled: !isBusy,
                              keyboardType: TextInputType.emailAddress,
                              textInputAction: TextInputAction.next,
                              prefixIcon: const Icon(Icons.email_outlined, size: 18),
                              autofillHints: const [AutofillHints.email],
                              validator: (value) {
                                final trimmed = value?.trim() ?? '';
                                if (trimmed.isEmpty || !trimmed.contains('@')) {
                                  return l10n.workEmailInvalidError;
                                }
                                return null;
                              },
                            ),
                            const SizedBox(height: 10),
                            AppTextField(
                              label: l10n.passwordLabel,
                              hintText: l10n.passwordHint,
                              controller: _passwordController,
                              enabled: !isBusy,
                              obscureText: _obscureSecret,
                              textInputAction: TextInputAction.next,
                              prefixIcon: const Icon(Icons.lock_outline, size: 18),
                              autofillHints: const [AutofillHints.password],
                              suffixIcon: IconButton(
                                tooltip: _obscureSecret
                                    ? l10n.showPasswordTooltip
                                    : l10n.hidePasswordTooltip,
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
                              validator: (value) {
                                if (value == null || value.isEmpty) {
                                  return l10n.passwordRequiredError;
                                }
                                return null;
                              },
                            ),
                            const SizedBox(height: 10),
                            AppTextField(
                              label: l10n.shopCodeOptionalLabel,
                              hintText: l10n.shopCodeOptionalHint,
                              controller: _tenantSlugController,
                              enabled: !isBusy,
                              textInputAction: TextInputAction.done,
                              prefixIcon: const Icon(Icons.store_outlined, size: 18),
                              onFieldSubmitted: (_) => _submit(),
                            ),
                          ],
                          const SizedBox(height: AppSpacing.md),
                          AppButton(
                            label: _mode == _LoginMode.customer
                                ? l10n.signInCustomerPortal
                                : l10n.signInStaffMode,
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
