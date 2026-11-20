import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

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
    final theme = Theme.of(context);
    final colors = context.appColors;
    final isBusy = ref.watch(authBusyProvider);
    final actionError = ref.watch(authActionErrorProvider);

    return Scaffold(
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(AppSpacing.lg),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 460),
              child: AppCard(
                padding: const EdgeInsets.all(AppSpacing.xl),
                child: Form(
                  key: _formKey,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Row(
                        children: [
                          Container(
                            width: 48,
                            height: 48,
                            decoration: BoxDecoration(
                              color: colors.primary,
                              borderRadius: BorderRadius.circular(AppRadius.card),
                            ),
                            child: Icon(
                              Icons.storefront_outlined,
                              color: colors.onPrimary,
                              size: 26,
                            ),
                          ),
                          const SizedBox(width: AppSpacing.md),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Semantics(
                                  header: true,
                                  child: Text('Retail ERP', style: theme.textTheme.headlineMedium),
                                ),
                                Text(
                                  _mode == _LoginMode.customer
                                      ? 'Customer Portal Sign In'
                                      : 'Staff Mobile Workspace',
                                  style: theme.textTheme.bodyMedium?.copyWith(
                                    color: colors.textSecondary,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: AppSpacing.xl),
                      SegmentedButton<_LoginMode>(
                        showSelectedIcon: false,
                        style: SegmentedButton.styleFrom(
                          minimumSize: const Size(0, 48),
                          tapTargetSize: MaterialTapTargetSize.padded,
                        ),
                        segments: const [
                          ButtonSegment<_LoginMode>(
                            value: _LoginMode.customer,
                            icon: Icon(Icons.person_outline, size: 18),
                            label: Text('Customer'),
                          ),
                          ButtonSegment<_LoginMode>(
                            value: _LoginMode.staff,
                            icon: Icon(Icons.badge_outlined, size: 18),
                            label: Text('Staff'),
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
                        const SizedBox(height: AppSpacing.lg),
                        AppErrorBanner(
                          message: actionError,
                          onDismiss: () => ref.read(authControllerProvider.notifier).clearError(),
                        ),
                      ],
                      const SizedBox(height: AppSpacing.lg),
                      if (_mode == _LoginMode.customer) ...[
                        AppTextField(
                          label: 'Shop Code',
                          hintText: 'e.g. demo-shop',
                          controller: _tenantSlugController,
                          enabled: !isBusy,
                          prefixIcon: const Icon(Icons.store_outlined),
                          textInputAction: TextInputAction.next,
                          validator: (value) {
                            if (value == null || value.trim().isEmpty) {
                              return 'Shop code is required';
                            }
                            return null;
                          },
                        ),
                        const SizedBox(height: AppSpacing.md),
                        AppTextField(
                          label: 'Phone Number',
                          hintText: '09xxxxxxxxx',
                          controller: _phoneController,
                          enabled: !isBusy,
                          keyboardType: TextInputType.phone,
                          textInputAction: TextInputAction.next,
                          prefixIcon: const Icon(Icons.phone_outlined),
                          autofillHints: const [AutofillHints.telephoneNumber],
                          validator: (value) {
                            final trimmed = value?.trim() ?? '';
                            if (trimmed.length < 6) {
                              return 'Enter a valid phone number';
                            }
                            return null;
                          },
                        ),
                        const SizedBox(height: AppSpacing.md),
                        AppTextField(
                          label: 'Passcode',
                          hintText: 'Enter your customer passcode',
                          controller: _passcodeController,
                          enabled: !isBusy,
                          obscureText: _obscureSecret,
                          keyboardType: TextInputType.number,
                          textInputAction: TextInputAction.done,
                          inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                          prefixIcon: const Icon(Icons.pin_outlined),
                          suffixIcon: IconButton(
                            tooltip: _obscureSecret ? 'Show passcode' : 'Hide passcode',
                            onPressed: () {
                              setState(() {
                                _obscureSecret = !_obscureSecret;
                              });
                            },
                            icon: Icon(
                              _obscureSecret
                                  ? Icons.visibility_outlined
                                  : Icons.visibility_off_outlined,
                            ),
                          ),
                          onFieldSubmitted: (_) => _submit(),
                          validator: (value) {
                            final trimmed = value?.trim() ?? '';
                            if (trimmed.length < 4) {
                              return 'Passcode must be at least 4 digits';
                            }
                            return null;
                          },
                        ),
                      ] else ...[
                        AppTextField(
                          label: 'Work Email',
                          hintText: 'name@company.com',
                          controller: _emailController,
                          enabled: !isBusy,
                          keyboardType: TextInputType.emailAddress,
                          textInputAction: TextInputAction.next,
                          prefixIcon: const Icon(Icons.email_outlined),
                          autofillHints: const [AutofillHints.email],
                          validator: (value) {
                            final trimmed = value?.trim() ?? '';
                            if (trimmed.isEmpty || !trimmed.contains('@')) {
                              return 'Enter a valid work email';
                            }
                            return null;
                          },
                        ),
                        const SizedBox(height: AppSpacing.md),
                        AppTextField(
                          label: 'Password',
                          hintText: 'Enter your staff password',
                          controller: _passwordController,
                          enabled: !isBusy,
                          obscureText: _obscureSecret,
                          textInputAction: TextInputAction.next,
                          prefixIcon: const Icon(Icons.lock_outline),
                          autofillHints: const [AutofillHints.password],
                          suffixIcon: IconButton(
                            tooltip: _obscureSecret ? 'Show password' : 'Hide password',
                            onPressed: () {
                              setState(() {
                                _obscureSecret = !_obscureSecret;
                              });
                            },
                            icon: Icon(
                              _obscureSecret
                                  ? Icons.visibility_outlined
                                  : Icons.visibility_off_outlined,
                            ),
                          ),
                          validator: (value) {
                            if (value == null || value.isEmpty) {
                              return 'Password is required';
                            }
                            return null;
                          },
                        ),
                        const SizedBox(height: AppSpacing.md),
                        AppTextField(
                          label: 'Shop Code (Optional)',
                          hintText: 'Leave blank to choose workspace next',
                          controller: _tenantSlugController,
                          enabled: !isBusy,
                          textInputAction: TextInputAction.done,
                          prefixIcon: const Icon(Icons.store_outlined),
                          onFieldSubmitted: (_) => _submit(),
                        ),
                      ],
                      const SizedBox(height: AppSpacing.xl),
                      AppButton(
                        label: _mode == _LoginMode.customer
                            ? 'Sign In to Customer Portal'
                            : 'Sign In to Staff Mode',
                        icon: Icons.login,
                        isLoading: isBusy,
                        fullWidth: true,
                        onPressed: _submit,
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
