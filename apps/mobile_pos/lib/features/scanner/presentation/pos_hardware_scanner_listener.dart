import 'dart:async';

import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart';

import '../domain/hid_barcode_buffer.dart';
import '../domain/scan_result_parser.dart';

/// Route- and focus-aware Hardware USB / Bluetooth HID Barcode Scanner listener.
///
/// Wraps [child] and subscribes to [HardwareKeyboard.instance] ONLY while
/// [enabled] is `true`, cleanly detaching on disable or [dispose].
///
/// Focus & route safety guards ensure normal typing and dialogs are never
/// hijacked:
/// 1. Ignores events when this widget's [ModalRoute] is not the active top
///    route (`ModalRoute.of(context)?.isCurrent != true`), protecting dialogs,
///    modal bottom sheets, and pushed screens.
/// 2. Ignores events whenever an [EditableText] (such as Search, Cash Tendered,
///    Discount, or Customer inputs) currently holds primary focus.
/// 3. Ignores events when `Control`, `Alt`, or `Meta` modifiers are pressed so
///    keyboard shortcuts remain intact (while allowing `Shift` for uppercase
///    SKUs and QR symbols).
/// 4. Processes [KeyDownEvent] only (ignoring `KeyUpEvent` / `KeyRepeatEvent`)
///    and returns `true` ONLY when a valid barcode burst terminates on
///    `Enter`, `NumpadEnter`, or `Tab`.
class PosHardwareScannerListener extends StatefulWidget {
  const PosHardwareScannerListener({
    super.key,
    required this.enabled,
    required this.onBarcodeScanned,
    required this.child,
    this.maxInterKeyInterval = HidBarcodeBuffer.defaultMaxInterKeyInterval,
    this.minLength = HidBarcodeBuffer.defaultMinLength,
    this.maxLength = HidBarcodeBuffer.defaultMaxLength,
    this.onScanDuration,
    this.clock,
  });

  /// Whether hardware HID barcode listening is currently active.
  final bool enabled;

  /// Invoked with the cleaned, Myanmar-digit-normalized barcode string when a
  /// valid rapid HID burst terminates.
  final ValueChanged<String> onBarcodeScanned;

  /// Subtree wrapped by this listener.
  final Widget child;

  /// Maximum gap allowed between consecutive HID characters in a scan burst.
  final Duration maxInterKeyInterval;

  /// Minimum cleaned barcode length required to emit a scan.
  final int minLength;

  /// Maximum cleaned barcode length allowed before rejecting an overlong burst.
  final int maxLength;

  /// Optional callback invoked with the elapsed burst duration immediately
  /// before [onBarcodeScanned].
  final ValueChanged<Duration>? onScanDuration;

  /// Optional clock override for deterministic unit/widget testing.
  final HidClock? clock;

  @override
  State<PosHardwareScannerListener> createState() => _PosHardwareScannerListenerState();
}

class _PosHardwareScannerListenerState extends State<PosHardwareScannerListener> {
  late HidBarcodeBuffer _buffer;
  ModalRoute<dynamic>? _route;
  bool _isSubscribed = false;

  @override
  void initState() {
    super.initState();
    _buffer = _createBuffer();
    if (widget.enabled) {
      _attachHandler();
    }
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _route = ModalRoute.of(context);
    if (_route?.isCurrent != true) {
      _buffer.reset();
    }
  }

  @override
  void didUpdateWidget(covariant PosHardwareScannerListener oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.maxInterKeyInterval != widget.maxInterKeyInterval ||
        oldWidget.minLength != widget.minLength ||
        oldWidget.maxLength != widget.maxLength ||
        oldWidget.clock != widget.clock) {
      _buffer = _createBuffer();
    }

