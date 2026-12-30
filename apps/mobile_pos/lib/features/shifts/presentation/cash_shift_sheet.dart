import 'dart:async';

import 'package:decimal/decimal.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import 'package:uuid/uuid.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart';

import '../../approvals/data/remote_approval_repository.dart';
import '../../approvals/domain/approval_models.dart';
import '../../approvals/presentation/manager_approval_sheets.dart';
import '../../auth/domain/staff_auth_models.dart';
import '../domain/shift_models.dart';
import 'shift_controller.dart';

/// Opens the opaque Material 3 Cashier Shift management bottom sheet.
Future<void> showCashShiftSheet({
  required BuildContext context,
  required StaffSession session,
  required String branchId,
  String? boundCashDrawerId,
  bool isMyanmar = false,
}) {
  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    sheetAnimationStyle: AppMotion.sheetAnimationStyle(context),
    builder: (sheetCtx) => CashShiftSheet(
      session: session,
      branchId: branchId,
      boundCashDrawerId: boundCashDrawerId,
      isMyanmar: isMyanmar,
    ),
  );
}

enum _OpenShiftSubPanel { overview, movement, close }

class CashShiftSheet extends ConsumerStatefulWidget {
  const CashShiftSheet({
    super.key,
    required this.session,
    required this.branchId,
    this.boundCashDrawerId,
    this.isMyanmar = false,
    this.fullPage = false,
  });

  final StaffSession session;
  final String branchId;
  final String? boundCashDrawerId;
  final bool isMyanmar;
  final bool fullPage;

  @override
  ConsumerState<CashShiftSheet> createState() => _CashShiftSheetState();
}

class _CashShiftSheetState extends ConsumerState<CashShiftSheet> {
  static const Uuid _uuid = Uuid();

  final TextEditingController _openingFloatController = TextEditingController();
  final TextEditingController _openingNoteController = TextEditingController();
  final TextEditingController _floatOverrideReasonController = TextEditingController();
  final TextEditingController _handoverNoteController = TextEditingController();

  final TextEditingController _movementAmountController = TextEditingController();
  final TextEditingController _movementReasonController = TextEditingController();

  final TextEditingController _closingActualController = TextEditingController();
  final TextEditingController _varianceReasonController = TextEditingController();
  final TextEditingController _closingNoteController = TextEditingController();
  final TextEditingController _designatedFloatController = TextEditingController();

  _OpenShiftSubPanel _panel = _OpenShiftSubPanel.overview;
  CashMovementKind _movementKind = CashMovementKind.otherCashIn;
  ShiftCloseReason _closeReason = ShiftCloseReason.handover;
  String? _lastSuggestedFloatApplied;
  String? _localValidationError;
  String _pendingOpenKey = _uuid.v4();
  String _pendingMovementKey = _uuid.v4();
  String _pendingCloseKey = _uuid.v4();

  @override
  void initState() {
    super.initState();
    Future<void>.microtask(_loadInitial);
  }

  @override
  void dispose() {
    _openingFloatController.dispose();
    _openingNoteController.dispose();
    _floatOverrideReasonController.dispose();
    _handoverNoteController.dispose();
    _movementAmountController.dispose();
    _movementReasonController.dispose();
    _closingActualController.dispose();
    _varianceReasonController.dispose();
    _closingNoteController.dispose();
    _designatedFloatController.dispose();
    super.dispose();
  }

  Future<void> _loadInitial() async {
    await ref
        .read(cashShiftControllerProvider.notifier)
        .loadForBranch(branchId: widget.branchId, cashDrawerId: widget.boundCashDrawerId);
    if (!mounted) return;
    _applyOpeningFloatDefault(ref.read(cashShiftControllerProvider));
  }

  void _applyOpeningFloatDefault(CashShiftState shiftState) {
    final suggested =
        shiftState.openingFloatSuggestion?.suggestedOpeningFloat ??
        shiftState.selectedDrawer?.defaultOpeningFloat;
    if (suggested == null || suggested.trim().isEmpty) return;
    if (_lastSuggestedFloatApplied == suggested && _openingFloatController.text.isNotEmpty) {
      return;
    }
    _lastSuggestedFloatApplied = suggested;
    _openingFloatController.text = suggested;
  }

