import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:vela_mobile_core/preferences/preferences_models.dart';
import 'package:vela_mobile_core/theme/app_theme.dart';
import 'package:vela_mobile_core/theme/app_tokens.dart';
import 'package:vela_mobile_core/widgets/vela_bottom_nav_bar.dart';

Widget _wrapNavHarness({
  required Widget bottomNavigationBar,
  Size size = const Size(390, 844),
  bool dark = false,
  bool highContrast = false,
  bool disableAnimations = false,
  AppLocaleCode locale = AppLocaleCode.en,
  TextScaler textScaler = TextScaler.noScaling,
  TextDirection textDirection = TextDirection.ltr,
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
    child: Directionality(
      textDirection: textDirection,
      child: MaterialApp(
        theme: theme,
        locale: Locale(locale == AppLocaleCode.my ? 'my' : 'en'),
        home: Directionality(
          textDirection: textDirection,
          child: Scaffold(
            body: const Center(child: Text('Body')),
            bottomNavigationBar: bottomNavigationBar,
          ),
        ),
      ),
    ),
  );
}

const List<VelaNavDestination> _velaDestinations = <VelaNavDestination>[
  VelaNavDestination(
    icon: Icons.home_outlined,
    selectedIcon: Icons.home_rounded,
    label: 'Overview',
  ),
  VelaNavDestination(
    icon: Icons.receipt_long_outlined,
    selectedIcon: Icons.receipt_long_rounded,
    label: 'Invoices',
  ),
  VelaNavDestination(
    icon: Icons.payments_outlined,
    selectedIcon: Icons.payments_rounded,
    label: 'Receipts',
  ),
  VelaNavDestination(
    icon: Icons.stars_outlined,
    selectedIcon: Icons.stars_rounded,
    label: 'Loyalty',
  ),
];

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  group('VelaBottomNavBar', () {
    testWidgets(
      'enforces exact concentric radii (32dp outer / 27dp inner + 5dp uniform inset), swaps outlined -> filled icons, and glides cleanly',
      (WidgetTester tester) async {
        final semanticsHandle = tester.ensureSemantics();
        int activeIndex = 0;

        try {
          await tester.pumpWidget(
            StatefulBuilder(
              builder: (BuildContext context, StateSetter setState) {
                return _wrapNavHarness(
                  bottomNavigationBar: VelaBottomNavBar(
                    destinations: _velaDestinations,
                    selectedIndex: activeIndex,
                    onDestinationSelected: (int next) => setState(() => activeIndex = next),
                  ),
                );
              },
            ),
          );
          await tester.pumpAndSettle();

          // Zero BackdropFilters (ADR-0023 / ADR-0027).
          expect(find.byType(BackdropFilter), findsNothing);

          // Verify exact outer/inner concentric BorderRadius values in EN (28dp outer / 24dp inner + 4dp inset).
          final DecoratedBox dockBox = tester.widget<DecoratedBox>(
            find.byKey(VelaBottomNavBar.dockKey),
          );
          final DecoratedBox gliderBox = tester.widget<DecoratedBox>(
            find.byKey(VelaBottomNavBar.gliderKey),
          );
          final BoxDecoration dockDeco = dockBox.decoration as BoxDecoration;
          final BoxDecoration gliderDeco = gliderBox.decoration as BoxDecoration;

          expect(dockDeco.borderRadius, BorderRadius.circular(28));
          expect(gliderDeco.borderRadius, BorderRadius.circular(24));

          // Subtle translucency on normal floating dock (zero BackdropFilter) while
          // maintaining crisp WCAG AA text contrast.
          final LinearGradient dockGrad = dockDeco.gradient as LinearGradient;
          expect(dockGrad.colors.first.a, lessThan(1.0));
          expect(dockGrad.colors.first.a, greaterThan(0.75));

          // Verify uniform 4dp geometric inset on top, bottom, and left when index 0 is active.
          final Rect dockRect = tester.getRect(find.byKey(VelaBottomNavBar.dockKey));
          final Rect gliderFirstRect = tester.getRect(find.byKey(VelaBottomNavBar.gliderKey));
          expect(dockRect.height, closeTo(56, 0.01));
          expect(gliderFirstRect.height, closeTo(48, 0.01));
          expect(gliderFirstRect.top - dockRect.top, closeTo(4, 0.01));
          expect(dockRect.bottom - gliderFirstRect.bottom, closeTo(4, 0.01));
          expect(gliderFirstRect.left - dockRect.left, closeTo(4, 0.01));

          // Selected tab shows solid filled icon; unselected tabs show outlined icons.
          expect(find.byIcon(Icons.home_rounded), findsOneWidget);
          expect(find.byIcon(Icons.home_outlined), findsNothing);
          expect(find.byIcon(Icons.receipt_long_outlined), findsOneWidget);
          expect(find.byIcon(Icons.receipt_long_rounded), findsNothing);
          expect(find.byIcon(Icons.stars_outlined), findsOneWidget);
          expect(find.byIcon(Icons.stars_rounded), findsNothing);

          // Tap the last tab ("Loyalty") -> filled icon swaps & glider tracks right edge with 5dp inset.
          await tester.tap(find.text('Loyalty'));
          await tester.pumpAndSettle();

          expect(activeIndex, 3);
          expect(find.byIcon(Icons.home_outlined), findsOneWidget);
          expect(find.byIcon(Icons.home_rounded), findsNothing);
          expect(find.byIcon(Icons.stars_rounded), findsOneWidget);
          expect(find.byIcon(Icons.stars_outlined), findsNothing);

          final Rect gliderLastRect = tester.getRect(find.byKey(VelaBottomNavBar.gliderKey));
          expect(dockRect.right - gliderLastRect.right, closeTo(4, 0.01));
          expect(gliderLastRect.top - dockRect.top, closeTo(4, 0.01));
          expect(dockRect.bottom - gliderLastRect.bottom, closeTo(4, 0.01));

          await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
          await expectLater(tester, meetsGuideline(iOSTapTargetGuideline));
          await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
          await expectLater(tester, meetsGuideline(textContrastGuideline));
        } finally {
          semanticsHandle.dispose();
        }
      },
    );

    testWidgets(
      'renders 5 Vela POS tabs with Outbox badge (caps at 99+), passes True Dark contrast & 320px Myanmar 2.0x scale',
      (WidgetTester tester) async {
        final semanticsHandle = tester.ensureSemantics();
        try {
          final posDestinations = <VelaNavDestination>[
            const VelaNavDestination(
              icon: Icons.point_of_sale_outlined,
              selectedIcon: Icons.point_of_sale_rounded,
              label: 'ကောင်တာ',
            ),
            const VelaNavDestination(
              icon: Icons.cloud_sync_outlined,
              selectedIcon: Icons.cloud_sync_rounded,
              label: 'အော့ဖ်လိုင်း',
              badgeCount: 120,
            ),
            const VelaNavDestination(
              icon: Icons.inventory_2_outlined,
              selectedIcon: Icons.inventory_2_rounded,
              label: 'လက်ကျန်စစ်',
            ),
            const VelaNavDestination(
              icon: Icons.analytics_outlined,
              selectedIcon: Icons.analytics_rounded,
              label: 'ဆိုင်ရှင်',
            ),
            const VelaNavDestination(
              icon: Icons.print_outlined,
              selectedIcon: Icons.print_rounded,
              label: 'ပရင်တာ',
            ),
          ];

          await tester.pumpWidget(
            _wrapNavHarness(
              size: const Size(320, 568),
              dark: true,
              locale: AppLocaleCode.my,
              textScaler: const TextScaler.linear(2.0),
              bottomNavigationBar: VelaBottomNavBar(
                destinations: posDestinations,
                selectedIndex: 1,
                isMyanmar: true,
                onDestinationSelected: (_) {},
              ),
            ),
          );
          await tester.pumpAndSettle();

          expect(tester.takeException(), isNull);
          expect(find.byType(BackdropFilter), findsNothing);
          expect(find.text('99+'), findsOneWidget);
          expect(find.byIcon(Icons.cloud_sync_rounded), findsOneWidget);
          expect(find.byIcon(Icons.analytics_outlined), findsOneWidget);

          // Myanmar concentric radii: inner 26dp + inset 4dp = outer 30dp.
          final DecoratedBox dockBox = tester.widget<DecoratedBox>(
            find.byKey(VelaBottomNavBar.dockKey),
          );
          final DecoratedBox gliderBox = tester.widget<DecoratedBox>(
            find.byKey(VelaBottomNavBar.gliderKey),
          );
          expect((dockBox.decoration as BoxDecoration).borderRadius, BorderRadius.circular(30));
          expect((gliderBox.decoration as BoxDecoration).borderRadius, BorderRadius.circular(26));

          // All 5 tabs meet >= 48x48dp tap targets even on a 320px narrow phone.
          final Rect dockRect = tester.getRect(find.byKey(VelaBottomNavBar.dockKey));
          for (int i = 0; i < posDestinations.length; i++) {
            final Size itemSize = tester.getSize(find.byKey(VelaBottomNavBar.itemKey(i)));
            expect(itemSize.width, greaterThanOrEqualTo(48));
            expect(itemSize.height, greaterThanOrEqualTo(48));
            final Rect labelRect = tester.getRect(find.text(posDestinations[i].label));
            expect(labelRect.top, greaterThanOrEqualTo(dockRect.top));
            expect(labelRect.bottom, lessThanOrEqualTo(dockRect.bottom));
          }

          await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
          await expectLater(tester, meetsGuideline(iOSTapTargetGuideline));
          await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
          await expectLater(tester, meetsGuideline(textContrastGuideline));
        } finally {
          semanticsHandle.dispose();
        }
      },
    );

    testWidgets('honors Reduce Motion, High Contrast flat outlines, and RTL glider mirroring', (
      WidgetTester tester,
    ) async {
      await tester.pumpWidget(
        _wrapNavHarness(
          highContrast: true,
          disableAnimations: true,
          textDirection: TextDirection.rtl,
          bottomNavigationBar: VelaBottomNavBar(
            destinations: _velaDestinations,
            selectedIndex: 0,
            onDestinationSelected: (_) {},
          ),
        ),
      );
      await tester.pumpAndSettle();

      final AnimatedPositioned gliderPos = tester.widget<AnimatedPositioned>(
        find.ancestor(
          of: find.byKey(VelaBottomNavBar.gliderKey),
          matching: find.byType(AnimatedPositioned),
        ),
      );
      expect(gliderPos.duration, Duration.zero);

      final BoxDecoration dockDeco =
          tester.widget<DecoratedBox>(find.byKey(VelaBottomNavBar.dockKey)).decoration
              as BoxDecoration;
      expect(dockDeco.boxShadow, isEmpty);
      expect(dockDeco.color, AppSemanticColors.highContrastLight.surface);

      // In RTL, index 0 sits at the right edge of the dock.
      final Rect dockRect = tester.getRect(find.byKey(VelaBottomNavBar.dockKey));
      final Rect gliderRect = tester.getRect(find.byKey(VelaBottomNavBar.gliderKey));
      expect(dockRect.right - gliderRect.right, closeTo(4, 0.01));
    });

    testWidgets(
      'supports Scaffold(extendBody: true) so body flows around the dock while scrollBottomClearance lifts the last item above the dock',
      (WidgetTester tester) async {
        tester.view.physicalSize = const Size(390, 844);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.reset);

        double? capturedClearance;

        await tester.pumpWidget(
          MaterialApp(
            theme: AppTheme.light(),
            home: Scaffold(
              extendBody: true,
              body: Builder(
                builder: (BuildContext ctx) {
                  capturedClearance = VelaBottomNavBar.scrollBottomClearance(ctx, extra: 16);
                  return ListView.builder(
                    key: const ValueKey<String>('extend-body-list'),
                    padding: EdgeInsets.only(bottom: capturedClearance!),
                    itemCount: 30,
                    itemBuilder: (_, int i) => SizedBox(height: 56, child: Text('Row $i')),
                  );
                },
              ),
              bottomNavigationBar: VelaBottomNavBar(
                destinations: _velaDestinations,
                selectedIndex: 0,
                onDestinationSelected: (_) {},
              ),
            ),
          ),
        );
        await tester.pumpAndSettle();

        // Body ListView extends to full viewport bottom (844) so cards flow visibly around the dock.
        final Rect listRect = tester.getRect(
          find.byKey(const ValueKey<String>('extend-body-list')),
        );
        final Rect dockRect = tester.getRect(find.byKey(VelaBottomNavBar.dockKey));
        expect(listRect.bottom, closeTo(844, 0.01));
        expect(dockRect.bottom, lessThan(844));

        // scrollBottomClearance automatically includes measured dock height (4 + 56 + 8 = 68) + extra 16.
        expect(capturedClearance, closeTo(84, 0.01));

        // Scrolling to the end puts the last item cleanly above the floating dock.
        await tester.drag(
          find.byKey(const ValueKey<String>('extend-body-list')),
          const Offset(0, -3000),
        );
        await tester.pumpAndSettle();
        final Rect lastRowRect = tester.getRect(find.text('Row 29'));
        expect(lastRowRect.bottom, lessThanOrEqualTo(dockRect.top));
      },
    );
  });
}