    if (oldWidget.enabled != widget.enabled) {
      if (widget.enabled) {
        _attachHandler();
      } else {
        _detachHandler();
        _buffer.reset();
      }
    }
  }

  @override
  void dispose() {
    _detachHandler();
    _buffer.reset();
    super.dispose();
  }

  HidBarcodeBuffer _createBuffer() => HidBarcodeBuffer(
    maxInterKeyInterval: widget.maxInterKeyInterval,
    minLength: widget.minLength,
    maxLength: widget.maxLength,
    clock: widget.clock,
  );

  void _attachHandler() {
    if (_isSubscribed) {
      return;
    }
    HardwareKeyboard.instance.addHandler(_handleKeyEvent);
    _isSubscribed = true;
  }

  void _detachHandler() {
    if (!_isSubscribed) {
      return;
    }
    HardwareKeyboard.instance.removeHandler(_handleKeyEvent);
    _isSubscribed = false;
  }

  bool _isCurrentRoute() {
    final ModalRoute<dynamic>? route = _route ?? ModalRoute.of(context);
    return route?.isCurrent == true;
  }

  static bool _isEditableTextFocused() {
    final FocusNode? primaryFocus = FocusManager.instance.primaryFocus;
    final BuildContext? focusContext = primaryFocus?.context;
    if (focusContext == null || !focusContext.mounted) {
      return false;
    }
    if (focusContext.widget is EditableText) {
      return true;
    }
    return focusContext.findAncestorWidgetOfExactType<EditableText>() != null ||
        focusContext.findAncestorStateOfType<EditableTextState>() != null;
  }

  static bool _isDisallowedModifierKey(LogicalKeyboardKey key) {
    return key == LogicalKeyboardKey.control ||
        key == LogicalKeyboardKey.controlLeft ||
        key == LogicalKeyboardKey.controlRight ||
        key == LogicalKeyboardKey.alt ||
        key == LogicalKeyboardKey.altLeft ||
        key == LogicalKeyboardKey.altRight ||
        key == LogicalKeyboardKey.meta ||
        key == LogicalKeyboardKey.metaLeft ||
        key == LogicalKeyboardKey.metaRight;
  }

  static bool _isTerminatorKey(LogicalKeyboardKey key) {
    return key == LogicalKeyboardKey.enter ||
        key == LogicalKeyboardKey.numpadEnter ||
        key == LogicalKeyboardKey.tab;
  }

  bool _handleKeyEvent(KeyEvent event) {
    if (!mounted || !widget.enabled) {
      return false;
    }

    // Handle KeyDownEvent only — ignore KeyUpEvent and KeyRepeatEvent.
    if (event is! KeyDownEvent) {
      return false;
    }

    // Guard 1: Ignore when a dialog, bottom sheet, or pushed route sits above us.
    if (!_isCurrentRoute()) {
      _buffer.reset();
      return false;
    }

    // Guard 2: Never hijack typing inside any focused EditableText input.
    if (_isEditableTextFocused()) {
      _buffer.reset();
      return false;
    }

    // Guard 3: Ignore keyboard shortcuts using Ctrl, Alt, or Meta modifiers.
    final HardwareKeyboard keyboard = HardwareKeyboard.instance;
    if (keyboard.isControlPressed ||
        keyboard.isAltPressed ||
        keyboard.isMetaPressed ||
        _isDisallowedModifierKey(event.logicalKey)) {
      _buffer.reset();
      return false;
    }

    final LogicalKeyboardKey key = event.logicalKey;
    if (key == LogicalKeyboardKey.escape) {
      _buffer.reset();
      return false;
    }

    if (_isTerminatorKey(key)) {
      final String? scanned = _buffer.onTerminator();
      if (scanned != null) {
        final Duration duration = _buffer.lastScanDuration ?? Duration.zero;
        widget.onScanDuration?.call(duration);
        widget.onBarcodeScanned(scanned);
        return true;
      }
      return false;
    }

    final String? character = event.character;
    if (character != null && character.isNotEmpty) {
      final String printable = character.replaceAll(HidBarcodeBuffer.controlCharsPattern, '');
      if (printable.isNotEmpty) {
        _buffer.onCharacter(printable);
      }
    }

    // Never consume individual character keys so normal non-scanner keyboard
    // navigation remains unaffected.
    return false;
  }

  @override
  Widget build(BuildContext context) => widget.child;
}