  Future<void> _handleOpenShift(CashShiftState shiftState) async {
    final isMy = widget.isMyanmar;
    final scale = widget.session.currencyScale;
    final rawFloat = _openingFloatController.text;
    final parsedFloat = ShiftMoneyMath.tryParseForScale(rawFloat, scale);
    if (parsedFloat == null) {
      setState(() {
        _localValidationError = scale == 0
            ? (isMy ? 'ဖွင့်လှစ်ငွေပမာဏ မှန်ကန်စွာ ထည့်ပါ။' : 'Enter a valid whole opening float.')
            : (isMy
                  ? 'ဖွင့်လှစ်ငွေပမာဏ မှန်ကန်စွာ ထည့်ပါ။'
                  : 'Enter a valid opening float (max $scale decimals).');
      });
      return;
    }
    final formattedFloat = ShiftMoneyMath.formatForApi(rawFloat, scale);
    final drawerId = shiftState.selectedDrawerId ?? shiftState.selectedDrawer?.id;
    final handover = shiftState.pendingHandover;
    final suggestion = shiftState.openingFloatSuggestion;

    String? overrideApprovalToken;
    String? floatOverrideReason;

    if (handover == null &&
        ShiftMoneyMath.requiresFloatOverrideReason(
          suggestion: suggestion,
          openingFloatRaw: formattedFloat,
          currencyScale: scale,
        )) {
      floatOverrideReason = _floatOverrideReasonController.text.trim();
      if (floatOverrideReason.length < 3) {
        setState(() {
          _localValidationError = isMy
              ? 'ဖွင့်လှစ်ငွေ ပြောင်းလဲရသည့် အကြောင်းပြချက် ထည့်ပါ။'
              : 'Enter a float override reason (min 3 characters).';
        });
        return;
      }
      if (ShiftMoneyMath.requiresFloatOverrideApproval(
        suggestion: suggestion,
        openingFloatRaw: formattedFloat,
        currencyScale: scale,
        permissions: widget.session.permissions,
      )) {
        if (drawerId == null || drawerId.isEmpty || suggestion == null) return;
        final approval = await showManagerPinApprovalSheet(
          context: context,
          repository: ref.read(approvalRepositoryProvider),
          branchId: widget.branchId,
          action: ManagerApprovalAction.openingFloatOverride,
          binding: <String, String>{
            'branchId': widget.branchId,
            'cashDrawerId': drawerId,
            'suggestedOpeningFloat': suggestion.suggestedOpeningFloat,
            'openingFloat': formattedFloat,
          },
          initialReason: floatOverrideReason,
          isMyanmar: isMy,
        );
        if (approval == null || !mounted) return;
        overrideApprovalToken = approval.approvalToken;
      }
    }

    setState(() => _localValidationError = null);

    final opened = await ref
        .read(cashShiftControllerProvider.notifier)
        .openShift(
          branchId: widget.branchId,
          cashDrawerId: drawerId,
          openingFloatAmount: formattedFloat,
          currencyScale: scale,
          openingNote: _openingNoteController.text.trim(),
          floatOverrideReason: floatOverrideReason,
          overrideApprovalToken: overrideApprovalToken,
          handoverFromSessionId: handover?.sessionId,
          handoverNote: _handoverNoteController.text.trim(),
          idempotencyKey: _pendingOpenKey,
        );
    if (opened != null && mounted) {
      unawaited(HapticFeedback.mediumImpact());
      _pendingOpenKey = _uuid.v4();
      _openingNoteController.clear();
      _floatOverrideReasonController.clear();
      _handoverNoteController.clear();
      setState(() => _panel = _OpenShiftSubPanel.overview);
    }
  }

  Future<void> _handleRecordMovement(CashShiftState shiftState) async {
    final session = shiftState.activeSession;
    if (session == null) return;
    final isMy = widget.isMyanmar;
    final scale = widget.session.currencyScale;

    final parsedAmount = ShiftMoneyMath.tryParseForScale(_movementAmountController.text, scale);
    if (parsedAmount == null || parsedAmount <= Decimal.zero) {
      setState(() {
        _localValidationError = isMy
            ? 'သုညထက်ကြီးသော ငွေပမာဏ ထည့်ပါ။'
            : 'Enter a valid positive amount.';
      });
      return;
    }
    final reason = _movementReasonController.text.trim();
    if (reason.length < 3) {
      setState(() {
        _localValidationError = isMy
            ? 'အကြောင်းပြချက် အနည်းဆုံး စာလုံး ၃ လုံး ထည့်ပါ။'
            : 'Reason must be at least 3 characters.';
      });
      return;
    }

    final formattedAmount = ShiftMoneyMath.formatForApi(_movementAmountController.text, scale);
    String? approvalToken;
    if (_movementKind == CashMovementKind.cashDrop &&
        !widget.session.permissions.contains('cash.session.review')) {
      final approval = await showManagerPinApprovalSheet(
        context: context,
        repository: ref.read(approvalRepositoryProvider),
        branchId: session.branchId,
        action: ManagerApprovalAction.cashDrop,
        binding: <String, String>{'cashierSessionId': session.id, 'amount': formattedAmount},
        subtitle:
            '${MoneyFormatter.formatMoney(formattedAmount, scale: scale, currency: widget.session.defaultCurrency)} · ${session.sessionNumber}',
        initialReason: reason,
        isMyanmar: isMy,
      );
      if (approval == null || !mounted) return;
      approvalToken = approval.approvalToken;
    }

    setState(() => _localValidationError = null);

    final updated = await ref
        .read(cashShiftControllerProvider.notifier)
        .recordCashMovement(
          type: _movementKind,
          amount: formattedAmount,
          currencyScale: scale,
          reason: reason,
          approvalToken: approvalToken,
          idempotencyKey: _pendingMovementKey,
        );
    if (updated != null && mounted) {
      unawaited(HapticFeedback.mediumImpact());
      _pendingMovementKey = _uuid.v4();
      _movementAmountController.clear();
      _movementReasonController.clear();
      setState(() => _panel = _OpenShiftSubPanel.overview);
    }
  }

