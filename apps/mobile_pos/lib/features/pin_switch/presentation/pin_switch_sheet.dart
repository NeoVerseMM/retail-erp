import 'dart:async';

import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart';

import '../../../core/network/pos_api_client.dart';
import '../../auth/domain/staff_auth_models.dart';
import '../../shifts/data/remote_shift_repository.dart';
import '../../shifts/domain/shift_models.dart';
import '../data/remote_pin_switch_repository.dart';
import '../domain/pin_switch_models.dart';

/// Opens the opaque Material 3 Quick Staff PIN Switch & Counter Terminal Pairing sheet.
/// Returns the switched [PinSwitchAuthResult] (including new `StaffSession` + tokens) when completed.
Future<PinSwitchAuthResult?> showPinSwitchSheet({
  required BuildContext context,
  required StaffSession currentSession,
  required String branchId,
  ValueChanged<PinSwitchAuthResult>? onSwitched,
  bool isMyanmar = false,
}) {
  return showModalBottomSheet<PinSwitchAuthResult>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    sheetAnimationStyle: AppMotion.sheetAnimationStyle(context),
    builder: (sheetCtx) => PinSwitchSheet(
      currentSession: currentSession,
      branchId: branchId,
      onSwitched: onSwitched,
      isMyanmar: isMyanmar,
      confirmUnpair: true,
    ),
  );
}

class PinSwitchSheet extends ConsumerStatefulWidget {
  const PinSwitchSheet({
    super.key,
    required this.currentSession,
    required this.branchId,
    this.onSwitched,
    this.isMyanmar = false,
    this.confirmUnpair = false,
  });

  final StaffSession currentSession;
  final String branchId;
  final ValueChanged<PinSwitchAuthResult>? onSwitched;
  final bool isMyanmar;
  final bool confirmUnpair;

  @override
  ConsumerState<PinSwitchSheet> createState() => _PinSwitchSheetState();
}

class _PinSwitchSheetState extends ConsumerState<PinSwitchSheet> {
  static const int _minPinLength = 6;
  static const int _maxPinLength = 8;

  final TextEditingController _terminalNameController = TextEditingController();

  PairedTerminal? _pairedTerminal;
  List<CashDrawer> _drawers = const <CashDrawer>[];
  String? _selectedDrawerId;

  List<PinRosterMember> _roster = const <PinRosterMember>[];
  PinRosterMember? _selectedMember;
  String _pinDigits = '';

  bool _isLoading = true;
  bool _isBusy = false;
  String? _errorMessage;

  bool get _canManageTerminals =>
      widget.currentSession.permissions.contains('pos.terminals.manage');

  @override
  void initState() {
    super.initState();
    Future<void>.microtask(_initialize);
  }

  @override
  void dispose() {
    _terminalNameController.dispose();
    super.dispose();
  }

