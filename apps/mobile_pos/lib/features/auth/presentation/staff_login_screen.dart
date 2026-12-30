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
  bool _obscurePassword = true;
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
    final isDark = Theme.of(context).brightness == Brightness.dark;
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
                vertical: responsive.pagePadding,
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
                          child: Wrap(
                            spacing: AppSpacing.sm,
                            runSpacing: AppSpacing.xs,
                            children: <Widget>[
                              ChoiceChip(
                                label: Text(
                                  'EN',
                                  style: AppTypography.label(
                                    !isMy ? colors.accent : colors.textPrimary,
                                  ),
                                ),
                                selected: !isMy,
                                showCheckmark: false,
                                materialTapTargetSize: MaterialTapTargetSize.padded,
                                onSelected: isBusy
                                    ? null
                                    : (_) => ref
                                          .read(posPreferencesProvider.notifier)
                                          .setLocale(AppLocaleCode.en),
                              ),
                              ChoiceChip(
                                label: Text(
                                  'မြန်မာ',
                                  style: AppTypography.withMyanmarSafety(
                                    AppTypography.label(
                                      isMy ? colors.accent : colors.textPrimary,
                                      myanmar: true,
                                    ),
                                  ),
                                ),
                                selected: isMy,
                                showCheckmark: false,
                                materialTapTargetSize: MaterialTapTargetSize.padded,
                                onSelected: isBusy
                                    ? null
                                    : (_) => ref
                                          .read(posPreferencesProvider.notifier)
                                          .setLocale(AppLocaleCode.my),
                              ),
                            ],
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
                    SizedBox(height: responsive.sectionGap + 4),
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: <Widget>[
                        PosBrandMark(size: responsive.isCompactPhone ? 58 : 68),
                        SizedBox(height: responsive.spacing(AppSpacing.lg)),
                        Text(
                          'Vela POS',
                          style: AppTypography.pageTitle(
                            colors.textPrimary,
                            myanmar: isMy,
                          ).copyWith(fontSize: responsive.fontSize(24, min: 20, max: 28)),
                        ),
                        const SizedBox(height: AppSpacing.xs),
                        Text(
                          isMy ? 'ဝန်ထမ်း POS ဝင်ရောက်ရန်' : 'Staff Register Sign In',
                          style: AppTypography.subsectionTitle(
                            colors.textSecondary,
                            myanmar: isMy,
                          ).copyWith(fontSize: responsive.fontSize(15, min: 13.5, max: 18)),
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
                    SizedBox(height: responsive.sectionGap + 4),
                    if (errorMessage != null && errorMessage.isNotEmpty) ...<Widget>[
                      Container(
                        padding: const EdgeInsets.all(AppSpacing.md),
                        decoration: BoxDecoration(
                          color: colors.dangerSoft,
                          borderRadius: BorderRadius.circular(AppRadius.control),
                          border: Border.all(color: colors.dangerBorder),
                        ),
                        child: Row(
                          children: <Widget>[
                            Icon(Icons.error_outline_rounded, color: colors.danger, size: 20),
                            const SizedBox(width: AppSpacing.sm),
                            Expanded(
                              child: Text(
                                errorMessage,
                                style: AppTypography.caption(colors.danger, myanmar: isMy),
                              ),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(height: AppSpacing.lg),
                    ],
                    TextFormField(
                      key: const ValueKey<String>('pos-domain-field'),
                      controller: _domainController,
                      enabled: !isBusy,
                      textCapitalization: TextCapitalization.characters,
                      textInputAction: TextInputAction.next,
                      decoration: InputDecoration(
                        labelText: isMy ? 'ဆိုင်ကုဒ် (Domain Code)' : 'Shop Domain Code',
                        hintText: 'DUWUNSTAR',
                        prefixIcon: const Icon(Icons.storefront_outlined, size: 20),
                      ),
                      validator: (value) {
                        final cleaned = (value ?? '').trim();
                        if (cleaned.length < 2) {
                          return isMy ? 'ဆိုင်ကုဒ် ထည့်သွင်းပါ' : 'Enter your shop domain code';
                        }
                        return null;
                      },
                    ),
                    const SizedBox(height: AppSpacing.md),
                    TextFormField(
                      key: const ValueKey<String>('pos-email-field'),
                      controller: _emailController,
                      enabled: !isBusy,
                      keyboardType: TextInputType.emailAddress,
                      autocorrect: false,
                      textInputAction: TextInputAction.next,
                      decoration: InputDecoration(
                        labelText: isMy ? 'ဝန်ထမ်း အီးမေးလ်' : 'Staff Email',
                        hintText: 'cashier@duwunstar.com',
                        prefixIcon: const Icon(Icons.mail_outline_rounded, size: 20),
                      ),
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
                    const SizedBox(height: AppSpacing.md),
                    TextFormField(
                      key: const ValueKey<String>('pos-password-field'),
                      controller: _passwordController,
                      enabled: !isBusy,
                      obscureText: _obscurePassword,
                      textInputAction: _showMfa ? TextInputAction.next : TextInputAction.done,
                      onFieldSubmitted: (_) {
                        if (!_showMfa) _submit();
                      },
                      decoration: InputDecoration(
                        labelText: isMy ? 'စကားဝှက်' : 'Password',
                        prefixIcon: const Icon(Icons.lock_outline_rounded, size: 20),
                        suffixIcon: IconButton(
                          tooltip: _obscurePassword ? 'Show password' : 'Hide password',
                          constraints: const BoxConstraints(
                            minWidth: AppTouchTarget.minSize,
                            minHeight: AppTouchTarget.minSize,
                          ),
                          onPressed: () => setState(() => _obscurePassword = !_obscurePassword),
                          icon: Icon(
                            _obscurePassword
                                ? Icons.visibility_outlined
                                : Icons.visibility_off_outlined,
                            size: 20,
                          ),
                        ),
                      ),
                      validator: (value) {
                        if ((value ?? '').length < 6) {
                          return isMy
                              ? 'စကားဝှက် အနည်းဆုံး ၆ လုံး ထည့်ပါ'
                              : 'Enter your password (at least 6 characters)';
                        }
                        return null;
                      },
                    ),
                    const SizedBox(height: AppSpacing.xs),
                    Align(
                      alignment: Alignment.centerLeft,
                      child: TextButton.icon(
                        onPressed: isBusy ? null : () => setState(() => _showMfa = !_showMfa),
                        style: TextButton.styleFrom(
                          minimumSize: const Size(AppTouchTarget.minSize, AppTouchTarget.minSize),
                        ),
                        icon: Icon(
                          _showMfa ? Icons.expand_less_rounded : Icons.security_rounded,
                          size: 18,
                        ),
                        label: Text(
                          _showMfa
                              ? (isMy ? 'MFA ကုဒ် ဝှက်မည်' : 'Hide authenticator code')
                              : (isMy ? 'MFA ကုဒ် ရှိပါသလား?' : 'Have a 6-digit MFA code?'),
                        ),
                      ),
                    ),
                    if (_showMfa) ...<Widget>[
                      TextFormField(
                        key: const ValueKey<String>('pos-mfa-field'),
                        controller: _mfaController,
                        enabled: !isBusy,
                        keyboardType: TextInputType.number,
                        textInputAction: TextInputAction.done,
                        onFieldSubmitted: (_) => _submit(),
                        decoration: InputDecoration(
                          labelText: isMy ? 'MFA ၆ လုံးကုဒ်' : '6-Digit MFA Code',
                          hintText: '123456',
                          prefixIcon: const Icon(Icons.pin_outlined, size: 20),
                        ),
                      ),
                      const SizedBox(height: AppSpacing.md),
                    ],
                    const SizedBox(height: AppSpacing.lg),
                    DecoratedBox(
                      decoration: BoxDecoration(
                        borderRadius: BorderRadius.circular(AppRadius.pill),
                        boxShadow: isDark
                            ? null
                            : <BoxShadow>[
                                BoxShadow(
                                  color: colors.primary.withValues(alpha: 0.24),
                                  blurRadius: 18,
                                  offset: const Offset(0, 8),
                                ),
                              ],
                      ),
                      child: FilledButton.icon(
                        key: const ValueKey<String>('pos-login-button'),
                        onPressed: isBusy ? null : _submit,
                        style: FilledButton.styleFrom(
                          minimumSize: const Size.fromHeight(52),
                          shape: AppRadius.pillShape,
                          elevation: 0,
                        ),
                        icon: isBusy
                            ? const SizedBox(
                                width: 18,
                                height: 18,
                                child: CircularProgressIndicator(
                                  strokeWidth: 2,
                                  color: Colors.white,
                                ),
                              )
                            : const Icon(Icons.arrow_forward_rounded, size: 20),
                        label: Text(
                          isMy ? 'POS ကောင်တာ ဝင်ရောက်မည်' : 'Sign In to Register',
                          style: AppTypography.buttonLabel(colors.onPrimary, myanmar: isMy),
                        ),
                      ),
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
