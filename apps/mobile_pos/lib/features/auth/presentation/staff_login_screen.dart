import 'package:flutter/foundation.dart' show kReleaseMode;
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart';

import '../../../core/config/pos_server_url_controller.dart';
import '../../../core/preferences/pos_preferences_controller.dart';
import '../../../core/widgets/pos_brand_mark.dart';
import 'staff_auth_controller.dart';

class StaffLoginScreen extends ConsumerStatefulWidget {
  const StaffLoginScreen({super.key});

  @override
  ConsumerState<StaffLoginScreen> createState() => _StaffLoginScreenState();
}

class _StaffLoginScreenState extends ConsumerState<StaffLoginScreen> {
  final _formKey = GlobalKey<FormState>();
  late final TextEditingController _domainController;
  final _emailController = TextEditingController();
  final _passwordController = TextEditingController();
  final _mfaController = TextEditingController();
  bool _showMfa = false;

  @override
  void initState() {
    super.initState();
    final defaultCode = ref.read(posAppConfigProvider).defaultDomainCode;
    _domainController = TextEditingController(text: defaultCode);
  }

  @override
  void dispose() {
    _domainController.dispose();
    _emailController.dispose();
    _passwordController.dispose();
    _mfaController.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!(_formKey.currentState?.validate() ?? false)) {
      return;
    }
    FocusScope.of(context).unfocus();
    final mfaRaw = normalizeMyanmarDigits(_mfaController.text.trim());
    await ref
        .read(staffAuthControllerProvider.notifier)
        .login(
          domainCode: _domainController.text.trim().toUpperCase(),
          email: _emailController.text.trim(),
          password: _passwordController.text,
          mfaCode: mfaRaw.isEmpty ? null : mfaRaw,
        );
  }

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final responsive = context.velaResponsive;
    final prefs = ref.watch(posPreferencesProvider);
    final isMy = prefs.locale == AppLocaleCode.my;
    final isBusy = ref.watch(staffAuthBusyProvider);
    final errorMessage = ref.watch(staffAuthErrorProvider);
    final activeServerUrl = ref.watch(posAppConfigProvider).apiBaseUrl;
    final serverAuthority = Uri.tryParse(activeServerUrl)?.authority;

    return Scaffold(
      backgroundColor: colors.canvas,
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: EdgeInsets.zero,
            child: VelaResponsiveContainer(
              maxWidth: VelaConstants.maxDialogWidth,
              padding: EdgeInsets.symmetric(
                horizontal: responsive.isCompactPhone ? AppSpacing.lg : AppSpacing.xl,
                vertical: AppSpacing.md,
              ),
              child: Form(
                key: _formKey,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: <Widget>[
                    Row(
                      crossAxisAlignment: CrossAxisAlignment.center,
                      children: <Widget>[
                        Expanded(
                          child: Align(
                            alignment: AlignmentDirectional.centerStart,
                            child: VelaSegmentedControl<AppLocaleCode>(
                              key: const ValueKey<String>('pos-login-locale-toggle'),
                              expand: false,
                              isMyanmar: isMy,
                              selectedValue: prefs.locale,
                              options: const <VelaSegmentOption<AppLocaleCode>>[
                                VelaSegmentOption<AppLocaleCode>(
                                  value: AppLocaleCode.en,
                                  label: 'EN',
                                ),
                                VelaSegmentOption<AppLocaleCode>(
                                  value: AppLocaleCode.my,
                                  label: 'မြန်မာ',
                                ),
                              ],
                              onChanged: isBusy
                                  ? null
                                  : (next) =>
                                        ref.read(posPreferencesProvider.notifier).setLocale(next),
                            ),
                          ),
                        ),
                        const SizedBox(width: AppSpacing.sm),
                        IconButton(
                          tooltip: 'Switch theme',
                          constraints: const BoxConstraints(
                            minWidth: AppTouchTarget.minSize,
                            minHeight: AppTouchTarget.minSize,
                          ),
                          padding: EdgeInsets.zero,
                          onPressed: () {
                            final next = switch (prefs.themeMode) {
                              AppThemePreference.light => AppThemePreference.dark,
                              AppThemePreference.dark => AppThemePreference.system,
                              AppThemePreference.system => AppThemePreference.light,
                            };
                            ref.read(posPreferencesProvider.notifier).setThemeMode(next);
                          },
                          icon: Container(
                            width: 40,
                            height: 40,
                            decoration: BoxDecoration(
                              color: colors.surface,
                              shape: BoxShape.circle,
                              border: Border.all(color: colors.border, width: 1),
                            ),
                            alignment: Alignment.center,
                            child: Icon(
                              switch (prefs.themeMode) {
                                AppThemePreference.light => Icons.light_mode_outlined,
                                AppThemePreference.dark => Icons.dark_mode_outlined,
                                AppThemePreference.system => Icons.brightness_auto_outlined,
                              },
                              size: responsive.iconSize(20),
                              color: colors.textPrimary,
                            ),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: AppSpacing.md),
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: <Widget>[
                        PosBrandMark(size: responsive.isCompactPhone ? 48 : 54),
                        const SizedBox(height: AppSpacing.sm),
                        Text(
                          'Vela POS',
                          style: AppTypography.pageTitle(
                            colors.textPrimary,
                            myanmar: isMy,
                          ).copyWith(fontSize: responsive.fontSize(22, min: 19, max: 26)),
                        ),
                        const SizedBox(height: 2),
                        Text(
                          isMy ? 'ဝန်ထမ်း POS ဝင်ရောက်ရန်' : 'Staff Register Sign In',
                          style: AppTypography.subsectionTitle(
                            colors.textSecondary,
                            myanmar: isMy,
                          ).copyWith(fontSize: responsive.fontSize(14.5, min: 13, max: 17)),
                        ),
                        const SizedBox(height: 2),
                        Text(
                          isMy
                              ? 'အွန်လိုင်းနှင့် အော့ဖ်လိုင်း အရောင်းကောင်တာ၊ လက်ကျန်စစ်နှင့် ပရင်တာ'
                              : 'Online & offline checkout, stock lookup & thermal receipts',
                          style: AppTypography.caption(colors.textMuted, myanmar: isMy),
                        ),
                      ],
                    ),
                    const SizedBox(height: AppSpacing.md),
                    if (errorMessage != null && errorMessage.isNotEmpty) ...<Widget>[
                      VelaAlert(
                        key: const ValueKey<String>('pos-login-error-alert'),
                        title: isMy ? 'ဝင်ရောက်မှု မအောင်မြင်ပါ' : 'Sign In Failed',
                        description: errorMessage,
                        tone: VelaStatusTone.danger,
                        isMyanmar: isMy,
                      ),
                      const SizedBox(height: AppSpacing.md),
                    ],
                    VelaTextField(
                      fieldKey: const ValueKey<String>('pos-domain-field'),
                      controller: _domainController,
                      enabled: !isBusy,
                      label: isMy ? 'ဆိုင်ကုဒ် (Domain Code)' : 'Shop Domain Code',
                      hintText: 'DUWUNSTAR',
                      prefixIcon: Icons.storefront_outlined,
                      textInputAction: TextInputAction.next,
                      isMyanmar: isMy,
                      validator: (value) {
                        final cleaned = (value ?? '').trim();
                        if (cleaned.length < 2) {
                          return isMy ? 'ဆိုင်ကုဒ် ထည့်သွင်းပါ' : 'Enter your shop domain code';
                        }
                        return null;
                      },
                    ),
                    const SizedBox(height: AppSpacing.xs),
                    VelaTextField(
                      fieldKey: const ValueKey<String>('pos-email-field'),
                      controller: _emailController,
                      enabled: !isBusy,
                      label: isMy ? 'ဝန်ထမ်း အီးမေးလ်' : 'Staff Email',
                      hintText: 'cashier@duwunstar.com',
                      prefixIcon: Icons.mail_outline_rounded,
                      keyboardType: TextInputType.emailAddress,
                      textInputAction: TextInputAction.next,
                      isMyanmar: isMy,
                      validator: (value) {
                        final cleaned = (value ?? '').trim();
                        if (cleaned.isEmpty || !cleaned.contains('@')) {
                          return isMy
                              ? 'မှန်ကန်သော အီးမေးလ် ထည့်သွင်းပါ'
                              : 'Enter a valid staff email';
                        }
                        return null;
                      },
                    ),
                    const SizedBox(height: AppSpacing.xs),
                    VelaTextField(
                      fieldKey: const ValueKey<String>('pos-password-field'),
                      controller: _passwordController,
                      enabled: !isBusy,
                      isPassword: true,
                      label: isMy ? 'စကားဝှက်' : 'Password',
                      prefixIcon: Icons.lock_outline_rounded,
                      textInputAction: _showMfa ? TextInputAction.next : TextInputAction.done,
                      isMyanmar: isMy,
                      onSubmitted: (_) {
                        if (!_showMfa) _submit();
                      },
                      validator: (value) {
                        if ((value ?? '').length < 6) {
                          return isMy
                              ? 'စကားဝှက် အနည်းဆုံး ၆ လုံး ထည့်ပါ'
                              : 'Enter your password (at least 6 characters)';
                        }
                        return null;
                      },
                    ),
                    Align(
                      alignment: Alignment.centerLeft,
                      child: VelaButton(
                        label: _showMfa
                            ? (isMy ? 'MFA ကုဒ် ဝှက်မည်' : 'Hide authenticator code')
                            : (isMy ? 'MFA ကုဒ် ရှိပါသလား?' : 'Have a 6-digit MFA code?'),
                        icon: _showMfa ? Icons.expand_less_rounded : Icons.security_rounded,
                        variant: VelaButtonVariant.ghost,
                        size: VelaButtonSize.compact,
                        isMyanmar: isMy,
                        onPressed: isBusy ? null : () => setState(() => _showMfa = !_showMfa),
                      ),
                    ),
                    if (_showMfa) ...<Widget>[
                      const SizedBox(height: AppSpacing.xs),
                      VelaTextField(
                        fieldKey: const ValueKey<String>('pos-mfa-field'),
                        controller: _mfaController,
                        enabled: !isBusy,
                        normalizeMyanmarDigits: true,
                        label: isMy ? 'MFA ၆ လုံးကုဒ်' : '6-Digit MFA Code',
                        hintText: '123456',
                        prefixIcon: Icons.pin_outlined,
                        keyboardType: TextInputType.number,
                        textInputAction: TextInputAction.done,
                        isMyanmar: isMy,
                        onSubmitted: (_) => _submit(),
                      ),
                      const SizedBox(height: AppSpacing.md),
                    ],
                    const SizedBox(height: AppSpacing.lg),
                    VelaButton(
                      key: const ValueKey<String>('pos-login-button'),
                      label: isMy ? 'POS ကောင်တာ ဝင်ရောက်မည်' : 'Sign In to Register',
                      icon: Icons.arrow_forward_rounded,
                      variant: VelaButtonVariant.primary,
                      size: VelaButtonSize.large,
                      fullWidth: true,
                      isLoading: isBusy,
                      isMyanmar: isMy,
                      onPressed: isBusy ? null : _submit,
                    ),
                    const SizedBox(height: AppSpacing.lg),
                    Text(
                      isMy
                          ? 'ဆိုင်ဝန်ထမ်းများအတွက်သာဖြစ်သည်။ Platform Super-Admin များသည် Web Admin Portal မှ ဝင်ရောက်ပါ။'
                          : 'Shop Staff & Cashiers only. Platform Super-Admin accounts must sign in on the Web Admin Portal.',
                      textAlign: TextAlign.center,
                      style: AppTypography.caption(colors.textMuted, myanmar: isMy),
                    ),
                    if (!kReleaseMode) ...<Widget>[
                      const SizedBox(height: AppSpacing.md),
                      Center(
                        child: ActionChip(
                          key: const ValueKey<String>('pos-dev-server-chip'),
                          avatar: Icon(Icons.dns_outlined, size: 15, color: colors.textSecondary),
                          label: Text(
                            (serverAuthority != null && serverAuthority.isNotEmpty)
                                ? serverAuthority
                                : activeServerUrl,
                            style: AppTypography.caption(colors.textSecondary),
                          ),
                          materialTapTargetSize: MaterialTapTargetSize.padded,
                          onPressed: () => showPosDevServerSheet(context),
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