  Future<void> _initialize() async {
    setState(() {
      _isLoading = true;
      _errorMessage = null;
    });
    try {
      final storage = ref.read(pinTerminalStorageProvider);
      final paired = await storage.readPairedTerminal();
      if (!mounted) return;

      if (paired != null && paired.isValid) {
        final sameDomain =
            paired.domainCode.trim().toUpperCase() ==
            widget.currentSession.domainCode.trim().toUpperCase();
        if (!sameDomain) {
          // Strict ADR-0013 tenant boundary: never query or display another shop's PIN roster.
          await storage.clearPairedTerminal();
          if (!mounted) return;
          _pairedTerminal = null;
          _errorMessage = widget.isMyanmar
              ? 'အခြားဆိုင်နှင့် ချိတ်ဆက်ထားသော ကောင်တာစက်ဒေတာကို လုံခြုံရေးအရ ရှင်းလင်းလိုက်ပါပြီ။'
              : 'Cleared terminal pairing from another shop for tenant isolation.';
          if (_canManageTerminals) {
            final drawers = await ref
                .read(shiftRepositoryProvider)
                .listDrawers(branchId: widget.branchId);
            final active = drawers.where((d) => d.isActive).toList(growable: false);
            if (!mounted) return;
            setState(() {
              _drawers = active;
              _selectedDrawerId = active.isNotEmpty ? active.first.id : null;
              _isLoading = false;
            });
          } else {
            setState(() => _isLoading = false);
          }
          return;
        }
        _pairedTerminal = paired;
        await _loadRoster(paired);
      } else {
        _pairedTerminal = null;
        if (_canManageTerminals) {
          final drawers = await ref
              .read(shiftRepositoryProvider)
              .listDrawers(branchId: widget.branchId);
          final active = drawers.where((d) => d.isActive).toList(growable: false);
          if (!mounted) return;
          setState(() {
            _drawers = active;
            _selectedDrawerId = active.isNotEmpty ? active.first.id : null;
            _isLoading = false;
          });
        } else {
          setState(() => _isLoading = false);
        }
      }
    } on PosApiException catch (err) {
      if (!mounted) return;
      setState(() {
        _isLoading = false;
        _errorMessage = err.message;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _isLoading = false;
        _errorMessage = widget.isMyanmar
            ? 'ကောင်တာစက် အချက်အလက် ရယူမရပါ။'
            : 'Unable to load counter terminal state.';
      });
    }
  }

  Future<void> _loadRoster(PairedTerminal paired) async {
    setState(() {
      _isLoading = true;
      _errorMessage = null;
    });
    try {
      final members = await ref
          .read(pinSwitchRepositoryProvider)
          .fetchPinRoster(
            domainCode: paired.domainCode,
            terminalId: paired.terminalId,
            deviceToken: paired.deviceToken,
          );
      if (!mounted) return;
      setState(() {
        _roster = members;
        _selectedMember = members.isNotEmpty ? members.first : null;
        _pinDigits = '';
        _isLoading = false;
      });
    } on PosApiException catch (err) {
      if (!mounted) return;
      setState(() {
        _roster = const <PinRosterMember>[];
        _selectedMember = null;
        _isLoading = false;
        _errorMessage = err.message;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _isLoading = false;
        _errorMessage = widget.isMyanmar
            ? 'ဝန်ထမ်း PIN စာရင်း ရယူမရပါ။'
            : 'Unable to fetch staff PIN roster.';
      });
    }
  }

  Future<void> _pairTerminal() async {
    final isMy = widget.isMyanmar;
    final name = _terminalNameController.text.trim();
    final drawerId = _selectedDrawerId;

    if (name.length < 2) {
      setState(() {
        _errorMessage = isMy
            ? 'ကောင်တာစက် အမည် အနည်းဆုံး စာလုံး ၂ လုံး ထည့်ပါ။'
            : 'Terminal name must be at least 2 characters.';
      });
      return;
    }
    if (drawerId == null || drawerId.isEmpty) {
      setState(() {
        _errorMessage = isMy ? 'ငွေသေတ္တာ ရွေးချယ်ပါ။' : 'Select a cash drawer to bind.';
      });
      return;
    }

    setState(() {
      _isBusy = true;
      _errorMessage = null;
    });

    try {
      final result = await ref
          .read(pinSwitchRepositoryProvider)
          .registerTerminal(name: name, branchId: widget.branchId, cashDrawerId: drawerId);
      final paired = result.toPairedTerminal();
      await ref.read(pinTerminalStorageProvider).writePairedTerminal(paired);
      if (!mounted) return;
      unawaited(HapticFeedback.mediumImpact());
      setState(() {
        _pairedTerminal = paired;
        _isBusy = false;
      });
      await _loadRoster(paired);
    } on PosApiException catch (err) {
      if (!mounted) return;
      setState(() {
        _isBusy = false;
        _errorMessage = err.message;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _isBusy = false;
        _errorMessage = isMy
            ? 'ကောင်တာစက် ချိတ်ဆက်မှု မအောင်မြင်ပါ။'
            : 'Failed to pair counter terminal.';
      });
    }
  }

