import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart';
import 'package:vela_pos/features/scanner/domain/hid_barcode_buffer.dart';
import 'package:vela_pos/features/scanner/presentation/pos_hardware_scanner_listener.dart';

class _FakeClock {
  _FakeClock([DateTime? initial]) : _now = initial ?? DateTime.utc(2027, 1, 1, 10, 0, 0);

  DateTime _now;

  DateTime now() => _now;

  void advance(Duration delta) {
    _now = _now.add(delta);
  }
}

LogicalKeyboardKey _logicalKeyForChar(String ch) {
  return switch (ch) {
    '0' || '၀' => LogicalKeyboardKey.digit0,
    '1' || '၁' => LogicalKeyboardKey.digit1,
    '2' || '၂' => LogicalKeyboardKey.digit2,
    '3' || '၃' => LogicalKeyboardKey.digit3,
    '4' || '၄' => LogicalKeyboardKey.digit4,
    '5' || '၅' => LogicalKeyboardKey.digit5,
    '6' || '၆' => LogicalKeyboardKey.digit6,
    '7' || '၇' => LogicalKeyboardKey.digit7,
    '8' || '၈' => LogicalKeyboardKey.digit8,
    '9' || '၉' => LogicalKeyboardKey.digit9,
    'A' || 'a' => LogicalKeyboardKey.keyA,
    'B' || 'b' => LogicalKeyboardKey.keyB,
    'C' || 'c' => LogicalKeyboardKey.keyC,
    'S' || 's' => LogicalKeyboardKey.keyS,
    'T' || 't' => LogicalKeyboardKey.keyT,
    'U' || 'u' => LogicalKeyboardKey.keyU,
    '-' => LogicalKeyboardKey.minus,
    _ => LogicalKeyboardKey.keyX,
  };
}

Future<bool> _sendHidBurst(
  WidgetTester tester,
  String payload, {
  _FakeClock? clock,
  Duration interKeyGap = const Duration(milliseconds: 12),
  LogicalKeyboardKey terminator = LogicalKeyboardKey.enter,
}) async {
  for (var i = 0; i < payload.length; i++) {
    final String ch = payload[i];
    final LogicalKeyboardKey key = _logicalKeyForChar(ch);
    final bool handled = await tester.sendKeyDownEvent(key, character: ch);
    expect(handled, isFalse, reason: 'Character keystrokes must never be consumed individually');
    await tester.sendKeyUpEvent(key);
    if (clock != null) {
      clock.advance(interKeyGap);
    }
  }
  final bool handledTerminator = await tester.sendKeyDownEvent(terminator);
  await tester.sendKeyUpEvent(terminator);
  return handledTerminator;
}

Widget _wrapWithApp(
  Widget child, {
  AppLocaleCode locale = AppLocaleCode.en,
  ThemeData? theme,
  double textScale = 1.0,
}) {
  return MaterialApp(
    theme: theme ?? AppTheme.light(locale: locale),
    builder: (BuildContext context, Widget? inner) => MediaQuery(
      data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(textScale)),
      child: inner ?? const SizedBox.shrink(),
    ),
    home: Scaffold(body: child),
  );
}

