import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:qr_flutter/qr_flutter.dart';
import 'package:vela_mobile_core/animations/vela_animations.dart';
import 'package:vela_mobile_core/constants/vela_constants.dart';
import 'package:vela_mobile_core/dialogs/vela_dialogs.dart';
import 'package:vela_mobile_core/enums/vela_enums.dart';
import 'package:vela_mobile_core/responsive/vela_responsive.dart';
import 'package:vela_mobile_core/theme/app_theme.dart';
import 'package:vela_mobile_core/theme/app_tokens.dart';
import 'package:vela_mobile_core/widgets/vela_widgets.dart';

Widget _wrapTestApp({
  required Widget child,
  Size size = const Size(390, 844),
  bool dark = false,
  bool highContrast = false,
  bool disableAnimations = false,
  TextScaler textScaler = TextScaler.noScaling,
}) {
  final theme = dark
      ? (highContrast ? AppTheme.highContrastDark() : AppTheme.dark())
      : (highContrast ? AppTheme.highContrastLight() : AppTheme.light());
  return MediaQuery(
    data: MediaQueryData(
      size: size,
      disableAnimations: disableAnimations,
      highContrast: highContrast,
      textScaler: textScaler,
    ),
    child: MaterialApp(
      theme: theme,
      home: Scaffold(body: child),
    ),
  );
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  group('VelaResponsiveData & VelaResponsiveContainer', () {
    test('classifies 320, 390, 430, 768, and 1200 widths with clamped proportionate metrics', () {
      final compact = VelaResponsiveData.fromSize(const Size(320, 568));
      expect(compact.screenClass, VelaScreenClass.compactPhone);
      expect(compact.isCompactPhone, isTrue);
      expect(compact.isTabletUp, isFalse);
      expect(compact.scale, 0.90);
      expect(compact.pagePadding, 12);
      expect(compact.cardPadding, 12);
      expect(compact.sectionGap, 14);
      expect(compact.gridColumns, 2);
      expect(compact.qrSize(), 168);
      expect(compact.fontSize(16), closeTo(14.4, 0.001));
      expect(compact.fontSize(10), 11); // clamped to min
      expect(compact.iconSize(20), closeTo(18.0, 0.001));
      expect(compact.iconSize(12), 14); // clamped to min
      expect(compact.spacing(16), closeTo(14.4, 0.001));
      expect(compact.screenPadding, const EdgeInsets.all(12));

      final phone = VelaResponsiveData.fromSize(const Size(390, 844));
      expect(phone.screenClass, VelaScreenClass.phone);
      expect(phone.isCompactPhone, isFalse);
      expect(phone.isTabletUp, isFalse);
      expect(phone.scale, 0.96);
      expect(phone.pagePadding, 16);
      expect(phone.cardPadding, 14);
      expect(phone.sectionGap, 16);
      expect(phone.gridColumns, 2);
      expect(phone.qrSize(), 196);
      expect(phone.fontSize(16), closeTo(15.36, 0.001));
      expect(phone.iconSize(20), closeTo(19.2, 0.001));

      final largePhone = VelaResponsiveData.fromSize(const Size(430, 932));
      expect(largePhone.screenClass, VelaScreenClass.largePhone);
      expect(largePhone.scale, 1.00);
      expect(largePhone.pagePadding, 16);
      expect(largePhone.cardPadding, 16);
      expect(largePhone.sectionGap, 18);
      expect(largePhone.gridColumns, 2);
      expect(largePhone.qrSize(), 196);
      expect(largePhone.fontSize(16), 16.0);
      expect(largePhone.iconSize(24), 24.0);

      final tablet = VelaResponsiveData.fromSize(const Size(768, 1024));
      expect(tablet.screenClass, VelaScreenClass.tablet);
      expect(tablet.isTabletUp, isTrue);
      expect(tablet.scale, 1.06);
      expect(tablet.pagePadding, 20);
      expect(tablet.cardPadding, 18);
      expect(tablet.sectionGap, 20);
      expect(tablet.gridColumns, 3);
      expect(tablet.qrSize(), 224);
      expect(tablet.fontSize(40), 36); // clamped to max
      expect(tablet.iconSize(44), 40); // clamped to max

      final desktop = VelaResponsiveData.fromSize(const Size(1200, 900));
      expect(desktop.screenClass, VelaScreenClass.desktop);
      expect(desktop.isTabletUp, isTrue);
      expect(desktop.isDesktop, isTrue);
      expect(desktop.scale, 1.08);
      expect(desktop.pagePadding, 24);
      expect(desktop.cardPadding, 20);
      expect(desktop.sectionGap, 24);
      expect(desktop.gridColumns, 4);
      expect(desktop.qrSize(), 224);
    });

    testWidgets('BuildContext helpers and VelaResponsiveContainer center wide screens', (
      WidgetTester tester,
    ) async {
      late VelaResponsiveData captured;
      late double icon20;
      late double font16;
      late bool tabletUp;

      await tester.pumpWidget(
        _wrapTestApp(
          size: const Size(1200, 800),
          child: VelaResponsiveContainer(
            maxWidth: VelaConstants.maxDetailWidth,
            child: Builder(
              builder: (BuildContext context) {
                captured = context.velaResponsive;
                icon20 = context.velaIcon(20);
                font16 = context.velaFont(16);
                tabletUp = context.isTabletUp;
                return const SizedBox(
                  key: ValueKey<String>('inner_content'),
                  width: double.infinity,
                  height: 100,
                );
              },
            ),
          ),
        ),
      );

      expect(captured.screenClass, VelaScreenClass.desktop);
      expect(icon20, closeTo(21.6, 0.001));
      expect(font16, closeTo(17.28, 0.001));
      expect(tabletUp, isTrue);

      final rect = tester.getRect(find.byKey(const ValueKey<String>('inner_content')));
      // Max width 760 minus desktop screenPadding (24 left + 24 right) = 712
      expect(rect.width, closeTo(VelaConstants.maxDetailWidth - 48, 0.1));
    });
  });

  group('VelaQrCodeCard', () {
    test('buildMemberQrPayload normalizes whitespace, case, Myanmar digits, and special chars', () {
      expect(VelaQrCodeCard.buildMemberQrPayload('cust-dw-001'), 'vela://member/CUST-DW-001');
      expect(VelaQrCodeCard.buildMemberQrPayload('  CUST-DW-၀၀၉  '), 'vela://member/CUST-DW-009');
      expect(VelaQrCodeCard.buildMemberQrPayload('   '), '');
      expect(VelaQrCodeCard.buildMemberQrPayload('CUST#1?x'), 'vela://member/CUST%231%3FX');
    });

    testWidgets('renders real QrImageView on pure white quiet-zone in dark mode and copies code', (
      WidgetTester tester,
    ) async {
      String? clipboardText;
      tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, (
        MethodCall call,
      ) async {
        if (call.method == 'Clipboard.setData') {
          final args = call.arguments as Map<Object?, Object?>;
          clipboardText = args['text'] as String?;
        }
        return null;
      });
      addTearDown(
        () => tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(
          SystemChannels.platform,
          null,
        ),
      );

      var copiedCallbackCalled = false;
      final payload = VelaQrCodeCard.buildMemberQrPayload('CUST-DW-001');

      final semanticsHandle = tester.ensureSemantics();
      try {
        await tester.pumpWidget(
          _wrapTestApp(
            dark: true,
            size: const Size(390, 844),
            child: SingleChildScrollView(
              child: VelaQrCodeCard(
                data: payload,
                displayCode: 'CUST-DW-001',
                title: 'Vela Member Pass',
                subtitle: 'Show at POS counter to scan',
                onCopied: () => copiedCallbackCalled = true,
              ),
            ),
          ),
        );

        await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
        await expectLater(tester, meetsGuideline(iOSTapTargetGuideline));
        await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));

        final qrFinder = find.byType(QrImageView);
        expect(qrFinder, findsOneWidget);
        final qrWidget = tester.widget<QrImageView>(qrFinder);
        expect(qrWidget.errorCorrectionLevel, QrErrorCorrectLevel.M);
        expect(qrWidget.size, 196);
        expect(qrWidget.backgroundColor, const Color(0xFFFFFFFF));

        final quietZone = tester.widget<Container>(
          find.byKey(const ValueKey<String>('vela_qr_quiet_zone')),
        );
        final decoration = quietZone.decoration! as BoxDecoration;
        expect(decoration.color, const Color(0xFFFFFFFF));
        expect(find.text('CUST-DW-001'), findsOneWidget);

        await tester.tap(find.text('Copy Code'));
        await tester.pumpAndSettle();
        expect(copiedCallbackCalled, isTrue);
        expect(clipboardText, 'CUST-DW-001');
        expect(find.text('Member code copied'), findsOneWidget);
      } finally {
        semanticsHandle.dispose();
      }
    });
  });

  group('VelaDropdownFilter', () {
    testWidgets('displays active label, selects new option, and meets tap target guidelines', (
      WidgetTester tester,
    ) async {
      final semanticsHandle = tester.ensureSemantics();
      try {
        var selected = 'ALL';
        const options = <VelaDropdownOption<String>>[
          VelaDropdownOption<String>(
            value: 'ALL',
            label: 'All Invoices',
            icon: Icons.receipt_long_rounded,
            count: 14,
          ),
          VelaDropdownOption<String>(
            value: 'UNPAID',
            label: 'Unpaid',
            icon: Icons.schedule_rounded,
            count: 3,
          ),
          VelaDropdownOption<String>(
            value: 'PAID',
            label: 'Paid',
            icon: Icons.check_circle_outline_rounded,
            count: 11,
          ),
        ];

        await tester.pumpWidget(
          _wrapTestApp(
            child: StatefulBuilder(
              builder: (BuildContext context, StateSetter setState) {
                return Center(
                  child: VelaDropdownFilter<String>(
                    key: const ValueKey<String>('invoice_filter'),
                    label: 'Status',
                    options: options,
                    selectedValue: selected,
                    onChanged: (String next) => setState(() => selected = next),
                  ),
                );
              },
            ),
          ),
        );

        expect(find.textContaining('All Invoices'), findsOneWidget);
        expect(find.text('14'), findsOneWidget);

        await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
        await expectLater(tester, meetsGuideline(iOSTapTargetGuideline));
        await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));

        await tester.tap(find.byKey(const ValueKey<String>('invoice_filter')));
        await tester.pumpAndSettle();

        expect(find.text('Unpaid'), findsOneWidget);
        expect(find.text('Paid'), findsOneWidget);

        await tester.tap(find.text('Unpaid').last);
        await tester.pumpAndSettle();

        expect(selected, 'UNPAID');
        expect(find.textContaining('Unpaid'), findsOneWidget);
        expect(find.text('3'), findsOneWidget);
      } finally {
        semanticsHandle.dispose();
      }
    });

    testWidgets('supports selecting nullable null option via internal index routing', (
      WidgetTester tester,
    ) async {
      String? selected = 'SUBMITTED';
      var changes = 0;

      await tester.pumpWidget(
        _wrapTestApp(
          child: StatefulBuilder(
            builder: (BuildContext context, StateSetter setState) {
              return Center(
                child: VelaDropdownFilter<String?>(
                  key: const ValueKey<String>('nullable_filter'),
                  label: 'Status',
                  selectedValue: selected,
                  isActive: selected != null,
                  options: const <VelaDropdownOption<String?>>[
                    VelaDropdownOption<String?>(value: null, label: 'All'),
                    VelaDropdownOption<String?>(value: 'SUBMITTED', label: 'Submitted'),
                  ],
                  onChanged: (String? next) {
                    changes += 1;
                    setState(() => selected = next);
                  },
                ),
              );
            },
          ),
        ),
      );

      await tester.tap(find.byKey(const ValueKey<String>('nullable_filter')));
      await tester.pumpAndSettle();
      await tester.tap(find.text('All').last);
      await tester.pumpAndSettle();

      expect(changes, 1);
      expect(selected, isNull);
      expect(find.textContaining('All'), findsOneWidget);
    });
  });

  group('VelaDialogs & VelaSnackBar', () {
    testWidgets('showVelaConfirmDialog returns true on confirm and false on cancel', (
      WidgetTester tester,
    ) async {
      bool? lastResult;

      await tester.pumpWidget(
        _wrapTestApp(
          child: Builder(
            builder: (BuildContext context) => Center(
              child: VelaButton(
                label: 'Open Confirm',
                onPressed: () async {
                  lastResult = await showVelaConfirmDialog(
                    context: context,
                    title: 'Void Invoice',
                    message: 'Are you sure you want to void this invoice?',
                    confirmLabel: 'Void',
                    cancelLabel: 'Keep',
                    tone: VelaDialogTone.danger,
                  );
                },
              ),
            ),
          ),
        ),
      );

      await tester.tap(find.text('Open Confirm'));
      await tester.pumpAndSettle();
      expect(find.text('Void Invoice'), findsOneWidget);
      expect(
        tester.getSize(find.widgetWithText(VelaButton, 'Void')).height,
        greaterThanOrEqualTo(48),
      );

      await tester.tap(find.text('Keep'));
      await tester.pumpAndSettle();
      expect(lastResult, isFalse);

      await tester.tap(find.text('Open Confirm'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Void'));
      await tester.pumpAndSettle();
      expect(lastResult, isTrue);
    });

    testWidgets('showVelaPromptDialog validates input and safely disposes its controller', (
      WidgetTester tester,
    ) async {
      String? promptResult;

      await tester.pumpWidget(
        _wrapTestApp(
          child: Builder(
            builder: (BuildContext context) => Center(
              child: VelaButton(
                label: 'Open Prompt',
                onPressed: () async {
                  promptResult = await showVelaPromptDialog(
                    context: context,
                    title: 'Hold Cart Note',
                    message: 'Enter a customer reference for this held cart.',
                    fieldLabel: 'Reference Note',
                    hintText: 'Table 4 / U Kyaw',
                    confirmLabel: 'Save',
                    validator: (String value) =>
                        value.trim().length < 3 ? 'Enter at least 3 characters' : null,
                  );
                },
              ),
            ),
          ),
        ),
      );

      await tester.tap(find.text('Open Prompt'));
      await tester.pumpAndSettle();

      // Trigger validation error
      await tester.enterText(find.byType(TextField), 'ab');
      await tester.tap(find.text('Save'));
      await tester.pumpAndSettle();
      expect(find.text('Enter at least 3 characters'), findsOneWidget);
      expect(promptResult, isNull);

      // Submit valid input
      await tester.enterText(find.byType(TextField), 'U Kyaw - Counter 2');
      await tester.tap(find.text('Save'));
      await tester.pumpAndSettle();
      expect(promptResult, 'U Kyaw - Counter 2');
      expect(find.byType(TextField), findsNothing);
    });

    testWidgets('showVelaAlertDialog, showVelaLoadingDialog, and VelaSnackBar render cleanly', (
      WidgetTester tester,
    ) async {
      await tester.pumpWidget(
        _wrapTestApp(
          disableAnimations: true,
          child: Builder(
            builder: (BuildContext context) => Column(
              mainAxisSize: MainAxisSize.min,
              children: <Widget>[
                VelaButton(
                  label: 'Alert',
                  onPressed: () {
                    showVelaAlertDialog(
                      context: context,
                      title: 'Printer Offline',
                      message: 'Check LAN cable on 192.168.1.50.',
                      tone: VelaDialogTone.warning,
                    );
                  },
                ),
                VelaButton(
                  label: 'Loading',
                  onPressed: () {
                    showVelaLoadingDialog(
                      context: context,
                      message: 'Syncing sales...',
                      barrierDismissible: true,
                    );
                  },
                ),
                VelaButton(
                  label: 'Toast',
                  onPressed: () => VelaSnackBar.show(
                    context,
                    message: 'Receipt queued for print',
                    tone: VelaStatusTone.success,
                  ),
                ),
              ],
            ),
          ),
        ),
      );

      await tester.tap(find.text('Alert'));
      await tester.pumpAndSettle();
      expect(find.text('Printer Offline'), findsOneWidget);
      await tester.tap(find.text('OK'));
      await tester.pumpAndSettle();

      await tester.tap(find.text('Loading'));
      await tester.pump();
      expect(find.text('Syncing sales...'), findsOneWidget);
      final indicator = tester.widget<CircularProgressIndicator>(
        find.byType(CircularProgressIndicator),
      );
      expect(indicator.value, 0.72); // Reduce motion static indicator
      Navigator.of(tester.element(find.text('Syncing sales...'))).pop();
      await tester.pumpAndSettle();

      await tester.tap(find.text('Toast'));
      await tester.pumpAndSettle();
      expect(find.text('Receipt queued for print'), findsOneWidget);
    });
  });

  group('VelaButton, VelaCard, VelaStatusBadge, VelaFeedback, VelaLoading & VelaSettings', () {
    testWidgets('VelaButton enforces >= 48dp height across all sizes and handles loading state', (
      WidgetTester tester,
    ) async {
      var taps = 0;

      await tester.pumpWidget(
        _wrapTestApp(
          disableAnimations: true,
          child: SingleChildScrollView(
            child: Column(
              children: <Widget>[
                VelaButton(
                  key: const ValueKey<String>('btn_compact'),
                  label: 'Compact',
                  size: VelaButtonSize.compact,
                  variant: VelaButtonVariant.primary,
                  onPressed: () => taps++,
                ),
                VelaButton(
                  key: const ValueKey<String>('btn_standard'),
                  label: 'Standard',
                  size: VelaButtonSize.standard,
                  variant: VelaButtonVariant.tonal,
                  icon: Icons.add_rounded,
                  onPressed: () => taps++,
                ),
                VelaButton(
                  key: const ValueKey<String>('btn_large'),
                  label: 'မြန်မာ ခလုတ်',
                  size: VelaButtonSize.large,
                  variant: VelaButtonVariant.softDanger,
                  onPressed: () => taps++,
                ),
                VelaButton(
                  key: const ValueKey<String>('btn_loading'),
                  label: 'Saving',
                  isLoading: true,
                  onPressed: () => taps++,
                ),
              ],
            ),
          ),
        ),
      );

      expect(
        tester.getSize(find.byKey(const ValueKey<String>('btn_compact'))).height,
        greaterThanOrEqualTo(48),
      );
      expect(
        tester.getSize(find.byKey(const ValueKey<String>('btn_standard'))).height,
        greaterThanOrEqualTo(48),
      );
      expect(
        tester.getSize(find.byKey(const ValueKey<String>('btn_large'))).height,
        greaterThanOrEqualTo(48),
      );

      await tester.tap(find.byKey(const ValueKey<String>('btn_compact')));
      await tester.tap(find.byKey(const ValueKey<String>('btn_loading')));
      await tester.pump();
      expect(taps, 1);

      final loader = tester.widget<CircularProgressIndicator>(
        find.byType(CircularProgressIndicator),
      );
      expect(loader.value, 0.72);
    });

    testWidgets('VelaShimmerSkeleton renders statically under Reduce Motion and animates normally', (
      WidgetTester tester,
    ) async {
      await tester.pumpWidget(
        _wrapTestApp(
          disableAnimations: true,
          child: const SingleChildScrollView(
            child: Column(
              children: <Widget>[
                VelaCardSkeleton(),
                VelaListSkeleton(itemCount: 2),
                VelaLoadingIndicator(caption: 'Loading invoices...'),
              ],
            ),
          ),
        ),
      );

      // Under Reduce Motion, pumpAndSettle completes immediately with zero active shimmer tickers.
      await tester.pumpAndSettle();
      expect(find.byType(VelaShimmerSkeleton), findsWidgets);
      expect(find.text('Loading invoices...'), findsOneWidget);

      // With animations enabled, shimmer animates cleanly and disposes without leaking tickers.
      await tester.pumpWidget(
        _wrapTestApp(
          disableAnimations: false,
          child: const VelaShimmerSkeleton(width: 120, height: 16),
        ),
      );
      await tester.pump(const Duration(milliseconds: 300));
      expect(find.byType(VelaShimmerSkeleton), findsOneWidget);
    });

    testWidgets('VelaSettingsGroup inserts dividers and VelaSettingsTile supports tap and switch', (
      WidgetTester tester,
    ) async {
      var tapped = false;
      var autoPrint = false;

      await tester.pumpWidget(
        _wrapTestApp(
          child: StatefulBuilder(
            builder: (BuildContext context, StateSetter setState) => VelaSettingsGroup(
              title: 'Hardware',
              footer: 'Bluetooth & LAN printers',
              children: <Widget>[
                VelaSettingsTile(
                  key: const ValueKey<String>('tile_printer'),
                  leadingIcon: Icons.print_outlined,
                  title: 'Thermal Printer',
                  subtitle: '192.168.1.50:9100',
                  badgeLabel: 'Ready',
                  badgeTone: VelaStatusTone.success,
                  onTap: () => tapped = true,
                ),
                VelaSettingsTile(
                  key: const ValueKey<String>('tile_autoprint'),
                  leadingIcon: Icons.bolt_rounded,
                  title: 'Auto Print Receipt',
                  switchValue: autoPrint,
                  onSwitchChanged: (bool next) => setState(() => autoPrint = next),
                ),
              ],
            ),
          ),
        ),
      );

      expect(find.text('Hardware'), findsOneWidget);
      expect(find.byType(Divider), findsOneWidget);
      expect(find.byType(VelaStatusBadge), findsOneWidget);
      expect(
        tester.getSize(find.byKey(const ValueKey<String>('tile_printer'))).height,
        greaterThanOrEqualTo(48),
      );

      await tester.tap(find.byKey(const ValueKey<String>('tile_printer')));
      await tester.pump();
      expect(tapped, isTrue);

      await tester.tap(find.byKey(const ValueKey<String>('tile_autoprint')));
      await tester.pumpAndSettle();
      expect(autoPrint, isTrue);
    });

    testWidgets('VelaCard, VelaSectionHeader, VelaEmptyState, and VelaErrorState work cleanly', (
      WidgetTester tester,
    ) async {
      var retried = false;
      var cardTapped = false;

      await tester.pumpWidget(
        _wrapTestApp(
          child: SingleChildScrollView(
            child: Column(
              children: <Widget>[
                VelaSectionHeader(
                  title: 'Recent Activity',
                  actionLabel: 'See All',
                  onAction: () {},
                ),
                VelaCard(onTap: () => cardTapped = true, child: const Text('Invoice INV-001')),
                const VelaEmptyState(
                  title: 'No Receipts Yet',
                  subtitle: 'Completed payments will appear here.',
                ),
                VelaErrorState(
                  title: 'Connection Failed',
                  message: 'Could not reach server.',
                  requestId: 'req-9988',
                  onRetry: () => retried = true,
                ),
              ],
            ),
          ),
        ),
      );

      await tester.tap(find.text('Invoice INV-001'));
      await tester.tap(find.text('Try Again'));
      await tester.pump();
      expect(cardTapped, isTrue);
      expect(retried, isTrue);
      expect(find.text('ID: req-9988'), findsOneWidget);
      expect(find.byType(BackdropFilter), findsNothing);
    });
  });

  group('VelaAnimations & buildVelaTransitionPage', () {
    testWidgets('buildVelaTransitionPage collapses to Duration.zero under Reduce Motion', (
      WidgetTester tester,
    ) async {
      late Page<void> normalPage;
      late Page<void> reducedPage;

      await tester.pumpWidget(
        _wrapTestApp(
          disableAnimations: false,
          child: Builder(
            builder: (BuildContext context) {
              normalPage = buildVelaTransitionPage<void>(
                context: context,
                key: const ValueKey<String>('normal_page'),
                type: VelaTransitionType.slideFade,
                child: const Text('Normal'),
              );
              return const SizedBox.shrink();
            },
          ),
        ),
      );

      await tester.pumpWidget(
        _wrapTestApp(
          disableAnimations: true,
          child: Builder(
            builder: (BuildContext context) {
              reducedPage = buildVelaTransitionPage<void>(
                context: context,
                key: const ValueKey<String>('reduced_page'),
                type: VelaTransitionType.slideFade,
                child: const Text('Reduced'),
              );
              return const SizedBox.shrink();
            },
          ),
        ),
      );

      expect(normalPage, isA<CustomTransitionPage<void>>());
      expect((normalPage as CustomTransitionPage<void>).transitionDuration, AppMotion.page);
      expect((normalPage as CustomTransitionPage<void>).reverseTransitionDuration, AppMotion.fast);

      expect(reducedPage, isA<CustomTransitionPage<void>>());
      expect((reducedPage as CustomTransitionPage<void>).transitionDuration, Duration.zero);
      expect((reducedPage as CustomTransitionPage<void>).reverseTransitionDuration, Duration.zero);
    });

    testWidgets('VelaFadeSlideIn and VelaAnimatedSwitch render immediately under Reduce Motion', (
      WidgetTester tester,
    ) async {
      await tester.pumpWidget(
        _wrapTestApp(
          disableAnimations: true,
          child: const Column(
            children: <Widget>[
              VelaFadeSlideIn(delay: Duration(milliseconds: 200), child: Text('Instant Entry')),
              VelaAnimatedSwitch(child: Text('Loaded State', key: ValueKey<String>('loaded'))),
            ],
          ),
        ),
      );

      expect(find.text('Instant Entry'), findsOneWidget);
      expect(find.text('Loaded State'), findsOneWidget);
      expect(find.byType(FadeTransition), findsNothing);
    });

    testWidgets('buildVelaTransitionPage supports fadeScale, sharedAxisY, and platform modes', (
      WidgetTester tester,
    ) async {
      late Page<void> fadeScalePage;
      late Page<void> sharedAxisPage;
      late Page<void> platformPage;

      await tester.pumpWidget(
        _wrapTestApp(
          disableAnimations: false,
          child: Builder(
            builder: (BuildContext context) {
              fadeScalePage = buildVelaTransitionPage<void>(
                context: context,
                key: const ValueKey<String>('fade_scale'),
                type: VelaTransitionType.fadeScale,
                child: const Text('FadeScale'),
              );
              sharedAxisPage = buildVelaTransitionPage<void>(
                context: context,
                key: const ValueKey<String>('shared_axis'),
                type: VelaTransitionType.sharedAxisY,
                child: const Text('SharedAxis'),
              );
              platformPage = buildVelaTransitionPage<void>(
                context: context,
                key: const ValueKey<String>('platform'),
                type: VelaTransitionType.platform,
                child: const Text('Platform'),
              );
              return const SizedBox.shrink();
            },
          ),
        ),
      );

      expect(fadeScalePage, isA<CustomTransitionPage<void>>());
      expect(sharedAxisPage, isA<CustomTransitionPage<void>>());
      expect(platformPage, isA<MaterialPage<void>>());
    });
  });
}