  Future<void> _unpairLocalDevice() async {
    final paired = _pairedTerminal;
    if (widget.confirmUnpair && paired != null) {
      final confirmed = await showVelaConfirmDialog(
        context: context,
        title: widget.isMyanmar ? 'ကောင်တာစက် ဖြုတ်မည်လား?' : 'Unpair Counter Terminal?',
        message: widget.isMyanmar
            ? '${paired.terminalName} ကို ဤစက်မှ ဖြုတ်ပြီး PIN ဝင်ရောက်ခွင့်ကို ရပ်ဆိုင်းပါမည်။'
            : 'Unpair "${paired.terminalName}" from this device and revoke its PIN terminal token?',
        confirmLabel: widget.isMyanmar ? 'ဖြုတ်မည်' : 'Unpair Terminal',
        tone: VelaDialogTone.danger,
        icon: Icons.link_off_rounded,
        isMyanmar: widget.isMyanmar,
      );
      if (!confirmed || !mounted) return;
    }
    setState(() {
      _isBusy = true;
      _errorMessage = null;
    });
    String? revokeWarning;
    if (paired != null && paired.terminalId.isNotEmpty && _canManageTerminals) {
      try {
        await ref
            .read(pinSwitchRepositoryProvider)
            .revokeTerminal(
              terminalId: paired.terminalId,
              reason: 'Unpaired from Vela POS counter device',
            );
      } catch (_) {
        revokeWarning = widget.isMyanmar
            ? 'စက်ကို ဖြုတ်လိုက်ပါပြီ။ ဆာဗာပေါ်တွင်လည်း Web Admin မှ Revoke လုပ်ပေးပါ။'
            : 'Device unpaired locally. Revoke this terminal in Web Admin if it was offline or in PIN mode.';
      }
    }
    await ref.read(pinTerminalStorageProvider).clearPairedTerminal();
    if (!mounted) return;
    setState(() {
      _pairedTerminal = null;
      _roster = const <PinRosterMember>[];
      _selectedMember = null;
      _pinDigits = '';
      _isBusy = false;
    });
    await _initialize();
    if (mounted && revokeWarning != null) {
      setState(() => _errorMessage = revokeWarning);
    }
  }

  void _appendDigit(String rawDigit) {
    if (_isBusy || _pinDigits.length >= _maxPinLength) return;
    final normalized = normalizeMyanmarDigits(rawDigit);
    if (normalized.length != 1 ||
        normalized.codeUnitAt(0) < 0x30 ||
        normalized.codeUnitAt(0) > 0x39) {
      return;
    }
    HapticFeedback.selectionClick();
    setState(() {
      _pinDigits = '$_pinDigits$normalized';
      _errorMessage = null;
    });
  }

  void _backspaceDigit() {
    if (_isBusy || _pinDigits.isEmpty) return;
    HapticFeedback.selectionClick();
    setState(() {
      _pinDigits = _pinDigits.substring(0, _pinDigits.length - 1);
      _errorMessage = null;
    });
  }

  void _clearPin() {
    if (_isBusy || _pinDigits.isEmpty) return;
    setState(() {
      _pinDigits = '';
      _errorMessage = null;
    });
  }

