import 'package:flutter_test/flutter_test.dart';

/// Asserts that the currently pumped widget tree has zero layout/render exceptions
/// and passes Android/iOS touch-target, labeled-target, and WCAG AA contrast guidelines.
Future<void> expectAccessible(WidgetTester tester) async {
  expect(tester.takeException(), isNull);
  await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
  await expectLater(tester, meetsGuideline(iOSTapTargetGuideline));
  await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
  await expectLater(tester, meetsGuideline(textContrastGuideline));
}
