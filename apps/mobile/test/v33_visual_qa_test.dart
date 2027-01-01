import 'dart:io';

import 'package:flutter/semantics.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:mocktail/mocktail.dart';
import 'package:retail_erp_mobile/app.dart';
import 'package:retail_erp_mobile/core/di/core_providers.dart';
import 'package:retail_erp_mobile/core/errors/app_failure.dart';
import 'package:retail_erp_mobile/core/l10n/app_l10n.dart';
import 'package:retail_erp_mobile/core/preferences/preferences_models.dart';
import 'package:retail_erp_mobile/core/preferences/preferences_repository.dart';
import 'package:retail_erp_mobile/core/security/token_storage.dart';
import 'package:retail_erp_mobile/core/theme/app_theme.dart';
import 'package:retail_erp_mobile/core/theme/app_tokens.dart';
import 'package:retail_erp_mobile/core/widgets/app_widgets.dart';
import 'package:retail_erp_mobile/features/auth/domain/auth_models.dart';
import 'package:retail_erp_mobile/features/auth/domain/auth_repository.dart';
import 'package:retail_erp_mobile/features/portal/domain/portal_models.dart';
import 'package:retail_erp_mobile/features/portal/domain/portal_repository.dart';
import 'package:retail_erp_mobile/features/settings/presentation/customer_diagnostics_screen.dart';
import 'package:retail_erp_mobile/features/settings/presentation/customer_settings_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _MockAuthRepository extends Mock implements AuthRepository {}

class _MockPortalRepository extends Mock implements PortalRepository {}

class _MockPreferencesRepository extends Mock implements PreferencesRepository {}

const String _shopEn = 'Duwun Star Electronic Shop';
const String _shopMy = 'ဓူ၀ံကြယ် လျှပ်စစ်နှင့် အီလက်ထရောနစ် ပစ္စည်းဆိုင်';
const String _itemMy = 'ကြေးကြိုး ၂.၅ မီလီ (90m ခွေ)';
const String _itemEn = '2.5mm Pure Copper Cable (90m Roll)';
const String _customerEn = 'U Kyaw Min';
const String _customerMy = 'ဦးကျော်မင်း (လျှပ်စစ်ကန်ထရိုက်)';

AuthSession _buildCustomerSession({
  required AppThemePreference themeMode,
  required AppLocaleCode locale,
}) {
  return AuthSession(
    actorType: AppActorType.customer,
    audience: 'retail-erp:portal',
    user: AuthUser(
      id: 'cu-v33',
      fullName: locale == AppLocaleCode.my ? _customerMy : _customerEn,
      phone: '09400000001',
    ),
    tenant: AuthTenant(
      id: 't-duwun',
      slug: 'duwun-star',
      domainCode: 'DUWUNSTAR',
      name: locale == AppLocaleCode.my ? _shopMy : _shopEn,
      nameSecondary: locale == AppLocaleCode.my ? _shopEn : _shopMy,
      status: 'ACTIVE',
      defaultCurrency: 'MMK',
      currencyScale: 0,
      timezone: 'Asia/Yangon',
    ),
    customer: AuthCustomerSummary(
      id: 'c-1',
      code: 'CUST-0001',
      name: locale == AppLocaleCode.my ? _customerMy : _customerEn,
      nameSecondary: locale == AppLocaleCode.my ? _customerEn : _customerMy,
      phone: '09400000001',
    ),
    portalPreferences: PortalPreferences(themeMode: themeMode, locale: locale),
  );
}

