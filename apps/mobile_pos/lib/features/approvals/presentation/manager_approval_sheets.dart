import 'dart:async';

import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart';

import '../../../core/network/pos_api_client.dart';
import '../domain/approval_models.dart';
import '../domain/approval_repository.dart';

final RegExp _pinPattern = RegExp(r'^\d{6,8}$');

/// Displays an opaque Material 3 bottom sheet to collect a single-use Manager PIN
/// approval token bound to [action] and [binding].
Future<ManagerApprovalResult?> showManagerPinApprovalSheet({
  required BuildContext context,
  required ApprovalRepository repository,
  required String branchId,
  required ManagerApprovalAction action,
  required Map<String, String> binding,
  String? title,
  String? subtitle,
  String? initialReason,
  bool isMyanmar = false,
}) {
  return showModalBottomSheet<ManagerApprovalResult>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    sheetAnimationStyle: AppMotion.sheetAnimationStyle(context),
    builder: (sheetCtx) => ManagerPinApprovalSheet(
      repository: repository,
      branchId: branchId,
      action: action,
      binding: binding,
      title: title,
      subtitle: subtitle,
      initialReason: initialReason,
      isMyanmar: isMyanmar,
    ),
  );
}

/// Displays an opaque Material 3 bottom sheet to request a cart-bound Discount Override
/// token via either Manager PIN or Manager Email + Password.
Future<DiscountOverrideResult?> showDiscountOverrideSheet({
  required BuildContext context,
  required ApprovalRepository repository,
  required String branchId,
  required String customerId,
  required List<DiscountOverrideLineInput> items,
  String? saleId,
  InvoiceDiscountPayload? invoiceDiscount,
  String? summaryLabel,
  String? initialReason,
  bool isMyanmar = false,
}) {
  return showModalBottomSheet<DiscountOverrideResult>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    sheetAnimationStyle: AppMotion.sheetAnimationStyle(context),
    builder: (sheetCtx) => DiscountOverrideSheet(
      repository: repository,
      branchId: branchId,
      customerId: customerId,
      items: items,
      saleId: saleId,
      invoiceDiscount: invoiceDiscount,
      summaryLabel: summaryLabel,
      initialReason: initialReason,
      isMyanmar: isMyanmar,
    ),
  );
}

class ManagerPinApprovalSheet extends StatefulWidget {
  const ManagerPinApprovalSheet({
    super.key,
    required this.repository,
    required this.branchId,
    required this.action,
    required this.binding,
    this.title,
    this.subtitle,
    this.initialReason,
    this.isMyanmar = false,
  });

  final ApprovalRepository repository;
  final String branchId;
  final ManagerApprovalAction action;
  final Map<String, String> binding;
  final String? title;
  final String? subtitle;
  final String? initialReason;
  final bool isMyanmar;

  @override
  State<ManagerPinApprovalSheet> createState() => _ManagerPinApprovalSheetState();
}

class _ManagerPinApprovalSheetState extends State<ManagerPinApprovalSheet> {
  late final TextEditingController _reasonController;
  final TextEditingController _pinController = TextEditingController();

  List<ApproverOption> _approvers = const <ApproverOption>[];
  String? _selectedMembershipId;
  bool _loadingApprovers = true;
  bool _submitting = false;
  bool _obscurePin = true;
  String? _errorMessage;

  @override
  void initState() {
    super.initState();
    _reasonController = TextEditingController(text: widget.initialReason ?? '');
    Future<void>.microtask(_loadApprovers);
  }

  @override
  void dispose() {
    _reasonController.dispose();
    _pinController.dispose();
    super.dispose();
  }

  Future<void> _loadApprovers() async {
    setState(() {
      _loadingApprovers = true;
      _errorMessage = null;
    });
    try {
      final rows = await widget.repository.listEligibleApprovers(
        branchId: widget.branchId,
        action: widget.action.apiValue,
      );
      if (!mounted) return;
      setState(() {
        _approvers = rows;
        _selectedMembershipId = rows.isNotEmpty ? rows.first.membershipId : null;
        _loadingApprovers = false;
      });
    } on PosApiException catch (err) {
      if (!mounted) return;
      setState(() {
        _loadingApprovers = false;
        _errorMessage = err.message;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _loadingApprovers = false;
        _errorMessage = widget.isMyanmar
            ? 'ခွင့်ပြုနိုင်သော မန်နေဂျာစာရင်း ရယူမရပါ။'
            : 'Unable to load eligible approvers.';
      });
    }
  }

