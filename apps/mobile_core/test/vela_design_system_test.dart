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
      expect(compact.scale, 0.86);
      expect(compact.pagePadding, 10);
      expect(compact.cardPadding, 10);
      expect(compact.sectionGap, 10);
      expect(compact.gridColumns, 2);
      expect(compact.qrSize(), 168);
      expect(compact.fontSize(16), closeTo(13.76, 0.001));
      expect(compact.fontSize(10), 11); // clamped to min
      expect(compact.iconSize(20), closeTo(17.2, 0.001));
      expect(compact.iconSize(12), 14); // clamped to min
      expect(compact.spacing(16), closeTo(13.76, 0.001));
      expect(compact.screenPadding, const EdgeInsets.all(10));

      final phone = VelaResponsiveData.fromSize(const Size(390, 844));
      expect(phone.screenClass, VelaScreenClass.phone);
      expect(phone.isCompactPhone, isFalse);
      expect(phone.isTabletUp, isFalse);
      expect(phone.scale, 0.90);
      expect(phone.pagePadding, 12);
      expect(phone.cardPadding, 12);
      expect(phone.sectionGap, 12);
      expect(phone.gridColumns, 2);
      expect(phone.qrSize(), 196);
      expect(phone.fontSize(16), closeTo(14.4, 0.001));
      expect(phone.iconSize(20), closeTo(18.0, 0.001));

      final largePhone = VelaResponsiveData.fromSize(const Size(430, 932));
      expect(largePhone.screenClass, VelaScreenClass.largePhone);
      expect(largePhone.scale, 0.93);
      expect(largePhone.pagePadding, 14);
      expect(largePhone.cardPadding, 12);
      expect(largePhone.sectionGap, 12);
      expect(largePhone.gridColumns, 2);
      expect(largePhone.qrSize(), 196);
      expect(largePhone.fontSize(16), closeTo(14.88, 0.001));
      expect(largePhone.iconSize(24), closeTo(22.32, 0.001));

      final tablet = VelaResponsiveData.fromSize(const Size(768, 1024));
      expect(tablet.screenClass, VelaScreenClass.tablet);
      expect(tablet.isTabletUp, isTrue);
      expect(tablet.scale, 0.94);
      expect(tablet.pagePadding, 16);
      expect(tablet.cardPadding, 14);
      expect(tablet.sectionGap, 14);
      expect(tablet.gridColumns, 3);
      expect(tablet.qrSize(), 224);
      expect(tablet.fontSize(40), 36); // clamped to max
      expect(tablet.iconSize(44), 40); // clamped to max

      final desktop = VelaResponsiveData.fromSize(const Size(1200, 900));
      expect(desktop.screenClass, VelaScreenClass.desktop);
      expect(desktop.isTabletUp, isTrue);
      expect(desktop.isDesktop, isTrue);
      expect(desktop.scale, 0.96);
      expect(desktop.pagePadding, 18);
      expect(desktop.cardPadding, 14);
      expect(desktop.sectionGap, 14);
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
      expect(icon20, closeTo(19.2, 0.001));
      expect(font16, closeTo(15.36, 0.001));
      expect(tabletUp, isTrue);

      final rect = tester.getRect(find.byKey(const ValueKey<String>('inner_content')));
      // Max width 760 minus desktop screenPadding (18 left + 18 right) = 724
      expect(rect.width, closeTo(VelaConstants.maxDetailWidth - 36, 0.1));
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

  group('Sculpted VelaButton (ADR-0023 & ADR-0027)', () {
    testWidgets(
      'renders sculpted vertical gradients, >= 48dp targets, and high-contrast fallback',
      (WidgetTester tester) async {
        final semanticsHandle = tester.ensureSemantics();
        try {
          await tester.pumpWidget(
            _wrapTestApp(
              child: SingleChildScrollView(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: <Widget>[
                    VelaButton(
                      key: const ValueKey<String>('sculpt_primary'),
                      label: 'Complete Sale',
                      variant: VelaButtonVariant.primary,
                      icon: Icons.point_of_sale_rounded,
                      fullWidth: true,
                      onPressed: () {},
                    ),
                    const SizedBox(height: 12),
                    VelaButton(
                      key: const ValueKey<String>('sculpt_secondary'),
                      label: 'Hold Cart',
                      variant: VelaButtonVariant.secondary,
                      onPressed: () {},
                    ),
                    const SizedBox(height: 12),
                    VelaButton(
                      key: const ValueKey<String>('sculpt_danger'),
                      label: 'Void Receipt',
                      variant: VelaButtonVariant.danger,
                      onPressed: () {},
                    ),
                    const SizedBox(height: 12),
                    VelaButton(
                      key: const ValueKey<String>('sculpt_ghost'),
                      label: 'Skip',
                      variant: VelaButtonVariant.ghost,
                      onPressed: () {},
                    ),
                  ],
                ),
              ),
            ),
          );

          await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
          await expectLater(tester, meetsGuideline(iOSTapTargetGuideline));
          await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
          expect(find.byType(BackdropFilter), findsNothing);

          for (final keyName in const <String>[
            'sculpt_primary',
            'sculpt_secondary',
            'sculpt_danger',
          ]) {
            final buttonFinder = find.byKey(ValueKey<String>(keyName));
            expect(tester.getSize(buttonFinder).height, greaterThanOrEqualTo(48));

            final decoratedBox = tester.widget<DecoratedBox>(
              find.descendant(of: buttonFinder, matching: find.byType(DecoratedBox)).first,
            );
            final boxDeco = decoratedBox.decoration as BoxDecoration;
            expect(boxDeco.gradient, isA<LinearGradient>());
            expect(boxDeco.borderRadius, BorderRadius.circular(AppRadius.pill));
            expect(boxDeco.boxShadow, isNotEmpty);
          }

          // High-contrast mode falls back to solid fill + crisp border (no gradient/shadow).
          await tester.pumpWidget(
            _wrapTestApp(
              highContrast: true,
              child: Center(
                child: VelaButton(
                  key: const ValueKey<String>('hc_primary'),
                  label: 'Confirm',
                  variant: VelaButtonVariant.primary,
                  onPressed: () {},
                ),
              ),
            ),
          );
          final hcBox = tester.widget<DecoratedBox>(
            find
                .descendant(
                  of: find.byKey(const ValueKey<String>('hc_primary')),
                  matching: find.byType(DecoratedBox),
                )
                .first,
          );
          final hcDeco = hcBox.decoration as BoxDecoration;
          expect(hcDeco.gradient, isNull);
          expect(hcDeco.color, AppSemanticColors.highContrastLight.primary);
          expect(hcDeco.boxShadow, isNull);
        } finally {
          semanticsHandle.dispose();
        }
      },
    );

    testWidgets(
      'preserves rich 0.90-alpha fill + crisp opaque foreground during Light loading and dims disabled to 0.5',
      (WidgetTester tester) async {
        var disabledTaps = 0;

        await tester.pumpWidget(
          _wrapTestApp(
            disableAnimations: true,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: <Widget>[
                VelaButton(
                  key: const ValueKey<String>('loading_primary'),
                  label: 'Processing',
                  variant: VelaButtonVariant.primary,
                  isLoading: true,
                  onPressed: () {},
                ),
                const SizedBox(height: 12),
                const VelaButton(
                  key: ValueKey<String>('disabled_primary'),
                  label: 'Disabled',
                  variant: VelaButtonVariant.primary,
                  onPressed: null,
                ),
                const SizedBox(height: 12),
                VelaButton(
                  key: const ValueKey<String>('loading_danger'),
                  label: 'Voiding',
                  variant: VelaButtonVariant.danger,
                  isLoading: true,
                  onPressed: () => disabledTaps++,
                ),
              ],
            ),
          ),
        );

        // Loading button does NOT wrap in Opacity(0.5); keeps 0.90 alpha gradient + opaque white spinner/text.
        final loadingFinder = find.byKey(const ValueKey<String>('loading_primary'));
        expect(find.descendant(of: loadingFinder, matching: find.byType(Opacity)), findsNothing);
        final loadingDeco =
            tester
                    .widget<DecoratedBox>(
                      find.descendant(of: loadingFinder, matching: find.byType(DecoratedBox)).first,
                    )
                    .decoration
                as BoxDecoration;
        final loadingGradient = loadingDeco.gradient! as LinearGradient;
        expect(loadingGradient.colors[1].a, closeTo(0.90, 0.02));

        final loadingText = tester.widget<Text>(
          find.descendant(of: loadingFinder, matching: find.text('Processing')),
        );
        expect(loadingText.style?.color, AppSemanticColors.light.onPrimary);

        final spinner = tester.widget<CircularProgressIndicator>(
          find.descendant(of: loadingFinder, matching: find.byType(CircularProgressIndicator)),
        );
        expect(
          (spinner.valueColor! as AlwaysStoppedAnimation<Color>).value,
          AppSemanticColors.light.onPrimary,
        );

        // Disabled button IS muted with Opacity(0.5).
        final disabledFinder = find.byKey(const ValueKey<String>('disabled_primary'));
        final disabledOpacity = tester.widget<Opacity>(
          find.descendant(of: disabledFinder, matching: find.byType(Opacity)),
        );
        expect(disabledOpacity.opacity, 0.5);

        await tester.tap(find.byKey(const ValueKey<String>('loading_danger')));
        await tester.pump();
        expect(disabledTaps, 0);
      },
    );
  });

  group('Pill VelaDropdownFilter + Anchored Popover', () {
    testWidgets(
      'renders pill capsule, animates chevron turns, dismisses on outside tap & Escape, and flips upward near bottom',
      (WidgetTester tester) async {
        final semanticsHandle = tester.ensureSemantics();
        try {
          var selected = 'ALL';
          const options = <VelaDropdownOption<String>>[
            VelaDropdownOption<String>(value: 'ALL', label: 'All Status', count: 9),
            VelaDropdownOption<String>(value: 'UNPAID', label: 'Unpaid', count: 2),
            VelaDropdownOption<String>(value: 'PAID', label: 'Paid', count: 7),
          ];

          await tester.pumpWidget(
            _wrapTestApp(
              child: StatefulBuilder(
                builder: (BuildContext context, StateSetter setState) => Column(
                  children: <Widget>[
                    Padding(
                      padding: const EdgeInsets.only(top: 64),
                      child: VelaDropdownFilter<String>(
                        key: const ValueKey<String>('pill_dropdown'),
                        label: 'Status',
                        options: options,
                        selectedValue: selected,
                        onChanged: (String next) => setState(() => selected = next),
                      ),
                    ),
                    const SizedBox(height: 24),
                    // Sibling badge matching option label below the dropdown ensures
                    // find.text('Unpaid').last resolves to the top-layer popover row.
                    const VelaStatusBadge(label: 'Unpaid', tone: VelaStatusTone.warning),
                  ],
                ),
              ),
            ),
          );

          final dropdownFinder = find.byKey(const ValueKey<String>('pill_dropdown'));
          final triggerDeco =
              tester
                      .widget<DecoratedBox>(
                        find
                            .descendant(of: dropdownFinder, matching: find.byType(DecoratedBox))
                            .first,
                      )
                      .decoration
                  as BoxDecoration;
          expect(triggerDeco.borderRadius, BorderRadius.circular(AppRadius.pill));
          expect(triggerDeco.gradient, isA<LinearGradient>());

          // Closed chevron rotation == 0.0
          expect(tester.widget<AnimatedRotation>(find.byType(AnimatedRotation)).turns, 0.0);
          expect(find.byKey(const ValueKey<String>('vela_dropdown_popover')), findsNothing);

          // Open popover -> chevron rotates to 0.5 and popover appears with >= 48dp option rows
          await tester.tap(dropdownFinder);
          await tester.pumpAndSettle();

          expect(tester.widget<AnimatedRotation>(find.byType(AnimatedRotation)).turns, 0.5);
          expect(find.byKey(const ValueKey<String>('vela_dropdown_popover')), findsOneWidget);
          expect(find.byType(BackdropFilter), findsNothing);
          await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
          await expectLater(tester, meetsGuideline(iOSTapTargetGuideline));
          await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));

          // Outside tap dismisses popover cleanly and resets chevron rotation
          await tester.tapAt(const Offset(10, 10));
          await tester.pumpAndSettle();
          expect(find.byKey(const ValueKey<String>('vela_dropdown_popover')), findsNothing);
          expect(tester.widget<AnimatedRotation>(find.byType(AnimatedRotation)).turns, 0.0);

          // Re-open and dismiss with Escape key
          await tester.tap(dropdownFinder);
          await tester.pumpAndSettle();
          expect(find.byKey(const ValueKey<String>('vela_dropdown_popover')), findsOneWidget);
          await tester.sendKeyEvent(LogicalKeyboardKey.escape);
          await tester.pumpAndSettle();
          expect(find.byKey(const ValueKey<String>('vela_dropdown_popover')), findsNothing);

          // Re-open and tap Unpaid via .last even when sibling badge below also says 'Unpaid'
          await tester.tap(dropdownFinder);
          await tester.pumpAndSettle();
          await tester.tap(find.text('Unpaid').last);
          await tester.pumpAndSettle();
          expect(selected, 'UNPAID');
          expect(find.byKey(const ValueKey<String>('vela_dropdown_popover')), findsNothing);

          // Bottom-anchored dropdown flips popover upward above the trigger
          await tester.pumpWidget(
            _wrapTestApp(
              size: const Size(390, 640),
              child: Align(
                alignment: Alignment.bottomCenter,
                child: Padding(
                  padding: const EdgeInsets.only(bottom: 16),
                  child: VelaDropdownFilter<String>(
                    key: const ValueKey<String>('bottom_dropdown'),
                    label: 'Status',
                    options: options,
                    selectedValue: selected,
                    onChanged: (_) {},
                  ),
                ),
              ),
            ),
          );

          final bottomTrigger = find.byKey(const ValueKey<String>('bottom_dropdown'));
          await tester.tap(bottomTrigger);
          await tester.pumpAndSettle();
          final triggerRect = tester.getRect(bottomTrigger);
          final popoverRect = tester.getRect(
            find.byKey(const ValueKey<String>('vela_dropdown_popover')),
          );
          expect(popoverRect.bottom, lessThanOrEqualTo(triggerRect.top));
        } finally {
          semanticsHandle.dispose();
        }
      },
    );
  });

  group('Porcelain-Disc VelaToast & Upgraded VelaSnackBar', () {
    testWidgets(
      'VelaToast.show renders porcelain icon disc, title/description/requestId, action CTA, and dismiss button',
      (WidgetTester tester) async {
        var retried = false;

        await tester.pumpWidget(
          _wrapTestApp(
            size: const Size(320, 640),
            child: Builder(
              builder: (BuildContext context) => Center(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: <Widget>[
                    VelaButton(
                      label: 'Show Error Toast',
                      onPressed: () => VelaToast.show(
                        context,
                        title: 'Sync failed',
                        description: 'Unable to reach POS server.',
                        requestId: 'req-4082',
                        tone: VelaStatusTone.danger,
                        actionLabel: 'Retry',
                        onAction: () => retried = true,
                      ),
                    ),
                    const SizedBox(height: 12),
                    VelaButton(
                      label: 'Show Dismiss Toast',
                      onPressed: () => VelaSnackBar.show(
                        context,
                        message: 'Invoice saved',
                        description: 'Receipt INV-0042 queued',
                        tone: VelaStatusTone.success,
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        );

        await tester.tap(find.text('Show Error Toast'));
        await tester.pumpAndSettle();

        expect(find.byKey(const ValueKey<String>('vela_toast_card')), findsOneWidget);
        expect(find.byKey(const ValueKey<String>('vela_porcelain_icon_disc')), findsOneWidget);
        expect(find.text('Sync failed'), findsOneWidget);
        expect(find.text('Unable to reach POS server.'), findsOneWidget);
        expect(find.text('ID: req-4082'), findsOneWidget);
        expect(find.byType(BackdropFilter), findsNothing);

        final discSize = tester.getSize(
          find.byKey(const ValueKey<String>('vela_porcelain_icon_disc')),
        );
        expect(discSize, const Size(34, 34));

        await tester.tap(find.text('Retry'));
        await tester.pumpAndSettle();
        expect(retried, isTrue);
        expect(find.text('Sync failed'), findsNothing);

        // Show second snackbar and dismiss via circular close button
        await tester.tap(find.text('Show Dismiss Toast'));
        await tester.pumpAndSettle();
        expect(find.text('Invoice saved'), findsOneWidget);
        expect(find.text('Receipt INV-0042 queued'), findsOneWidget);

        await tester.tap(find.byKey(const ValueKey<String>('vela_toast_dismiss_button')));
        await tester.pumpAndSettle();
        expect(find.text('Invoice saved'), findsNothing);
      },
    );
  });

  group('Porcelain-Disc Inline VelaAlert', () {
    testWidgets(
      'renders all tones, copies requestId with success snackbar, invokes recovery CTA, and passes guidelines',
      (WidgetTester tester) async {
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

        var recovered = false;
        final semanticsHandle = tester.ensureSemantics();
        try {
          await tester.pumpWidget(
            _wrapTestApp(
              size: const Size(390, 900),
              child: SingleChildScrollView(
                padding: const EdgeInsets.all(16),
                child: Column(
                  children: <Widget>[
                    VelaAlert(
                      title: 'Payment failed',
                      description: 'Terminal did not confirm settlement.',
                      requestId: 'req-alert-77',
                      tone: VelaStatusTone.danger,
                      actionLabel: 'Retry',
                      onAction: () => recovered = true,
                    ),
                    const SizedBox(height: 12),
                    const VelaAlert(
                      title: 'ရှင်းပြီးပါပြီ',
                      description: 'ငွေပေးချေမှု အောင်မြင်စွာ သိမ်းဆည်းပြီးပါပြီ။',
                      tone: VelaStatusTone.success,
                    ),
                    const SizedBox(height: 12),
                    const VelaAlert(title: 'Low paper roll', tone: VelaStatusTone.warning),
                    const SizedBox(height: 12),
                    const VelaAlert(title: 'Offline mode active', tone: VelaStatusTone.info),
                    const SizedBox(height: 12),
                    const VelaAlert(title: 'Shift synced', tone: VelaStatusTone.neutral),
                    const SizedBox(height: 12),
                    const VelaAlert(title: 'Duwun Star Accent', tone: VelaStatusTone.accent),
                  ],
                ),
              ),
            ),
          );

          expect(find.byType(VelaAlert), findsNWidgets(6));
          expect(find.byKey(const ValueKey<String>('vela_alert_porcelain_disc')), findsNWidgets(6));
          expect(find.byType(BackdropFilter), findsNothing);

          await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
          await expectLater(tester, meetsGuideline(iOSTapTargetGuideline));
          await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));

          // Verify Myanmar Unicode line height safety (>= 1.6, zero tracking)
          final myTitleText = tester.widget<Text>(find.text('ရှင်းပြီးပါပြီ'));
          expect(myTitleText.style?.height, greaterThanOrEqualTo(1.6));
          expect(myTitleText.style?.letterSpacing, 0);

          // Tap copyable requestId chip -> copies to clipboard and displays success VelaSnackBar
          await tester.tap(find.byKey(const ValueKey<String>('vela_alert_request_id_chip')));
          await tester.pumpAndSettle();
          expect(clipboardText, 'req-alert-77');
          expect(find.text('Request ID copied'), findsOneWidget);

          // Tap trailing recovery CTA
          await tester.tap(find.text('Retry'));
          await tester.pumpAndSettle();
          expect(recovered, isTrue);
        } finally {
          semanticsHandle.dispose();
        }
      },
    );
  });

  group('Myanmar-Safe Semantic VelaStatusBadge', () {
    testWidgets(
      'preserves 1.75 line height, zero tracking, and semantic hairline borders for Myanmar stacked vowels',
      (WidgetTester tester) async {
        const myanmarLabels = <(String, VelaStatusTone, IconData)>[
          ('ရှင်းပြီး', VelaStatusTone.success, Icons.check_circle_rounded),
          ('မရှင်းရသေး', VelaStatusTone.warning, Icons.schedule_rounded),
          ('ပယ်ဖျက်ပြီး', VelaStatusTone.danger, Icons.cancel_rounded),
          ('စစ်ဆေးနေဆဲ', VelaStatusTone.info, Icons.sync_rounded),
        ];

        for (final isDark in const <bool>[false, true]) {
          await tester.pumpWidget(
            _wrapTestApp(
              dark: isDark,
              child: Wrap(
                spacing: 8,
                runSpacing: 8,
                children: <Widget>[
                  for (final entry in myanmarLabels)
                    VelaStatusBadge(label: entry.$1, tone: entry.$2, icon: entry.$3, compact: true),
                  const VelaStatusBadge(
                    label: 'Paid',
                    tone: VelaStatusTone.success,
                    showBorder: false,
                  ),
                ],
              ),
            ),
          );

          for (final entry in myanmarLabels) {
            final textWidget = tester.widget<Text>(find.text(entry.$1));
            expect(textWidget.style?.height, 1.75);
            expect(textWidget.style?.letterSpacing, 0);
          }

          final latinBadgeText = tester.widget<Text>(find.text('Paid'));
          expect(latinBadgeText.style?.height, 1.35);
        }
      },
    );
  });
}