  Future<void> _handleCloseShift(CashShiftState shiftState) async {
    final isMy = widget.isMyanmar;
    final scale = widget.session.currencyScale;
    final parsedActual = ShiftMoneyMath.tryParseForScale(_closingActualController.text, scale);
    if (parsedActual == null) {
      setState(() {
        _localValidationError = isMy
            ? 'လက်ကျန်ငွေသားပမာဏ မှန်ကန်စွာ ထည့်ပါ။'
            : 'Enter a valid actual closing cash amount.';
      });
      return;
    }
    final formattedActual = ShiftMoneyMath.formatForApi(_closingActualController.text, scale);
    final varianceNeedsReason = ShiftMoneyMath.requiresVarianceReason(
      expectedCash: shiftState.expectedCash,
      actualCash: formattedActual,
      currencyScale: scale,
    );
    final varianceReason = _varianceReasonController.text.trim();
    if (varianceNeedsReason && varianceReason.length < 3) {
      setState(() {
        _localValidationError = isMy
            ? 'ငွေပို/ငွေလို အကြောင်းပြချက် (အနည်းဆုံး ၃ လုံး) ထည့်ပါ။'
            : 'Variance reason (at least 3 characters) is required when cash differs.';
      });
      return;
    }

    if (_closeReason == ShiftCloseReason.endOfDay &&
        _designatedFloatController.text.trim().isNotEmpty) {
      final floatErr = ShiftMoneyMath.validateDesignatedNextFloat(
        designatedRaw: _designatedFloatController.text,
        actualClosingRaw: formattedActual,
        currencyScale: scale,
      );
      if (floatErr != null) {
        setState(() => _localValidationError = floatErr);
        return;
      }
    }

    setState(() => _localValidationError = null);

    final closed = await ref
        .read(cashShiftControllerProvider.notifier)
        .closeShift(
          actualClosingCash: formattedActual,
          currencyScale: scale,
          closeReason: _closeReason,
          varianceReason: varianceNeedsReason ? varianceReason : null,
          closingNote: _closingNoteController.text.trim(),
          designatedNextFloat: _closeReason == ShiftCloseReason.endOfDay
              ? _designatedFloatController.text.trim()
              : null,
          idempotencyKey: _pendingCloseKey,
        );
    if (closed != null && mounted) {
      unawaited(HapticFeedback.mediumImpact());
      _pendingCloseKey = _uuid.v4();
      _closingActualController.clear();
      _varianceReasonController.clear();
      _closingNoteController.clear();
      _designatedFloatController.clear();
      setState(() => _panel = _OpenShiftSubPanel.overview);
      _applyOpeningFloatDefault(ref.read(cashShiftControllerProvider));
    }
  }

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final isMy = widget.isMyanmar;
    final shiftState = ref.watch(cashShiftControllerProvider);
    final bottomInset = MediaQuery.viewInsetsOf(context).bottom;
    final currency = widget.session.defaultCurrency;
    final scale = widget.session.currencyScale;

    final statusPill = shiftState.hasOpenSession
        ? VelaStatusBadge(
            label: isMy ? 'ဆိုင်းဖွင့်ထားသည်' : 'SHIFT OPEN',
            tone: VelaStatusTone.success,
            icon: Icons.check_circle_rounded,
            compact: true,
            isMyanmar: isMy,
          )
        : shiftState.pendingHandover != null
        ? VelaStatusBadge(
            label: isMy ? 'လွှဲပြောင်းရန်ကျန်' : 'HANDOVER PENDING',
            tone: VelaStatusTone.warning,
            icon: Icons.swap_horiz_rounded,
            compact: true,
            isMyanmar: isMy,
          )
        : VelaStatusBadge(
            label: isMy ? 'ဆိုင်းမဖွင့်ရသေးပါ' : 'NO ACTIVE SHIFT',
            tone: VelaStatusTone.neutral,
            icon: Icons.schedule_rounded,
            compact: true,
            isMyanmar: isMy,
          );

    final refreshButton = IconButton(
      key: const ValueKey<String>('shift-refresh-button'),
      constraints: const BoxConstraints(
        minWidth: AppTouchTarget.minSize,
        minHeight: AppTouchTarget.minSize,
      ),
      onPressed: shiftState.isLoading || shiftState.isMutating ? null : _loadInitial,
      icon: const Icon(Icons.refresh_rounded),
      tooltip: isMy ? 'ပြန်လည်စစ်ဆေးမည်' : 'Refresh',
    );

    final coreChildren = <Widget>[
      if (widget.fullPage) ...<Widget>[
        Align(alignment: Alignment.centerLeft, child: statusPill),
        const SizedBox(height: AppSpacing.md),
      ],
      if (_localValidationError != null || shiftState.errorMessage != null) ...<Widget>[
        _ShiftMessageBanner(
          message: _localValidationError ?? shiftState.errorMessage!,
          isError: true,
          isMyanmar: isMy,
        ),
        const SizedBox(height: AppSpacing.md),
      ] else if (shiftState.lastStatusMessage != null) ...<Widget>[
        _ShiftMessageBanner(
          message: shiftState.lastStatusMessage!,
          isError: false,
          isMyanmar: isMy,
        ),
        const SizedBox(height: AppSpacing.md),
      ],
      if (shiftState.isLoading)
        const Column(
          children: <Widget>[
            VelaCardSkeleton(lines: 3),
            SizedBox(height: AppSpacing.md),
            VelaCardSkeleton(lines: 2),
          ],
        )
      else if (shiftState.hasOpenSession)
        _buildActiveShiftSection(context, shiftState, currency, scale)
      else
        _buildOpenShiftSection(context, shiftState, currency, scale),
    ];