void _stubPortalData(
  _MockAuthRepository authRepo,
  _MockPortalRepository portalRepo,
  _MockPreferencesRepository prefsRepo, {
  required AppThemePreference themeMode,
  required AppLocaleCode locale,
}) {
  AppThemePreference currentThemeMode = themeMode;
  AppLocaleCode currentLocale = locale;
  when(() => authRepo.restoreSession())
      .thenAnswer((_) async => _buildCustomerSession(themeMode: themeMode, locale: locale));
  when(
    () => prefsRepo.updatePortalPreferences(
      themeMode: any(named: 'themeMode'),
      locale: any(named: 'locale'),
    ),
  ).thenAnswer((invocation) async {
    currentThemeMode =
        (invocation.namedArguments[#themeMode] as AppThemePreference?) ?? currentThemeMode;
    currentLocale = (invocation.namedArguments[#locale] as AppLocaleCode?) ?? currentLocale;
    return PortalPreferences(themeMode: currentThemeMode, locale: currentLocale);
  });

  when(() => portalRepo.getProfile()).thenAnswer(
    (_) async => PortalProfile(
      customerId: 'c-1',
      customerUserId: 'cu-v33',
      tenantId: 't-duwun',
      tenantSlug: 'duwun-star',
      tenantName: locale == AppLocaleCode.my ? _shopMy : _shopEn,
      tenantNameSecondary: locale == AppLocaleCode.my ? _shopEn : _shopMy,
      defaultCurrency: 'MMK',
      currencyScale: 0,
      code: 'CUST-0001',
      name: locale == AppLocaleCode.my ? _customerMy : _customerEn,
      nameSecondary: locale == AppLocaleCode.my ? _customerEn : _customerMy,
      phone: '09400000001',
      creditLimit: '500000.0000',
      outstandingArBalance: '125000.0000',
      loyaltyBalance: '340.0000',
      isActive: true,
      preferences: PortalPreferences(themeMode: themeMode, locale: locale),
    ),
  );

  when(
    () => portalRepo.listInvoices(
      status: any(named: 'status'),
      unpaidOnly: any(named: 'unpaidOnly'),
      page: any(named: 'page'),
      limit: any(named: 'limit'),
    ),
  ).thenAnswer(
    (_) async => const PortalPaginatedList<PortalInvoiceSummary>.singlePage(<PortalInvoiceSummary>[
      PortalInvoiceSummary(
        id: 'inv-1',
        invoiceNumber: 'INV-2026-0001',
        sourceType: 'LIVE_SALE',
        status: 'FINALIZED',
        issuedAt: '2026-11-20T10:00:00.000Z',
        subtotal: '125000.0000',
        discountTotal: '0.0000',
        taxTotal: '0.0000',
        grandTotal: '125000.0000',
        paidTotal: '0.0000',
        creditedTotal: '0.0000',
        returnedTotal: '0.0000',
        outstandingAmount: '125000.0000',
      ),
    ]),
  );

  when(() => portalRepo.getInvoiceDetail('inv-1')).thenAnswer(
    (_) async => const PortalInvoiceDetail(
      id: 'inv-1',
      invoiceNumber: 'INV-2026-0001',
      sourceType: 'LIVE_SALE',
      status: 'FINALIZED',
      issuedAt: '2026-11-20T10:00:00.000Z',
      subtotal: '125000.0000',
      discountTotal: '0.0000',
      taxTotal: '0.0000',
      grandTotal: '125000.0000',
      paidTotal: '0.0000',
      creditedTotal: '0.0000',
      returnedTotal: '0.0000',
      outstandingAmount: '125000.0000',
      items: <PortalInvoiceItem>[
        PortalInvoiceItem(
          id: 'item-1',
          descriptionSnapshot: '$_itemMy / $_itemEn',
          quantity: '5.0000',
          unitPrice: '25000.0000',
          discountAmount: '0.0000',
          taxRate: '0.00',
          taxAmount: '0.0000',
          lineTotal: '125000.0000',
        ),
      ],
    ),
  );

  when(
    () => portalRepo.listReceipts(
      page: any(named: 'page'),
      limit: any(named: 'limit'),
    ),
  ).thenAnswer(
    (_) async => const PortalPaginatedList<PortalReceiptSummary>.singlePage(<PortalReceiptSummary>[
      PortalReceiptSummary(
        id: 'rcp-1',
        paymentId: 'pay-1',
        receiptNumber: 'RCP-2026-0001',
        paymentNumber: 'PAY-2026-0001',
        paymentMethod: 'CASH',
        paymentStatus: 'POSTED',
        amount: '50000.0000',
        issuedAt: '2026-11-19T09:00:00.000Z',
      ),
    ]),
  );

  when(() => portalRepo.getReceiptDetail('rcp-1')).thenAnswer(
    (_) async => const PortalReceiptDetail(
      id: 'rcp-1',
      paymentId: 'pay-1',
      receiptNumber: 'RCP-2026-0001',
      paymentNumber: 'PAY-2026-0001',
      paymentMethod: 'CASH',
      paymentStatus: 'POSTED',
      amount: '50000.0000',
      issuedAt: '2026-11-19T09:00:00.000Z',
      unallocatedAmount: '0.0000',
      allocations: <PortalReceiptAllocation>[
        PortalReceiptAllocation(
          invoiceId: 'inv-1',
          invoiceNumber: 'INV-2026-0001',
          allocatedAmount: '50000.0000',
          invoiceGrandTotal: '125000.0000',
        ),
      ],
    ),
  );

  when(
    () => portalRepo.getLoyalty(
      page: any(named: 'page'),
      limit: any(named: 'limit'),
    ),
  ).thenAnswer(
    (_) async => const PortalLoyaltySummary(
      currentBalance: '340.0000',
      lifetimeEarned: '500.0000',
      lifetimeRedeemed: '160.0000',
      totalItems: 1,
      transactions: <PortalLoyaltyTransaction>[
        PortalLoyaltyTransaction(
          id: 'ltx-1',
          txType: 'EARN',
          pointsDelta: '50.0000',
          balanceAfter: '340.0000',
          referenceType: 'INVOICE',
          createdAt: '2026-11-20T10:00:00.000Z',
        ),
      ],
    ),
  );
}

Widget _buildPortalApp(
  _MockAuthRepository authRepo,
  _MockPortalRepository portalRepo,
  _MockPreferencesRepository prefsRepo, {
  Key? scopeKey,
  double textScale = 1.0,
  bool highContrast = false,
  bool disableAnimations = false,
}) {
  return ProviderScope(
    key: scopeKey,
    overrides: [
      authRepositoryProvider.overrideWithValue(authRepo),
      portalRepositoryProvider.overrideWithValue(portalRepo),
      preferencesRepositoryProvider.overrideWithValue(prefsRepo),
      tokenStorageProvider.overrideWithValue(InMemoryTokenStorage()),
    ],
    child: Builder(
      builder: (BuildContext context) {
        return MediaQuery.fromView(
          view: View.of(context),
          child: Builder(
            builder: (BuildContext innerContext) {
              return MediaQuery(
                data: MediaQuery.of(innerContext).copyWith(
                  textScaler: TextScaler.linear(textScale),
                  highContrast: highContrast,
                  disableAnimations: disableAnimations,
                ),
                child: const RetailErpApp(),
              );
            },
          ),
        );
      },
    ),
  );
}

Future<void> _expectPortalAccessibility(WidgetTester tester) async {
  expect(tester.takeException(), isNull);
  await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
  await expectLater(tester, meetsGuideline(iOSTapTargetGuideline));
  await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
  await expectLater(tester, meetsGuideline(textContrastGuideline));
}

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues(<String, Object>{});
  });

  group(
    'Mobile Material 3 Baseline — Tier 1: Typography, Fonts, Tabular Numerals & Opaque Chrome',
    () {
      test('All 15 AppTypography roles, ThemeData.textTheme slots, Inter + NotoSansMyanmar wiring & tabular numerals', () {
        final Color inkEn = AppSemanticColors.light.textPrimary;
        final Color inkMy = AppSemanticColors.dark.textPrimary;

        final List<
          ({
            String name,
            TextStyle en,
            TextStyle my,
            double size,
            FontWeight weight,
            bool tabular,
            double minMyHeight,
          })
        >
        roles =
            <
              ({
                String name,
                TextStyle en,
                TextStyle my,
                double size,
                FontWeight weight,
                bool tabular,
                double minMyHeight,
              })
            >[
              (
                name: 'displayHero',
                en: AppTypography.displayHero(inkEn),
                my: AppTypography.displayHero(inkMy, myanmar: true),
                size: 28,
                weight: FontWeight.w700,
                tabular: true,
                minMyHeight: 1.45,
              ),
              (
                name: 'pageTitle',
                en: AppTypography.pageTitle(inkEn),
                my: AppTypography.pageTitle(inkMy, myanmar: true),
                size: 22,
                weight: FontWeight.w700,
                tabular: false,
                minMyHeight: 1.45,
              ),
              (
                name: 'sectionTitle',
                en: AppTypography.sectionTitle(inkEn),
                my: AppTypography.sectionTitle(inkMy, myanmar: true),
                size: 16,
                weight: FontWeight.w600,
                tabular: false,
                minMyHeight: 1.45,
              ),
              (
                name: 'subsectionTitle',
                en: AppTypography.subsectionTitle(inkEn),
                my: AppTypography.subsectionTitle(inkMy, myanmar: true),
                size: 14.5,
                weight: FontWeight.w600,
                tabular: false,
                minMyHeight: 1.45,
              ),
              (
                name: 'bodyLarge',
                en: AppTypography.bodyLarge(inkEn),
                my: AppTypography.bodyLarge(inkMy, myanmar: true),
                size: 15.5,
                weight: FontWeight.w400,
                tabular: false,
                minMyHeight: 1.55,
              ),
              (
                name: 'body',
                en: AppTypography.body(inkEn),
                my: AppTypography.body(inkMy, myanmar: true),
                size: 14.5,
                weight: FontWeight.w400,
                tabular: false,
                minMyHeight: 1.55,
              ),
              (
                name: 'bodyStrong',
                en: AppTypography.bodyStrong(inkEn),
                my: AppTypography.bodyStrong(inkMy, myanmar: true),
                size: 14.5,
                weight: FontWeight.w600,
                tabular: true,
                minMyHeight: 1.55,
              ),
              (
                name: 'label',
                en: AppTypography.label(inkEn),
                my: AppTypography.label(inkMy, myanmar: true),
                size: 12.5,
                weight: FontWeight.w600,
                tabular: false,
                minMyHeight: 1.55,
              ),
              (
                name: 'caption',
                en: AppTypography.caption(inkEn),
                my: AppTypography.caption(inkMy, myanmar: true),
                size: 12.5,
                weight: FontWeight.w400,
                tabular: true,
                minMyHeight: 1.55,
              ),
              (
                name: 'helperText',
                en: AppTypography.helperText(inkEn),
                my: AppTypography.helperText(inkMy, myanmar: true),
                size: 12,
                weight: FontWeight.w400,
                tabular: false,
                minMyHeight: 1.55,
              ),
              (
                name: 'financialAmount',
                en: AppTypography.financialAmount(inkEn),
                my: AppTypography.financialAmount(inkMy, myanmar: true),
                size: 15.5,
                weight: FontWeight.w700,
                tabular: true,
                minMyHeight: 1.55,
              ),
              (
                name: 'tableHeader',
                en: AppTypography.tableHeader(inkEn),
                my: AppTypography.tableHeader(inkMy, myanmar: true),
                size: 12,
                weight: FontWeight.w600,
                tabular: false,
                minMyHeight: 1.55,
              ),
              (
                name: 'tableCell',
                en: AppTypography.tableCell(inkEn),
                my: AppTypography.tableCell(inkMy, myanmar: true),
                size: 13.5,
                weight: FontWeight.w400,
                tabular: true,
                minMyHeight: 1.55,
              ),
              (
                name: 'navigationLabel',
                en: AppTypography.navigationLabel(inkEn),
                my: AppTypography.navigationLabel(inkMy, myanmar: true),
                size: 12.5,
                weight: FontWeight.w500,
                tabular: false,
                minMyHeight: 1.55,
              ),
              (
                name: 'buttonLabel',
                en: AppTypography.buttonLabel(inkEn),
                my: AppTypography.buttonLabel(inkMy, myanmar: true),
                size: 14,
                weight: FontWeight.w600,
                tabular: false,
                minMyHeight: 1.55,
              ),
            ];

        expect(roles.length, 15);
        for (final role in roles) {
          expect(role.en.fontFamily, 'Inter', reason: '${role.name} EN fontFamily');
          expect(role.my.fontFamily, 'Inter', reason: '${role.name} MY fontFamily');
          expect(
            role.my.fontFamilyFallback,
            anyElement(anyOf('NotoSansMyanmar', 'Noto Sans Myanmar')),
            reason: '${role.name} MY fallback',
          );
          expect(role.en.fontSize, role.size, reason: '${role.name} fontSize');
          expect(role.en.fontWeight, role.weight, reason: '${role.name} fontWeight');
          expect(
            role.my.height,
            greaterThanOrEqualTo(role.minMyHeight),
            reason: '${role.name} MY height',
          );
          if (role.tabular) {
            expect(
              role.en.fontFeatures,
              contains(const FontFeature.tabularFigures()),
              reason: '${role.name} tabularFigures',
            );
          }
        }

        // Verify all populated ThemeData.textTheme slots align with v3.3 AppTypography
        final ThemeData lightEn = AppTheme.light(locale: AppLocaleCode.en);
        final ThemeData darkMy = AppTheme.dark(locale: AppLocaleCode.my);
        final List<
          ({String slot, TextStyle? en, TextStyle? my, double expectedSize, double minMyHeight})
        >
        themeSlots =
            <
              ({String slot, TextStyle? en, TextStyle? my, double expectedSize, double minMyHeight})
            >[
              (
                slot: 'headlineMedium',
                en: lightEn.textTheme.headlineMedium,
                my: darkMy.textTheme.headlineMedium,
                expectedSize: 28,
                minMyHeight: 1.45,
              ),
              (
                slot: 'headlineSmall',
                en: lightEn.textTheme.headlineSmall,
                my: darkMy.textTheme.headlineSmall,
                expectedSize: 22,
                minMyHeight: 1.45,
              ),
              (
                slot: 'titleLarge',
                en: lightEn.textTheme.titleLarge,
                my: darkMy.textTheme.titleLarge,
                expectedSize: 22,
                minMyHeight: 1.45,
              ),
              (
                slot: 'titleMedium',
                en: lightEn.textTheme.titleMedium,
                my: darkMy.textTheme.titleMedium,
                expectedSize: 16,
                minMyHeight: 1.45,
              ),
              (
                slot: 'titleSmall',
                en: lightEn.textTheme.titleSmall,
                my: darkMy.textTheme.titleSmall,
                expectedSize: 14.5,
                minMyHeight: 1.45,
              ),
              (
                slot: 'bodyLarge',
                en: lightEn.textTheme.bodyLarge,
                my: darkMy.textTheme.bodyLarge,
                expectedSize: 15.5,
                minMyHeight: 1.55,
              ),
              (
                slot: 'bodyMedium',
                en: lightEn.textTheme.bodyMedium,
                my: darkMy.textTheme.bodyMedium,
                expectedSize: 14.5,
                minMyHeight: 1.55,
              ),
              (
                slot: 'bodySmall',
                en: lightEn.textTheme.bodySmall,
                my: darkMy.textTheme.bodySmall,
                expectedSize: 12.5,
                minMyHeight: 1.55,
              ),
              (
                slot: 'labelLarge',
                en: lightEn.textTheme.labelLarge,
                my: darkMy.textTheme.labelLarge,
                expectedSize: 14,
                minMyHeight: 1.55,
              ),
              (
                slot: 'labelMedium',
                en: lightEn.textTheme.labelMedium,
                my: darkMy.textTheme.labelMedium,
                expectedSize: 12.5,
                minMyHeight: 1.55,
              ),
              (
                slot: 'labelSmall',
                en: lightEn.textTheme.labelSmall,
                my: darkMy.textTheme.labelSmall,
                expectedSize: 12,
                minMyHeight: 1.55,
              ),
            ];

        for (final slot in themeSlots) {
          expect(slot.en?.fontFamily, 'Inter', reason: 'textTheme.${slot.slot} EN fontFamily');
          expect(slot.en?.fontSize, slot.expectedSize, reason: 'textTheme.${slot.slot} size');
          expect(
            slot.my?.fontFamilyFallback,
            anyElement(anyOf('NotoSansMyanmar', 'Noto Sans Myanmar')),
            reason: 'textTheme.${slot.slot} MY fallback',
          );
          expect(
            slot.my?.height,
            greaterThanOrEqualTo(slot.minMyHeight),
            reason: 'textTheme.${slot.slot} MY height',
          );
        }

        expect(lightEn.appBarTheme.backgroundColor, AppSemanticColors.light.canvas);
        expect(lightEn.appBarTheme.elevation, 0);
        expect(lightEn.appBarTheme.scrolledUnderElevation, 0);
        expect(lightEn.appBarTheme.surfaceTintColor, Colors.transparent);
        expect(lightEn.navigationBarTheme.backgroundColor, AppSemanticColors.light.surface);
        expect(lightEn.navigationBarTheme.elevation, 0);
        expect(lightEn.navigationBarTheme.indicatorColor, AppSemanticColors.light.accentSoft);
        expect(lightEn.navigationRailTheme.backgroundColor, AppSemanticColors.light.surface);
        expect(lightEn.bottomSheetTheme.backgroundColor, AppSemanticColors.light.surfaceElevated);
        expect(darkMy.appBarTheme.backgroundColor, AppSemanticColors.dark.canvas);
        expect(darkMy.navigationBarTheme.backgroundColor, AppSemanticColors.dark.surface);
        expect(darkMy.bottomSheetTheme.backgroundColor, AppSemanticColors.dark.surfaceElevated);

        final String pubspec = File('pubspec.yaml').readAsStringSync();
        expect(pubspec, contains('Inter'));
        expect(pubspec, contains('NotoSansMyanmar'));
      });

      testWidgets(
        'PortalShellScreen AppBar title avoids hardcoded 16.5 fontSize and uses canonical semantic typography',
        (WidgetTester tester) async {
          tester.view.physicalSize = const Size(390, 844);
          tester.view.devicePixelRatio = 1.0;
          addTearDown(tester.view.reset);

          final _MockAuthRepository authRepo = _MockAuthRepository();
          final _MockPortalRepository portalRepo = _MockPortalRepository();
          final _MockPreferencesRepository prefsRepo = _MockPreferencesRepository();
          _stubPortalData(
            authRepo,
            portalRepo,
            prefsRepo,
            themeMode: AppThemePreference.light,
            locale: AppLocaleCode.en,
          );

          await tester.pumpWidget(_buildPortalApp(authRepo, portalRepo, prefsRepo));
          await tester.pumpAndSettle();

          final Text appBarTitle = tester.widget<Text>(
            find.descendant(of: find.byType(AppBar), matching: find.text(_shopEn)),
          );
          expect(
            appBarTitle.style?.fontSize,
            isNot(16.5),
            reason: 'PortalShellScreen AppBar title must not hardcode fontSize 16.5; bind to AppTypography token',
          );
          expect(
            appBarTitle.style?.fontSize,
            anyOf(
              AppTypography.sectionTitle(AppSemanticColors.light.textPrimary).fontSize,
              AppTypography.pageTitle(AppSemanticColors.light.textPrimary).fontSize,
            ),
          );
        },
      );

      testWidgets(
        'Clean Material 3 Baseline renders zero BackdropFilters across shell, stacked sheets, details, tablet rail, highContrast, and LoginScreen',
        (WidgetTester tester) async {
          tester.view.physicalSize = const Size(390, 844);
          tester.view.devicePixelRatio = 1.0;
          addTearDown(tester.view.reset);

          final _MockAuthRepository authRepo = _MockAuthRepository();
          final _MockPortalRepository portalRepo = _MockPortalRepository();
          final _MockPreferencesRepository prefsRepo = _MockPreferencesRepository();
          _stubPortalData(
            authRepo,
            portalRepo,
            prefsRepo,
            themeMode: AppThemePreference.light,
            locale: AppLocaleCode.en,
          );

          await tester.pumpWidget(_buildPortalApp(authRepo, portalRepo, prefsRepo));
          await tester.pumpAndSettle();

          // Phone shell (< 768 dp): native AppBar + 5-tab floating VelaBottomNavBar + opaque AppCard -> 0 BackdropFilters.
          expect(find.byType(AppBar), findsOneWidget);
          final VelaBottomNavBar phoneNav = tester.widget<VelaBottomNavBar>(
            find.byType(VelaBottomNavBar),
          );
          expect(phoneNav.destinations, hasLength(5));
          expect(find.byType(NavigationRail), findsNothing);
          expect(find.byType(BackdropFilter), findsNothing);

          // Pushing CustomerSettingsScreen and CustomerDiagnosticsScreen keeps 0 BackdropFilters.
          await tester.tap(find.byTooltip(AppL10n.en.preferencesTooltip));
          await tester.pumpAndSettle();
          expect(find.byType(CustomerSettingsScreen), findsOneWidget);
          expect(find.byType(BackdropFilter), findsNothing);

          await tester.tap(find.text(AppL10n.en.serverAndErrorLogsLabel));
          await tester.pumpAndSettle();
          expect(find.byType(CustomerDiagnosticsScreen), findsOneWidget);
          expect(find.byType(BackdropFilter), findsNothing);

          await tester.tap(find.byType(BackButton));
          await tester.pumpAndSettle();
          expect(find.byType(BackdropFilter), findsNothing);

          await tester.tap(find.byType(BackButton));
          await tester.pumpAndSettle();
          expect(find.byType(BackdropFilter), findsNothing);

          // Detail screen pushes onto root navigator with native AppBar -> 0 BackdropFilters.
          await tester.tap(find.text('INV-2026-0001').first);
          await tester.pumpAndSettle();
          expect(find.byType(AppBar), findsOneWidget);
          expect(find.byType(BackdropFilter), findsNothing);
          await tester.tap(find.byType(BackButton));
          await tester.pumpAndSettle();
          expect(find.byType(BackdropFilter), findsNothing);

          // >= 768 dp tablet/desktop (820x1180 & 1024x768) uses opaque NavigationRail + native AppBar -> 0 BackdropFilters.
          tester.view.physicalSize = const Size(820, 1180);
          await tester.pumpAndSettle();
          expect(find.byType(NavigationRail), findsOneWidget);
          expect(find.byType(VelaBottomNavBar), findsNothing);
          expect(find.byType(BackdropFilter), findsNothing);

          tester.view.physicalSize = const Size(1024, 768);
          await tester.pumpAndSettle();
          expect(find.byType(NavigationRail), findsOneWidget);
          expect(find.byType(VelaBottomNavBar), findsNothing);
          expect(find.byType(BackdropFilter), findsNothing);

          // High Contrast keeps 0 BackdropFilters.
          tester.view.physicalSize = const Size(390, 844);
          await tester.pumpWidget(
            _buildPortalApp(
              authRepo,
              portalRepo,
              prefsRepo,
              scopeKey: const ValueKey<String>('hc'),
              highContrast: true,
            ),
          );
          await tester.pumpAndSettle();
          expect(find.byType(BackdropFilter), findsNothing);

          // Pre-auth LoginScreen has 0 BackdropFilters.
          final _MockAuthRepository unauthRepo = _MockAuthRepository();
          when(() => unauthRepo.restoreSession()).thenAnswer((_) async => null);
          await tester.pumpWidget(
            _buildPortalApp(
              unauthRepo,
              portalRepo,
              prefsRepo,
              scopeKey: const ValueKey<String>('login-opaque'),
            ),
          );
          await tester.pumpAndSettle();
          expect(find.byType(BackdropFilter), findsNothing);
        },
      );

      testWidgets('AppMoneyText preserves tabular figures and exact decimal display', (
        WidgetTester tester,
      ) async {
        await tester.pumpWidget(
          MaterialApp(
            theme: AppTheme.light(),
            home: const Scaffold(
              body: Center(
                child: AppMoneyText(amount: '3937784.00', currency: 'MMK', scale: 2),
              ),
            ),
          ),
        );

        final Text moneyText = tester.widget<Text>(find.textContaining('3,937,784.00'));
        expect(moneyText.style?.fontFeatures, contains(const FontFeature.tabularFigures()));
      });
    },
  );

  group('Mobile Material 3 Baseline — Tier 2: Boundaries, High Contrast, 2.0x Scale, DiagnosticsSheet & Myanmar Safety', () {
    testWidgets(
      'AppBottomSheetScaffold stays opaque with zero BackdropFilters across Light, Dark, and High Contrast',
      (WidgetTester tester) async {
        Future<void> pumpSheet({ThemeData? theme, bool highContrast = false}) async {
          await tester.pumpWidget(
            MaterialApp(
              themeAnimationDuration: Duration.zero,
              theme: theme ?? AppTheme.light(),
              localizationsDelegates: const <LocalizationsDelegate<dynamic>>[
                AppL10n.delegate,
                ...GlobalMaterialLocalizations.delegates,
              ],
              supportedLocales: const <Locale>[Locale('en'), Locale('my')],
              home: MediaQuery(
                data: MediaQueryData(highContrast: highContrast),
                child: const Scaffold(
                  body: Align(
                    alignment: Alignment.bottomCenter,
                    child: AppBottomSheetScaffold(
                      title: 'Opaque Sheet',
                      child: Padding(padding: EdgeInsets.all(16), child: Text('Sheet Body')),
                    ),
                  ),
                ),
              ),
            ),
          );
        }

        await pumpSheet();
        expect(find.byType(BackdropFilter), findsNothing);

        await pumpSheet(highContrast: true);
        expect(find.byType(BackdropFilter), findsNothing);

        await pumpSheet(theme: AppTheme.highContrastLight());
        expect(find.byType(BackdropFilter), findsNothing);

        await pumpSheet(theme: AppTheme.highContrastDark());
        expect(find.byType(BackdropFilter), findsNothing);
      },
    );

    testWidgets(
      'PortalShellScreen VelaBottomNavBar honors Reduce Motion (disableAnimations: true), renders zero BackdropFilters, and passes WCAG a11y',
      (WidgetTester tester) async {
        tester.view.physicalSize = const Size(390, 844);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.reset);

        final SemanticsHandle handle = tester.ensureSemantics();
        try {
          final _MockAuthRepository authRepo = _MockAuthRepository();
          final _MockPortalRepository portalRepo = _MockPortalRepository();
          final _MockPreferencesRepository prefsRepo = _MockPreferencesRepository();
          _stubPortalData(
            authRepo,
            portalRepo,
            prefsRepo,
            themeMode: AppThemePreference.light,
            locale: AppLocaleCode.en,
          );

          // 1. Normal motion: native AppBar + floating concentric VelaBottomNavBar, 0 BackdropFilters.
          await tester.pumpWidget(
            _buildPortalApp(
              authRepo,
              portalRepo,
              prefsRepo,
              scopeKey: const ValueKey<String>('m3-normal'),
              disableAnimations: false,
            ),
          );
          await tester.pumpAndSettle();

          expect(find.byType(AppBar), findsOneWidget);
          expect(find.byType(VelaBottomNavBar), findsOneWidget);
          expect(
            tester.widget<VelaBottomNavBar>(find.byType(VelaBottomNavBar)).animationDuration,
            VelaBottomNavBar.defaultGlideDuration,
          );
          expect(find.byType(BackdropFilter), findsNothing);
          await _expectPortalAccessibility(tester);

          // 2. Reduced motion (disableAnimations: true): tab switch completes cleanly with 0 BackdropFilters.
          await tester.pumpWidget(
            _buildPortalApp(
              authRepo,
              portalRepo,
              prefsRepo,
              scopeKey: const ValueKey<String>('m3-reduced'),
              disableAnimations: true,
            ),
          );
          await tester.pumpAndSettle();

          expect(find.byType(VelaBottomNavBar), findsOneWidget);
          expect(
            tester.widget<VelaBottomNavBar>(find.byType(VelaBottomNavBar)).animationDuration,
            Duration.zero,
          );
          expect(find.byType(BackdropFilter), findsNothing);
          await _expectPortalAccessibility(tester);

          await tester.tap(find.text(AppL10n.en.portalNavInvoices).last);
          await tester.pumpAndSettle();
          expect(find.byType(BackdropFilter), findsNothing);
          await _expectPortalAccessibility(tester);
        } finally {
          handle.dispose();
        }
      },
    );

    testWidgets(
      'LoginScreen, PreferencesSheet & DiagnosticsSheet pass a11y & 2.0x textScale without overflow',
      (WidgetTester tester) async {
        tester.view.physicalSize = const Size(390, 844);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.reset);

        final SemanticsHandle handle = tester.ensureSemantics();
        try {
          final _MockAuthRepository authRepo = _MockAuthRepository();
          final _MockPortalRepository portalRepo = _MockPortalRepository();
          final _MockPreferencesRepository prefsRepo = _MockPreferencesRepository();
          when(() => authRepo.restoreSession()).thenAnswer((_) async => null);
          when(
            () => authRepo.portalLogin(
              tenantCode: any(named: 'tenantCode'),
              phone: any(named: 'phone'),
              passcode: any(named: 'passcode'),
            ),
          ).thenThrow(const NetworkFailure(message: 'Simulated offline error'));

          await tester.pumpWidget(_buildPortalApp(authRepo, portalRepo, prefsRepo, textScale: 2.0));
          await tester.pumpAndSettle();
          await _expectPortalAccessibility(tester);

          // Open CustomerSettingsScreen at 2.0x textScale
          await tester.tap(find.byTooltip(AppL10n.en.preferencesTooltip));
          await tester.pumpAndSettle();
          expect(find.byType(CustomerSettingsScreen), findsOneWidget);
          await _expectPortalAccessibility(tester);
          await tester.tap(find.byType(BackButton));
          await tester.pumpAndSettle();

          // Trigger inline login failure to expose and inspect CustomerDiagnosticsScreen
          // Field 0 is Shop Code (prefilled DUWUNSTAR in dev); fields 1 and 2 are Phone & Passcode.
          final Finder fields = find.byType(TextField);
          await tester.enterText(fields.at(1), '09400000001');
          await tester.enterText(fields.at(2), '123456');
          final Finder signInBtn = find.text(AppL10n.en.signInCustomerPortal);
          await tester.ensureVisible(signInBtn);
          await tester.pumpAndSettle();
          await tester.tap(signInBtn);
          await tester.pumpAndSettle();

          final Finder diagBtn = find.text(AppL10n.en.viewErrorLogsAndServerSettings);
          await tester.ensureVisible(diagBtn);
          await tester.pumpAndSettle();
          await tester.tap(diagBtn);
          await tester.pumpAndSettle();
          expect(find.byType(CustomerDiagnosticsScreen), findsOneWidget);
          await _expectPortalAccessibility(tester);
        } finally {
          handle.dispose();
        }
      },
    );

    testWidgets('Myanmar stacked diacritics render with height >= 1.55 and zero clipping', (
      WidgetTester tester,
    ) async {
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.light(locale: AppLocaleCode.my),
          locale: const Locale('my'),
          localizationsDelegates: const <LocalizationsDelegate<dynamic>>[
            AppL10n.delegate,
            ...GlobalMaterialLocalizations.delegates,
          ],
          supportedLocales: const <Locale>[Locale('en'), Locale('my')],
          home: const Scaffold(
            body: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: <Widget>[
                AppBilingualName(primary: _shopMy, secondary: _shopEn),
                AppKeyValueRow(label: 'ပစ္စည်းအမည်', value: _itemMy),
              ],
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(tester.takeException(), isNull);
      final Text myValue = tester.widget<Text>(find.text(_itemMy));
      expect(myValue.style?.height, greaterThanOrEqualTo(1.55));
    });
  });

  group('Mobile Material 3 Baseline — Tier 3: 8-Combo Viewport x Theme x Locale Matrix Across All Portal Screens', () {
    const List<({String name, Size size})> viewports = <({String name, Size size})>[
      (name: 'phone', size: Size(390, 844)),
      (name: 'tablet', size: Size(820, 1180)),
    ];
    const List<AppThemePreference> themes = <AppThemePreference>[
      AppThemePreference.light,
      AppThemePreference.dark,
    ];
    const List<AppLocaleCode> locales = <AppLocaleCode>[AppLocaleCode.en, AppLocaleCode.my];

    for (final ({String name, Size size}) vp in viewports) {
      for (final AppThemePreference theme in themes) {
        for (final AppLocaleCode locale in locales) {
          testWidgets(
            'Matrix ${vp.name} (${vp.size.width.toInt()}x${vp.size.height.toInt()}) | ${theme.apiValue} | ${locale.apiValue}',
            (WidgetTester tester) async {
              tester.view.physicalSize = vp.size;
              tester.view.devicePixelRatio = 1.0;
              addTearDown(tester.view.reset);

              final SemanticsHandle handle = tester.ensureSemantics();
              try {
                final _MockAuthRepository authRepo = _MockAuthRepository();
                final _MockPortalRepository portalRepo = _MockPortalRepository();
                final _MockPreferencesRepository prefsRepo = _MockPreferencesRepository();
                _stubPortalData(authRepo, portalRepo, prefsRepo, themeMode: theme, locale: locale);

                await tester.pumpWidget(
                  _buildPortalApp(
                    authRepo,
                    portalRepo,
                    prefsRepo,
                    scopeKey: ValueKey<String>(
                      'matrix-${vp.name}-${theme.apiValue}-${locale.apiValue}',
                    ),
                    textScale: 1.5,
                  ),
                );
                await tester.pumpAndSettle();

                // 1. Overview (Clean Material 3: native AppBar + VelaBottomNavBar on phones / NavigationRail on tablets + 0 BackdropFilters)
                await _expectPortalAccessibility(tester);
                expect(find.byType(AppBar), findsOneWidget);
                if (vp.size.width >= AppBreakpoints.md) {
                  expect(find.byType(NavigationRail), findsOneWidget);
                  expect(find.byType(VelaBottomNavBar), findsNothing);
                } else {
                  expect(find.byType(VelaBottomNavBar), findsOneWidget);
                  expect(find.byType(NavigationRail), findsNothing);
                }
                expect(find.byType(BackdropFilter), findsNothing);

                final AppL10n l10n = AppL10n.forLocale(locale);

                // 2. Invoices & InvoiceDetail
                await tester.tap(find.text(l10n.portalNavInvoices).last);
                await tester.pumpAndSettle();
                await _expectPortalAccessibility(tester);

                final Finder invoiceItem = find.text('INV-2026-0001').first;
                await tester.ensureVisible(invoiceItem);
                await tester.pumpAndSettle();
                await tester.tap(invoiceItem);
                await tester.pumpAndSettle();
                await _expectPortalAccessibility(tester);
                await tester.tap(find.byType(BackButton));
                await tester.pumpAndSettle();

                // 3. Receipts (renders without layout/a11y violations across all 8 combos)
                await tester.tap(find.text(l10n.portalNavReceipts).last);
                await tester.pumpAndSettle();
                await _expectPortalAccessibility(tester);

                // 4. Loyalty
                await tester.tap(find.text(l10n.portalNavLoyalty).last);
                await tester.pumpAndSettle();
                await _expectPortalAccessibility(tester);

                // 5. Settings tab (VelaBottomNavBar on phone, NavigationRail on tablet)
                await tester.tap(find.text(l10n.portalNavSettings).last);
                await tester.pumpAndSettle();
                expect(find.byType(PortalSettingsTab), findsOneWidget);
                expect(find.byType(BackdropFilter), findsNothing);
                await _expectPortalAccessibility(tester);
              } finally {
                handle.dispose();
              }
            },
          );
        }
      }
    }
  });

  group(
    'Mobile Material 3 Baseline — Tier 4: End-to-End Customer Portal Flow & PreferencesSheet',
    () {
      testWidgets(
        'Overview -> Invoices -> Detail -> Receipts -> Detail -> Loyalty -> PreferencesSheet EN/MY + Light/Dark',
        (WidgetTester tester) async {
          tester.view.physicalSize = const Size(390, 844);
          tester.view.devicePixelRatio = 1.0;
          addTearDown(tester.view.reset);

          final _MockAuthRepository authRepo = _MockAuthRepository();
          final _MockPortalRepository portalRepo = _MockPortalRepository();
          final _MockPreferencesRepository prefsRepo = _MockPreferencesRepository();
          _stubPortalData(
            authRepo,
            portalRepo,
            prefsRepo,
            themeMode: AppThemePreference.light,
            locale: AppLocaleCode.en,
          );

          await tester.pumpWidget(_buildPortalApp(authRepo, portalRepo, prefsRepo));
          await tester.pumpAndSettle();

          expect(find.text(_shopEn), findsWidgets);
          expect(find.text('INV-2026-0001'), findsOneWidget);

          // Invoices -> Invoice Detail -> Back
          await tester.tap(find.text(AppL10n.en.portalNavInvoices).last);
          await tester.pumpAndSettle();
          await tester.tap(find.text('INV-2026-0001').first);
          await tester.pumpAndSettle();
          expect(find.textContaining(_itemEn), findsOneWidget);

          await tester.pageBack();
          await tester.pumpAndSettle();

          // Receipts -> Receipt Detail -> Back
          await tester.tap(find.text(AppL10n.en.portalNavReceipts).last);
          await tester.pumpAndSettle();
          await tester.tap(find.text('RCP-2026-0001').first);
          await tester.pumpAndSettle();
          expect(find.text(AppL10n.en.allocatedInvoicesTitle), findsOneWidget);

          await tester.pageBack();
          await tester.pumpAndSettle();

          // Loyalty -> CustomerSettingsScreen -> Toggle MY + Dark -> Back
          await tester.tap(find.text(AppL10n.en.portalNavLoyalty).last);
          await tester.pumpAndSettle();
          expect(find.text(AppL10n.en.availableLoyaltyBalanceLabel), findsOneWidget);

          await tester.tap(find.byTooltip(AppL10n.en.preferencesTooltip));
          await tester.pumpAndSettle();
          expect(find.byType(CustomerSettingsScreen), findsOneWidget);
          expect(find.byType(BackdropFilter), findsNothing);

          await tester.tap(
            find.descendant(
              of: find.byType(CustomerSettingsScreen),
              matching: find.text(AppL10n.en.languageMyanmar),
            ),
          );
          await tester.pumpAndSettle();

          await tester.tap(find.text(AppL10n.my.themeDark));
          await tester.pumpAndSettle();

          await tester.tap(find.byType(BackButton));
          await tester.pumpAndSettle();

          expect(find.text(AppL10n.my.availableLoyaltyBalanceLabel), findsOneWidget);
          expect(tester.takeException(), isNull);
        },
      );

      testWidgets(
        'PortalReceiptDetailScreen passes WCAG AA contrast, tap targets, and labeledTapTargetGuideline',
        (WidgetTester tester) async {
          tester.view.physicalSize = const Size(390, 844);
          tester.view.devicePixelRatio = 1.0;
          addTearDown(tester.view.reset);

          final SemanticsHandle handle = tester.ensureSemantics();
          try {
            final _MockAuthRepository authRepo = _MockAuthRepository();
            final _MockPortalRepository portalRepo = _MockPortalRepository();
            final _MockPreferencesRepository prefsRepo = _MockPreferencesRepository();
            _stubPortalData(
              authRepo,
              portalRepo,
              prefsRepo,
              themeMode: AppThemePreference.light,
              locale: AppLocaleCode.en,
            );

            await tester.pumpWidget(_buildPortalApp(authRepo, portalRepo, prefsRepo));
            await tester.pumpAndSettle();

            await tester.tap(find.text(AppL10n.en.portalNavReceipts).last);
            await tester.pumpAndSettle();
            await tester.tap(find.text('RCP-2026-0001').first);
            await tester.pumpAndSettle();
            expect(find.text(AppL10n.en.allocatedInvoicesTitle), findsOneWidget);
            await _expectPortalAccessibility(tester);
          } finally {
            handle.dispose();
          }
        },
      );
    },
  );
}