/// Compact, 100% opaque Material 3 Settings card allowing shop staff to verify
/// a plugged-in USB or paired Bluetooth HID barcode gun in seconds (`ADR-0023`,
/// zero `BackdropFilter`, EN + MY bilingual labels, `>= 48 dp` touch targets).
class PosHardwareScannerTestCard extends StatefulWidget {
  const PosHardwareScannerTestCard({
    super.key,
    this.isMyanmar = false,
    this.hardwareScannerEnabled = true,
    this.maxInterKeyInterval = HidBarcodeBuffer.defaultMaxInterKeyInterval,
    this.minLength = HidBarcodeBuffer.defaultMinLength,
    this.onTestScanCaptured,
    this.clock,
  });

  /// Renders Myanmar Unicode copy when `true` (also respects Myanmar locale).
  final bool isMyanmar;

  /// Whether the shop's hardware barcode scanner toggle is currently enabled.
  final bool hardwareScannerEnabled;

  /// Maximum inter-key interval forwarded to the internal [PosHardwareScannerListener].
  final Duration maxInterKeyInterval;

  /// Minimum barcode length forwarded to the internal [PosHardwareScannerListener].
  final int minLength;

  /// Optional callback fired whenever a test barcode is successfully captured.
  final ValueChanged<String>? onTestScanCaptured;

  /// Optional clock override for deterministic tests.
  final HidClock? clock;

  @override
  State<PosHardwareScannerTestCard> createState() => _PosHardwareScannerTestCardState();
}

class _PosHardwareScannerTestCardState extends State<PosHardwareScannerTestCard> {
  bool _isListening = false;
  String? _lastCapturedCode;
  Duration? _lastScanDuration;
  Duration? _pendingDuration;
  int _captureCount = 0;

  @override
  void didUpdateWidget(covariant PosHardwareScannerTestCard oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (!widget.hardwareScannerEnabled && _isListening) {
      _isListening = false;
    }
  }

  void _toggleListening() {
    if (!widget.hardwareScannerEnabled) {
      return;
    }
    if (!_isListening) {
      // Clear any focused settings text field so HID bursts reach the listener.
      FocusManager.instance.primaryFocus?.unfocus();
    }
    setState(() {
      _isListening = !_isListening;
    });
  }

  void _clearLastResult() {
    setState(() {
      _lastCapturedCode = null;
      _lastScanDuration = null;
      _pendingDuration = null;
      _captureCount = 0;
    });
  }

  void _handleScanDuration(Duration duration) {
    _pendingDuration = duration;
  }

  void _handleBarcodeCaptured(String code) {
    final Duration duration = _pendingDuration ?? Duration.zero;
    _pendingDuration = null;
    unawaited(HapticFeedback.lightImpact());
    setState(() {
      _lastCapturedCode = code;
      _lastScanDuration = duration;
      _captureCount += 1;
    });
    widget.onTestScanCaptured?.call(code);
  }