    if (widget.fullPage) {
      return Scaffold(
        key: const ValueKey<String>('pos-cash-shift-screen'),
        backgroundColor: colors.canvas,
        appBar: AppBar(
          title: Text(
            isMy ? 'ငွေကိုင်ဆိုင်း စီမံခန့်ခွဲမှု' : 'Cashier Shift',
            style: AppTypography.sectionTitle(colors.textPrimary, myanmar: isMy),
          ),
          actions: <Widget>[refreshButton],
        ),
        body: SafeArea(
          top: false,
          child: SingleChildScrollView(
            child: VelaResponsiveContainer(
              maxWidth: VelaConstants.maxDetailWidth,
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: coreChildren,
              ),
            ),
          ),
        ),
      );
    }

    return Padding(
      padding: EdgeInsets.only(bottom: bottomInset),
      child: ConstrainedBox(
        constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(context).height * 0.9),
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
              Center(
                child: Container(
                  width: 36,
                  height: 4,
                  decoration: BoxDecoration(
                    color: colors.border,
                    borderRadius: BorderRadius.circular(AppRadius.pill),
                  ),
                ),
              ),
              const SizedBox(height: AppSpacing.md),
              Row(
                children: <Widget>[
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: <Widget>[
                        Text(
                          isMy ? 'ငွေကိုင်ဆိုင်း စီမံခန့်ခွဲမှု' : 'Cashier Shift',
                          style: AppTypography.pageTitle(colors.textPrimary, myanmar: isMy),
                        ),
                        const SizedBox(height: AppSpacing.xs),
                        statusPill,
                      ],
                    ),
                  ),
                  refreshButton,
                  IconButton(
                    key: const ValueKey<String>('shift-close-sheet-button'),
                    constraints: const BoxConstraints(
                      minWidth: AppTouchTarget.minSize,
                      minHeight: AppTouchTarget.minSize,
                    ),
                    onPressed: () => Navigator.of(context).pop(),
                    icon: const Icon(Icons.close_rounded),
                    tooltip: isMy ? 'ပိတ်ရန်' : 'Close',
                  ),
                ],
              ),
              const SizedBox(height: AppSpacing.md),
              ...coreChildren,
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildOpenShiftSection(
    BuildContext context,
    CashShiftState shiftState,
    String currency,
    int scale,
  ) {
    final colors = context.appColors;
    final isMy = widget.isMyanmar;
    final handover = shiftState.pendingHandover;
    final occupiedByOther =
        shiftState.activeDrawerSession != null && !shiftState.activeDrawerSession!.isCurrentUser;
    final suggestion = shiftState.openingFloatSuggestion;
    final showOverrideReason =
        handover == null &&
        ShiftMoneyMath.requiresFloatOverrideReason(
          suggestion: suggestion,
          openingFloatRaw: _openingFloatController.text,
          currencyScale: scale,
        );

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        if (shiftState.drawers.length > 1) ...<Widget>[
          Text(
            isMy ? 'ငွေသေတ္တာ ရွေးချယ်ရန်' : 'Cash Drawer',
            style: AppTypography.label(colors.textSecondary, myanmar: isMy),
          ),
          const SizedBox(height: AppSpacing.sm),
          Wrap(
            spacing: AppSpacing.sm,
            runSpacing: AppSpacing.sm,
            children: shiftState.drawers
                .map((drawer) {
                  final selected = drawer.id == shiftState.selectedDrawerId;
                  return ChoiceChip(
                    key: ValueKey<String>('shift-drawer-chip-${drawer.id}'),
                    selected: selected,
                    materialTapTargetSize: MaterialTapTargetSize.padded,
                    label: Text('${drawer.code} · ${drawer.name}'),
                    onSelected: shiftState.isMutating
                        ? null
                        : (_) async {
                            await ref
                                .read(cashShiftControllerProvider.notifier)
                                .selectDrawer(drawer.id);
                            if (mounted) {
                              _lastSuggestedFloatApplied = null;
                              _applyOpeningFloatDefault(ref.read(cashShiftControllerProvider));
                            }
                          },
                  );
                })
                .toList(growable: false),
          ),
          const SizedBox(height: AppSpacing.md),
        ],
        if (occupiedByOther) ...<Widget>[
          VelaAlert(
            title: isMy ? 'အခြားဝန်ထမ်းမှ ဖွင့်ထားသည်' : 'Drawer currently open',
            description: isMy
                ? '${shiftState.activeDrawerSession!.cashierName} (${shiftState.activeDrawerSession!.sessionNumber}) မှ ဤငွေသေတ္တာကို ဖွင့်ထားပါသည်။'
                : 'Drawer is currently open by ${shiftState.activeDrawerSession!.cashierName} (${shiftState.activeDrawerSession!.sessionNumber}). Close or hand over first.',
            tone: VelaStatusTone.warning,
            icon: Icons.lock_clock_outlined,
            isMyanmar: isMy,
          ),
          const SizedBox(height: AppSpacing.md),
        ],
        if (handover != null) ...<Widget>[
          VelaAlert(
            key: const ValueKey<String>('shift-pending-handover-card'),
            title: isMy ? 'လွှဲပြောင်းလက်ခံရန် ဆိုင်းရှိသည်' : 'Pending Shift Handover',
            description:
                '${handover.sessionNumber} · ${handover.cashierName} (${DateFormatter.formatDateTime(handover.closedAt)})',
            tone: VelaStatusTone.warning,
            icon: Icons.swap_horiz_rounded,
            isMyanmar: isMy,
          ),
          const SizedBox(height: AppSpacing.md),
        ],
        if (suggestion != null) ...<Widget>[
          VelaAlert(
            title: isMy
                ? 'အကြံပြု ဖွင့်လှစ်ငွေ: ${MoneyFormatter.formatMoney(suggestion.suggestedOpeningFloat, scale: scale, currency: currency)}'
                : 'Suggested float: ${MoneyFormatter.formatMoney(suggestion.suggestedOpeningFloat, scale: scale, currency: currency)}',
            tone: VelaStatusTone.info,
            icon: Icons.savings_outlined,
            isMyanmar: isMy,
          ),
          const SizedBox(height: AppSpacing.md),
        ],
        VelaTextField(
          fieldKey: const ValueKey<String>('shift-opening-float-input'),
          controller: _openingFloatController,
          enabled: !shiftState.isMutating && !occupiedByOther,
          normalizeMyanmarDigits: true,
          keyboardType: TextInputType.numberWithOptions(decimal: scale > 0),
          label: isMy ? 'ဖွင့်လှစ်ငွေ ($currency)' : 'Opening Float ($currency)',
          prefixText: currency,
          isMyanmar: isMy,
          onChanged: (_) => setState(() => _localValidationError = null),
        ),
        if (showOverrideReason) ...<Widget>[
          const SizedBox(height: AppSpacing.md),
          VelaTextField(
            fieldKey: const ValueKey<String>('shift-float-override-reason-input'),
            controller: _floatOverrideReasonController,
            enabled: !shiftState.isMutating,
            label: isMy ? 'ဖွင့်လှစ်ငွေ ပြောင်းလဲရသည့် အကြောင်းပြချက်' : 'Float Override Reason',
            helperText: isMy
                ? 'မန်နေဂျာ PIN ခွင့်ပြုချက် လိုအပ်နိုင်ပါသည်။'
                : 'Manager PIN approval may be required.',
            isMyanmar: isMy,
          ),
        ],
        if (handover != null) ...<Widget>[
          const SizedBox(height: AppSpacing.md),
          VelaTextField(
            fieldKey: const ValueKey<String>('shift-handover-note-input'),
            controller: _handoverNoteController,
            enabled: !shiftState.isMutating,
            label: isMy ? 'လွှဲပြောင်းမှတ်ချက် (လိုအပ်ပါက)' : 'Handover Note (optional)',
            isMyanmar: isMy,
          ),
        ],
        const SizedBox(height: AppSpacing.md),
        VelaTextField(
          fieldKey: const ValueKey<String>('shift-opening-note-input'),
          controller: _openingNoteController,
          enabled: !shiftState.isMutating && !occupiedByOther,
          label: isMy ? 'ဆိုင်းဖွင့်မှတ်ချက် (လိုအပ်ပါက)' : 'Opening Note (optional)',
          isMyanmar: isMy,
        ),
        const SizedBox(height: AppSpacing.lg),
        VelaButton(
          key: const ValueKey<String>('shift-open-submit-button'),
          label: handover != null
              ? (isMy ? 'လွှဲပြောင်းလက်ခံ၍ ဆိုင်းဖွင့်မည်' : 'Accept Handover & Open Shift')
              : (isMy ? 'ဆိုင်းဖွင့်မည်' : 'Open Shift'),
          icon: Icons.play_circle_outline_rounded,
          variant: VelaButtonVariant.primary,
          size: VelaButtonSize.large,
          fullWidth: true,
          isLoading: shiftState.isMutating,
          isMyanmar: isMy,
          onPressed: (shiftState.isMutating || occupiedByOther)
              ? null
              : () => _handleOpenShift(shiftState),
        ),
      ],
    );
  }

  Widget _buildActiveShiftSection(
    BuildContext context,
    CashShiftState shiftState,
    String currency,
    int scale,
  ) {
    final colors = context.appColors;
    final isMy = widget.isMyanmar;
    final session = shiftState.activeSession!;
    final summary = shiftState.summary;
    final breakdown = summary?.cashBreakdown ?? const SessionCashBreakdown();
    String fmt(String raw) => MoneyFormatter.formatMoney(raw, scale: scale, currency: currency);

    final Decimal netCashInOut =
        MoneyFormatter.parseOrZero(breakdown.totalCashIn) -
        MoneyFormatter.parseOrZero(breakdown.totalCashOut);
    final String netInOutSign = netCashInOut > Decimal.zero
        ? '+'
        : (netCashInOut < Decimal.zero ? '-' : '');
    final String netInOutDisplay = '$netInOutSign${fmt(netCashInOut.abs().toString())}';

    final Decimal? parsedActual = ShiftMoneyMath.tryParseForScale(
      _closingActualController.text,
      scale,
    );
    final Decimal? liveVariance = parsedActual != null
        ? ShiftMoneyMath.calculateVariance(
            expectedCash: shiftState.expectedCash,
            actualCash: parsedActual.toString(),
            currencyScale: scale,
          )
        : null;
    final String varianceDisplay = liveVariance == null
        ? (isMy ? 'မရေတွက်ရသေး' : 'Pending')
        : liveVariance == Decimal.zero
        ? fmt('0')
        : '${liveVariance < Decimal.zero ? '-' : '+'}${fmt(liveVariance.abs().toString())}';
    final VelaStatusTone varianceTone = liveVariance == null
        ? VelaStatusTone.neutral
        : (liveVariance == Decimal.zero
              ? VelaStatusTone.success
              : (liveVariance < Decimal.zero ? VelaStatusTone.danger : VelaStatusTone.warning));

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        Row(
          children: <Widget>[
            Expanded(
              child: Text(
                '${session.sessionNumber} · ${session.cashDrawerName.isNotEmpty ? session.cashDrawerName : session.cashDrawerCode}',
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: AppTypography.caption(colors.textSecondary, myanmar: isMy),
              ),
            ),
            const SizedBox(width: AppSpacing.xs),
            VelaStatusBadge(
              label:
                  '${summary?.salesCount ?? 0} ${isMy ? 'ဘောင်ချာ' : 'sales'} · ${fmt(summary?.salesTotal ?? '0')}',
              tone: VelaStatusTone.info,
              compact: true,
              isMyanmar: isMy,
            ),
          ],
        ),
        const SizedBox(height: AppSpacing.sm),
        VelaSegmentedControl<_OpenShiftSubPanel>(
          key: const ValueKey<String>('shift-panel-selector'),
          isMyanmar: isMy,
          selectedValue: _panel,
          options: <VelaSegmentOption<_OpenShiftSubPanel>>[
            VelaSegmentOption<_OpenShiftSubPanel>(
              value: _OpenShiftSubPanel.overview,
              label: isMy ? 'အသေးစိတ်' : 'Summary',
            ),
            VelaSegmentOption<_OpenShiftSubPanel>(
              value: _OpenShiftSubPanel.movement,
              label: isMy ? 'ငွေသွင်း/ထုတ်' : 'Cash In/Drop',
            ),
            VelaSegmentOption<_OpenShiftSubPanel>(
              value: _OpenShiftSubPanel.close,
              label: isMy ? 'ဆိုင်းပိတ်' : 'Close Shift',
            ),
          ],
          onChanged: (next) {
            setState(() {
              _panel = next;
              _localValidationError = null;
            });
          },
        ),
        const SizedBox(height: AppSpacing.md),
        if (_panel == _OpenShiftSubPanel.overview) ...<Widget>[
          VelaMetricStrip(
            key: const ValueKey<String>('shift-z-summary-metric-strip'),
            isMyanmar: isMy,
            semanticLabel: isMy ? 'ငွေကိုင်ဆိုင်း Z-အနှစ်ချုပ်' : 'Cash Shift Z-Summary',
            items: <VelaMetricItem>[
              VelaMetricItem(
                label: isMy ? 'ဖွင့်လှစ်ငွေ' : 'Opening Float',
                value: fmt(breakdown.openingFloat),
                icon: Icons.savings_outlined,
                tone: VelaStatusTone.neutral,
              ),
              VelaMetricItem(
                label: isMy ? 'ငွေသားရောင်းအား' : 'Cash Sales',
                value: fmt(breakdown.cashSales),
                icon: Icons.payments_outlined,
                tone: VelaStatusTone.success,
              ),
              VelaMetricItem(
                label: isMy ? 'ငွေဝင် / ငွေထုတ်' : 'Cash In / Out',
                value: netInOutDisplay,
                detail:
                    '${isMy ? 'ဝင်' : 'In'} ${fmt(breakdown.totalCashIn)} · ${isMy ? 'ထုတ်' : 'Out'} ${fmt(breakdown.totalCashOut)}',
                icon: Icons.swap_vert_rounded,
                tone: netCashInOut < Decimal.zero ? VelaStatusTone.warning : VelaStatusTone.accent,
              ),
              VelaMetricItem(
                key: const ValueKey<String>('shift-expected-cash-value'),
                label: isMy ? 'မျှော်မှန်း ငွေသား' : 'Expected Cash',
                value: fmt(shiftState.expectedCash),
                icon: Icons.account_balance_wallet_outlined,
                tone: VelaStatusTone.info,
              ),
              VelaMetricItem(
                label: isMy ? 'ကွာခြားချက်' : 'Variance',
                value: varianceDisplay,
                icon: liveVariance != null && liveVariance != Decimal.zero
                    ? null
                    : Icons.balance_rounded,
                tone: varianceTone,
              ),
            ],
          ),
          const SizedBox(height: AppSpacing.md),
          _buildSummaryBreakdownCard(context, breakdown, summary, currency, scale),
        ] else if (_panel == _OpenShiftSubPanel.movement)
          _buildCashMovementForm(context, shiftState, currency, scale)
        else
          _buildCloseShiftForm(context, shiftState, currency, scale),
      ],
    );
  }

  Widget _buildSummaryBreakdownCard(
    BuildContext context,
    SessionCashBreakdown breakdown,
    CashierSessionSummary? summary,
    String currency,
    int scale,
  ) {
    final colors = context.appColors;
    final isMy = widget.isMyanmar;
    String fmt(String value) => MoneyFormatter.formatMoney(value, scale: scale, currency: currency);

    return Container(
      padding: const EdgeInsets.all(AppSpacing.lg),
      decoration: BoxDecoration(
        color: colors.surface,
        borderRadius: BorderRadius.circular(AppRadius.card),
        border: context.isHighContrast ? Border.all(color: colors.controlBorder) : null,
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          Text(
            isMy ? 'ငွေသားစာရင်း ခွဲခြမ်းစိတ်ဖြာမှု' : 'Cash Breakdown',
            style: AppTypography.sectionTitle(colors.textPrimary, myanmar: isMy),
          ),
          const SizedBox(height: AppSpacing.md),
          _BreakdownRow(
            label: isMy ? 'ဖွင့်လှစ်ငွေ' : 'Opening Float',
            value: fmt(breakdown.openingFloat),
            isMyanmar: isMy,
          ),
          _BreakdownRow(
            label: isMy ? 'ငွေသားရောင်းရငွေ' : 'Cash Sales',
            value: '+${fmt(breakdown.cashSales)}',
            valueColor: colors.success,
            isMyanmar: isMy,
          ),
          _BreakdownRow(
            label: isMy ? 'အကြွေးကောက်ခံရငွေ' : 'Customer Collections',
            value: '+${fmt(breakdown.customerCashCollections)}',
            valueColor: colors.success,
            isMyanmar: isMy,
          ),
          if (MoneyFormatter.isGreaterThanZero(breakdown.otherCashIn))
            _BreakdownRow(
              label: isMy ? 'အခြားငွေဝင်' : 'Other Cash In',
              value: '+${fmt(breakdown.otherCashIn)}',
              valueColor: colors.success,
              isMyanmar: isMy,
            ),
          const Divider(height: AppSpacing.lg),
          _BreakdownRow(
            label: isMy ? 'ဘဏ်/မီးခံသေတ္တာ ငွေချ' : 'Cash Drops',
            value: '-${fmt(breakdown.cashDrops)}',
            valueColor: colors.danger,
            isMyanmar: isMy,
          ),
          _BreakdownRow(
            label: isMy ? 'ငွေသားအသုံးစရိတ်' : 'Cash Expenses',
            value: '-${fmt(breakdown.cashExpenses)}',
            valueColor: colors.danger,
            isMyanmar: isMy,
          ),
          if (MoneyFormatter.isGreaterThanZero(breakdown.cashRefunds))
            _BreakdownRow(
              label: isMy ? 'ပြန်အမ်းငွေ' : 'Cash Refunds',
              value: '-${fmt(breakdown.cashRefunds)}',
              valueColor: colors.danger,
              isMyanmar: isMy,
            ),
          if (summary != null && summary.paymentsByMethod.isNotEmpty) ...<Widget>[
            const Divider(height: AppSpacing.lg),
            Text(
              isMy ? 'ငွေပေးချေမှု နည်းလမ်းအလိုက်' : 'Payments by Method',
              style: AppTypography.label(colors.textSecondary, myanmar: isMy),
            ),
            const SizedBox(height: AppSpacing.sm),
            for (final method in summary.paymentsByMethod)
              _BreakdownRow(
                label: '${method.paymentMethod} (${method.count})',
                value: fmt(method.totalAmount),
                isMyanmar: isMy,
              ),
          ],
        ],
      ),
    );
  }

  Widget _buildCashMovementForm(
    BuildContext context,
    CashShiftState shiftState,
    String currency,
    int scale,
  ) {
    final isMy = widget.isMyanmar;
    final needsManagerApproval =
        _movementKind == CashMovementKind.cashDrop &&
        !widget.session.permissions.contains('cash.session.review');

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        VelaSegmentedControl<CashMovementKind>(
          key: const ValueKey<String>('shift-movement-type-toggle'),
          isMyanmar: isMy,
          selectedValue: _movementKind,
          options: <VelaSegmentOption<CashMovementKind>>[
            VelaSegmentOption<CashMovementKind>(
              value: CashMovementKind.otherCashIn,
              icon: Icons.add_circle_outline_rounded,
              label: isMy ? 'ငွေသွင်း (Cash In)' : 'Cash In',
            ),
            VelaSegmentOption<CashMovementKind>(
              value: CashMovementKind.cashDrop,
              icon: Icons.move_to_inbox_outlined,
              label: isMy ? 'ငွေချ (Cash Drop)' : 'Cash Drop',
            ),
          ],
          onChanged: shiftState.isMutating
              ? null
              : (next) => setState(() {
                  _movementKind = next;
                  _localValidationError = null;
                }),
        ),
        if (needsManagerApproval) ...<Widget>[
          const SizedBox(height: AppSpacing.sm),
          VelaAlert(
            title: isMy
                ? 'Cash Drop ပြုလုပ်ရန် မန်နေဂျာ PIN ခွင့်ပြုချက် လိုအပ်ပါသည်။'
                : 'Cash Drop will prompt for Manager PIN approval.',
            tone: VelaStatusTone.warning,
            isMyanmar: isMy,
          ),
        ],
        const SizedBox(height: AppSpacing.md),
        VelaTextField(
          fieldKey: const ValueKey<String>('shift-movement-amount-input'),
          controller: _movementAmountController,
          enabled: !shiftState.isMutating,
          normalizeMyanmarDigits: true,
          keyboardType: TextInputType.numberWithOptions(decimal: scale > 0),
          label: isMy ? 'ငွေပမာဏ ($currency)' : 'Amount ($currency)',
          prefixText: currency,
          isMyanmar: isMy,
        ),
        const SizedBox(height: AppSpacing.md),
        VelaTextField(
          fieldKey: const ValueKey<String>('shift-movement-reason-input'),
          controller: _movementReasonController,
          enabled: !shiftState.isMutating,
          label: isMy ? 'အကြောင်းပြချက် (အနည်းဆုံး ၃ လုံး)' : 'Reason (min 3 chars)',
          hintText: _movementKind == CashMovementKind.cashDrop
              ? (isMy ? 'ဥပမာ - မီးခံသေတ္တာထဲ ငွေထည့်' : 'e.g. Safe drop mid-day cash')
              : (isMy ? 'ဥပမာ - အကြွေလဲငွေ ဖြည့်တင်း' : 'e.g. Added small change'),
          isMyanmar: isMy,
        ),
        const SizedBox(height: AppSpacing.lg),
        VelaButton(
          key: const ValueKey<String>('shift-movement-submit-button'),
          label: _movementKind == CashMovementKind.cashDrop
              ? (isMy ? 'Cash Drop မှတ်တမ်းတင်မည်' : 'Record Cash Drop')
              : (isMy ? 'Cash In မှတ်တမ်းတင်မည်' : 'Record Cash In'),
          variant: VelaButtonVariant.primary,
          size: VelaButtonSize.large,
          fullWidth: true,
          isLoading: shiftState.isMutating,
          isMyanmar: isMy,
          onPressed: shiftState.isMutating ? null : () => _handleRecordMovement(shiftState),
        ),
      ],
    );
  }

  Widget _buildCloseShiftForm(
    BuildContext context,
    CashShiftState shiftState,
    String currency,
    int scale,
  ) {
    final isMy = widget.isMyanmar;
    final parsedActual = ShiftMoneyMath.tryParseForScale(_closingActualController.text, scale);
    final Decimal? liveVariance = parsedActual != null
        ? ShiftMoneyMath.calculateVariance(
            expectedCash: shiftState.expectedCash,
            actualCash: parsedActual.toString(),
            currencyScale: scale,
          )
        : null;
    final hasVariance = liveVariance != null && liveVariance != Decimal.zero;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        VelaSegmentedControl<ShiftCloseReason>(
          key: const ValueKey<String>('shift-close-reason-toggle'),
          isMyanmar: isMy,
          selectedValue: _closeReason,
          options: <VelaSegmentOption<ShiftCloseReason>>[
            VelaSegmentOption<ShiftCloseReason>(
              value: ShiftCloseReason.handover,
              icon: Icons.swap_horiz_rounded,
              label: isMy ? 'ဆိုင်းလွှဲပြောင်း' : 'Handover',
            ),
            VelaSegmentOption<ShiftCloseReason>(
              value: ShiftCloseReason.endOfDay,
              icon: Icons.nights_stay_outlined,
              label: isMy ? 'နေ့ကုန်ပိတ်' : 'End of Day',
            ),
          ],
          onChanged: shiftState.isMutating
              ? null
              : (next) => setState(() {
                  _closeReason = next;
                  _localValidationError = null;
                }),
        ),
        const SizedBox(height: AppSpacing.md),
        VelaTextField(
          fieldKey: const ValueKey<String>('shift-close-actual-input'),
          controller: _closingActualController,
          enabled: !shiftState.isMutating,
          normalizeMyanmarDigits: true,
          keyboardType: TextInputType.numberWithOptions(decimal: scale > 0),
          label: isMy ? 'ရေတွက်ရရှိသော ငွေသား ($currency)' : 'Actual Closing Cash ($currency)',
          prefixText: currency,
          isMyanmar: isMy,
          onChanged: (_) => setState(() => _localValidationError = null),
        ),
        if (liveVariance != null) ...<Widget>[
          const SizedBox(height: AppSpacing.md),
          _LiveVarianceCard(
            variance: liveVariance,
            currency: currency,
            scale: scale,
            isMyanmar: isMy,
          ),
        ],
        if (hasVariance) ...<Widget>[
          const SizedBox(height: AppSpacing.md),
          VelaTextField(
            fieldKey: const ValueKey<String>('shift-close-variance-reason-input'),
            controller: _varianceReasonController,
            enabled: !shiftState.isMutating,
            label: isMy ? 'ငွေပို/ငွေလို အကြောင်းပြချက် (မဖြစ်မနေ)' : 'Variance Reason (required)',
            hintText: isMy ? 'အနည်းဆုံး စာလုံး ၃ လုံး' : 'Explain cash difference (min 3 chars)',
            isMyanmar: isMy,
          ),
        ],
        if (_closeReason == ShiftCloseReason.endOfDay) ...<Widget>[
          const SizedBox(height: AppSpacing.md),
          VelaTextField(
            fieldKey: const ValueKey<String>('shift-close-next-float-input'),
            controller: _designatedFloatController,
            enabled: !shiftState.isMutating,
            normalizeMyanmarDigits: true,
            keyboardType: TextInputType.numberWithOptions(decimal: scale > 0),
            label: isMy
                ? 'နောက်နေ့ ဖွင့်လှစ်ငွေ ချန်ထားပမာဏ (လိုအပ်ပါက)'
                : 'Designated Next Float (optional)',
            helperText: isMy
                ? 'လက်ကျန်ငွေသားထက် မကျော်ရပါ။'
                : 'Must be less than or equal to actual closing cash.',
            prefixText: currency,
            isMyanmar: isMy,
          ),
        ],
        const SizedBox(height: AppSpacing.md),
        VelaTextField(
          fieldKey: const ValueKey<String>('shift-close-note-input'),
          controller: _closingNoteController,
          enabled: !shiftState.isMutating,
          label: isMy ? 'ဆိုင်းပိတ်မှတ်ချက် (လိုအပ်ပါက)' : 'Closing Note (optional)',
          isMyanmar: isMy,
        ),
        const SizedBox(height: AppSpacing.lg),
        VelaButton(
          key: const ValueKey<String>('shift-close-submit-button'),
          label: isMy ? 'ဆိုင်းပိတ်မည်' : 'Confirm Close Shift',
          icon: Icons.lock_outline_rounded,
          variant: VelaButtonVariant.danger,
          size: VelaButtonSize.large,
          fullWidth: true,
          isLoading: shiftState.isMutating,
          isMyanmar: isMy,
          onPressed: shiftState.isMutating ? null : () => _handleCloseShift(shiftState),
        ),
      ],
    );
  }
}