  Future<void> _submitPinLogin() async {
    final paired = _pairedTerminal;
    final member = _selectedMember;
    final isMy = widget.isMyanmar;

    if (paired == null || member == null) return;
    if (_pinDigits.length < _minPinLength || _pinDigits.length > _maxPinLength) {
      setState(() {
        _errorMessage = isMy
            ? 'PIN သည် ဂဏန်း ၆ မှ ၈ လုံး ဖြစ်ရမည်။'
            : 'Enter a 6 to 8 digit staff PIN.';
      });
      return;
    }

    setState(() {
      _isBusy = true;
      _errorMessage = null;
    });

    try {
      final result = await ref
          .read(pinSwitchRepositoryProvider)
          .pinLogin(
            domainCode: paired.domainCode,
            terminalId: paired.terminalId,
            deviceToken: paired.deviceToken,
            membershipId: member.membershipId,
            pin: _pinDigits,
          );
      if (!mounted) return;
      unawaited(HapticFeedback.mediumImpact());
      widget.onSwitched?.call(result);
      Navigator.of(context).pop(result);
    } on PosApiException catch (err) {
      if (!mounted) return;
      setState(() {
        _isBusy = false;
        _pinDigits = '';
        _errorMessage = err.message;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _isBusy = false;
        _pinDigits = '';
        _errorMessage = isMy
            ? 'PIN ဝင်ရောက်မှု မအောင်မြင်ပါ။'
            : 'PIN sign-in failed. Please try again.';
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
      child: ConstrainedBox(
        constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(context).height * 0.92),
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
                          _pairedTerminal != null
                              ? (isMy ? 'ဝန်ထမ်း အမြန်ပြောင်းရန် (PIN)' : 'Quick Staff PIN Switch')
                              : (isMy ? 'ကောင်တာစက် ချိတ်ဆက်ရန်' : 'Pair Counter Terminal'),
                          style: AppTypography.pageTitle(colors.textPrimary, myanmar: isMy),
                        ),
                        if (_pairedTerminal != null)
                          Text(
                            '${_pairedTerminal!.terminalName} · ${_pairedTerminal!.domainCode}',
                            style: AppTypography.caption(colors.textSecondary, myanmar: isMy),
                          ),
                      ],
                    ),
                  ),
                  if (_pairedTerminal != null && _canManageTerminals)
                    TextButton(
                      key: const ValueKey<String>('pin-switch-unpair-button'),
                      onPressed: _isBusy ? null : _unpairLocalDevice,
                      child: Text(isMy ? 'ဖြုတ်မည်' : 'Unpair'),
                    ),
                  IconButton(
                    key: const ValueKey<String>('pin-switch-close-button'),
                    constraints: const BoxConstraints(
                      minWidth: AppTouchTarget.minSize,
                      minHeight: AppTouchTarget.minSize,
                    ),
                    onPressed: _isBusy ? null : () => Navigator.of(context).pop(),
                    icon: const Icon(Icons.close_rounded),
                  ),
                ],
              ),
              const SizedBox(height: AppSpacing.md),
              if (_errorMessage != null) ...<Widget>[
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
                          _errorMessage!,
                          style: AppTypography.body(colors.danger, myanmar: isMy),
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: AppSpacing.md),
              ],
              if (_isLoading)
                const Padding(
                  padding: EdgeInsets.symmetric(vertical: AppSpacing.xxxl),
                  child: Center(child: CircularProgressIndicator(strokeWidth: 2.5)),
                )
              else if (_pairedTerminal == null)
                _buildPairingView(context)
              else
                _buildPinPadView(context),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildPairingView(BuildContext context) {
    final colors = context.appColors;
    final isMy = widget.isMyanmar;

    if (!_canManageTerminals) {
      return Container(
        key: const ValueKey<String>('pin-switch-manager-required-notice'),
        padding: const EdgeInsets.all(AppSpacing.lg),
        decoration: BoxDecoration(
          color: colors.surfaceSubtle,
          borderRadius: BorderRadius.circular(AppRadius.card),
        ),
        child: Column(
          children: <Widget>[
            Icon(Icons.admin_panel_settings_outlined, size: 36, color: colors.textSecondary),
            const SizedBox(height: AppSpacing.sm),
            Text(
              isMy
                  ? 'ဤစက်ကို ကောင်တာစက်အဖြစ် ချိတ်ဆက်ရန် မန်နေဂျာ (pos.terminals.manage) ခွင့်ပြုချက် လိုအပ်ပါသည်။'
                  : 'This device is not paired as a counter terminal yet. Sign in as a manager with terminal pairing permission to register it.',
              textAlign: TextAlign.center,
              style: AppTypography.body(colors.textSecondary, myanmar: isMy),
            ),
          ],
        ),
      );
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        Text(
          isMy
              ? 'ဤစက်ကို ဆိုင်ခွဲငွေသေတ္တာနှင့် ချိတ်ဆက်ပြီး ဝန်ထမ်းများ PIN ဖြင့် အမြန်ပြောင်းလဲ အသုံးပြုနိုင်ပါသည်။'
              : 'Pair this device as a counter terminal bound to a cash drawer so staff can switch shifts quickly using 6–8 digit PINs.',
          style: AppTypography.body(colors.textSecondary, myanmar: isMy),
        ),
        const SizedBox(height: AppSpacing.md),
        TextField(
          key: const ValueKey<String>('pin-pair-terminal-name-input'),
          controller: _terminalNameController,
          enabled: !_isBusy,
          decoration: InputDecoration(
            labelText: isMy ? 'ကောင်တာစက် အမည်' : 'Counter Terminal Name',
            hintText: isMy ? 'ဥပမာ - ကောင်တာ တက်ဘလက် #၁' : 'e.g. Counter Tablet #1',
            prefixIcon: const Icon(Icons.tablet_mac_outlined),
          ),
        ),
        const SizedBox(height: AppSpacing.md),
        Text(
          isMy ? 'ချိတ်ဆက်မည့် ငွေသေတ္တာ' : 'Bind Cash Drawer',
          style: AppTypography.label(colors.textSecondary, myanmar: isMy),
        ),
        const SizedBox(height: AppSpacing.sm),
        if (_drawers.isEmpty)
          Text(
            isMy
                ? 'အသုံးပြုနိုင်သော ငွေသေတ္တာ မတွေ့ပါ။'
                : 'No active cash drawers found for this branch.',
            style: AppTypography.caption(colors.danger, myanmar: isMy),
          )
        else
          Wrap(
            spacing: AppSpacing.sm,
            runSpacing: AppSpacing.sm,
            children: _drawers
                .map((drawer) {
                  final selected = drawer.id == _selectedDrawerId;
                  return ChoiceChip(
                    key: ValueKey<String>('pin-pair-drawer-${drawer.id}'),
                    selected: selected,
                    materialTapTargetSize: MaterialTapTargetSize.padded,
                    label: Text('${drawer.code} · ${drawer.name}'),
                    onSelected: _isBusy
                        ? null
                        : (_) => setState(() => _selectedDrawerId = drawer.id),
                  );
                })
                .toList(growable: false),
          ),
        const SizedBox(height: AppSpacing.lg),
        SizedBox(
          height: 52,
          child: FilledButton.icon(
            key: const ValueKey<String>('pin-pair-submit-button'),
            onPressed: (_isBusy || _drawers.isEmpty) ? null : _pairTerminal,
            style: FilledButton.styleFrom(
              backgroundColor: colors.primary,
              foregroundColor: colors.onPrimary,
              shape: AppRadius.pillShape,
            ),
            icon: _isBusy
                ? SizedBox(
                    width: 18,
                    height: 18,
                    child: CircularProgressIndicator(strokeWidth: 2, color: colors.onPrimary),
                  )
                : const Icon(Icons.link_rounded),
            label: Text(
              isMy ? 'ဤစက်ကို ကောင်တာစက်အဖြစ် ချိတ်ဆက်မည်' : 'Pair This Device as Counter Terminal',
            ),
          ),
        ),
      ],
    );
  }

  Widget _buildPinPadView(BuildContext context) {
    final colors = context.appColors;
    final isMy = widget.isMyanmar;
    final canSubmit =
        !_isBusy &&
        _selectedMember != null &&
        _pinDigits.length >= _minPinLength &&
        _pinDigits.length <= _maxPinLength;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        Text(
          isMy ? 'ဝန်ထမ်း ရွေးချယ်ပါ' : 'Select Staff Member',
          style: AppTypography.label(colors.textSecondary, myanmar: isMy),
        ),
        const SizedBox(height: AppSpacing.sm),
        if (_roster.isEmpty)
          Container(
            padding: const EdgeInsets.all(AppSpacing.md),
            decoration: BoxDecoration(
              color: colors.surfaceSubtle,
              borderRadius: BorderRadius.circular(AppRadius.control),
            ),
            child: Row(
              children: <Widget>[
                Expanded(
                  child: Text(
                    isMy
                        ? 'PIN သတ်မှတ်ထားသော ဝန်ထမ်း မတွေ့ပါ။'
                        : 'No staff members with PINs enabled on this terminal.',
                    style: AppTypography.caption(colors.textSecondary, myanmar: isMy),
                  ),
                ),
                TextButton(
                  onPressed: () => _loadRoster(_pairedTerminal!),
                  child: Text(isMy ? 'ပြန်စစ်' : 'Retry'),
                ),
              ],
            ),
          )
        else
          Wrap(
            spacing: AppSpacing.sm,
            runSpacing: AppSpacing.sm,
            children: _roster
                .map((member) {
                  final selected = _selectedMember?.membershipId == member.membershipId;
                  return ChoiceChip(
                    key: ValueKey<String>('pin-roster-member-${member.membershipId}'),
                    selected: selected,
                    materialTapTargetSize: MaterialTapTargetSize.padded,
                    avatar: CircleAvatar(
                      backgroundColor: selected ? colors.primary : colors.surfaceSubtle,
                      foregroundColor: selected ? colors.onPrimary : colors.textPrimary,
                      child: Text(
                        member.displayName.isNotEmpty
                            ? member.displayName.substring(0, 1).toUpperCase()
                            : '?',
                        style: AppTypography.label(
                          selected ? colors.onPrimary : colors.textPrimary,
                        ),
                      ),
                    ),
                    label: Text(member.displayName),
                    onSelected: _isBusy
                        ? null
                        : (_) => setState(() {
                            _selectedMember = member;
                            _pinDigits = '';
                            _errorMessage = null;
                          }),
                  );
                })
                .toList(growable: false),
          ),
        const SizedBox(height: AppSpacing.lg),
        // Masked PIN dots indicator (6..8 slots, never echoes plaintext PIN)
        Semantics(
          label: isMy
              ? 'ထည့်သွင်းပြီး PIN ဂဏန်း ${_pinDigits.length} လုံး'
              : '${_pinDigits.length} PIN digits entered',
          child: Container(
            key: const ValueKey<String>('pin-dots-display'),
            padding: const EdgeInsets.symmetric(vertical: AppSpacing.md, horizontal: AppSpacing.lg),
            decoration: BoxDecoration(
              color: colors.surfaceSubtle,
              borderRadius: BorderRadius.circular(AppRadius.card),
            ),
            child: Column(
              children: <Widget>[
                Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: List<Widget>.generate(_maxPinLength, (index) {
                    final filled = index < _pinDigits.length;
                    final isMinimumSlot = index < _minPinLength;
                    return Container(
                      width: 14,
                      height: 14,
                      margin: const EdgeInsets.symmetric(horizontal: 6),
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        color: filled ? colors.primary : Colors.transparent,
                        border: Border.all(
                          color: filled
                              ? colors.primary
                              : (isMinimumSlot ? colors.controlBorder : colors.border),
                          width: 1.5,
                        ),
                      ),
                    );
                  }),
                ),
                const SizedBox(height: AppSpacing.xs),
                Text(
                  isMy ? '${_pinDigits.length} / ၆–၈ လုံး' : '${_pinDigits.length} / 6–8 digits',
                  style: AppTypography.caption(colors.textMuted, myanmar: isMy),
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: AppSpacing.md),
        // Tactile numeric keypad (>= 52dp keys)
        _buildKeypadRow(<String>['1', '2', '3']),
        const SizedBox(height: AppSpacing.sm),
        _buildKeypadRow(<String>['4', '5', '6']),
        const SizedBox(height: AppSpacing.sm),
        _buildKeypadRow(<String>['7', '8', '9']),
        const SizedBox(height: AppSpacing.sm),
        Row(
          children: <Widget>[
            Expanded(
              child: _PinPadActionKey(
                key: const ValueKey<String>('pin-key-clear'),
                label: isMy ? 'ရှင်း' : 'Clear',
                onTap: _clearPin,
              ),
            ),
            const SizedBox(width: AppSpacing.sm),
            Expanded(
              child: _PinPadDigitKey(digit: '0', onTap: () => _appendDigit('0')),
            ),
            const SizedBox(width: AppSpacing.sm),
            Expanded(
              child: _PinPadActionKey(
                key: const ValueKey<String>('pin-key-backspace'),
                icon: Icons.backspace_outlined,
                tooltip: isMy ? 'ဖျက်ရန်' : 'Backspace',
                onTap: _backspaceDigit,
              ),
            ),
          ],
        ),
        const SizedBox(height: AppSpacing.lg),
        SizedBox(
          height: 52,
          child: FilledButton(
            key: const ValueKey<String>('pin-switch-submit-button'),
            onPressed: canSubmit ? _submitPinLogin : null,
            style: FilledButton.styleFrom(
              backgroundColor: colors.primary,
              foregroundColor: colors.onPrimary,
              shape: AppRadius.pillShape,
            ),
            child: _isBusy
                ? SizedBox(
                    width: 20,
                    height: 20,
                    child: CircularProgressIndicator(strokeWidth: 2, color: colors.onPrimary),
                  )
                : Text(
                    _selectedMember != null
                        ? (isMy
                              ? '${_selectedMember!.displayName} အဖြစ် ပြောင်းမည်'
                              : 'Switch to ${_selectedMember!.displayName}')
                        : (isMy ? 'ဝန်ထမ်းပြောင်းမည်' : 'Switch Staff'),
                  ),
          ),
        ),
      ],
    );
  }

  Widget _buildKeypadRow(List<String> digits) {
    return Row(
      children: <Widget>[
        for (var i = 0; i < digits.length; i++) ...<Widget>[
          if (i > 0) const SizedBox(width: AppSpacing.sm),
          Expanded(
            child: _PinPadDigitKey(digit: digits[i], onTap: () => _appendDigit(digits[i])),
          ),
        ],
      ],
    );
  }
}