  Future<void> _submit() async {
    final isMy = widget.isMyanmar;
    final membershipId = _selectedMembershipId;
    final reason = _reasonController.text.trim();
    final pin = normalizeMyanmarDigits(_pinController.text).trim();

    if (membershipId == null || membershipId.isEmpty) {
      setState(() {
        _errorMessage = isMy ? 'ခွင့်ပြုမည့် မန်နေဂျာ ရွေးချယ်ပါ။' : 'Select an eligible manager.';
      });
      return;
    }
    if (reason.length < 3) {
      setState(() {
        _errorMessage = isMy
            ? 'အကြောင်းပြချက် အနည်းဆုံး စာလုံး ၃ လုံး ထည့်ပါ။'
            : 'Reason must be at least 3 characters.';
      });
      return;
    }
    if (!_pinPattern.hasMatch(pin)) {
      setState(() {
        _errorMessage = isMy
            ? 'မန်နေဂျာ PIN သည် ဂဏန်း ၆ မှ ၈ လုံး ဖြစ်ရမည်။'
            : 'Manager PIN must be 6 to 8 digits.';
      });
      return;
    }

    setState(() {
      _submitting = true;
      _errorMessage = null;
    });

    try {
      final result = await widget.repository.requestManagerApproval(
        action: widget.action,
        branchId: widget.branchId,
        binding: widget.binding,
        approverMembershipId: membershipId,
        approverPin: pin,
        reason: reason,
      );
      if (!mounted) return;
      unawaited(HapticFeedback.mediumImpact());
      Navigator.of(context).pop(result);
    } on PosApiException catch (err) {
      if (!mounted) return;
      _pinController.clear();
      setState(() {
        _submitting = false;
        _errorMessage = err.message;
      });
    } catch (_) {
      if (!mounted) return;
      _pinController.clear();
      setState(() {
        _submitting = false;
        _errorMessage = isMy
            ? 'မန်နေဂျာ ခွင့်ပြုချက် မအောင်မြင်ပါ။'
            : 'Manager approval failed. Please check the PIN and try again.';
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final isMy = widget.isMyanmar;
    final bottomInset = MediaQuery.viewInsetsOf(context).bottom;

    return Padding(
      padding: EdgeInsets.only(bottom: bottomInset),
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(
          AppSpacing.lg,
          AppSpacing.md,
          AppSpacing.lg,
          AppSpacing.xl,
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: <Widget>[
            _SheetDragHandle(color: colors.border),
            const SizedBox(height: AppSpacing.md),
            Row(
              children: <Widget>[
                Container(
                  width: 40,
                  height: 40,
                  decoration: BoxDecoration(color: colors.warningSoft, shape: BoxShape.circle),
                  child: Icon(Icons.verified_user_outlined, color: colors.warning, size: 22),
                ),
                const SizedBox(width: AppSpacing.md),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: <Widget>[
                      Text(
                        widget.title ??
                            (isMy
                                ? 'မန်နေဂျာ ခွင့်ပြုချက်'
                                : 'Manager Approval · ${widget.action.label}'),
                        style: AppTypography.sectionTitle(colors.textPrimary, myanmar: isMy),
                      ),
                      if (widget.subtitle != null && widget.subtitle!.trim().isNotEmpty)
                        Text(
                          widget.subtitle!.trim(),
                          style: AppTypography.caption(colors.textSecondary, myanmar: isMy),
                        ),
                    ],
                  ),
                ),
                IconButton(
                  key: const ValueKey<String>('approval-close-button'),
                  constraints: const BoxConstraints(
                    minWidth: AppTouchTarget.minSize,
                    minHeight: AppTouchTarget.minSize,
                  ),
                  onPressed: _submitting ? null : () => Navigator.of(context).pop(),
                  icon: const Icon(Icons.close_rounded),
                  tooltip: isMy ? 'ပိတ်ရန်' : 'Close',
                ),
              ],
            ),
            const SizedBox(height: AppSpacing.lg),
            if (_errorMessage != null) ...<Widget>[
              _InlineBanner(message: _errorMessage!, isError: true, isMyanmar: isMy),
              const SizedBox(height: AppSpacing.md),
            ],
            Text(
              isMy ? 'ခွင့်ပြုမည့် မန်နေဂျာ' : 'Eligible Approver',
              style: AppTypography.label(colors.textSecondary, myanmar: isMy),
            ),
            const SizedBox(height: AppSpacing.sm),
            _ApproverPickerSection(
              approvers: _approvers,
              selectedMembershipId: _selectedMembershipId,
              isLoading: _loadingApprovers,
              isMyanmar: isMy,
              onRetry: _loadApprovers,
              onSelect: (id) => setState(() => _selectedMembershipId = id),
            ),
            const SizedBox(height: AppSpacing.md),
            TextField(
              key: const ValueKey<String>('approval-reason-input'),
              controller: _reasonController,
              enabled: !_submitting,
              maxLength: 500,
              minLines: 1,
              maxLines: 2,
              textInputAction: TextInputAction.next,
              decoration: InputDecoration(
                labelText: isMy ? 'အကြောင်းပြချက် (အနည်းဆုံး ၃ လုံး)' : 'Reason (min 3 chars)',
                hintText: isMy ? 'ဥပမာ - နေ့လယ်ပိုင်း ငွေထည့်သွင်းခြင်း' : 'e.g. Safe cash drop',
                counterText: '',
              ),
            ),
            const SizedBox(height: AppSpacing.md),
            TextField(
              key: const ValueKey<String>('approval-pin-input'),
              controller: _pinController,
              enabled: !_submitting,
              obscureText: _obscurePin,
              keyboardType: TextInputType.number,
              maxLength: 8,
              textInputAction: TextInputAction.done,
              onSubmitted: (_) => _submit(),
              decoration: InputDecoration(
                labelText: isMy ? 'မန်နေဂျာ PIN (၆–၈ လုံး)' : 'Manager PIN (6–8 digits)',
                counterText: '',
                prefixIcon: const Icon(Icons.pin_outlined),
                suffixIcon: IconButton(
                  constraints: const BoxConstraints(
                    minWidth: AppTouchTarget.minSize,
                    minHeight: AppTouchTarget.minSize,
                  ),
                  onPressed: () => setState(() => _obscurePin = !_obscurePin),
                  icon: Icon(
                    _obscurePin ? Icons.visibility_outlined : Icons.visibility_off_outlined,
                  ),
                ),
              ),
            ),
            const SizedBox(height: AppSpacing.lg),
            Row(
              children: <Widget>[
                Expanded(
                  child: SizedBox(
                    height: AppTouchTarget.minSize,
                    child: OutlinedButton(
                      key: const ValueKey<String>('approval-cancel-button'),
                      onPressed: _submitting ? null : () => Navigator.of(context).pop(),
                      style: OutlinedButton.styleFrom(shape: AppRadius.pillShape),
                      child: Text(isMy ? 'မလုပ်တော့ပါ' : 'Cancel'),
                    ),
                  ),
                ),
                const SizedBox(width: AppSpacing.md),
                Expanded(
                  flex: 2,
                  child: SizedBox(
                    height: AppTouchTarget.minSize,
                    child: FilledButton(
                      key: const ValueKey<String>('approval-submit-button'),
                      onPressed: (_submitting || _loadingApprovers || _approvers.isEmpty)
                          ? null
                          : _submit,
                      style: FilledButton.styleFrom(
                        backgroundColor: colors.primary,
                        foregroundColor: colors.onPrimary,
                        shape: AppRadius.pillShape,
                      ),
                      child: _submitting
                          ? SizedBox(
                              width: 20,
                              height: 20,
                              child: CircularProgressIndicator(
                                strokeWidth: 2,
                                color: colors.onPrimary,
                              ),
                            )
                          : Text(isMy ? 'အတည်ပြု ခွင့်ပြုမည်' : 'Authorize Action'),
                    ),
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

enum _DiscountAuthMode { pin, password }

class DiscountOverrideSheet extends StatefulWidget {
  const DiscountOverrideSheet({
    super.key,
    required this.repository,
    required this.branchId,
    required this.customerId,
    required this.items,
    this.saleId,
    this.invoiceDiscount,
    this.summaryLabel,
    this.initialReason,
    this.isMyanmar = false,
  });

  final ApprovalRepository repository;
  final String branchId;
  final String customerId;
  final List<DiscountOverrideLineInput> items;
  final String? saleId;
  final InvoiceDiscountPayload? invoiceDiscount;
  final String? summaryLabel;
  final String? initialReason;
  final bool isMyanmar;

  @override
  State<DiscountOverrideSheet> createState() => _DiscountOverrideSheetState();
}

class _DiscountOverrideSheetState extends State<DiscountOverrideSheet> {
  late final TextEditingController _reasonController;
  final TextEditingController _pinController = TextEditingController();
  final TextEditingController _emailController = TextEditingController();
  final TextEditingController _passwordController = TextEditingController();

  _DiscountAuthMode _mode = _DiscountAuthMode.pin;
  List<ApproverOption> _approvers = const <ApproverOption>[];
  String? _selectedMembershipId;
  bool _loadingApprovers = true;
  bool _submitting = false;
  bool _obscureSecret = true;
  String? _errorMessage;

  @override
  void initState() {
    super.initState();
    _reasonController = TextEditingController(text: widget.initialReason ?? '');
    Future<void>.microtask(_loadApprovers);
  }

  @override
  void dispose() {
    _reasonController.dispose();
    _pinController.dispose();
    _emailController.dispose();
    _passwordController.dispose();
    super.dispose();
  }

  Future<void> _loadApprovers() async {
    setState(() {
      _loadingApprovers = true;
      _errorMessage = null;
    });
    try {
      final rows = await widget.repository.listEligibleApprovers(
        branchId: widget.branchId,
        action: 'DISCOUNT_OVERRIDE',
      );
      if (!mounted) return;
      setState(() {
        _approvers = rows;
        _selectedMembershipId = rows.isNotEmpty ? rows.first.membershipId : null;
        _loadingApprovers = false;
      });
    } on PosApiException catch (err) {
      if (!mounted) return;
      setState(() {
        _loadingApprovers = false;
        _errorMessage = err.message;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _loadingApprovers = false;
        _errorMessage = widget.isMyanmar
            ? 'မန်နေဂျာစာရင်း ရယူမရပါ။'
            : 'Unable to load eligible approvers.';
      });
    }
  }

  Future<void> _submit() async {
    final isMy = widget.isMyanmar;
    final reason = _reasonController.text.trim();
    if (reason.length < 3) {
      setState(() {
        _errorMessage = isMy
            ? 'အကြောင်းပြချက် အနည်းဆုံး စာလုံး ၃ လုံး ထည့်ပါ။'
            : 'Reason must be at least 3 characters.';
      });
      return;
    }

    late final DiscountOverrideRequest request;
    if (_mode == _DiscountAuthMode.pin) {
      final membershipId = _selectedMembershipId;
      final pin = normalizeMyanmarDigits(_pinController.text).trim();
      if (membershipId == null || membershipId.isEmpty) {
        setState(() {
          _errorMessage = isMy
              ? 'ခွင့်ပြုမည့် မန်နေဂျာ ရွေးချယ်ပါ။'
              : 'Select an eligible manager.';
        });
        return;
      }
      if (!_pinPattern.hasMatch(pin)) {
        setState(() {
          _errorMessage = isMy
              ? 'မန်နေဂျာ PIN သည် ဂဏန်း ၆ မှ ၈ လုံး ဖြစ်ရမည်။'
              : 'Manager PIN must be 6 to 8 digits.';
        });
        return;
      }
      request = DiscountOverrideRequest(
        branchId: widget.branchId,
        customerId: widget.customerId,
        saleId: widget.saleId,
        invoiceDiscount: widget.invoiceDiscount,
        items: widget.items,
        reason: reason,
        approverMembershipId: membershipId,
        approverPin: pin,
      );
    } else {
      final email = _emailController.text.trim();
      final password = _passwordController.text;
      if (email.isEmpty || !email.contains('@')) {
        setState(() {
          _errorMessage = isMy ? 'မှန်ကန်သော အီးမေးလ် ထည့်ပါ။' : 'Enter a valid manager email.';
        });
        return;
      }
      if (password.length < 8) {
        setState(() {
          _errorMessage = isMy
              ? 'စကားဝှက် အနည်းဆုံး ၈ လုံး ရှိရမည်။'
              : 'Password must be at least 8 characters.';
        });
        return;
      }
      request = DiscountOverrideRequest(
        branchId: widget.branchId,
        customerId: widget.customerId,
        saleId: widget.saleId,
        invoiceDiscount: widget.invoiceDiscount,
        items: widget.items,
        reason: reason,
        approverEmail: email,
        approverPassword: password,
      );
    }

    setState(() {
      _submitting = true;
      _errorMessage = null;
    });

    try {
      final result = await widget.repository.requestDiscountOverride(request);
      if (!mounted) return;
      unawaited(HapticFeedback.mediumImpact());
      Navigator.of(context).pop(result);
    } on PosApiException catch (err) {
      if (!mounted) return;
      _pinController.clear();
      _passwordController.clear();
      setState(() {
        _submitting = false;
        _errorMessage = err.message;
      });
    } catch (_) {
      if (!mounted) return;
      _pinController.clear();
      _passwordController.clear();
      setState(() {
        _submitting = false;
        _errorMessage = isMy
            ? 'လျှော့ဈေး ခွင့်ပြုချက် မအောင်မြင်ပါ။'
            : 'Discount override failed. Please verify credentials and try again.';
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final isMy = widget.isMyanmar;
    final bottomInset = MediaQuery.viewInsetsOf(context).bottom;

    return Padding(
      padding: EdgeInsets.only(bottom: bottomInset),
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(
          AppSpacing.lg,
          AppSpacing.md,
          AppSpacing.lg,
          AppSpacing.xl,
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: <Widget>[
            _SheetDragHandle(color: colors.border),
            const SizedBox(height: AppSpacing.md),
            Row(
              children: <Widget>[
                Container(
                  width: 40,
                  height: 40,
                  decoration: BoxDecoration(color: colors.accentSoft, shape: BoxShape.circle),
                  child: Icon(Icons.percent_rounded, color: colors.accent, size: 22),
                ),
                const SizedBox(width: AppSpacing.md),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: <Widget>[
                      Text(
                        isMy ? 'လျှော့ဈေး ခွင့်ပြုချက် တောင်းခံရန်' : 'Discount Override Approval',
                        style: AppTypography.sectionTitle(colors.textPrimary, myanmar: isMy),
                      ),
                      if (widget.summaryLabel != null && widget.summaryLabel!.trim().isNotEmpty)
                        Text(
                          widget.summaryLabel!.trim(),
                          style: AppTypography.caption(colors.textSecondary, myanmar: isMy),
                        ),
                    ],
                  ),
                ),
                IconButton(
                  key: const ValueKey<String>('discount-override-close-button'),
                  constraints: const BoxConstraints(
                    minWidth: AppTouchTarget.minSize,
                    minHeight: AppTouchTarget.minSize,
                  ),
                  onPressed: _submitting ? null : () => Navigator.of(context).pop(),
                  icon: const Icon(Icons.close_rounded),
                ),
              ],
            ),
            const SizedBox(height: AppSpacing.md),
            SegmentedButton<_DiscountAuthMode>(
              key: const ValueKey<String>('discount-override-mode-toggle'),
              segments: <ButtonSegment<_DiscountAuthMode>>[
                ButtonSegment<_DiscountAuthMode>(
                  value: _DiscountAuthMode.pin,
                  icon: const Icon(Icons.pin_outlined),
                  label: Text(isMy ? 'မန်နေဂျာ PIN' : 'Manager PIN'),
                ),
                ButtonSegment<_DiscountAuthMode>(
                  value: _DiscountAuthMode.password,
                  icon: const Icon(Icons.mail_outline_rounded),
                  label: Text(isMy ? 'အီးမေးလ် + စကားဝှက်' : 'Email & Password'),
                ),
              ],
              selected: <_DiscountAuthMode>{_mode},
              onSelectionChanged: _submitting
                  ? null
                  : (selection) {
                      setState(() {
                        _mode = selection.first;
                        _errorMessage = null;
                      });
                    },
            ),
            const SizedBox(height: AppSpacing.md),
            if (_errorMessage != null) ...<Widget>[
              _InlineBanner(message: _errorMessage!, isError: true, isMyanmar: isMy),
              const SizedBox(height: AppSpacing.md),
            ],
            if (_mode == _DiscountAuthMode.pin) ...<Widget>[
              Text(
                isMy ? 'ခွင့်ပြုမည့် မန်နေဂျာ' : 'Eligible Manager',
                style: AppTypography.label(colors.textSecondary, myanmar: isMy),
              ),
              const SizedBox(height: AppSpacing.sm),
              _ApproverPickerSection(
                approvers: _approvers,
                selectedMembershipId: _selectedMembershipId,
                isLoading: _loadingApprovers,
                isMyanmar: isMy,
                onRetry: _loadApprovers,
                onSelect: (id) => setState(() => _selectedMembershipId = id),
              ),
              const SizedBox(height: AppSpacing.md),
              TextField(
                key: const ValueKey<String>('discount-override-pin-input'),
                controller: _pinController,
                enabled: !_submitting,
                obscureText: _obscureSecret,
                keyboardType: TextInputType.number,
                maxLength: 8,
                decoration: InputDecoration(
                  labelText: isMy ? 'မန်နေဂျာ PIN (၆–၈ လုံး)' : 'Manager PIN (6–8 digits)',
                  counterText: '',
                  prefixIcon: const Icon(Icons.pin_outlined),
                  suffixIcon: IconButton(
                    constraints: const BoxConstraints(
                      minWidth: AppTouchTarget.minSize,
                      minHeight: AppTouchTarget.minSize,
                    ),
                    onPressed: () => setState(() => _obscureSecret = !_obscureSecret),
                    icon: Icon(
                      _obscureSecret ? Icons.visibility_outlined : Icons.visibility_off_outlined,
                    ),
                  ),
                ),
              ),
            ] else ...<Widget>[
              TextField(
                key: const ValueKey<String>('discount-override-email-input'),
                controller: _emailController,
                enabled: !_submitting,
                keyboardType: TextInputType.emailAddress,
                textInputAction: TextInputAction.next,
                decoration: InputDecoration(
                  labelText: isMy ? 'မန်နေဂျာ အီးမေးလ်' : 'Manager Email',
                  prefixIcon: const Icon(Icons.mail_outline_rounded),
                ),
              ),
              const SizedBox(height: AppSpacing.md),
              TextField(
                key: const ValueKey<String>('discount-override-password-input'),
                controller: _passwordController,
                enabled: !_submitting,
                obscureText: _obscureSecret,
                textInputAction: TextInputAction.next,
                decoration: InputDecoration(
                  labelText: isMy ? 'စကားဝှက်' : 'Manager Password',
                  prefixIcon: const Icon(Icons.lock_outline_rounded),
                  suffixIcon: IconButton(
                    constraints: const BoxConstraints(
                      minWidth: AppTouchTarget.minSize,
                      minHeight: AppTouchTarget.minSize,
                    ),
                    onPressed: () => setState(() => _obscureSecret = !_obscureSecret),
                    icon: Icon(
                      _obscureSecret ? Icons.visibility_outlined : Icons.visibility_off_outlined,
                    ),
                  ),
                ),
              ),
            ],
            const SizedBox(height: AppSpacing.md),
            TextField(
              key: const ValueKey<String>('discount-override-reason-input'),
              controller: _reasonController,
              enabled: !_submitting,
              maxLength: 500,
              minLines: 1,
              maxLines: 2,
              textInputAction: TextInputAction.done,
              onSubmitted: (_) => _submit(),
              decoration: InputDecoration(
                labelText: isMy ? 'လျှော့ဈေး အကြောင်းပြချက်' : 'Discount Override Reason',
                hintText: isMy
                    ? 'ဥပမာ - ကန်ထရိုက်တာ အစုလိုက်ဝယ်ယူမှု'
                    : 'e.g. Contractor bulk order',
                counterText: '',
              ),
            ),
            const SizedBox(height: AppSpacing.lg),
            Row(
              children: <Widget>[
                Expanded(
                  child: SizedBox(
                    height: AppTouchTarget.minSize,
                    child: OutlinedButton(
                      key: const ValueKey<String>('discount-override-cancel-button'),
                      onPressed: _submitting ? null : () => Navigator.of(context).pop(),
                      style: OutlinedButton.styleFrom(shape: AppRadius.pillShape),
                      child: Text(isMy ? 'မလုပ်တော့ပါ' : 'Cancel'),
                    ),
                  ),
                ),
                const SizedBox(width: AppSpacing.md),
                Expanded(
                  flex: 2,
                  child: SizedBox(
                    height: AppTouchTarget.minSize,
                    child: FilledButton(
                      key: const ValueKey<String>('discount-override-submit-button'),
                      onPressed: _submitting ? null : _submit,
                      style: FilledButton.styleFrom(
                        backgroundColor: colors.primary,
                        foregroundColor: colors.onPrimary,
                        shape: AppRadius.pillShape,
                      ),
                      child: _submitting
                          ? SizedBox(
                              width: 20,
                              height: 20,
                              child: CircularProgressIndicator(
                                strokeWidth: 2,
                                color: colors.onPrimary,
                              ),
                            )
                          : Text(isMy ? 'လျှော့ဈေး ခွင့်ပြုမည်' : 'Approve Discount'),
                    ),
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class _ApproverPickerSection extends StatelessWidget {
  const _ApproverPickerSection({
    required this.approvers,
    required this.selectedMembershipId,
    required this.isLoading,
    required this.isMyanmar,
    required this.onRetry,
    required this.onSelect,
  });

  final List<ApproverOption> approvers;
  final String? selectedMembershipId;
  final bool isLoading;
  final bool isMyanmar;
  final VoidCallback onRetry;
  final ValueChanged<String> onSelect;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    if (isLoading) {
      return const Padding(
        padding: EdgeInsets.symmetric(vertical: AppSpacing.md),
        child: Center(child: CircularProgressIndicator(strokeWidth: 2.5)),
      );
    }
    if (approvers.isEmpty) {
      return Container(
        padding: const EdgeInsets.all(AppSpacing.md),
        decoration: BoxDecoration(
          color: colors.surfaceSubtle,
          borderRadius: BorderRadius.circular(AppRadius.control),
        ),
        child: Row(
          children: <Widget>[
            Icon(Icons.info_outline_rounded, color: colors.textSecondary, size: 20),
            const SizedBox(width: AppSpacing.sm),
            Expanded(
              child: Text(
                isMyanmar
                    ? 'POS PIN သတ်မှတ်ထားသော မန်နေဂျာ မတွေ့ပါ။'
                    : 'No managers with active POS PINs found for this branch.',
                style: AppTypography.caption(colors.textSecondary, myanmar: isMyanmar),
              ),
            ),
            TextButton(onPressed: onRetry, child: Text(isMyanmar ? 'ပြန်စစ်' : 'Retry')),
          ],
        ),
      );
    }
    return Wrap(
      spacing: AppSpacing.sm,
      runSpacing: AppSpacing.sm,
      children: approvers
          .map((approver) {
            final selected = approver.membershipId == selectedMembershipId;
            return ChoiceChip(
              key: ValueKey<String>('approver-chip-${approver.membershipId}'),
              selected: selected,
              materialTapTargetSize: MaterialTapTargetSize.padded,
              avatar: Icon(
                selected ? Icons.check_circle_rounded : Icons.person_outline_rounded,
                size: 18,
                color: selected ? colors.accent : colors.textSecondary,
              ),
              label: Text(approver.displayName),
              onSelected: (_) => onSelect(approver.membershipId),
            );
          })
          .toList(growable: false),
    );
  }
}

class _SheetDragHandle extends StatelessWidget {
  const _SheetDragHandle({required this.color});

  final Color color;

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Container(
        width: 36,
        height: 4,
        decoration: BoxDecoration(
          color: color,
          borderRadius: BorderRadius.circular(AppRadius.pill),
        ),
      ),
    );
  }
}

class _InlineBanner extends StatelessWidget {
  const _InlineBanner({required this.message, required this.isError, required this.isMyanmar});

  final String message;
  final bool isError;
  final bool isMyanmar;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final bg = isError ? colors.dangerSoft : colors.successSoft;
    final fg = isError ? colors.danger : colors.success;
    final border = isError ? colors.dangerBorder : colors.successBorder;
    return Container(
      padding: const EdgeInsets.all(AppSpacing.md),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(AppRadius.control),
        border: Border.all(color: border),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Icon(
            isError ? Icons.error_outline_rounded : Icons.check_circle_outline_rounded,
            color: fg,
            size: 20,
          ),
          const SizedBox(width: AppSpacing.sm),
          Expanded(
            child: Text(message, style: AppTypography.body(fg, myanmar: isMyanmar)),
          ),
        ],
      ),
    );
  }
}