  @override
  Widget build(BuildContext context) {
    final AppSemanticColors colors = context.appColors;
    final VelaResponsiveData responsive = context.velaResponsive;
    final bool isMy = widget.isMyanmar || context.isMyanmarLocale;
    final bool highContrast = context.isHighContrast;
    final bool isDark = Theme.of(context).brightness == Brightness.dark;
    final bool canListen = widget.hardwareScannerEnabled && _isListening;

    final ({String label, VelaStatusTone tone, IconData icon}) statusMeta =
        !widget.hardwareScannerEnabled
        ? (
            label: isMy ? 'ပိတ်ထားသည်' : 'Disabled',
            tone: VelaStatusTone.neutral,
            icon: Icons.pause_circle_outline_rounded,
          )
        : _isListening
        ? (
            label: isMy ? 'နားထောင်နေသည်' : 'Listening',
            tone: VelaStatusTone.info,
            icon: Icons.sensors_rounded,
          )
        : _lastCapturedCode != null
        ? (
            label: isMy ? 'အောင်မြင်သည်' : 'Verified',
            tone: VelaStatusTone.success,
            icon: Icons.check_circle_outline_rounded,
          )
        : (label: isMy ? 'အသင့်' : 'Ready', tone: VelaStatusTone.neutral, icon: Icons.usb_rounded);

    final String titleText = isMy
        ? 'USB / Bluetooth ဘားကုဒ်စကင်နာ စမ်းသပ်ရန်'
        : 'Hardware Barcode Scanner Test';

    final String subtitleText = !widget.hardwareScannerEnabled
        ? (isMy
              ? 'USB သို့မဟုတ် Bluetooth HID စကင်နာ စမ်းသပ်ရန် အပေါ်ရှိ ခလုတ်ကို ဦးစွာဖွင့်ပါ။'
              : 'Enable the hardware scanner toggle above to test a USB or Bluetooth HID gun.')
        : _isListening
        ? (isMy
              ? 'ယခု ဘားကုဒ်တစ်ခုကို စကန်ဖတ်ပါ — ဖတ်မိသော ကုဒ်နှင့် ကြာချိန်ကို ချက်ချင်းပြပါမည်။'
              : 'Pull your scanner trigger on any barcode now to verify instant HID capture.')
        : (isMy
              ? 'USB သို့မဟုတ် Bluetooth HID စကင်နာ ချိတ်ဆက်ပြီး စမ်းသပ်မည်ကို နှိပ်၍ ၅ စက္ကန့်အတွင်း စစ်ဆေးပါ။'
              : 'Connect a USB or Bluetooth HID barcode gun, tap Test Scanner, and scan any item.');

    final PosScanIntent? parsedIntent = _lastCapturedCode != null
        ? ScanResultParser.parse(_lastCapturedCode!)
        : null;

    final Color iconBg = !widget.hardwareScannerEnabled
        ? colors.surfaceSubtle
        : (_isListening
              ? colors.accentSoft
              : (_lastCapturedCode != null ? colors.successSoft : colors.accentSoft));
    final Color iconFg = !widget.hardwareScannerEnabled
        ? colors.textMuted
        : (_isListening
              ? colors.accent
              : (_lastCapturedCode != null ? colors.success : colors.accent));

    return PosHardwareScannerListener(
      enabled: canListen,
      maxInterKeyInterval: widget.maxInterKeyInterval,
      minLength: widget.minLength,
      clock: widget.clock,
      onScanDuration: _handleScanDuration,
      onBarcodeScanned: _handleBarcodeCaptured,
      child: VelaCard(
        key: const ValueKey<String>('pos-hid-scanner-test-card'),
        borderColor: _isListening ? colors.accent : null,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: <Widget>[
                Container(
                  width: 40,
                  height: 40,
                  decoration: BoxDecoration(
                    color: iconBg,
                    borderRadius: BorderRadius.circular(AppRadius.metricIcon),
                  ),
                  alignment: Alignment.center,
                  child: Icon(
                    Icons.qr_code_scanner_rounded,
                    size: responsive.iconSize(VelaConstants.iconMd),
                    color: iconFg,
                  ),
                ),
                const SizedBox(width: AppSpacing.md),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    mainAxisSize: MainAxisSize.min,
                    children: <Widget>[
                      Wrap(
                        spacing: AppSpacing.sm,
                        runSpacing: AppSpacing.xs,
                        crossAxisAlignment: WrapCrossAlignment.center,
                        children: <Widget>[
                          Text(
                            titleText,
                            style: AppTypography.withMyanmarSafety(
                              AppTypography.subsectionTitle(colors.textPrimary, myanmar: isMy),
                              forceLineHeight: isMy,
                            ),
                          ),
                          VelaStatusBadge(
                            key: const ValueKey<String>('pos-hid-test-status-badge'),
                            label: statusMeta.label,
                            tone: statusMeta.tone,
                            icon: statusMeta.icon,
                            compact: true,
                            isMyanmar: isMy,
                          ),
                        ],
                      ),
                      const SizedBox(height: AppSpacing.xs),
                      Text(
                        subtitleText,
                        style: AppTypography.withMyanmarSafety(
                          AppTypography.caption(colors.textSecondary, myanmar: isMy),
                          forceLineHeight: isMy,
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
            if (_lastCapturedCode != null) ...<Widget>[
              const SizedBox(height: AppSpacing.md),
              Semantics(
                liveRegion: true,
                child: Container(
                  key: const ValueKey<String>('pos-hid-test-result-panel'),
                  padding: const EdgeInsets.all(AppSpacing.md),
                  decoration: BoxDecoration(
                    color: colors.surfaceSubtle,
                    borderRadius: BorderRadius.circular(AppRadius.control),
                    border: (highContrast || isDark)
                        ? Border.all(
                            color: highContrast ? colors.controlBorder : colors.border,
                            width: highContrast
                                ? VelaConstants.borderWidthHighContrast
                                : VelaConstants.borderWidthHairline,
                          )
                        : null,
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    mainAxisSize: MainAxisSize.min,
                    children: <Widget>[
                      Wrap(
                        spacing: AppSpacing.sm,
                        runSpacing: AppSpacing.xs,
                        crossAxisAlignment: WrapCrossAlignment.center,
                        children: <Widget>[
                          Text(
                            isMy ? 'နောက်ဆုံးဖတ်မိသော ကုဒ်' : 'Last Captured Code',
                            style: AppTypography.withMyanmarSafety(
                              AppTypography.label(colors.textSecondary, myanmar: isMy),
                              forceLineHeight: isMy,
                            ),
                          ),
                          VelaStatusBadge(
                            key: const ValueKey<String>('pos-hid-test-duration-badge'),
                            label: '${_lastScanDuration?.inMilliseconds ?? 0} ms',
                            tone: VelaStatusTone.success,
                            icon: Icons.timer_outlined,
                            compact: true,
                          ),
                          if (parsedIntent != null)
                            VelaStatusBadge(
                              key: const ValueKey<String>('pos-hid-test-intent-badge'),
                              label: parsedIntent.type == PosScanIntentType.customer
                                  ? (isMy ? 'မန်ဘာ QR' : 'Member QR')
                                  : (isMy ? 'ကုန်ပစ္စည်း ဘားကုဒ်' : 'Product Barcode'),
                              tone: VelaStatusTone.info,
                              compact: true,
                              isMyanmar: isMy,
                            ),
                        ],
                      ),
                      const SizedBox(height: AppSpacing.xs),
                      Text(
                        _lastCapturedCode!,
                        key: const ValueKey<String>('pos-hid-test-captured-code'),
                        style: AppTypography.bodyStrong(colors.textPrimary)
                            .copyWith(fontFeatures: AppTypography.tabularFeatures),
                      ),
                      if (_captureCount > 1) ...<Widget>[
                        const SizedBox(height: AppSpacing.xs),
                        Text(
                          isMy
                              ? 'စမ်းသပ်ဖတ်မိမှု အကြိမ်ရေ: $_captureCount'
                              : 'Captured scans this session: $_captureCount',
                          style: AppTypography.withMyanmarSafety(
                            AppTypography.caption(colors.textMuted, myanmar: isMy),
                            forceLineHeight: isMy,
                          ),
                        ),
                      ],
                    ],
                  ),
                ),
              ),
            ],
            const SizedBox(height: AppSpacing.md),
            Wrap(
              spacing: AppSpacing.sm,
              runSpacing: AppSpacing.sm,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: <Widget>[
                VelaButton(
                  key: const ValueKey<String>('pos-hid-test-toggle-button'),
                  label: _isListening
                      ? (isMy ? 'စမ်းသပ်မှု ရပ်မည်' : 'Stop Listening')
                      : (_lastCapturedCode == null
                            ? (isMy ? 'စကင်နာ စမ်းသပ်မည်' : 'Test Scanner')
                            : (isMy ? 'ထပ်မံ စမ်းသပ်မည်' : 'Scan Again')),
                  icon: _isListening ? Icons.stop_circle_outlined : Icons.qr_code_scanner_rounded,
                  variant: _isListening ? VelaButtonVariant.secondary : VelaButtonVariant.tonal,
                  size: VelaButtonSize.standard,
                  isMyanmar: isMy,
                  onPressed: widget.hardwareScannerEnabled ? _toggleListening : null,
                ),
                if (_lastCapturedCode != null)
                  VelaButton(
                    key: const ValueKey<String>('pos-hid-test-clear-button'),
                    label: isMy ? 'ရှင်းမည်' : 'Clear',
                    variant: VelaButtonVariant.ghost,
                    size: VelaButtonSize.compact,
                    isMyanmar: isMy,
                    onPressed: _clearLastResult,
                  ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