class _PinPadDigitKey extends StatelessWidget {
  const _PinPadDigitKey({required this.digit, required this.onTap});

  final String digit;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    return SizedBox(
      height: 52,
      child: OutlinedButton(
        key: ValueKey<String>('pin-key-$digit'),
        onPressed: onTap,
        style: OutlinedButton.styleFrom(
          backgroundColor: colors.surface,
          foregroundColor: colors.textPrimary,
          side: BorderSide(color: context.isHighContrast ? colors.controlBorder : colors.border),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(AppRadius.control)),
        ),
        child: Text(digit, style: AppTypography.pageTitle(colors.textPrimary)),
      ),
    );
  }
}

class _PinPadActionKey extends StatelessWidget {
  const _PinPadActionKey({super.key, this.label, this.icon, this.tooltip, required this.onTap});

  final String? label;
  final IconData? icon;
  final String? tooltip;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final button = SizedBox(
      height: 52,
      child: OutlinedButton(
        onPressed: onTap,
        style: OutlinedButton.styleFrom(
          backgroundColor: colors.surfaceSubtle,
          foregroundColor: colors.textSecondary,
          side: BorderSide(color: context.isHighContrast ? colors.controlBorder : colors.border),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(AppRadius.control)),
        ),
        child: icon != null
            ? Icon(icon, size: 22)
            : Text(label ?? '', style: AppTypography.buttonLabel(colors.textSecondary)),
      ),
    );
    return tooltip != null ? Tooltip(message: tooltip!, child: button) : button;
  }
}
