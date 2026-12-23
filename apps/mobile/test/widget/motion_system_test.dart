import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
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
  group('Mobile Motion System & Reduce Motion Parity (Material 3 Baseline)', () {
    testWidgets(
      'AppMotion helpers resolve durations, curves, and sheet timings in normal and reduced motion',
      (WidgetTester tester) async {
        late bool normalReduceMotion;
        late Duration normalDuration;
        late Curve normalCurve;
        late AnimationStyle normalSheetStyle;

        await tester.pumpWidget(
          _wrapApp(
            disableAnimations: false,
            child: Builder(
              builder: (BuildContext context) {
                normalReduceMotion = AppMotion.shouldReduceMotion(context);
                normalDuration = AppMotion.duration(context, AppMotion.normal);
                normalCurve = AppMotion.curve(context, AppMotion.curveEnter);
                normalSheetStyle = AppMotion.sheetAnimationStyle(context);
                return const SizedBox.shrink();
              },
            ),
          ),
        );
        await tester.pump();

        expect(normalReduceMotion, isFalse);
        expect(normalDuration, AppMotion.normal);
        expect(normalCurve, AppMotion.curveEnter);
        expect(normalSheetStyle.duration, AppMotion.moderate);
        expect(normalSheetStyle.reverseDuration, AppMotion.fast);

        late bool reducedMotion;
        late Duration reducedDuration;
        late Curve reducedCurve;
        late AnimationStyle reducedSheetStyle;

        await tester.pumpWidget(
          _wrapApp(
            disableAnimations: true,
            child: Builder(
              builder: (BuildContext context) {
                reducedMotion = AppMotion.shouldReduceMotion(context);
                reducedDuration = AppMotion.duration(context, AppMotion.normal);
                reducedCurve = AppMotion.curve(context, AppMotion.curveEnter);
                reducedSheetStyle = AppMotion.sheetAnimationStyle(context);
                return const SizedBox.shrink();
              },
            ),
          ),
        );
        await tester.pump();

        expect(reducedMotion, isTrue);
        expect(reducedDuration, Duration.zero);
        expect(reducedCurve, AppMotion.curveLinear);
        expect(reducedSheetStyle, AnimationStyle.noAnimation);
      },
    );

    testWidgets(
      'AppStatusBadge animates tone colors calmly in normal mode and snaps in reduced motion without layout shift',
      (WidgetTester tester) async {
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
                label: 'Voided',
                icon: Icons.cancel_rounded,
                tone: AppStatusTone.danger,
              ),
            ),
          ),
        );
        await tester.pump();

        final reducedContainer = tester.widget<AnimatedContainer>(find.byType(AnimatedContainer));
        expect(reducedContainer.duration, Duration.zero);
        expect(reducedContainer.curve, AppMotion.curveLinear);
        expect(tester.getSize(find.byType(AppStatusBadge)).height, closeTo(initialHeight, 0.5));
      },
    );

    testWidgets(
      'AppButton & AppLoadingState use micro duration and spinning rings in normal mode, collapsing to Duration.zero and static 0.72 rings under reduced motion',
      (WidgetTester tester) async {
        final handle = tester.ensureSemantics();
        try {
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
          final normalSwitcher = tester.widget<AnimatedSwitcher>(
            find.descendant(of: find.byType(AppButton), matching: find.byType(AnimatedSwitcher)),
          );
          expect(normalSwitcher.duration, AppMotion.micro);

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
          final reducedSwitcher = tester.widget<AnimatedSwitcher>(
            find.descendant(of: find.byType(AppButton), matching: find.byType(AnimatedSwitcher)),
          );
          expect(reducedSwitcher.duration, Duration.zero);
          expect(reducedSwitcher.switchInCurve, AppMotion.curveLinear);
          expect(reducedSwitcher.switchOutCurve, AppMotion.curveLinear);

          final reducedSpinners = tester
              .widgetList<CircularProgressIndicator>(find.byType(CircularProgressIndicator))
              .toList();
          expect(reducedSpinners, hasLength(2));
          expect(
            reducedSpinners.every((indicator) => indicator.value == 0.72),
            isTrue,
            reason: 'Reduce Motion requires static ring value 0.72',
          );

          // Decorative static spinner must not leak bogus "72%" into loading button semantics.
          final buttonSemantics = tester.getSemantics(
            find.ancestor(of: find.text('Save'), matching: find.byType(Semantics)).first,
          );
          expect(buttonSemantics.value, AppL10n.en.loadingLabel);
          expect(buttonSemantics.value, isNot(contains('72%')));
        } finally {
          handle.dispose();
        }
      },
    );

    testWidgets(
      'AppPressScale scales on pointer press in normal mode and bypasses AnimatedScale when disabled or reduced motion is active',
      (WidgetTester tester) async {
        await tester.pumpWidget(
          _wrapApp(
            disableAnimations: false,
            child: const Center(
              child: AppPressScale(
                enabled: true,
                child: SizedBox(width: 120, height: 48, child: Center(child: Text('Tap Target'))),
              ),
            ),
          ),
        );
        await tester.pump();

        final initialScale = tester.widget<AnimatedScale>(find.byType(AnimatedScale));
        expect(initialScale.scale, 1.0);
        expect(initialScale.duration, AppMotion.micro);
        expect(initialScale.curve, AppMotion.curveStandard);

        final gesture = await tester.startGesture(tester.getCenter(find.text('Tap Target')));
        await tester.pump();
        expect(
          tester.widget<AnimatedScale>(find.byType(AnimatedScale)).scale,
          AppMotion.scalePress,
        );

        await gesture.up();
        await tester.pump();
        expect(tester.widget<AnimatedScale>(find.byType(AnimatedScale)).scale, 1.0);

        // Disabled bypasses AnimatedScale directly.
        await tester.pumpWidget(
          _wrapApp(
            disableAnimations: false,
            child: const Center(
              child: AppPressScale(
                enabled: false,
                child: SizedBox(width: 120, height: 48, child: Center(child: Text('Tap Target'))),
              ),
            ),
          ),
        );
        await tester.pump();
        expect(find.byType(AnimatedScale), findsNothing);
        expect(find.text('Tap Target'), findsOneWidget);

        // Reduced motion returns widget.child directly with zero AnimatedScale.
        await tester.pumpWidget(
          _wrapApp(
            disableAnimations: true,
            child: const Center(
              child: AppPressScale(
                enabled: true,
                child: SizedBox(width: 120, height: 48, child: Center(child: Text('Tap Target'))),
              ),
            ),
          ),
        );
        await tester.pump();
        expect(find.byType(AnimatedScale), findsNothing);
        expect(find.text('Tap Target'), findsOneWidget);
      },
    );

    testWidgets(
      'AppSearchField uses AnimatedSwitcher with AppMotion.micro in normal mode and Duration.zero under reduced motion',
      (WidgetTester tester) async {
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

        final normalSwitcher = tester.widget<AnimatedSwitcher>(find.byType(AnimatedSwitcher));
        expect(normalSwitcher.duration, AppMotion.micro);
        expect(normalSwitcher.switchInCurve, AppMotion.curveEnter);
        expect(normalSwitcher.switchOutCurve, AppMotion.curveExit);
        expect(find.byIcon(Icons.clear), findsOneWidget);

        await tester.pumpWidget(
          _wrapApp(
            disableAnimations: true,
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
        await tester.pump();

        final reducedSwitcher = tester.widget<AnimatedSwitcher>(find.byType(AnimatedSwitcher));
        expect(reducedSwitcher.duration, Duration.zero);
        expect(reducedSwitcher.switchInCurve, AppMotion.curveLinear);
        expect(reducedSwitcher.switchOutCurve, AppMotion.curveLinear);
        expect(find.byIcon(Icons.clear), findsOneWidget);
      },
    );

    testWidgets(
      'AppPageTransitionsBuilder, buildAppPage, and opaque showAppModalBottomSheet honor normal and reduced motion with zero BackdropFilters',
      (WidgetTester tester) async {
        // 1. Direct route transition & CustomTransitionPage inspection (normal vs reduced motion).
        const midRouteAnimation = AlwaysStoppedAnimation<double>(0.5);
        late Page<void> normalPage;
        late Page<void> reducedPage;

        await tester.pumpWidget(
          _wrapApp(
            disableAnimations: false,
            child: Builder(
              builder: (BuildContext context) {
                normalPage = buildAppPage<void>(
                  context: context,
                  key: const ValueKey<String>('normal-detail'),
                  child: const Text('Normal Detail'),
                );
                return buildAppRouteTransition(
                  context: context,
                  animation: midRouteAnimation,
                  child: const Text('Mid Transition Body'),
                );
              },
            ),
          ),
        );
        await tester.pump();

        expect(normalPage, isA<CustomTransitionPage<void>>());
        final normalCustomPage = normalPage as CustomTransitionPage<void>;
        expect(normalCustomPage.transitionDuration, AppMotion.page);
        expect(normalCustomPage.reverseTransitionDuration, AppMotion.fast);
        expect(find.byType(Opacity), findsOneWidget);
        expect(
          find.ancestor(of: find.text('Mid Transition Body'), matching: find.byType(Transform)),
          findsOneWidget,
        );

        await tester.pumpWidget(
          _wrapApp(
            disableAnimations: true,
            child: Builder(
              builder: (BuildContext context) {
                reducedPage = buildAppPage<void>(
                  context: context,
                  key: const ValueKey<String>('reduced-detail'),
                  child: const Text('Reduced Detail'),
                );
                return buildAppRouteTransition(
                  context: context,
                  animation: midRouteAnimation,
                  child: const Text('Reduced Transition Body'),
                );
              },
            ),
          ),
        );
        await tester.pump();

        final reducedCustomPage = reducedPage as CustomTransitionPage<void>;
        expect(reducedCustomPage.transitionDuration, Duration.zero);
        expect(reducedCustomPage.reverseTransitionDuration, Duration.zero);
        expect(
          find.ancestor(of: find.text('Reduced Transition Body'), matching: find.byType(Opacity)),
          findsNothing,
        );
        expect(
          find.ancestor(of: find.text('Reduced Transition Body'), matching: find.byType(Transform)),
          findsNothing,
        );

        // 2. Live navigation + opaque showAppModalBottomSheet in both normal and reduced motion.
        for (final disableAnimations in <bool>[false, true]) {
          await tester.pumpWidget(
            _wrapApp(
              disableAnimations: disableAnimations,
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
                          showAppModalBottomSheet<void>(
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
          expect(find.byType(BackdropFilter), findsNothing);

          Navigator.of(tester.element(find.text('Invoice Detail Body'))).pop();
          await tester.pumpAndSettle();

          await tester.tap(find.text('Open Sheet'));
          if (disableAnimations) {
            await tester.pump();
          } else {
            await tester.pumpAndSettle();
          }
          expect(find.text('Sheet Content'), findsOneWidget);
          expect(find.byType(BackdropFilter), findsNothing);

          await tester.tap(find.byIcon(Icons.close));
          await tester.pumpAndSettle();
          expect(find.text('Sheet Content'), findsNothing);
        }

        // Verify AppTheme wires AppPageTransitionsBuilder on iOS & Android.
        final theme = AppTheme.light();
        expect(
          theme.pageTransitionsTheme.builders[TargetPlatform.iOS],
          isA<AppPageTransitionsBuilder>(),
        );
        expect(
          theme.pageTransitionsTheme.builders[TargetPlatform.android],
          isA<AppPageTransitionsBuilder>(),
        );
      },
    );
  });
}
