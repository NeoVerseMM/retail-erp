import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:retail_erp_mobile/core/l10n/app_l10n.dart';
import 'package:retail_erp_mobile/core/theme/app_motion.dart';
import 'package:retail_erp_mobile/core/theme/app_theme.dart';
import 'package:retail_erp_mobile/core/theme/app_tokens.dart';
import 'package:retail_erp_mobile/core/widgets/app_widgets.dart';

Widget _wrapApp({required Widget child}) {
  return MaterialApp(
    theme: AppTheme.light(),
    localizationsDelegates: const <LocalizationsDelegate<dynamic>>[
      AppL10n.delegate,
      ...GlobalMaterialLocalizations.delegates,
    ],
    supportedLocales: const <Locale>[Locale('en'), Locale('my')],
    builder: (BuildContext context, Widget? appChild) {
      return MediaQuery(
        data: MediaQuery.of(context).copyWith(size: const Size(390, 844)),
        child: appChild ?? const SizedBox.shrink(),
      );
    },
    home: Scaffold(body: child),
  );
}

void main() {
  group('Liquid Mist Motion System (Flutter)', () {
    testWidgets('AppMotion helpers resolve canonical durations, curves, and sheet timings', (
      WidgetTester tester,
    ) async {
      late Duration normalDuration;
      late Curve normalCurve;
      late AnimationStyle normalSheetStyle;

      await tester.pumpWidget(
        _wrapApp(
          child: Builder(
            builder: (BuildContext context) {
              normalDuration = AppMotion.duration(context, AppMotion.normal);
              normalCurve = AppMotion.curve(context, AppMotion.curveEnter);
              normalSheetStyle = AppMotion.sheetAnimationStyle(context);
              return const SizedBox.shrink();
            },
          ),
        ),
      );
      await tester.pump();

      expect(normalDuration, AppMotion.normal);
      expect(normalCurve, AppMotion.curveEnter);
      expect(normalSheetStyle.duration, AppMotion.moderate);
      expect(normalSheetStyle.reverseDuration, AppMotion.fast);
    });

    testWidgets('AppStatusBadge animates tone colors calmly without layout shift', (
      WidgetTester tester,
    ) async {
      await tester.pumpWidget(
        _wrapApp(
          child: const Center(
            child: AppStatusBadge(
              label: 'Pending',
              icon: Icons.schedule_outlined,
              tone: AppStatusTone.warning,
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      final normalContainer = tester.widget<AnimatedContainer>(find.byType(AnimatedContainer));
      expect(normalContainer.duration, AppMotion.feedback);
      expect(normalContainer.curve, AppMotion.curveStandard);

      final initialHeight = tester.getSize(find.byType(AppStatusBadge)).height;

      await tester.pumpWidget(
        _wrapApp(
          child: const Center(
            child: AppStatusBadge(
              label: 'Finalized',
              icon: Icons.check_circle_outline,
              tone: AppStatusTone.success,
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(tester.getSize(find.byType(AppStatusBadge)).height, closeTo(initialHeight, 0.5));
    });

    testWidgets('AppButton & AppLoadingState keep micro duration and animated progress spinners', (
      WidgetTester tester,
    ) async {
      await tester.pumpWidget(
        _wrapApp(
          child: Column(
            children: <Widget>[
              AppButton(
                label: 'Save',
                icon: Icons.save_outlined,
                isLoading: true,
                onPressed: () {},
              ),
              const AppLoadingState(message: 'Loading invoices...'),
            ],
          ),
        ),
      );
      await tester.pump();

      final normalButton = tester.widget<FilledButton>(find.byType(FilledButton));
      expect(normalButton.style?.animationDuration, AppMotion.micro);

      final normalSpinners = tester
          .widgetList<CircularProgressIndicator>(find.byType(CircularProgressIndicator))
          .toList();
      expect(normalSpinners, hasLength(2));
      expect(normalSpinners.every((indicator) => indicator.value == null), isTrue);
    });

    testWidgets('AppSearchField uses AnimatedSwitcher for clear affordance without layout shift', (
      WidgetTester tester,
    ) async {
      final controller = TextEditingController(text: 'Cable');
      addTearDown(controller.dispose);

      await tester.pumpWidget(
        _wrapApp(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: AppSearchField(
              label: 'Search invoices',
              controller: controller,
              showClearButton: true,
              onClear: () {},
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      final switcher = tester.widget<AnimatedSwitcher>(find.byType(AnimatedSwitcher));
      expect(switcher.duration, AppMotion.micro);
      expect(find.byIcon(Icons.clear), findsOneWidget);
    });

    testWidgets('LiquidMistPageTransitionsBuilder and glass bottom sheet navigate cleanly', (
      WidgetTester tester,
    ) async {
      await tester.pumpWidget(
        _wrapApp(
          child: Builder(
            builder: (BuildContext context) {
              return Column(
                children: <Widget>[
                  AppButton(
                    label: 'Open Detail',
                    onPressed: () {
                      Navigator.of(context).push(
                        MaterialPageRoute<void>(
                          builder: (_) => const Scaffold(body: Text('Invoice Detail Body')),
                        ),
                      );
                    },
                  ),
                  AppButton(
                    label: 'Open Sheet',
                    onPressed: () {
                      showAppGlassModalBottomSheet<void>(
                        context: context,
                        builder: (_) => const AppBottomSheetScaffold(
                          title: 'Sheet Title',
                          child: Text('Sheet Content'),
                        ),
                      );
                    },
                  ),
                ],
              );
            },
          ),
        ),
      );
      await tester.pumpAndSettle();

      await tester.tap(find.text('Open Detail'));
      await tester.pumpAndSettle();
      expect(find.text('Invoice Detail Body'), findsOneWidget);

      Navigator.of(tester.element(find.text('Invoice Detail Body'))).pop();
      await tester.pumpAndSettle();

      await tester.tap(find.text('Open Sheet'));
      await tester.pumpAndSettle();
      expect(find.text('Sheet Content'), findsOneWidget);

      await tester.tap(find.byIcon(Icons.close));
      await tester.pumpAndSettle();
      expect(find.text('Sheet Content'), findsNothing);

      // Verify AppTheme wires LiquidMistPageTransitionsBuilder on iOS & Android
      final theme = AppTheme.light();
      expect(
        theme.pageTransitionsTheme.builders[TargetPlatform.iOS],
        isA<LiquidMistPageTransitionsBuilder>(),
      );
      expect(
        theme.pageTransitionsTheme.builders[TargetPlatform.android],
        isA<LiquidMistPageTransitionsBuilder>(),
      );
    });
  });
}