void main() {
  group('HidBarcodeBuffer', () {
    test('emits clean barcode on rapid HID burst (< 20ms gap) + Enter', () {
      final clock = _FakeClock();
      final buffer = HidBarcodeBuffer(clock: clock.now);

      const code = '8851234567890';
      for (var i = 0; i < code.length; i++) {
        buffer.onCharacter(code[i]);
        clock.advance(const Duration(milliseconds: 10));
      }

      final String? result = buffer.onTerminator();
      expect(result, code);
      expect(buffer.hasBufferedInput, isFalse);
      expect(buffer.bufferedLength, 0);
      expect(buffer.lastScanDuration, const Duration(milliseconds: 130));
      // Second terminator without a new burst returns null.
      expect(buffer.onTerminator(), isNull);
    });

    test('normalizes Myanmar digits (၀-၉) to ASCII digits (0-9)', () {
      final clock = _FakeClock();
      final buffer = HidBarcodeBuffer(clock: clock.now);

      const myanmarBarcode = '၈၈၅၁၂၃၄';
      for (var i = 0; i < myanmarBarcode.length; i++) {
        buffer.onCharacter(myanmarBarcode[i]);
        clock.advance(const Duration(milliseconds: 15));
      }

      expect(buffer.onTerminator(), '8851234');
    });

    test(
      'strips ASCII control prefixes/suffixes and outer whitespace while keeping internal spaces',
      () {
        final clock = _FakeClock();
        final buffer = HidBarcodeBuffer(clock: clock.now);

        final tokens = <String>['\x02', ' ', 'S', 'K', 'U', ' ', '၁', '၂', '၃', ' ', '\x03'];
        for (final token in tokens) {
          buffer.onCharacter(token);
          clock.advance(const Duration(milliseconds: 12));
        }

        expect(buffer.onTerminator(), 'SKU 123');
      },
    );

    test('rejects human-speed typing (120ms gap) + Enter', () {
      final clock = _FakeClock();
      final buffer = HidBarcodeBuffer(clock: clock.now);

      const typed = '8851234';
      for (var i = 0; i < typed.length; i++) {
        buffer.onCharacter(typed[i]);
        clock.advance(const Duration(milliseconds: 120));
      }

      expect(buffer.onTerminator(), isNull);
      expect(buffer.hasBufferedInput, isFalse);
    });

    test('rejects human-speed typing at 80ms gap even when Enter follows immediately', () {
      final clock = _FakeClock();
      final buffer = HidBarcodeBuffer(clock: clock.now);

      const typed = '8851234';
      for (var i = 0; i < typed.length; i++) {
        buffer.onCharacter(typed[i]);
        if (i < typed.length - 1) {
          clock.advance(const Duration(milliseconds: 80));
        }
      }
      clock.advance(const Duration(milliseconds: 20));

      expect(buffer.onTerminator(), isNull);
    });

    test('ignores too-short burst (< minLength)', () {
      final clock = _FakeClock();
      final buffer = HidBarcodeBuffer(clock: clock.now, minLength: 4);

      for (final ch in <String>['1', '2', '3']) {
        buffer.onCharacter(ch);
        clock.advance(const Duration(milliseconds: 10));
      }

      expect(buffer.onTerminator(), isNull);
      expect(buffer.hasBufferedInput, isFalse);
    });

    test('rejects overlong burst (> maxLength) without silently truncating', () {
      final clock = _FakeClock();
      final buffer = HidBarcodeBuffer(clock: clock.now, minLength: 4, maxLength: 8);

      for (final ch in '123456789'.split('')) {
        buffer.onCharacter(ch);
        clock.advance(const Duration(milliseconds: 10));
      }

      expect(buffer.onTerminator(), isNull);

      // Next valid burst succeeds cleanly after rejection.
      clock.advance(const Duration(milliseconds: 200));
      for (final ch in '88501234'.split('')) {
        buffer.onCharacter(ch);
        clock.advance(const Duration(milliseconds: 10));
      }
      expect(buffer.onTerminator(), '88501234');
    });

    test('timeout resets stale buffer cleanly before next rapid burst', () {
      final clock = _FakeClock();
      final buffer = HidBarcodeBuffer(clock: clock.now);

      // Stale partial input left in buffer.
      for (final ch in <String>['A', 'B', 'C']) {
        buffer.onCharacter(ch);
        clock.advance(const Duration(milliseconds: 15));
      }
      expect(buffer.bufferedLength, 3);

      // Exceeds maxInterKeyInterval (55ms) before next scan begins.
      clock.advance(const Duration(milliseconds: 250));

      const nextScan = '8859999';
      for (var i = 0; i < nextScan.length; i++) {
        buffer.onCharacter(nextScan[i]);
        clock.advance(const Duration(milliseconds: 14));
      }

      expect(buffer.onTerminator(), nextScan);
    });

    test('tolerates terminator up to maxInterKeyInterval * 2 and rejects later terminators', () {
      final clock = _FakeClock();
      final buffer = HidBarcodeBuffer(
        clock: clock.now,
        maxInterKeyInterval: const Duration(milliseconds: 55),
      );

      // Terminator at 105ms (<= 110ms) is accepted.
      for (final ch in '8851'.split('')) {
        buffer.onCharacter(ch);
        clock.advance(const Duration(milliseconds: 10));
      }
      clock.advance(const Duration(milliseconds: 95)); // total 105ms since last char
      expect(buffer.onTerminator(), '8851');

      // Terminator at 120ms (> 110ms) is rejected.
      clock.advance(const Duration(milliseconds: 200));
      for (final ch in '8852'.split('')) {
        buffer.onCharacter(ch);
        clock.advance(const Duration(milliseconds: 10));
      }
      clock.advance(const Duration(milliseconds: 110)); // total 120ms since last char
      expect(buffer.onTerminator(), isNull);
    });

    test('reset clears active buffer and lastScanDuration', () {
      final clock = _FakeClock();
      final buffer = HidBarcodeBuffer(clock: clock.now);

      for (final ch in '8851234'.split('')) {
        buffer.onCharacter(ch);
        clock.advance(const Duration(milliseconds: 10));
      }
      expect(buffer.onTerminator(), '8851234');
      expect(buffer.lastScanDuration, isNotNull);

      buffer.onCharacter('9');
      buffer.onCharacter('8');
      buffer.reset();

      expect(buffer.hasBufferedInput, isFalse);
      expect(buffer.lastScanDuration, isNull);
      expect(buffer.onTerminator(), isNull);
    });
  });

  group('PosHardwareScannerListener', () {
    testWidgets('captures rapid KeyDownEvent burst + Enter, NumpadEnter, and Tab when enabled', (
      WidgetTester tester,
    ) async {
      final clock = _FakeClock();
      final scanned = <String>[];
      final durations = <Duration>[];

      await tester.pumpWidget(
        _wrapWithApp(
          PosHardwareScannerListener(
            enabled: true,
            clock: clock.now,
            onScanDuration: durations.add,
            onBarcodeScanned: scanned.add,
            child: const Center(child: Text('POS Ready')),
          ),
        ),
      );

      // Standalone Enter with no buffered scan is NOT consumed (preserves keyboard navigation).
      final bool standaloneEnter = await tester.sendKeyDownEvent(LogicalKeyboardKey.enter);
      await tester.sendKeyUpEvent(LogicalKeyboardKey.enter);
      expect(standaloneEnter, isFalse);
      expect(scanned, isEmpty);

      // Rapid burst + Enter -> emits barcode and consumes Enter.
      final bool enterHandled = await _sendHidBurst(
        tester,
        '8851234',
        clock: clock,
        terminator: LogicalKeyboardKey.enter,
      );
      expect(enterHandled, isTrue);
      expect(scanned, <String>['8851234']);
      expect(durations.single, const Duration(milliseconds: 84));

      // Rapid burst with Myanmar digits + NumpadEnter -> normalized ASCII barcode.
      clock.advance(const Duration(milliseconds: 200));
      final bool numpadHandled = await _sendHidBurst(
        tester,
        '၈၈၅၁၂၃၄',
        clock: clock,
        terminator: LogicalKeyboardKey.numpadEnter,
      );
      expect(numpadHandled, isTrue);
      expect(scanned, <String>['8851234', '8851234']);

      // Rapid burst + Tab -> accepted and Tab consumed.
      clock.advance(const Duration(milliseconds: 200));
      final bool tabHandled = await _sendHidBurst(
        tester,
        'CUST-1234',
        clock: clock,
        terminator: LogicalKeyboardKey.tab,
      );
      expect(tabHandled, isTrue);
      expect(scanned, <String>['8851234', '8851234', 'CUST-1234']);
    });

    testWidgets('works out-of-the-box with default wall-clock DateTime.now', (
      WidgetTester tester,
    ) async {
      final scanned = <String>[];

      await tester.pumpWidget(
        _wrapWithApp(
          PosHardwareScannerListener(
            enabled: true,
            onBarcodeScanned: scanned.add,
            child: const Center(child: Text('Default Clock')),
          ),
        ),
      );

      final bool handled = await _sendHidBurst(tester, '8851234');
      expect(handled, isTrue);
      expect(scanned, <String>['8851234']);
    });

    testWidgets('ignores KeyRepeatEvent and KeyUpEvent so held keys never duplicate characters', (
      WidgetTester tester,
    ) async {
      final clock = _FakeClock();
      final scanned = <String>[];

      await tester.pumpWidget(
        _wrapWithApp(
          PosHardwareScannerListener(
            enabled: true,
            clock: clock.now,
            onBarcodeScanned: scanned.add,
            child: const SizedBox.shrink(),
          ),
        ),
      );

      for (final ch in <String>['8', '5', '1', '2']) {
        final key = _logicalKeyForChar(ch);
        await tester.sendKeyDownEvent(key, character: ch);
        clock.advance(const Duration(milliseconds: 8));
        await tester.sendKeyRepeatEvent(key, character: ch);
        clock.advance(const Duration(milliseconds: 8));
        await tester.sendKeyUpEvent(key);
        clock.advance(const Duration(milliseconds: 8));
      }
      await tester.sendKeyDownEvent(LogicalKeyboardKey.enter);
      await tester.sendKeyUpEvent(LogicalKeyboardKey.enter);

      expect(scanned, <String>['8512']);
    });

    testWidgets(
      'does NOT intercept when enabled is false and detaches cleanly on disable/dispose',
      (WidgetTester tester) async {
        final clock = _FakeClock();
        final scanned = <String>[];

        await tester.pumpWidget(
          _wrapWithApp(
            PosHardwareScannerListener(
              enabled: false,
              clock: clock.now,
              onBarcodeScanned: scanned.add,
              child: const Text('Disabled'),
            ),
          ),
        );

        final bool handledDisabled = await _sendHidBurst(tester, '8851234', clock: clock);
        expect(handledDisabled, isFalse);
        expect(scanned, isEmpty);

        // Enable dynamically -> starts capturing.
        clock.advance(const Duration(milliseconds: 200));
        await tester.pumpWidget(
          _wrapWithApp(
            PosHardwareScannerListener(
              enabled: true,
              clock: clock.now,
              onBarcodeScanned: scanned.add,
              child: const Text('Enabled'),
            ),
          ),
        );

        final bool handledEnabled = await _sendHidBurst(tester, '8851234', clock: clock);
        expect(handledEnabled, isTrue);
        expect(scanned, <String>['8851234']);

        // Disable again -> detaches immediately.
        clock.advance(const Duration(milliseconds: 200));
        await tester.pumpWidget(
          _wrapWithApp(
            PosHardwareScannerListener(
              enabled: false,
              clock: clock.now,
              onBarcodeScanned: scanned.add,
              child: const Text('Disabled Again'),
            ),
          ),
        );

        final bool handledAfterDisable = await _sendHidBurst(tester, '8859999', clock: clock);
        expect(handledAfterDisable, isFalse);
        expect(scanned, <String>['8851234']);

        // Dispose removes handler cleanly with no lingering callbacks.
        await tester.pumpWidget(const MaterialApp(home: SizedBox.shrink()));
        clock.advance(const Duration(milliseconds: 200));
        await _sendHidBurst(tester, '8850000', clock: clock);
        expect(scanned, <String>['8851234']);
      },
    );

    testWidgets('does NOT hijack keystrokes when a TextField (EditableText) holds focus', (
      WidgetTester tester,
    ) async {
      final clock = _FakeClock();
      final scanned = <String>[];
      final controller = TextEditingController();
      addTearDown(controller.dispose);

      await tester.pumpWidget(
        _wrapWithApp(
          PosHardwareScannerListener(
            enabled: true,
            clock: clock.now,
            onBarcodeScanned: scanned.add,
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: TextField(
                key: const ValueKey<String>('pos-search-field'),
                controller: controller,
              ),
            ),
          ),
        ),
      );

      await tester.tap(find.byKey(const ValueKey<String>('pos-search-field')));
      await tester.pump();
      expect(FocusManager.instance.primaryFocus, isNotNull);

      final bool handled = await _sendHidBurst(tester, '8851234', clock: clock);
      expect(handled, isFalse);
      expect(scanned, isEmpty);

      // Unfocusing the TextField restores HID capture immediately.
      FocusManager.instance.primaryFocus?.unfocus();
      await tester.pump();
      clock.advance(const Duration(milliseconds: 200));

      final bool handledAfterUnfocus = await _sendHidBurst(tester, '8851234', clock: clock);
      expect(handledAfterUnfocus, isTrue);
      expect(scanned, <String>['8851234']);
    });

    testWidgets('does NOT hijack keystrokes when a modal dialog is open above the route', (
      WidgetTester tester,
    ) async {
      final clock = _FakeClock();
      final scanned = <String>[];

      await tester.pumpWidget(
        _wrapWithApp(
          PosHardwareScannerListener(
            enabled: true,
            clock: clock.now,
            onBarcodeScanned: scanned.add,
            child: Builder(
              builder: (BuildContext context) => Center(
                child: ElevatedButton(
                  key: const ValueKey<String>('open-dialog-btn'),
                  onPressed: () {
                    showDialog<void>(
                      context: context,
                      builder: (BuildContext dialogContext) => AlertDialog(
                        title: const Text('Manager Approval'),
                        actions: <Widget>[
                          TextButton(
                            key: const ValueKey<String>('close-dialog-btn'),
                            onPressed: () => Navigator.of(dialogContext).pop(),
                            child: const Text('Close'),
                          ),
                        ],
                      ),
                    );
                  },
                  child: const Text('Open Dialog'),
                ),
              ),
            ),
          ),
        ),
      );

      // Open modal dialog on top of the listener's route.
      await tester.tap(find.byKey(const ValueKey<String>('open-dialog-btn')));
      await tester.pumpAndSettle();
      expect(find.text('Manager Approval'), findsOneWidget);

      final bool handledWhileDialogOpen = await _sendHidBurst(tester, '8851234', clock: clock);
      expect(handledWhileDialogOpen, isFalse);
      expect(scanned, isEmpty);

      // Close dialog -> underlying route becomes current again and resumes scanning.
      await tester.tap(find.byKey(const ValueKey<String>('close-dialog-btn')));
      await tester.pumpAndSettle();
      clock.advance(const Duration(milliseconds: 200));

      final bool handledAfterClose = await _sendHidBurst(tester, '8851234', clock: clock);
      expect(handledAfterClose, isTrue);
      expect(scanned, <String>['8851234']);
    });

    testWidgets('ignores Ctrl/Alt/Meta modifier combinations while allowing Shift', (
      WidgetTester tester,
    ) async {
      final clock = _FakeClock();
      final scanned = <String>[];

      await tester.pumpWidget(
        _wrapWithApp(
          PosHardwareScannerListener(
            enabled: true,
            clock: clock.now,
            onBarcodeScanned: scanned.add,
            child: const SizedBox.shrink(),
          ),
        ),
      );

      // Holding Control, Alt, or Meta prevents interception.
      for (final modifier in <LogicalKeyboardKey>[
        LogicalKeyboardKey.controlLeft,
        LogicalKeyboardKey.altLeft,
        LogicalKeyboardKey.metaLeft,
      ]) {
        await tester.sendKeyDownEvent(modifier);
        final bool handledWithModifier = await _sendHidBurst(tester, '8851234', clock: clock);
        await tester.sendKeyUpEvent(modifier);
        expect(handledWithModifier, isFalse);
        clock.advance(const Duration(milliseconds: 200));
      }
      expect(scanned, isEmpty);

      // Holding Shift for uppercase SKU prefixes is allowed cleanly.
      await tester.sendKeyDownEvent(LogicalKeyboardKey.shiftLeft);
      for (final ch in <String>['C', 'U', 'S', 'T']) {
        final key = _logicalKeyForChar(ch);
        await tester.sendKeyDownEvent(key, character: ch);
        await tester.sendKeyUpEvent(key);
        clock.advance(const Duration(milliseconds: 12));
      }
      await tester.sendKeyUpEvent(LogicalKeyboardKey.shiftLeft);
      for (final ch in <String>['-', '1', '2', '3']) {
        final key = _logicalKeyForChar(ch);
        await tester.sendKeyDownEvent(key, character: ch);
        await tester.sendKeyUpEvent(key);
        clock.advance(const Duration(milliseconds: 12));
      }
      final bool handledWithShift = await tester.sendKeyDownEvent(LogicalKeyboardKey.enter);
      await tester.sendKeyUpEvent(LogicalKeyboardKey.enter);
      expect(handledWithShift, isTrue);
      expect(scanned, <String>['CUST-123']);
    });
  });

  group('PosHardwareScannerTestCard', () {
    testWidgets('renders cleanly in EN & MY with zero BackdropFilter and >= 48dp touch targets', (
      WidgetTester tester,
    ) async {
      final SemanticsHandle semantics = tester.ensureSemantics();
      try {
        // English rendering + accessibility tap-target & contrast audit.
        await tester.pumpWidget(
          _wrapWithApp(
            const SingleChildScrollView(
              padding: EdgeInsets.all(16),
              child: PosHardwareScannerTestCard(isMyanmar: false),
            ),
          ),
        );
        await tester.pumpAndSettle();

        expect(find.byKey(const ValueKey<String>('pos-hid-scanner-test-card')), findsOneWidget);
        expect(find.text('Hardware Barcode Scanner Test'), findsOneWidget);
        expect(find.text('Ready'), findsOneWidget);
        expect(find.text('Test Scanner'), findsOneWidget);
        expect(find.byType(BackdropFilter), findsNothing);

        final Size toggleSize = tester.getSize(
          find.byKey(const ValueKey<String>('pos-hid-test-toggle-button')),
        );
        expect(toggleSize.height, greaterThanOrEqualTo(48));
        expect(toggleSize.width, greaterThanOrEqualTo(48));
        await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
        await expectLater(tester, meetsGuideline(iOSTapTargetGuideline));
        await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
        await expectLater(tester, meetsGuideline(textContrastGuideline));

        // Myanmar rendering with zero BackdropFilter, compact phone width, and 2.0x text scale.
        await tester.binding.setSurfaceSize(const Size(320, 640));
        addTearDown(() => tester.binding.setSurfaceSize(null));

        await tester.pumpWidget(
          _wrapWithApp(
            const SingleChildScrollView(
              padding: EdgeInsets.all(16),
              child: PosHardwareScannerTestCard(isMyanmar: true),
            ),
            locale: AppLocaleCode.my,
            textScale: 2.0,
          ),
        );
        await tester.pumpAndSettle();

        expect(find.text('USB / Bluetooth ဘားကုဒ်စကင်နာ စမ်းသပ်ရန်'), findsOneWidget);
        expect(find.text('အသင့်'), findsOneWidget);
        expect(find.text('စကင်နာ စမ်းသပ်မည်'), findsOneWidget);
        expect(find.byType(BackdropFilter), findsNothing);
      } finally {
        semantics.dispose();
      }
    });

    testWidgets('captures a test scan in Listening mode and displays code + duration in ms', (
      WidgetTester tester,
    ) async {
      final clock = _FakeClock();
      final captured = <String>[];

      await tester.pumpWidget(
        _wrapWithApp(
          SingleChildScrollView(
            padding: const EdgeInsets.all(16),
            child: PosHardwareScannerTestCard(
              isMyanmar: false,
              clock: clock.now,
              onTestScanCaptured: captured.add,
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      // Before tapping Test Scanner, HID bursts are ignored by the test card.
      await _sendHidBurst(tester, '8851234', clock: clock);
      expect(captured, isEmpty);
      expect(find.byKey(const ValueKey<String>('pos-hid-test-result-panel')), findsNothing);

      // Tap Test Scanner to enter Listening mode.
      await tester.tap(find.byKey(const ValueKey<String>('pos-hid-test-toggle-button')));
      await tester.pumpAndSettle();
      expect(find.text('Listening'), findsOneWidget);
      expect(find.text('Stop Listening'), findsOneWidget);

      // Send a rapid 7-char HID burst (7 * 10ms = 70ms total burst duration).
      clock.advance(const Duration(milliseconds: 200));
      final bool handled = await _sendHidBurst(
        tester,
        '8851234',
        clock: clock,
        interKeyGap: const Duration(milliseconds: 10),
      );
      await tester.pumpAndSettle();

      expect(handled, isTrue);
      expect(captured, <String>['8851234']);
      expect(find.byKey(const ValueKey<String>('pos-hid-test-result-panel')), findsOneWidget);
      expect(find.byKey(const ValueKey<String>('pos-hid-test-captured-code')), findsOneWidget);
      expect(find.text('8851234'), findsOneWidget);
      expect(find.text('70 ms'), findsOneWidget);
      expect(find.text('Product Barcode'), findsOneWidget);
      expect(find.byType(BackdropFilter), findsNothing);

      // Stop listening -> status transitions to Verified.
      await tester.tap(find.byKey(const ValueKey<String>('pos-hid-test-toggle-button')));
      await tester.pumpAndSettle();
      expect(find.text('Verified'), findsOneWidget);
      expect(find.text('Scan Again'), findsOneWidget);

      // Clear result resets back to Ready.
      await tester.tap(find.byKey(const ValueKey<String>('pos-hid-test-clear-button')));
      await tester.pumpAndSettle();
      expect(find.byKey(const ValueKey<String>('pos-hid-test-result-panel')), findsNothing);
      expect(find.text('Ready'), findsOneWidget);
    });

    testWidgets('shows Disabled state and blocks listening when hardwareScannerEnabled is false', (
      WidgetTester tester,
    ) async {
      await tester.pumpWidget(
        _wrapWithApp(
          const SingleChildScrollView(
            padding: EdgeInsets.all(16),
            child: PosHardwareScannerTestCard(isMyanmar: false, hardwareScannerEnabled: false),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('Disabled'), findsOneWidget);
      await tester.tap(find.byKey(const ValueKey<String>('pos-hid-test-toggle-button')));
      await tester.pumpAndSettle();
      expect(find.text('Listening'), findsNothing);
      expect(find.text('Disabled'), findsOneWidget);
    });
  });
}
