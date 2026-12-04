import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:retail_erp_mobile/core/l10n/app_l10n.dart';
import 'package:retail_erp_mobile/core/theme/app_motion.dart';
import 'package:retail_erp_mobile/core/theme/app_theme.dart';
import 'package:retail_erp_mobile/core/theme/app_tokens.dart';
import 'package:retail_erp_mobile/core/widgets/app_widgets.dart';

Widget _wrapApp({required Widget child, bool disableAnimations = false}) {
  return MaterialApp(
    theme: AppTheme.light(),
    localizationsDelegates: const <LocalizationsDelegate<dynamic>>[
      AppL10n.delegate,
      ...GlobalMaterialLocalizations.delegates,
    ],
    supportedLocales: const <Locale>[Locale('en'), Locale('my')],
    builder: (BuildContext context, Widget? appChild) {
      return MediaQuery(
        data: MediaQuery.of(context)
            .copyWith(size: const Size(390, 844), disableAnimations: disableAnimations),
        child: appChild ?? const SizedBox.shrink(),
      );
    },
    home: Scaffold(body: child),
  );
}

void main() {
  group('Liquid Mist Motion System (Flutter)', () {
    testWidgets('AppMotion helpers honor MediaQuery.disableAnimationsOf', (
      WidgetTester tester,
    ) async {
      late bool normalReduced;
      late Duration normalDuration;
      late Curve normalCurve;
      late AnimationStyle normalSheetStyle;

      await tester.pumpWidget(
        _wrapApp(
          disableAnimations: false,
          child: Builder(
            builder: (BuildContext context) {
              normalReduced = AppMotion.shouldReduceMotion(context);
              normalDuration = AppMotion.duration(context, AppMotion.normal);
              normalCurve = AppMotion.curve(context, AppMotion.curveEnter);
              normalSheetStyle = AppMotion.sheetAnimationStyle(context);
              return const SizedBox.shrink();
            },
          ),
        ),
      );
      await tester.pump();

      expect(normalReduced, isFalse);
      expect(normalDuration, AppMotion.normal);
      expect(normalCurve, AppMotion.curveEnter);
      expect(normalSheetStyle.duration, AppMotion.moderate);
      expect(normalSheetStyle.reverseDuration, AppMotion.fast);

      late bool reducedFlag;
      late Duration reducedDuration;
      late Curve reducedCurve;
      late AnimationStyle reducedSheetStyle;

      await tester.pumpWidget(
        _wrapApp(
          disableAnimations: true,
          child: Builder(
            builder: (BuildContext context) {
              reducedFlag = AppMotion.shouldReduceMotion(context);
              reducedDuration = AppMotion.duration(context, AppMotion.normal);
              reducedCurve = AppMotion.curve(context, AppMotion.curveEnter);
              reducedSheetStyle = AppMotion.sheetAnimationStyle(context);
              return const SizedBox.shrink();
            },
          ),
        ),
      );
      await tester.pump();

      expect(reducedFlag, isTrue);
      expect(reducedDuration, Duration.zero);
      expect(reducedCurve, AppMotion.curveLinear);
      expect(reducedSheetStyle, AnimationStyle.noAnimation);
    });

    testWidgets('AppStatusBadge animates tone colors calmly and collapses under reduced motion', (
      WidgetTester tester,
    ) async {
      await tester.pumpWidget(
        _wrapApp(
          disableAnimations: false,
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
          disableAnimations: false,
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

      await tester.pumpWidget(
        _wrapApp(
          disableAnimations: true,
          child: const Center(
            child: AppStatusBadge(
              label: 'Finalized',
              icon: Icons.check_circle_outline,
              tone: AppStatusTone.success,
            ),
          ),
        ),
      );
      await tester.pump();

      final reducedContainer = tester.widget<AnimatedContainer>(find.byType(AnimatedContainer));
      expect(reducedContainer.duration, Duration.zero);
    });

    testWidgets('AppButton & AppLoadingState respect micro duration and reduced-motion progress', (
      WidgetTester tester,
    ) async {
      await tester.pumpWidget(
        _wrapApp(
          disableAnimations: false,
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

      await tester.pumpWidget(
        _wrapApp(
          disableAnimations: true,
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

      final reducedButton = tester.widget<FilledButton>(find.byType(FilledButton));
      expect(reducedButton.style?.animationDuration, Duration.zero);

      final reducedSpinners = tester
          .widgetList<CircularProgressIndicator>(find.byType(CircularProgressIndicator))
          .toList();
      expect(reducedSpinners, hasLength(2));
      expect(reducedSpinners.every((indicator) => indicator.value != null), isTrue);
    });

    testWidgets('AppSearchField uses AnimatedSwitcher for clear affordance without layout shift', (
      WidgetTester tester,
    ) async {
      final controller = TextEditingController(text: 'Cable');
      addTearDown(controller.dispose);

      await tester.pumpWidget(
        _wrapApp(
          disableAnimations: false,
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

      await tester.pumpWidget(
        _wrapApp(
          disableAnimations: true,
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: AppSearchField(
              label: 'Search invoices',
              controller: controller,
              showClearButton: false,
              onClear: () {},
            ),
          ),
        ),
      );
      await tester.pump();

      final reducedSwitcher = tester.widget<AnimatedSwitcher>(find.byType(AnimatedSwitcher));
      expect(reducedSwitcher.duration, Duration.zero);
    });

    testWidgets('LiquidMistPageTransitionsBuilder and glass bottom sheet navigate cleanly', (
      WidgetTester tester,
    ) async {
      for (final bool reduceMotion in <bool>[false, true]) {
        await tester.pumpWidget(
          _wrapApp(
            disableAnimations: reduceMotion,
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
      }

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
