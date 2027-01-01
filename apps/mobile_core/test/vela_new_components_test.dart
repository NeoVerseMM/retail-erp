import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:vela_mobile_core/enums/vela_enums.dart';
import 'package:vela_mobile_core/preferences/preferences_models.dart';
import 'package:vela_mobile_core/theme/app_theme.dart';
import 'package:vela_mobile_core/theme/app_tokens.dart';
import 'package:vela_mobile_core/widgets/vela_metric_strip.dart';
import 'package:vela_mobile_core/widgets/vela_qty_stepper.dart';
import 'package:vela_mobile_core/widgets/vela_search_field.dart';
import 'package:vela_mobile_core/widgets/vela_segmented_control.dart';
import 'package:vela_mobile_core/widgets/vela_switch.dart';
import 'package:vela_mobile_core/widgets/vela_text_field.dart';

Widget _wrapTestApp({
  required Widget child,
  Size size = const Size(390, 844),
  bool dark = false,
  bool highContrast = false,
  bool disableAnimations = false,
  AppLocaleCode locale = AppLocaleCode.en,
  TextScaler textScaler = TextScaler.noScaling,
}) {
  final theme = dark
      ? (highContrast ? AppTheme.highContrastDark(locale: locale) : AppTheme.dark(locale: locale))
      : (highContrast
            ? AppTheme.highContrastLight(locale: locale)
            : AppTheme.light(locale: locale));
  return MediaQuery(
    data: MediaQueryData(
      size: size,
      disableAnimations: disableAnimations,
      highContrast: highContrast,
      textScaler: textScaler,
    ),
    child: MaterialApp(
      theme: theme,
      locale: Locale(locale == AppLocaleCode.my ? 'my' : 'en'),
      home: Scaffold(body: child),
    ),
  );
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  group('VelaSearchField', () {
    testWidgets(
      'transitions rest -> focus with 3px Indigo halo, clears query, triggers scan, and meets tap guidelines',
      (WidgetTester tester) async {
        final semanticsHandle = tester.ensureSemantics();
        final controller = TextEditingController();
        final focusNode = FocusNode();
        String lastChanged = '';
        String lastSubmitted = '';
        var clearCalls = 0;
        var scanCalls = 0;

        try {
          await tester.pumpWidget(
            _wrapTestApp(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: VelaSearchField(
                  fieldKey: const ValueKey<String>('pos-stock-search'),
                  controller: controller,
                  focusNode: focusNode,
                  hintText: 'Search SKU or barcode',
                  onChanged: (String v) => lastChanged = v,
                  onSubmitted: (String v) => lastSubmitted = v,
                  onClear: () => clearCalls++,
                  onScanPressed: () => scanCalls++,
                  scanLabel: 'Scan',
                ),
              ),
            ),
          );

          expect(find.byType(BackdropFilter), findsNothing);
          expect(find.byKey(const ValueKey<String>('pos-stock-search')), findsOneWidget);

          // Rest decoration: #F2F4F9 fill, no focus halo, clear button hidden.
          final AnimatedContainer restContainer = tester.widget<AnimatedContainer>(
            find.descendant(
              of: find.byType(VelaSearchField),
              matching: find.byType(AnimatedContainer),
            ),
          );
          final restDeco = restContainer.decoration! as BoxDecoration;
          expect(restDeco.color, const Color(0xFFF2F4F9));
          expect(restDeco.boxShadow, isEmpty);
          expect(find.byKey(const ValueKey<String>('vela_search_clear_button')), findsNothing);

          // Focus & enter text -> surface fill, accent border, 3px Indigo halo, clear button shown.
          await tester.tap(find.byKey(const ValueKey<String>('pos-stock-search')));
          await tester.pumpAndSettle();

          final AnimatedContainer focusedContainer = tester.widget<AnimatedContainer>(
            find.descendant(
              of: find.byType(VelaSearchField),
              matching: find.byType(AnimatedContainer),
            ),
          );
          final focusedDeco = focusedContainer.decoration! as BoxDecoration;
          expect(focusedDeco.color, AppSemanticColors.light.surface);
          expect(focusedDeco.boxShadow, hasLength(1));
          expect(focusedDeco.boxShadow!.single.spreadRadius, 3);
          expect(focusedDeco.boxShadow!.single.blurRadius, 0);

          await tester.enterText(
            find.byKey(const ValueKey<String>('pos-stock-search')),
            'SKU-8841',
          );
          await tester.pumpAndSettle();
          expect(lastChanged, 'SKU-8841');
          expect(find.byKey(const ValueKey<String>('vela_search_clear_button')), findsOneWidget);

          await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
          await expectLater(tester, meetsGuideline(iOSTapTargetGuideline));
          await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));

          await tester.testTextInput.receiveAction(TextInputAction.search);
          await tester.pump();
          expect(lastSubmitted, 'SKU-8841');

          // Tap Scan pill.
          await tester.tap(find.byKey(const ValueKey<String>('vela_search_scan_button')));
          await tester.pump();
          expect(scanCalls, 1);

          // Tap Clear button.
          await tester.tap(find.byKey(const ValueKey<String>('vela_search_clear_button')));
          await tester.pumpAndSettle();
          expect(controller.text, isEmpty);
          expect(clearCalls, 1);
          expect(lastChanged, '');
          expect(find.byKey(const ValueKey<String>('vela_search_clear_button')), findsNothing);

          // Unmount should NOT dispose externally supplied controller or focusNode.
          await tester.pumpWidget(_wrapTestApp(child: const SizedBox.shrink()));
          controller.text = 'still-alive';
          expect(controller.text, 'still-alive');
          expect(focusNode.hasFocus, isFalse);
        } finally {
          controller.dispose();
          focusNode.dispose();
          semanticsHandle.dispose();
        }
      },
    );

    testWidgets('renders dark mode colors, Myanmar safety, and Reduce Motion Duration.zero', (
      WidgetTester tester,
    ) async {
      await tester.pumpWidget(
        _wrapTestApp(
          dark: true,
          disableAnimations: true,
          locale: AppLocaleCode.my,
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: VelaSearchField(
              hintText: 'ပစ္စည်း ရှာဖွေရန်',
              isMyanmar: true,
              onScanPressed: () {},
            ),
          ),
        ),
      );

      final container = tester.widget<AnimatedContainer>(
        find.descendant(of: find.byType(VelaSearchField), matching: find.byType(AnimatedContainer)),
      );
      expect(container.duration, Duration.zero);
      final deco = container.decoration! as BoxDecoration;
      expect(deco.color, const Color(0xFF1A1E2B));

      await tester.enterText(find.byType(TextField), 'ကော်ဖီ');
      await tester.pump();

      final focusedContainer = tester.widget<AnimatedContainer>(
        find.descendant(of: find.byType(VelaSearchField), matching: find.byType(AnimatedContainer)),
      );
      expect((focusedContainer.decoration! as BoxDecoration).color, const Color(0xFF12151E));

      final textField = tester.widget<TextField>(find.byType(TextField));
      expect(textField.style!.height, greaterThanOrEqualTo(1.6));
      expect(textField.style!.letterSpacing, 0);

      final clearBtn = tester.widget<IconButton>(
        find.byKey(const ValueKey<String>('vela_search_clear_button')),
      );
      expect(clearBtn.tooltip, 'ရှာဖွေမှု ဖျက်မည်');
    });
  });

  group('VelaSegmentedControl', () {
    testWidgets(
      'glides thumb via AnimatedPositioned, updates selection, and meets tap guidelines',
      (WidgetTester tester) async {
        final semanticsHandle = tester.ensureSemantics();
        try {
          var selected = 'day';
          const options = <VelaSegmentOption<String>>[
            VelaSegmentOption<String>(
              key: ValueKey<String>('seg_day'),
              value: 'day',
              label: 'Today',
              icon: Icons.today_rounded,
            ),
            VelaSegmentOption<String>(
              key: ValueKey<String>('seg_week'),
              value: 'week',
              label: '7 Days',
            ),
            VelaSegmentOption<String>(
              key: ValueKey<String>('seg_month'),
              value: 'month',
              label: '30 Days',
            ),
          ];

          await tester.pumpWidget(
            _wrapTestApp(
              child: StatefulBuilder(
                builder: (BuildContext context, StateSetter setState) {
                  return Padding(
                    padding: const EdgeInsets.all(16),
                    child: VelaSegmentedControl<String>(
                      options: options,
                      selectedValue: selected,
                      onChanged: (String next) => setState(() => selected = next),
                    ),
                  );
                },
              ),
            ),
          );

          expect(find.byType(BackdropFilter), findsNothing);
          expect(find.byType(AnimatedPositioned), findsOneWidget);

          final initialPositioned = tester.widget<AnimatedPositioned>(
            find.byType(AnimatedPositioned),
          );
          expect(initialPositioned.duration, AppMotion.moderate);
          expect(initialPositioned.left, closeTo(3.0, 0.1));

          final controlSize = tester.getSize(find.byType(VelaSegmentedControl<String>));
          expect(controlSize.height, greaterThanOrEqualTo(48));

          await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
          await expectLater(tester, meetsGuideline(iOSTapTargetGuideline));
          await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));

          // Tap last option -> thumb glides right.
          await tester.tap(find.byKey(const ValueKey<String>('seg_month')));
          await tester.pumpAndSettle();

          expect(selected, 'month');
          final movedPositioned = tester.widget<AnimatedPositioned>(
            find.byType(AnimatedPositioned),
          );
          expect(movedPositioned.left!, greaterThan(initialPositioned.left! + 100));
        } finally {
          semanticsHandle.dispose();
        }
      },
    );

    testWidgets('supports compact expand=false, dark mode, Myanmar text, and Reduce Motion', (
      WidgetTester tester,
    ) async {
      var selected = 0;

      await tester.pumpWidget(
        _wrapTestApp(
          dark: true,
          disableAnimations: true,
          locale: AppLocaleCode.my,
          child: Center(
            child: StatefulBuilder(
              builder: (BuildContext context, StateSetter setState) {
                return VelaSegmentedControl<int>(
                  expand: false,
                  isMyanmar: true,
                  selectedValue: selected,
                  options: const <VelaSegmentOption<int>>[
                    VelaSegmentOption<int>(value: 0, label: 'လက်ငင်း'),
                    VelaSegmentOption<int>(value: 1, label: 'အကြွေး'),
                  ],
                  onChanged: (int next) => setState(() => selected = next),
                );
              },
            ),
          ),
        ),
      );

      final compactWidth = tester.getSize(find.byType(VelaSegmentedControl<int>)).width;
      expect(compactWidth, lessThan(390));

      final align = tester.widget<AnimatedAlign>(find.byType(AnimatedAlign));
      expect(align.duration, Duration.zero);

      await tester.tap(find.text('အကြွေး'));
      await tester.pumpAndSettle();
      expect(selected, 1);

      final style = tester.widget<AnimatedDefaultTextStyle>(
        find.byType(AnimatedDefaultTextStyle).first,
      );
      expect(style.style.height, greaterThanOrEqualTo(1.6));
      expect(style.style.letterSpacing, 0);
    });
  });

  group('VelaSwitch', () {
    testWidgets('elongates thumb on press, toggles cleanly, and meets tap target guidelines', (
      WidgetTester tester,
    ) async {
      final semanticsHandle = tester.ensureSemantics();
      try {
        var enabled = false;

        await tester.pumpWidget(
          _wrapTestApp(
            child: Center(
              child: StatefulBuilder(
                builder: (BuildContext context, StateSetter setState) {
                  return VelaSwitch(
                    value: enabled,
                    semanticLabel: 'Auto-print receipt',
                    onChanged: (bool next) => setState(() => enabled = next),
                  );
                },
              ),
            ),
          ),
        );

        expect(find.byType(BackdropFilter), findsNothing);
        final switchSize = tester.getSize(find.byType(VelaSwitch));
        expect(switchSize.width, greaterThanOrEqualTo(48));
        expect(switchSize.height, greaterThanOrEqualTo(48));

        final trackSize = tester.getSize(find.byKey(const ValueKey<String>('vela_switch_track')));
        expect(trackSize, const Size(50, 28));

        final restThumbSize = tester.getSize(
          find.byKey(const ValueKey<String>('vela_switch_thumb')),
        );
        expect(restThumbSize, const Size(20, 20));

        await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
        await expectLater(tester, meetsGuideline(iOSTapTargetGuideline));
        await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));

        // Press down -> thumb elongates horizontally to 25x20.
        final gesture = await tester.startGesture(tester.getCenter(find.byType(VelaSwitch)));
        await tester.pumpAndSettle();
        final pressedThumbSize = tester.getSize(
          find.byKey(const ValueKey<String>('vela_switch_thumb')),
        );
        expect(pressedThumbSize, const Size(25, 20));

        // Release -> toggles ON and thumb returns to 20x20.
        await gesture.up();
        await tester.pumpAndSettle();
        expect(enabled, isTrue);
        expect(
          tester.getSize(find.byKey(const ValueKey<String>('vela_switch_thumb'))),
          const Size(20, 20),
        );

        final trackWidget = tester.widget<AnimatedContainer>(
          find.byKey(const ValueKey<String>('vela_switch_track')),
        );
        expect((trackWidget.decoration! as BoxDecoration).color, AppSemanticColors.light.primary);
      } finally {
        semanticsHandle.dispose();
      }
    });

    testWidgets('respects dark mode, high-contrast 2px border, and Reduce Motion Duration.zero', (
      WidgetTester tester,
    ) async {
      await tester.pumpWidget(
        _wrapTestApp(
          dark: true,
          highContrast: true,
          disableAnimations: true,
          child: Center(
            child: VelaSwitch(value: false, semanticLabel: 'Offline queue', onChanged: (bool _) {}),
          ),
        ),
      );

      final track = tester.widget<AnimatedContainer>(
        find.byKey(const ValueKey<String>('vela_switch_track')),
      );
      expect(track.duration, Duration.zero);
      final deco = track.decoration! as BoxDecoration;
      expect(deco.color, const Color(0xFF2A3042));
      expect((deco.border! as Border).top.width, 2);

      // Under Reduce Motion, thumb stays 20x20 even while pressed.
      final gesture = await tester.startGesture(tester.getCenter(find.byType(VelaSwitch)));
      await tester.pump();
      expect(
        tester.getSize(find.byKey(const ValueKey<String>('vela_switch_thumb'))),
        const Size(20, 20),
      );
      await gesture.up();
      await tester.pump();
    });
  });

  group('VelaTextField & MyanmarDigitTextInputFormatter', () {
    test('MyanmarDigitTextInputFormatter normalizes Burmese numerals preserving selection', () {
      const formatter = MyanmarDigitTextInputFormatter();
      const oldValue = TextEditingValue(text: '', selection: TextSelection.collapsed(offset: 0));
      const newValue = TextEditingValue(
        text: '၅၀၀၀၀',
        selection: TextSelection.collapsed(offset: 5),
      );

      final formatted = formatter.formatEditUpdate(oldValue, newValue);
      expect(formatted.text, '50000');
      expect(formatted.selection, const TextSelection.collapsed(offset: 5));

      const mixed = TextEditingValue(
        text: 'INV-၁၂၃.၄၅',
        selection: TextSelection.collapsed(offset: 7),
      );
      final formattedMixed = formatter.formatEditUpdate(oldValue, mixed);
      expect(formattedMixed.text, 'INV-123.45');
      expect(formattedMixed.selection, const TextSelection.collapsed(offset: 7));
    });

    testWidgets(
      'converts Myanmar digits live, toggles password visibility, shows crimson error halo, and meets tap guidelines',
      (WidgetTester tester) async {
        final semanticsHandle = tester.ensureSemantics();
        final amountController = TextEditingController();
        final formKey = GlobalKey<FormState>();
        String lastAmount = '';

        try {
          await tester.pumpWidget(
            _wrapTestApp(
              child: Form(
                key: formKey,
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: <Widget>[
                      VelaTextField(
                        fieldKey: const ValueKey<String>('cash_amount_input'),
                        label: 'Cash Tendered',
                        prefixText: 'MMK',
                        helperText: 'Enter amount received',
                        controller: amountController,
                        normalizeMyanmarDigits: true,
                        keyboardType: TextInputType.number,
                        onChanged: (String v) => lastAmount = v,
                        validator: (String? v) =>
                            (v == null || v.isEmpty) ? 'Amount is required' : null,
                      ),
                      const SizedBox(height: 16),
                      const VelaTextField(
                        fieldKey: ValueKey<String>('passcode_input'),
                        label: 'Passcode',
                        prefixIcon: Icons.lock_outline_rounded,
                        isPassword: true,
                        hintText: 'Enter passcode',
                      ),
                    ],
                  ),
                ),
              ),
            ),
          );

          expect(find.byType(BackdropFilter), findsNothing);
          expect(find.text('MMK'), findsOneWidget);
          expect(find.text('Enter amount received'), findsOneWidget);

          await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
          await expectLater(tester, meetsGuideline(iOSTapTargetGuideline));
          await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));

          // Validate empty -> crimson border & error message without layout jump or focus drop.
          final beforeInputTop = tester
              .getTopLeft(find.byKey(const ValueKey<String>('vela_text_field_container')).first)
              .dy;
          await tester.tap(find.byKey(const ValueKey<String>('cash_amount_input')));
          await tester.pumpAndSettle();
          expect(formKey.currentState!.validate(), isFalse);
          await tester.pumpAndSettle();
          expect(find.text('Amount is required'), findsOneWidget);
          final afterInputTop = tester
              .getTopLeft(find.byKey(const ValueKey<String>('vela_text_field_container')).first)
              .dy;
          expect(afterInputTop, closeTo(beforeInputTop, 0.1));
          expect(tester.testTextInput.isVisible, isTrue);

          final errorContainer = tester.widget<AnimatedContainer>(
            find.byKey(const ValueKey<String>('vela_text_field_container')).first,
          );
          final errorDeco = errorContainer.decoration! as BoxDecoration;
          expect((errorDeco.border! as Border).top.color, AppSemanticColors.light.danger);
          expect(
            errorDeco.boxShadow!.single.color.r,
            closeTo(AppSemanticColors.light.danger.r, 0.02),
          );
          expect(errorDeco.boxShadow!.single.spreadRadius, 3);

          // Enter Myanmar digits -> normalized live to ASCII '50000'.
          await tester.enterText(find.byKey(const ValueKey<String>('cash_amount_input')), '၅၀၀၀၀');
          await tester.pumpAndSettle();
          expect(amountController.text, '50000');
          expect(lastAmount, '50000');
          expect(formKey.currentState!.validate(), isTrue);

          // Password field obscures by default and toggles via accessible eye button.
          final obscuredField = tester.widget<TextField>(
            find.byKey(const ValueKey<String>('passcode_input')),
          );
          expect(obscuredField.obscureText, isTrue);

          await tester.tap(find.byKey(const ValueKey<String>('vela_text_field_password_toggle')));
          await tester.pump();
          final revealedField = tester.widget<TextField>(
            find.byKey(const ValueKey<String>('passcode_input')),
          );
          expect(revealedField.obscureText, isFalse);

          // Unmount must not dispose external controller.
          await tester.pumpWidget(_wrapTestApp(child: const SizedBox.shrink()));
          amountController.text = '1000';
          expect(amountController.text, '1000');
        } finally {
          amountController.dispose();
          semanticsHandle.dispose();
        }
      },
    );

    testWidgets('supports dark mode, Myanmar typography safety, and Reduce Motion', (
      WidgetTester tester,
    ) async {
      await tester.pumpWidget(
        _wrapTestApp(
          dark: true,
          disableAnimations: true,
          locale: AppLocaleCode.my,
          child: const Padding(
            padding: EdgeInsets.all(16),
            child: VelaTextField(
              label: 'ဖုန်းနံပါတ်',
              errorText: 'ဖုန်းနံပါတ် မှားနေပါသည်',
              isPassword: true,
              isMyanmar: true,
            ),
          ),
        ),
      );

      final container = tester.widget<AnimatedContainer>(
        find.byKey(const ValueKey<String>('vela_text_field_container')),
      );
      expect(container.duration, Duration.zero);
      expect((container.decoration! as BoxDecoration).color, const Color(0xFF12151E));

      final toggle = tester.widget<IconButton>(
        find.byKey(const ValueKey<String>('vela_text_field_password_toggle')),
      );
      expect(toggle.tooltip, 'စကားဝှက် ပြမည်');

      final errorTextWidget = tester.widget<Text>(find.text('ဖုန်းနံပါတ် မှားနေပါသည်'));
      expect(errorTextWidget.style!.height, greaterThanOrEqualTo(1.6));
      expect(errorTextWidget.style!.letterSpacing, 0);
    });
  });

  group('VelaMetricStrip', () {
    testWidgets(
      'renders hairline-divided 2-col phone grid and 4-col tablet grid with progress, tones, and tap guidelines',
      (WidgetTester tester) async {
        final semanticsHandle = tester.ensureSemantics();
        var tappedOverdue = false;

        try {
          final items = <VelaMetricItem>[
            const VelaMetricItem(
              label: 'Today Sales',
              value: '1,250,000',
              unitSuffix: 'MMK',
              icon: Icons.payments_outlined,
              tone: VelaStatusTone.info,
              detail: '18 invoices',
            ),
            const VelaMetricItem(
              label: 'Sync Health',
              value: '92%',
              icon: Icons.cloud_done_outlined,
              tone: VelaStatusTone.accent,
              progress: 0.92,
            ),
            VelaMetricItem(
              key: const ValueKey<String>('metric_overdue'),
              label: 'Overdue Invoices',
              value: '3',
              tone: VelaStatusTone.danger,
              detail: 'Action required',
              onTap: () => tappedOverdue = true,
            ),
            const VelaMetricItem(
              label: 'Low Stock',
              value: '7',
              tone: VelaStatusTone.warning,
              progress: 1.4, // clamps safely to 1.0
            ),
          ];

          // Phone width (390) -> 2 columns (2 rows => 1 horizontal Divider, 2 VerticalDividers).
          await tester.pumpWidget(
            _wrapTestApp(
              size: const Size(390, 844),
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: VelaMetricStrip(items: items),
              ),
            ),
          );

          expect(find.byType(BackdropFilter), findsNothing);
          expect(find.byType(Divider), findsOneWidget);
          expect(find.byType(VerticalDivider), findsNWidgets(2));
          // Warning & Danger items have icon == null -> 2 exception dots rendered.
          expect(find.byKey(const ValueKey<String>('vela_metric_exception_dot')), findsNWidgets(2));

          final progressIndicators = tester
              .widgetList<LinearProgressIndicator>(find.byType(LinearProgressIndicator))
              .toList();
          expect(progressIndicators, hasLength(2));
          expect(progressIndicators[0].value, closeTo(0.92, 0.001));
          expect(progressIndicators[1].value, 1.0); // clamped from 1.4

          await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
          await expectLater(tester, meetsGuideline(iOSTapTargetGuideline));
          await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));

          await tester.tap(find.byKey(const ValueKey<String>('metric_overdue')));
          await tester.pump();
          expect(tappedOverdue, isTrue);

          // Tablet/wide screen (900) -> 4 columns (1 row => 0 horizontal Dividers, 3 VerticalDividers).
          await tester.pumpWidget(
            _wrapTestApp(
              size: const Size(900, 800),
              dark: true,
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: VelaMetricStrip(items: items),
              ),
            ),
          );

          expect(find.byType(Divider), findsNothing);
          expect(find.byType(VerticalDivider), findsNWidgets(3));
        } finally {
          semanticsHandle.dispose();
        }
      },
    );

    testWidgets('enforces Myanmar typography safety and tabular numerals', (
      WidgetTester tester,
    ) async {
      await tester.pumpWidget(
        _wrapTestApp(
          locale: AppLocaleCode.my,
          child: const Padding(
            padding: EdgeInsets.all(16),
            child: VelaMetricStrip(
              isMyanmar: true,
              items: <VelaMetricItem>[
                VelaMetricItem(
                  label: 'ယနေ့ ရောင်းရငွေ',
                  value: '450,000',
                  unitSuffix: 'ကျပ်',
                  tone: VelaStatusTone.success,
                  icon: Icons.trending_up_rounded,
                ),
              ],
            ),
          ),
        ),
      );

      final labelText = tester.widget<Text>(find.text('ယနေ့ ရောင်းရငွေ'));
      expect(labelText.style!.height, greaterThanOrEqualTo(1.6));
      expect(labelText.style!.letterSpacing, 0);

      final richText = tester.widget<Text>(find.textContaining('450,000'));
      expect(richText.textSpan!.style!.fontFeatures, contains(const FontFeature.tabularFigures()));
    });
  });

  group('VelaQtyStepper', () {
    testWidgets(
      'performs exact Decimal math (1.5 + 0.5 = 2, 0.1 + 0.2 = 0.3), morphs to Trash at min, and meets tap guidelines',
      (WidgetTester tester) async {
        final semanticsHandle = tester.ensureSemantics();
        try {
          var qty = '1.5';
          var removedCount = 0;

          await tester.pumpWidget(
            _wrapTestApp(
              child: Center(
                child: StatefulBuilder(
                  builder: (BuildContext context, StateSetter setState) {
                    return VelaQtyStepper(
                      quantity: qty,
                      step: '0.5',
                      minQuantity: '1',
                      itemLabel: 'Arabica Beans',
                      onChanged: (String next) => setState(() => qty = next),
                      onRemove: () => removedCount++,
                    );
                  },
                ),
              ),
            ),
          );

          expect(find.byType(BackdropFilter), findsNothing);
          expect(find.text('1.5'), findsOneWidget);
          expect(find.byIcon(Icons.remove_rounded), findsOneWidget);
          expect(find.byIcon(Icons.delete_outline_rounded), findsNothing);

          await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
          await expectLater(tester, meetsGuideline(iOSTapTargetGuideline));
          await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));

          // 1.5 + 0.5 = 2 (exact Decimal)
          await tester.tap(find.byKey(const ValueKey<String>('vela_qty_stepper_increment')));
          await tester.pumpAndSettle();
          expect(qty, '2');
          expect(find.text('2'), findsOneWidget);

          // 2 - 0.5 = 1.5 -> - 0.5 = 1 (morphs to crimson Trash!)
          await tester.tap(find.byKey(const ValueKey<String>('vela_qty_stepper_decrement')));
          await tester.pumpAndSettle();
          expect(qty, '1.5');

          await tester.tap(find.byKey(const ValueKey<String>('vela_qty_stepper_decrement')));
          await tester.pumpAndSettle();
          expect(qty, '1');
          expect(find.byIcon(Icons.delete_outline_rounded), findsOneWidget);
          expect(find.byKey(const ValueKey<String>('vela_qty_stepper_trash')), findsOneWidget);

          // Tap Trash button -> invokes onRemove instead of dropping below minQuantity.
          await tester.tap(find.byKey(const ValueKey<String>('vela_qty_stepper_trash')));
          await tester.pumpAndSettle();
          expect(removedCount, 1);
          expect(qty, '1');

          // Exact 0.1 + 0.2 = 0.3 check (zero IEEE-754 0.30000000000000004 drift).
          var fracQty = '0.1';
          await tester.pumpWidget(
            _wrapTestApp(
              dark: true,
              child: Center(
                child: StatefulBuilder(
                  builder: (BuildContext context, StateSetter setState) {
                    return VelaQtyStepper(
                      quantity: fracQty,
                      step: '0.2',
                      minQuantity: '0.1',
                      compact: true,
                      showTrashAtMin: false,
                      onChanged: (String next) => setState(() => fracQty = next),
                    );
                  },
                ),
              ),
            ),
          );

          // Compact mode still satisfies >= 48dp accessible hit targets!
          await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
          await expectLater(tester, meetsGuideline(iOSTapTargetGuideline));
          await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));

          await tester.tap(find.byKey(const ValueKey<String>('vela_qty_stepper_increment')));
          await tester.pumpAndSettle();
          expect(fracQty, '0.3');
          expect(find.text('0.3'), findsOneWidget);
        } finally {
          semanticsHandle.dispose();
        }
      },
    );

    testWidgets('supports Myanmar labels and Reduce Motion parity', (WidgetTester tester) async {
      await tester.pumpWidget(
        _wrapTestApp(
          disableAnimations: true,
          locale: AppLocaleCode.my,
          child: Center(
            child: VelaQtyStepper(
              quantity: '1',
              isMyanmar: true,
              itemLabel: 'ကော်ဖီ',
              onChanged: (String _) {},
              onRemove: () {},
            ),
          ),
        ),
      );

      final trashTooltip = tester.widget<Tooltip>(
        find.ancestor(
          of: find.byKey(const ValueKey<String>('vela_qty_stepper_trash')),
          matching: find.byType(Tooltip),
        ),
      );
      expect(trashTooltip.message, 'ကော်ဖီ ဖယ်ရှားမည်');

      final incTooltip = tester.widget<Tooltip>(
        find.ancestor(
          of: find.byKey(const ValueKey<String>('vela_qty_stepper_increment')),
          matching: find.byType(Tooltip),
        ),
      );
      expect(incTooltip.message, 'ကော်ဖီ အရေအတွက် တိုးမည်');
    });

    testWidgets(
      'clamps decrements to minQuantity, enforces maxQuantity, and respects enabled=false',
      (WidgetTester tester) async {
        var qty = '1.25';
        await tester.pumpWidget(
          _wrapTestApp(
            child: Center(
              child: StatefulBuilder(
                builder: (BuildContext context, StateSetter setState) {
                  return VelaQtyStepper(
                    quantity: qty,
                    step: '0.5',
                    minQuantity: '1',
                    maxQuantity: '2',
                    onChanged: (String next) => setState(() => qty = next),
                  );
                },
              ),
            ),
          ),
        );

        // 1.25 - 0.5 = 0.75 -> clamped to minQuantity '1'
        await tester.tap(find.byKey(const ValueKey<String>('vela_qty_stepper_decrement')));
        await tester.pumpAndSettle();
        expect(qty, '1');

        // At min without onRemove -> further decrement does nothing.
        await tester.tap(find.byKey(const ValueKey<String>('vela_qty_stepper_decrement')));
        await tester.pumpAndSettle();
        expect(qty, '1');

        // 1 + 0.5 -> 1.5 -> + 0.5 -> 2 -> capped at maxQuantity '2'.
        await tester.tap(find.byKey(const ValueKey<String>('vela_qty_stepper_increment')));
        await tester.pumpAndSettle();
        expect(qty, '1.5');
        await tester.tap(find.byKey(const ValueKey<String>('vela_qty_stepper_increment')));
        await tester.pumpAndSettle();
        expect(qty, '2');
        await tester.tap(find.byKey(const ValueKey<String>('vela_qty_stepper_increment')));
        await tester.pumpAndSettle();
        expect(qty, '2');

        // Disabled stepper ignores taps.
        var changedWhileDisabled = false;
        var removedWhileDisabled = false;
        await tester.pumpWidget(
          _wrapTestApp(
            child: Center(
              child: VelaQtyStepper(
                quantity: '1',
                enabled: false,
                onChanged: (String _) => changedWhileDisabled = true,
                onRemove: () => removedWhileDisabled = true,
              ),
            ),
          ),
        );
        await tester.tap(find.byKey(const ValueKey<String>('vela_qty_stepper_trash')));
        await tester.tap(find.byKey(const ValueKey<String>('vela_qty_stepper_increment')));
        await tester.pump();
        expect(changedWhileDisabled, isFalse);
        expect(removedWhileDisabled, isFalse);
      },
    );
  });

  group('Compact 320px + 2.0x TextScaler & High-Contrast resilience', () {
    testWidgets('all 6 widgets render without overflow at 320px width and 2.0x text scale', (
      WidgetTester tester,
    ) async {
      await tester.pumpWidget(
        _wrapTestApp(
          size: const Size(320, 800),
          highContrast: true,
          textScaler: const TextScaler.linear(2.0),
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(12),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: <Widget>[
                VelaSearchField(hintText: 'Search items', onScanPressed: () {}),
                const SizedBox(height: 12),
                VelaSegmentedControl<String>(
                  selectedValue: 'a',
                  options: const <VelaSegmentOption<String>>[
                    VelaSegmentOption<String>(value: 'a', label: 'Cash'),
                    VelaSegmentOption<String>(value: 'b', label: 'Wallet'),
                  ],
                  onChanged: (String _) {},
                ),
                const SizedBox(height: 12),
                Row(
                  children: <Widget>[
                    VelaSwitch(value: true, semanticLabel: 'Thermal print', onChanged: (bool _) {}),
                    const SizedBox(width: 12),
                    VelaQtyStepper(quantity: '2', onChanged: (String _) {}, onRemove: () {}),
                  ],
                ),
                const SizedBox(height: 12),
                const VelaTextField(
                  label: 'Customer Phone',
                  prefixText: 'MMK',
                  helperText: 'Digits convert automatically',
                  normalizeMyanmarDigits: true,
                ),
                const SizedBox(height: 12),
                const VelaMetricStrip(
                  items: <VelaMetricItem>[
                    VelaMetricItem(label: 'Sales', value: '85,000', unitSuffix: 'MMK'),
                    VelaMetricItem(label: 'Orders', value: '12', tone: VelaStatusTone.success),
                    VelaMetricItem(label: 'Pending', value: '2', tone: VelaStatusTone.warning),
                  ],
                ),
              ],
            ),
          ),
        ),
      );

      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      expect(find.byType(BackdropFilter), findsNothing);
    });
  });
}