class _LiveVarianceCard extends StatelessWidget {
  const _LiveVarianceCard({
    required this.variance,
    required this.currency,
    required this.scale,
    required this.isMyanmar,
  });

  final Decimal variance;
  final String currency;
  final int scale;
  final bool isMyanmar;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final isBalanced = variance == Decimal.zero;
    final isShort = variance < Decimal.zero;
    final bg = isBalanced ? colors.successSoft : (isShort ? colors.dangerSoft : colors.warningSoft);
    final fg = isBalanced ? colors.success : (isShort ? colors.danger : colors.warning);
    final border = isBalanced
        ? colors.successBorder
        : (isShort ? colors.dangerBorder : colors.warningBorder);

    final formatted = MoneyFormatter.formatMoney(
      variance.abs().toString(),
      scale: scale,
      currency: currency,
    );
    final signedLabel = isBalanced
        ? (isMyanmar ? 'ကိုက်ညီသည် ($formatted)' : 'Balanced · $formatted')
        : isShort
        ? (isMyanmar ? 'ငွေလို -$formatted' : 'Short -$formatted')
        : (isMyanmar ? 'ငွေပို +$formatted' : 'Over +$formatted');

    return MergeSemantics(
      child: Container(
        key: const ValueKey<String>('shift-live-variance-card'),
        padding: const EdgeInsets.all(AppSpacing.md),
        decoration: BoxDecoration(
          color: bg,
          borderRadius: BorderRadius.circular(AppRadius.control),
          border: Border.all(color: border),
        ),
        child: Row(
          children: <Widget>[
            Icon(
              isBalanced
                  ? Icons.check_circle_outline_rounded
                  : (isShort ? Icons.trending_down_rounded : Icons.trending_up_rounded),
              color: fg,
              size: 20,
            ),
            const SizedBox(width: AppSpacing.sm),
            Expanded(
              child: Text(
                isMyanmar ? 'ကွာခြားချက်' : 'Cash Variance',
                style: AppTypography.label(fg, myanmar: isMyanmar),
              ),
            ),
            Text(signedLabel, style: AppTypography.financialAmount(fg, myanmar: isMyanmar)),
          ],
        ),
      ),
    );
  }
}

class _BreakdownRow extends StatelessWidget {
  const _BreakdownRow({
    required this.label,
    required this.value,
    this.valueColor,
    required this.isMyanmar,
  });

  final String label;
  final String value;
  final Color? valueColor;
  final bool isMyanmar;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: AppSpacing.xs),
      child: Row(
        children: <Widget>[
          Expanded(
            child: Text(label, style: AppTypography.body(colors.textSecondary, myanmar: isMyanmar)),
          ),
          Text(
            value,
            style: AppTypography.bodyStrong(valueColor ?? colors.textPrimary, myanmar: isMyanmar),
          ),
        ],
      ),
    );
  }
}

class _ShiftMessageBanner extends StatelessWidget {
  const _ShiftMessageBanner({
    required this.message,
    required this.isError,
    required this.isMyanmar,
  });

  final String message;
  final bool isError;
  final bool isMyanmar;

  @override
  Widget build(BuildContext context) {
    return VelaAlert(
      title: message,
      tone: isError ? VelaStatusTone.danger : VelaStatusTone.success,
      isMyanmar: isMyanmar,
    );
  }
}
