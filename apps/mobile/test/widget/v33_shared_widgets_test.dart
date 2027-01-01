import 'package:flutter/semantics.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:mocktail/mocktail.dart';
import 'package:retail_erp_mobile/app.dart';
import 'package:retail_erp_mobile/core/di/core_providers.dart';
import 'package:retail_erp_mobile/core/l10n/app_l10n.dart';
import 'package:retail_erp_mobile/core/preferences/preferences_models.dart';
import 'package:retail_erp_mobile/core/preferences/preferences_repository.dart';
import 'package:retail_erp_mobile/core/security/token_storage.dart';
import 'package:retail_erp_mobile/core/theme/app_theme.dart';
import 'package:retail_erp_mobile/core/theme/app_tokens.dart';
import 'package:retail_erp_mobile/core/widgets/app_widgets.dart';
import 'package:retail_erp_mobile/features/auth/domain/auth_models.dart';
import 'package:retail_erp_mobile/features/auth/domain/auth_repository.dart';
import 'package:retail_erp_mobile/features/auth/presentation/login_screen.dart';
import 'package:retail_erp_mobile/features/portal/domain/portal_models.dart';
import 'package:retail_erp_mobile/features/portal/domain/portal_repository.dart';
import 'package:retail_erp_mobile/features/portal/presentation/portal_overview_screen.dart';
import 'package:retail_erp_mobile/features/settings/presentation/customer_settings_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart'
    show VelaButton, VelaButtonVariant, VelaStatusBadge;

import 'a11y_test_helper.dart';

class _MockAuthRepository extends Mock implements AuthRepository {}

class _MockPortalRepository extends Mock implements PortalRepository {}

class _MockPreferencesRepository extends Mock implements PreferencesRepository {}

AuthSession _customerSession({
  AppThemePreference themeMode = AppThemePreference.light,
  AppLocaleCode locale = AppLocaleCode.en,
}) => AuthSession(
  actorType: AppActorType.customer,
  audience: 'retail-erp:portal',
  user: const AuthUser(id: 'cu-1', fullName: 'U Kyaw Min', phone: '09400000001'),
  tenant: const AuthTenant(
    id: 't-1',
    slug: 'duwun-star',
    domainCode: 'DUWUNSTAR',
    name: 'Duwun Star Electronic Shop',
    status: 'ACTIVE',
    defaultCurrency: 'MMK',
    currencyScale: 0,
    timezone: 'Asia/Yangon',
  ),
  customer: const AuthCustomerSummary(
    id: 'c-1',
    code: 'CUST-0001',
    name: 'U Kyaw Min',
    phone: '09400000001',
  ),
  portalPreferences: PortalPreferences(themeMode: themeMode, locale: locale),
);

void _stubPortal(
  _MockAuthRepository authRepo,
  _MockPortalRepository portalRepo, {
  AppThemePreference themeMode = AppThemePreference.light,
  AppLocaleCode locale = AppLocaleCode.en,
}) {
  when(() => authRepo.restoreSession())
      .thenAnswer((_) async => _customerSession(themeMode: themeMode, locale: locale));
  when(() => portalRepo.getProfile()).thenAnswer(
    (_) async => const PortalProfile(
      customerId: 'c-1',
      customerUserId: 'cu-1',
      tenantId: 't-1',
      tenantSlug: 'duwun-star',
      tenantName: 'Duwun Star Electronic Shop',
      defaultCurrency: 'MMK',
      currencyScale: 0,
      code: 'CUST-0001',
      name: 'U Kyaw Min',
      phone: '09400000001',
      creditLimit: '500000.0000',
      outstandingArBalance: '125000.0000',
      loyaltyBalance: '340.0000',
      isActive: true,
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
}

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues(<String, Object>{});
  });

  group('Mobile Material 3 Baseline — Shared Widgets & Screen Refinements', () {
    testWidgets(
      'AppButtonVariant.tertiary & buttonLabel typography work across Light/Dark/HighContrast with >=48dp targets',
      (WidgetTester tester) async {
        final handle = tester.ensureSemantics();
        try {
          for (final ({ThemeData theme, AppSemanticColors colors}) entry
              in <({ThemeData theme, AppSemanticColors colors})>[
                (theme: AppTheme.light(), colors: AppSemanticColors.light),
                (theme: AppTheme.dark(), colors: AppSemanticColors.dark),
                (theme: AppTheme.highContrastLight(), colors: AppSemanticColors.highContrastLight),
                (theme: AppTheme.highContrastDark(), colors: AppSemanticColors.highContrastDark),
              ]) {
            await tester.pumpWidget(
              MaterialApp(
                themeAnimationDuration: Duration.zero,
                theme: entry.theme,
                home: Scaffold(
                  body: Center(
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: <Widget>[
                        AppButton(
                          label: 'View Details',
                          variant: AppButtonVariant.tertiary,
                          onPressed: () {},
                        ),
                        const SizedBox(height: 12),
                        AppButton(
                          label: 'ဘောင်ချာ ကြည့်မည်',
                          variant: AppButtonVariant.tertiary,
                          compact: true,
                          onPressed: () {},
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            );
            await tester.pumpAndSettle();

            final Finder firstBtn = find.byType(VelaButton).first;
            final VelaButton tertiaryBtn = tester.widget<VelaButton>(firstBtn);
            expect(tertiaryBtn.variant, VelaButtonVariant.tonal);

            final DecoratedBox tertiaryBox = tester.widget<DecoratedBox>(
              find.descendant(of: firstBtn, matching: find.byType(DecoratedBox)).first,
            );
            final BoxDecoration tertiaryDec = tertiaryBox.decoration as BoxDecoration;
            expect(tertiaryDec.color, entry.colors.accentSoft);
            expect(tertiaryDec.borderRadius, BorderRadius.circular(AppRadius.pill));
            final Border tertiaryBorder = tertiaryDec.border! as Border;
            expect(
              tertiaryBorder.top.color,
              entry.colors.isHighContrast ? entry.colors.accent : entry.colors.accentSoftBorder,
            );

            final Text firstBtnText = tester.widget<Text>(find.text('View Details'));
            expect(firstBtnText.style?.color, entry.colors.accent);
            expect(
              firstBtnText.style?.fontWeight,
              AppTypography.buttonLabel(entry.colors.accent).fontWeight,
            );
            expect(tester.getSize(firstBtn).height, greaterThanOrEqualTo(48));

            final Text myBtnText = tester.widget<Text>(find.text('ဘောင်ချာ ကြည့်မည်'));
            expect(myBtnText.style?.height, greaterThanOrEqualTo(1.55));
            expect(
              myBtnText.style?.fontFamilyFallback,
              anyElement(anyOf('NotoSansMyanmar', 'Noto Sans Myanmar')),
            );

            await expectAccessible(tester);
          }
        } finally {
          handle.dispose();
        }
      },
    );

    testWidgets(
      'AppMetricTile uses financialAmount typography with tabularFigures and Myanmar safety',
      (WidgetTester tester) async {
        await tester.pumpWidget(
          MaterialApp(
            theme: AppTheme.light(),
            home: const Scaffold(
              body: Column(
                children: <Widget>[
                  AppMetricTile(
                    label: 'Credit Limit',
                    value: '500,000 MMK',
                    icon: Icons.credit_score_outlined,
                  ),
                  AppMetricTile(
                    label: 'သစ္စာရှိ အမှတ်',
                    value: '340 မှတ်',
                    icon: Icons.stars_outlined,
                  ),
                ],
              ),
            ),
          ),
        );

        final Text valueText = tester.widget<Text>(find.text('500,000 MMK'));
        expect(valueText.style?.fontSize, AppTypography.financialAmount(Colors.black).fontSize);
        expect(valueText.style?.fontWeight, AppTypography.financialAmount(Colors.black).fontWeight);
        expect(valueText.style?.fontFeatures, contains(const FontFeature.tabularFigures()));

        final Text myValueText = tester.widget<Text>(find.text('340 မှတ်'));
        expect(myValueText.style?.height, greaterThanOrEqualTo(1.55));
        expect(myValueText.style?.fontFeatures, contains(const FontFeature.tabularFigures()));
      },
    );

    testWidgets(
      'AppTextField supports helperMaxLines/errorMaxLines=3, errorText, readOnly, and Myanmar 2.0x a11y',
      (WidgetTester tester) async {
        final handle = tester.ensureSemantics();
        try {
          final controller = TextEditingController(text: '၀၉၄၀၀၀၀၀၀၀၁');
          addTearDown(controller.dispose);

          for (final ThemeData theme in <ThemeData>[
            AppTheme.light(),
            AppTheme.dark(),
            AppTheme.highContrastLight(),
          ]) {
            await tester.pumpWidget(
              MaterialApp(
                themeAnimationDuration: Duration.zero,
                theme: theme,
                home: MediaQuery(
                  data: const MediaQueryData(textScaler: TextScaler.linear(2.0)),
                  child: Scaffold(
                    body: SingleChildScrollView(
                      padding: const EdgeInsets.all(16),
                      child: AppTextField(
                        label: 'ဖုန်းနံပါတ်',
                        controller: controller,
                        readOnly: true,
                        helperText: 'ဖုန်းနံပါတ်ကို ပြင်ဆင်၍ မရပါ — ဆိုင်သို့ ဆက်သွယ်ပါ။',
                        errorText: 'မှန်ကန်သော ဖုန်းနံပါတ် မဟုတ်ပါ — ထပ်မံစစ်ဆေးပါ။',
                      ),
                    ),
                  ),
                ),
              ),
            );
            await tester.pumpAndSettle();

            final TextField innerField = tester.widget<TextField>(find.byType(TextField));
            expect(innerField.readOnly, isTrue);
            expect(innerField.style?.height, greaterThanOrEqualTo(1.55));
            final Text errorTextWidget = tester.widget<Text>(
              find.text('မှန်ကန်သော ဖုန်းနံပါတ် မဟုတ်ပါ — ထပ်မံစစ်ဆေးပါ။'),
            );
            expect(errorTextWidget.maxLines, 3);
            expect(errorTextWidget.style?.height, greaterThanOrEqualTo(1.55));
            await expectAccessible(tester);
          }
        } finally {
          handle.dispose();
        }
      },
    );

    testWidgets(
      'AppSearchField uses localized clearSearchTooltip in EN and MY with >=48dp targets',
      (WidgetTester tester) async {
        final handle = tester.ensureSemantics();
        try {
          final controller = TextEditingController(text: 'INV-2026');
          addTearDown(controller.dispose);

          await tester.pumpWidget(
            MaterialApp(
              theme: AppTheme.light(),
              locale: const Locale('en'),
              localizationsDelegates: const <LocalizationsDelegate<dynamic>>[
                AppL10n.delegate,
                ...GlobalMaterialLocalizations.delegates,
              ],
              supportedLocales: const <Locale>[Locale('en'), Locale('my')],
              home: Scaffold(
                body: Padding(
                  padding: const EdgeInsets.all(16),
                  child: AppSearchField(
                    label: 'Search invoices',
                    controller: controller,
                    showClearButton: true,
                    onClear: () {},
                  ),
                ),
              ),
            ),
          );
          await tester.pumpAndSettle();
          expect(find.byTooltip(AppL10n.en.clearSearchTooltip), findsOneWidget);
          await expectAccessible(tester);

          await tester.pumpWidget(
            MaterialApp(
              themeAnimationDuration: Duration.zero,
              theme: AppTheme.dark(locale: AppLocaleCode.my),
              locale: const Locale('my'),
              localizationsDelegates: const <LocalizationsDelegate<dynamic>>[
                AppL10n.delegate,
                ...GlobalMaterialLocalizations.delegates,
              ],
              supportedLocales: const <Locale>[Locale('en'), Locale('my')],
              home: Scaffold(
                body: Padding(
                  padding: const EdgeInsets.all(16),
                  child: AppSearchField(
                    label: 'ဘောင်ချာ ရှာရန်',
                    controller: controller,
                    showClearButton: true,
                    onClear: () {},
                  ),
                ),
              ),
            ),
          );
          await tester.pumpAndSettle();
          expect(find.byTooltip(AppL10n.my.clearSearchTooltip), findsOneWidget);
          await expectAccessible(tester);
        } finally {
          handle.dispose();
        }
      },
    );

    testWidgets(
      'AppStatusBadge, AppSectionHeader, AppCard RTL stripe, and AppReceiptSections bind v3.3 tokens',
      (WidgetTester tester) async {
        final handle = tester.ensureSemantics();
        try {
          await tester.pumpWidget(
            MaterialApp(
              theme: AppTheme.light(),
              localizationsDelegates: const <LocalizationsDelegate<dynamic>>[
                AppL10n.delegate,
                ...GlobalMaterialLocalizations.delegates,
              ],
              supportedLocales: const <Locale>[Locale('en'), Locale('my')],
              home: Scaffold(
                body: SingleChildScrollView(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: <Widget>[
                      const AppStatusBadge(
                        label: 'အတည်ပြုပြီး',
                        icon: Icons.check_circle_outline,
                        tone: AppStatusTone.success,
                      ),
                      const SizedBox(height: 8),
                      AppSectionHeader(
                        title: 'Recent Invoices',
                        actionLabel: 'View All',
                        onActionPressed: () {},
                      ),
                      const SizedBox(height: 8),
                      Directionality(
                        textDirection: TextDirection.rtl,
                        child: AppCard(
                          accentStripeColor: AppSemanticColors.light.accent,
                          child: const Text('RTL Stripe Card'),
                        ),
                      ),
                      const SizedBox(height: 12),
                      const AppReceiptShopHeader(
                        shopTitle: 'Duwun Star Electronic Shop',
                        shopSecondary: 'ဓူ၀ံကြယ် လျှပ်စစ်ဆိုင်',
                        tagline: 'လျှပ်စစ်နှင့် အီလက်ထရောနစ်',
                        phone: '09777000111',
                        address: 'ရန်ကုန်မြို့',
                        headerNote: 'Official Receipt',
                      ),
                      const SizedBox(height: 12),
                      const AppReceiptWalletCard(
                        kbzPayPhone: '09777111222',
                        kbzPayName: 'Duwun Official',
                      ),
                    ],
                  ),
                ),
              ),
            ),
          );
          await tester.pumpAndSettle();

          final Text badgeText = tester.widget<Text>(find.text('အတည်ပြုပြီး'));
          expect(badgeText.style?.height, greaterThanOrEqualTo(1.55));
          expect(
            badgeText.style?.fontFamilyFallback,
            anyElement(anyOf('NotoSansMyanmar', 'Noto Sans Myanmar')),
          );

          final TextButton sectionAction = tester.widget<TextButton>(
            find.widgetWithText(TextButton, 'View All'),
          );
          expect(
            sectionAction.style?.textStyle?.resolve(<WidgetState>{})?.fontSize,
            AppTypography.buttonLabel(AppSemanticColors.light.accent).fontSize,
          );

          final PositionedDirectional stripe = tester.widget<PositionedDirectional>(
            find.byType(PositionedDirectional),
          );
          expect(stripe.start, 0);

          final Text walletTitle = tester.widget<Text>(find.text(AppL10n.en.walletInfoTitle));
          expect(
            walletTitle.style?.fontSize,
            AppTypography.subsectionTitle(AppSemanticColors.light.textPrimary).fontSize,
          );

          await expectAccessible(tester);
        } finally {
          handle.dispose();
        }
      },
    );

    testWidgets(
      'PortalShellScreen uses 5-tab VelaBottomNavBar on phones (< 768 dp) and NavigationRail + 840dp constraint on tablets (820x1180 & 1024x768) matching Vela POS with zero BackdropFilters',
      (WidgetTester tester) async {
        final authRepo = _MockAuthRepository();
        final portalRepo = _MockPortalRepository();
        _stubPortal(authRepo, portalRepo);

        // Phone (390x844, < 768 dp): floating translucent VelaBottomNavBar with all 5 destinations + filled/outlined icon swap.
        tester.view.physicalSize = const Size(390, 844);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.reset);

        await tester.pumpWidget(
          ProviderScope(
            overrides: [
              authRepositoryProvider.overrideWithValue(authRepo),
              portalRepositoryProvider.overrideWithValue(portalRepo),
              tokenStorageProvider.overrideWithValue(InMemoryTokenStorage()),
            ],
            child: const RetailErpApp(),
          ),
        );
        await tester.pumpAndSettle();

        expect(find.byType(AppBar), findsOneWidget);
        expect(find.byType(VelaBottomNavBar), findsOneWidget);
        expect(find.byType(NavigationRail), findsNothing);
        final phoneNav = tester.widget<VelaBottomNavBar>(find.byType(VelaBottomNavBar));
        expect(phoneNav.destinations.map((VelaNavDestination d) => d.label), <String>[
          AppL10n.en.portalNavOverview,
          AppL10n.en.portalNavInvoices,
          AppL10n.en.portalNavReceipts,
          AppL10n.en.portalNavLoyalty,
          AppL10n.en.portalNavSettings,
        ]);
        expect(find.byIcon(Icons.home_rounded), findsOneWidget);
        expect(find.byIcon(Icons.settings_outlined), findsOneWidget);
        expect(find.byType(BackdropFilter), findsNothing);

        // Tap Settings tab on phone VelaBottomNavBar -> renders PortalSettingsTab cleanly with filled settings icon.
        await tester.tap(find.text(AppL10n.en.portalNavSettings).last);
        await tester.pumpAndSettle();
        expect(find.byType(PortalSettingsTab), findsOneWidget);
        expect(find.byIcon(Icons.settings_rounded), findsOneWidget);
        expect(find.byIcon(Icons.home_outlined), findsOneWidget);
        expect(find.byType(BackdropFilter), findsNothing);

        // Tablet portrait (820x1180, >= 768 dp): adapts to opaque NavigationRail + 840dp ConstrainedBox matching Vela POS.
        tester.view.physicalSize = const Size(820, 1180);
        await tester.pumpAndSettle();

        expect(find.byType(AppBar), findsOneWidget);
        expect(find.byType(NavigationRail), findsOneWidget);
        expect(find.byType(VelaBottomNavBar), findsNothing);
        expect(
          tester.widget<NavigationRail>(find.byType(NavigationRail)).destinations,
          hasLength(5),
        );
        expect(
          find.byWidgetPredicate((w) => w is ConstrainedBox && w.constraints.maxWidth == 840),
          findsOneWidget,
        );
        expect(find.byType(PortalSettingsTab), findsOneWidget);
        expect(find.byType(BackdropFilter), findsNothing);

        // Wide tablet landscape (1024x768, >= 768 dp): retains opaque NavigationRail + 840dp ConstrainedBox (0 BackdropFilters).
        tester.view.physicalSize = const Size(1024, 768);
        await tester.pumpAndSettle();

        expect(find.byType(AppBar), findsOneWidget);
        expect(find.byType(NavigationRail), findsOneWidget);
        expect(find.byType(VelaBottomNavBar), findsNothing);
        expect(
          find.byWidgetPredicate((w) => w is ConstrainedBox && w.constraints.maxWidth == 840),
          findsOneWidget,
        );
        expect(find.byType(BackdropFilter), findsNothing);
      },
    );

    testWidgets('PortalReceiptDetailScreen exposes labeled allocation button semantics', (
      WidgetTester tester,
    ) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final handle = tester.ensureSemantics();
      try {
        final authRepo = _MockAuthRepository();
        final portalRepo = _MockPortalRepository();
        _stubPortal(authRepo, portalRepo);

        await tester.pumpWidget(
          ProviderScope(
            overrides: [
              authRepositoryProvider.overrideWithValue(authRepo),
              portalRepositoryProvider.overrideWithValue(portalRepo),
              tokenStorageProvider.overrideWithValue(InMemoryTokenStorage()),
            ],
            child: const RetailErpApp(),
          ),
        );
        await tester.pumpAndSettle();

        await tester.tap(find.text(AppL10n.en.portalNavReceipts).last);
        await tester.pumpAndSettle();
        await tester.tap(find.text('RCP-2026-0001').first);
        await tester.pumpAndSettle();

        final Finder allocNode = find.bySemanticsLabel(RegExp('INV-2026-0001 50,000 MMK'));
        expect(allocNode, findsOneWidget);
        expect(
          tester.getSemantics(allocNode).getSemanticsData().hasAction(SemanticsAction.tap),
          isTrue,
        );
        await expectAccessible(tester);
      } finally {
        handle.dispose();
      }
    });
  });

  group('Mobile Material 3 Baseline — Adversarial Regression Guards', () {
    testWidgets(
      'AppTextField & AppSearchField dynamically update EditableText style.height to 1.6 on runtime EN -> MY transition without parent rebuild',
      (WidgetTester tester) async {
        final textController = TextEditingController(text: 'Hello');
        final searchController = TextEditingController(text: 'INV-2026');
        addTearDown(textController.dispose);
        addTearDown(searchController.dispose);

        await tester.pumpWidget(
          MaterialApp(
            theme: AppTheme.light(locale: AppLocaleCode.en),
            locale: const Locale('en'),
            localizationsDelegates: const <LocalizationsDelegate<dynamic>>[
              AppL10n.delegate,
              ...GlobalMaterialLocalizations.delegates,
            ],
            supportedLocales: const <Locale>[Locale('en'), Locale('my')],
            home: Scaffold(
              body: Column(
                children: <Widget>[
                  AppTextField(label: 'Customer Name', controller: textController),
                  AppSearchField(label: 'Search invoices', controller: searchController),
                ],
              ),
            ),
          ),
        );
        await tester.pumpAndSettle();

        final EditableText initialTextEditable = tester.widget<EditableText>(
          find.descendant(of: find.byType(AppTextField), matching: find.byType(EditableText)),
        );
        final EditableText initialSearchEditable = tester.widget<EditableText>(
          find.descendant(of: find.byType(AppSearchField), matching: find.byType(EditableText)),
        );
        expect(initialTextEditable.style.height, lessThan(1.55));
        expect(initialSearchEditable.style.height, lessThan(1.55));

        // Mutate controllers without rebuilding the parent widget.
        textController.text = 'ဦးကျော်မင်း';
        searchController.text = 'ဘောင်ချာ';
        await tester.pump();

        final EditableText myTextEditable = tester.widget<EditableText>(
          find.descendant(of: find.byType(AppTextField), matching: find.byType(EditableText)),
        );
        final EditableText mySearchEditable = tester.widget<EditableText>(
          find.descendant(of: find.byType(AppSearchField), matching: find.byType(EditableText)),
        );
        expect(myTextEditable.style.height, 1.6);
        expect(mySearchEditable.style.height, 1.6);

        // Transition back MY -> EN also restores Latin line height.
        textController.text = 'U Kyaw Min';
        searchController.text = 'INV-2026';
        await tester.pump();

        final EditableText revertedTextEditable = tester.widget<EditableText>(
          find.descendant(of: find.byType(AppTextField), matching: find.byType(EditableText)),
        );
        final EditableText revertedSearchEditable = tester.widget<EditableText>(
          find.descendant(of: find.byType(AppSearchField), matching: find.byType(EditableText)),
        );
        expect(revertedTextEditable.style.height, lessThan(1.55));
        expect(revertedSearchEditable.style.height, lessThan(1.55));
      },
    );

    testWidgets(
      'AppTextField & AppSearchField without external controller track onChanged EN -> MY transition',
      (WidgetTester tester) async {
        await tester.pumpWidget(
          MaterialApp(
            theme: AppTheme.light(locale: AppLocaleCode.en),
            locale: const Locale('en'),
            localizationsDelegates: const <LocalizationsDelegate<dynamic>>[
              AppL10n.delegate,
              ...GlobalMaterialLocalizations.delegates,
            ],
            supportedLocales: const <Locale>[Locale('en'), Locale('my')],
            home: const Scaffold(
              body: Column(
                children: <Widget>[
                  AppTextField(label: 'Notes'),
                  AppSearchField(label: 'Search'),
                ],
              ),
            ),
          ),
        );
        await tester.pumpAndSettle();

        await tester.enterText(
          find.descendant(of: find.byType(AppTextField), matching: find.byType(TextField)),
          'မြန်မာစာ',
        );
        await tester.enterText(
          find.descendant(of: find.byType(AppSearchField), matching: find.byType(TextField)),
          'ကုန်ပစ္စည်း',
        );
        await tester.pump();

        final EditableText textEditable = tester.widget<EditableText>(
          find.descendant(of: find.byType(AppTextField), matching: find.byType(EditableText)),
        );
        final EditableText searchEditable = tester.widget<EditableText>(
          find.descendant(of: find.byType(AppSearchField), matching: find.byType(EditableText)),
        );
        expect(textEditable.style.height, 1.6);
        expect(searchEditable.style.height, 1.6);
      },
    );

    testWidgets(
      'AppTextField validator returning Myanmar error renders error Text with style.height == 1.6 even under EN locale',
      (WidgetTester tester) async {
        final formKey = GlobalKey<FormState>();
        const myError = 'မှန်ကန်သော ဖုန်းနံပါတ် ထည့်သွင်းပါ';

        await tester.pumpWidget(
          MaterialApp(
            theme: AppTheme.light(locale: AppLocaleCode.en),
            locale: const Locale('en'),
            localizationsDelegates: const <LocalizationsDelegate<dynamic>>[
              AppL10n.delegate,
              ...GlobalMaterialLocalizations.delegates,
            ],
            supportedLocales: const <Locale>[Locale('en'), Locale('my')],
            home: Scaffold(
              body: Padding(
                padding: const EdgeInsets.all(16),
                child: Form(
                  key: formKey,
                  child: AppTextField(label: 'Phone Number', validator: (_) => myError),
                ),
              ),
            ),
          ),
        );
        await tester.pumpAndSettle();

        expect(formKey.currentState!.validate(), isFalse);
        await tester.pumpAndSettle();

        final Text errorWidget = tester.widget<Text>(find.text(myError));
        expect(errorWidget.style?.height, 1.6);
        expect(
          errorWidget.style?.fontFamilyFallback,
          anyElement(anyOf('NotoSansMyanmar', 'Noto Sans Myanmar')),
        );
      },
    );

    testWidgets(
      'PortalShellScreen keeps NavigationRail compact (<= 220dp) at 1024x768 MY 2.0x and prevents VelaBottomNavBar label clipping at 320x568 MY 2.0x',
      (WidgetTester tester) async {
        final handle = tester.ensureSemantics();
        try {
          final authRepo = _MockAuthRepository();
          final portalRepo = _MockPortalRepository();
          final prefsRepo = _MockPreferencesRepository();
          _stubPortal(
            authRepo,
            portalRepo,
            themeMode: AppThemePreference.light,
            locale: AppLocaleCode.my,
          );

          // 1. Wide tablet landscape 1024x768 MY 2.0x: NavigationRail width stays <= 220dp.
          tester.view.physicalSize = const Size(1024, 768);
          tester.view.devicePixelRatio = 1.0;
          tester.platformDispatcher.textScaleFactorTestValue = 2.0;
          addTearDown(tester.view.reset);
          addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);

          await tester.pumpWidget(
            ProviderScope(
              overrides: [
                authRepositoryProvider.overrideWithValue(authRepo),
                portalRepositoryProvider.overrideWithValue(portalRepo),
                preferencesRepositoryProvider.overrideWithValue(prefsRepo),
                tokenStorageProvider.overrideWithValue(InMemoryTokenStorage()),
              ],
              child: const RetailErpApp(),
            ),
          );
          await tester.pumpAndSettle();

          expect(tester.takeException(), isNull);
          expect(find.byType(BackdropFilter), findsNothing);
          final Finder railFinder = find.byType(NavigationRail);
          expect(railFinder, findsOneWidget);
          expect(tester.getSize(railFinder).width, lessThanOrEqualTo(220.0));
          await expectAccessible(tester);

          // 2. Narrow phone 320x568 MY 2.0x: renders floating concentric VelaBottomNavBar with >= 48x48dp targets & zero label clipping.
          tester.view.physicalSize = const Size(320, 568);
          await tester.pumpAndSettle();

          expect(tester.takeException(), isNull);
          expect(find.byType(BackdropFilter), findsNothing);
          final Finder navBarFinder = find.byType(VelaBottomNavBar);
          expect(navBarFinder, findsOneWidget);
          final Rect navBarRect = tester.getRect(find.byKey(VelaBottomNavBar.dockKey));

          final List<String> labels = <String>[
            AppL10n.my.portalNavOverview,
            AppL10n.my.portalNavInvoices,
            AppL10n.my.portalNavReceipts,
            AppL10n.my.portalNavLoyalty,
            AppL10n.my.portalNavSettings,
          ];
          for (int i = 0; i < labels.length; i++) {
            final String label = labels[i];
            final Finder labelFinder = find.descendant(
              of: navBarFinder,
              matching: find.text(label),
            );
            final Rect labelRect = tester.getRect(labelFinder);
            expect(
              labelRect.top,
              greaterThanOrEqualTo(navBarRect.top),
              reason: '$label top inside VelaBottomNavBar',
            );
            expect(
              labelRect.bottom,
              lessThanOrEqualTo(navBarRect.bottom),
              reason: '$label bottom inside VelaBottomNavBar',
            );
            expect(
              labelRect.bottom,
              lessThanOrEqualTo(568.0),
              reason: '$label must not clip below 568.0 viewport',
            );

            final Size targetSize = tester.getSize(find.byKey(VelaBottomNavBar.itemKey(i)));
            expect(
              targetSize.width,
              greaterThanOrEqualTo(48.0),
              reason: '$label tap width >= 48dp',
            );
            expect(
              targetSize.height,
              greaterThanOrEqualTo(48.0),
              reason: '$label tap height >= 48dp',
            );
          }
          await expectAccessible(tester);
        } finally {
          handle.dispose();
        }
      },
    );

    testWidgets(
      'AppStatusBadge supports sm/md sizes, fromStatus semantic resolution, Title Case EN+MY labels, and zero raw-enum leaks',
      (WidgetTester tester) async {
        final handle = tester.ensureSemantics();
        try {
          Future<void> pumpBadges({required Locale locale, required ThemeData theme}) {
            return tester.pumpWidget(
              MaterialApp(
                theme: theme,
                locale: locale,
                localizationsDelegates: const <LocalizationsDelegate<dynamic>>[
                  AppL10n.delegate,
                  ...GlobalMaterialLocalizations.delegates,
                ],
                supportedLocales: const <Locale>[Locale('en'), Locale('my')],
                home: Scaffold(
                  body: SingleChildScrollView(
                    padding: const EdgeInsets.all(16),
                    child: Builder(
                      builder: (BuildContext context) {
                        final l10n = context.l10n;
                        return Wrap(
                          spacing: 8,
                          runSpacing: 8,
                          children: <Widget>[
                            AppStatusBadge.invoiceStatus('FINALIZED'),
                            AppStatusBadge.invoiceStatus('MIGRATED', size: AppStatusBadgeSize.md),
                            AppStatusBadge.paymentStatus('POSTED'),
                            AppStatusBadge.paymentStatus('REVERSED', size: AppStatusBadgeSize.md),
                            AppStatusBadge.lowStock(),
                            AppStatusBadge.fromStatus('LIVE_SALE', l10n: l10n),
                            AppStatusBadge.fromStatus(
                              'REVERSE',
                              l10n: l10n,
                              size: AppStatusBadgeSize.md,
                            ),
                            AppStatusBadge.fromStatus('PARTIALLY_REFUNDED', l10n: l10n),
                            AppStatusBadge.fromStatus(
                              'CUSTOM_REVIEW',
                              l10n: l10n,
                              label: 'Reviewed',
                              tone: AppStatusTone.success,
                              icon: Icons.task_alt_outlined,
                            ),
                          ],
                        );
                      },
                    ),
                  ),
                ),
              ),
            );
          }

          // EN Light checks: Title Case, sm/md geometry, token borders, zero raw enums.
          await pumpBadges(locale: const Locale('en'), theme: AppTheme.light());
          await tester.pumpAndSettle();

          expect(find.text('Finalized'), findsOneWidget);
          expect(find.text('Migrated'), findsOneWidget);
          expect(find.text('Posted'), findsOneWidget);
          expect(find.text('Reversed'), findsOneWidget);
          expect(find.text('Low Stock'), findsOneWidget);
          expect(find.text('Live Sale'), findsOneWidget);
          expect(find.text('Reversal'), findsOneWidget);
          expect(find.text('Partially Refunded'), findsOneWidget);
          expect(find.text('Reviewed'), findsOneWidget);

          expect(find.text('FINALIZED'), findsNothing);
          expect(find.text('POSTED'), findsNothing);
          expect(find.text('LOW STOCK'), findsNothing);
          expect(find.text('LIVE_SALE'), findsNothing);
          expect(find.text('REVERSE'), findsNothing);
          expect(find.text('PARTIALLY_REFUNDED'), findsNothing);

          final Finder smBadgeFinder = find.ancestor(
            of: find.text('Finalized'),
            matching: find.byType(AppStatusBadge),
          );
          expect(
            find.descendant(of: smBadgeFinder, matching: find.byType(VelaStatusBadge)),
            findsOneWidget,
          );
          final AnimatedContainer smContainer = tester.widget<AnimatedContainer>(
            find.descendant(of: smBadgeFinder, matching: find.byType(AnimatedContainer)),
          );
          expect(smContainer.padding, const EdgeInsets.symmetric(horizontal: 7.5, vertical: 2.5));
          final BoxDecoration smDecoration = smContainer.decoration! as BoxDecoration;
          expect(smDecoration.borderRadius, BorderRadius.circular(AppRadius.badge));
          expect(smDecoration.boxShadow, isNull);
          expect(smDecoration.gradient, isNull);
          expect(smDecoration.color, AppSemanticColors.light.successSoft);
          expect(
            (smDecoration.border as Border?)?.top.color,
            AppSemanticColors.light.successBorder,
          );
          final Icon smIcon = tester.widget<Icon>(
            find.descendant(of: smBadgeFinder, matching: find.byType(Icon)),
          );
          expect(smIcon.size, greaterThanOrEqualTo(11.0));
          expect(smIcon.color, AppSemanticColors.light.success);
          final Row smRow = tester.widget<Row>(
            find.descendant(of: smBadgeFinder, matching: find.byType(Row)),
          );
          expect(smRow.crossAxisAlignment, CrossAxisAlignment.center);
          expect((smRow.children[1] as SizedBox).width, 4);

          final Finder mdBadgeFinder = find.ancestor(
            of: find.text('Migrated'),
            matching: find.byType(AppStatusBadge),
          );
          final AnimatedContainer mdContainer = tester.widget<AnimatedContainer>(
            find.descendant(of: mdBadgeFinder, matching: find.byType(AnimatedContainer)),
          );
          expect(mdContainer.padding, const EdgeInsets.symmetric(horizontal: 9.5, vertical: 3.5));
          final Icon mdIcon = tester.widget<Icon>(
            find.descendant(of: mdBadgeFinder, matching: find.byType(Icon)),
          );
          expect(mdIcon.size, greaterThanOrEqualTo(12.0));
          expect(mdIcon.color, AppSemanticColors.light.accent);
          await expectAccessible(tester);

          // MY Dark checks: Myanmar vertical padding safety + 1.75 stacked-vowel protection.
          await pumpBadges(
            locale: const Locale('my'),
            theme: AppTheme.dark(locale: AppLocaleCode.my),
          );
          await tester.pumpAndSettle();

          expect(find.text(AppL10n.my.statusFinalized), findsOneWidget);
          expect(find.text(AppL10n.my.statusMigrated), findsOneWidget);
          expect(find.text(AppL10n.my.statusPosted), findsOneWidget);
          expect(find.text(AppL10n.my.statusReversed), findsOneWidget);
          expect(find.text(AppL10n.my.statusLowStock), findsOneWidget);
          expect(find.text(AppL10n.my.invoiceSourceTypeLabel('LIVE_SALE')), findsOneWidget);
          expect(find.text(AppL10n.my.loyaltyTxTypeLabel('REVERSE')), findsOneWidget);

          final Finder mySmBadgeFinder = find.ancestor(
            of: find.text(AppL10n.my.statusFinalized),
            matching: find.byType(AppStatusBadge),
          );
          final AnimatedContainer mySmContainer = tester.widget<AnimatedContainer>(
            find.descendant(of: mySmBadgeFinder, matching: find.byType(AnimatedContainer)),
          );
          expect(mySmContainer.padding, const EdgeInsets.symmetric(horizontal: 7.5, vertical: 3));

          final Finder myMdBadgeFinder = find.ancestor(
            of: find.text(AppL10n.my.statusMigrated),
            matching: find.byType(AppStatusBadge),
          );
          final AnimatedContainer myMdContainer = tester.widget<AnimatedContainer>(
            find.descendant(of: myMdBadgeFinder, matching: find.byType(AnimatedContainer)),
          );
          expect(myMdContainer.padding, const EdgeInsets.symmetric(horizontal: 9.5, vertical: 4));
          final Text myMdText = tester.widget<Text>(find.text(AppL10n.my.statusMigrated));
          expect(myMdText.style?.height, 1.75);
          await expectAccessible(tester);
        } finally {
          handle.dispose();
        }
      },
    );

    test('AppL10n localizes payment methods, invoice sources, and loyalty enums without leaks', () {
      // EN Title Case status defaults
      expect(AppL10n.en.statusFinalized, 'Finalized');
      expect(AppL10n.en.statusMigrated, 'Migrated');
      expect(AppL10n.en.statusVoided, 'Voided');
      expect(AppL10n.en.statusDraft, 'Draft');
      expect(AppL10n.en.statusPosted, 'Posted');
      expect(AppL10n.en.statusReversed, 'Reversed');
      expect(AppL10n.en.statusLowStock, 'Low Stock');
      expect(AppL10n.en.customUrlBadge, 'Custom');
      expect(AppL10n.en.defaultUrlBadge, 'Default');

      // paymentOptionLabel normalization + new methods + Title Case fallback
      expect(AppL10n.en.paymentOptionLabel(' loyalty '), 'Loyalty Points');
      expect(AppL10n.my.paymentOptionLabel('LOYALTY'), 'ဖောက်သည်အမှတ်');
      expect(AppL10n.en.paymentOptionLabel('bank_transfer'), 'KBZPay / WavePay / Bank');
      expect(AppL10n.en.paymentOptionLabel('mmqr'), 'MMQR');
      expect(AppL10n.my.paymentOptionLabel('MMQR'), 'MMQR');
      expect(AppL10n.en.paymentOptionLabel('kpay'), 'KBZPay (KPay)');
      expect(AppL10n.en.paymentOptionLabel('CREDIT_NOTE'), 'Shop Credit');
      expect(AppL10n.my.paymentOptionLabel('CREDIT_NOTE'), 'ဆိုင်ခရက်ဒစ်');
      expect(AppL10n.en.paymentOptionLabel('UNKNOWN_RAIL'), 'Unknown Rail');

      // invoiceSourceTypeLabel EN + MY + fallback
      expect(AppL10n.en.invoiceSourceTypeLabel('LIVE_SALE'), 'Live Sale');
      expect(AppL10n.my.invoiceSourceTypeLabel('LIVE_SALE'), 'တိုက်ရိုက်အရောင်း');
      expect(AppL10n.en.invoiceSourceTypeLabel('HISTORICAL_MANUAL'), 'Historical Manual');
      expect(AppL10n.my.invoiceSourceTypeLabel('HISTORICAL_MANUAL'), 'ယခင်စာရင်း (လက်ဖြင့်)');
      expect(AppL10n.en.invoiceSourceTypeLabel('HISTORICAL_IMPORT'), 'Historical Import');
      expect(AppL10n.my.invoiceSourceTypeLabel('HISTORICAL_IMPORT'), 'ယခင်စာရင်း (သွင်းယူ)');
      expect(AppL10n.en.invoiceSourceTypeLabel('POS_TERMINAL'), 'Pos Terminal');

      // loyaltyTxTypeLabel handles Prisma REVERSE + REVERSAL + fallback
      expect(AppL10n.en.loyaltyTxTypeLabel('REVERSE'), 'Reversal');
      expect(AppL10n.my.loyaltyTxTypeLabel('REVERSE'), 'ပယ်ဖျက်ချက်');
      expect(AppL10n.en.loyaltyTxTypeLabel('REVERSAL'), 'Reversal');
      expect(AppL10n.en.loyaltyTxTypeLabel('EARN'), 'Earned');
      expect(AppL10n.en.loyaltyTxTypeLabel('REDEEM'), 'Redeemed');
      expect(AppL10n.en.loyaltyTxTypeLabel('ADJUST'), 'Adjustment');
      expect(AppL10n.en.loyaltyTxTypeLabel('EXPIRE'), 'Expired');
      expect(AppL10n.en.loyaltyTxTypeLabel('BONUS_GRANT'), 'Bonus Grant');

      // loyaltyReferenceTypeLabel covers all backend reference types + fallback
      expect(AppL10n.en.loyaltyReferenceTypeLabel('PAYMENT_ALLOCATION'), 'Payment Allocation');
      expect(
        AppL10n.my.loyaltyReferenceTypeLabel('PAYMENT_ALLOCATION'),
        'ငွေပေးချေမှု ချိတ်ဆက်ခြင်း',
      );
      expect(AppL10n.en.loyaltyReferenceTypeLabel('PAYMENT_REVERSAL'), 'Payment Reversal');
      expect(AppL10n.en.loyaltyReferenceTypeLabel('SALES_RETURN_INVOICE'), 'Sales Return');
      expect(AppL10n.en.loyaltyReferenceTypeLabel('EXPIRY_SWEEP'), 'Points Expiry');
      expect(AppL10n.en.loyaltyReferenceTypeLabel('MANUAL_ADJUSTMENT'), 'Manual Adjustment');
      expect(AppL10n.en.loyaltyReferenceTypeLabel('CAMPAIGN_BONUS'), 'Campaign Bonus');
    });

    testWidgets(
      'PortalInvoicesScreen & PortalReceiptsScreen support instant EN/MY search, clear tooltip button, and empty-search Clear Search recovery',
      (WidgetTester tester) async {
        tester.view.physicalSize = const Size(390, 844);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.reset);

        final handle = tester.ensureSemantics();
        try {
          final authRepo = _MockAuthRepository();
          final portalRepo = _MockPortalRepository();
          final prefsRepo = _MockPreferencesRepository();
          _stubPortal(
            authRepo,
            portalRepo,
            themeMode: AppThemePreference.light,
            locale: AppLocaleCode.my,
          );

          when(
            () => portalRepo.listInvoices(
              status: any(named: 'status'),
              unpaidOnly: any(named: 'unpaidOnly'),
              page: any(named: 'page'),
              limit: any(named: 'limit'),
            ),
          ).thenAnswer(
            (_) async =>
                const PortalPaginatedList<PortalInvoiceSummary>.singlePage(<PortalInvoiceSummary>[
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
                    paidTotal: '125000.0000',
                    creditedTotal: '0.0000',
                    returnedTotal: '0.0000',
                    outstandingAmount: '0.0000',
                  ),
                  PortalInvoiceSummary(
                    id: 'inv-2',
                    invoiceNumber: 'INV-2026-0002',
                    sourceType: 'HISTORICAL_MANUAL',
                    status: 'MIGRATED',
                    issuedAt: '2026-11-18T10:00:00.000Z',
                    subtotal: '80000.0000',
                    discountTotal: '0.0000',
                    taxTotal: '0.0000',
                    grandTotal: '80000.0000',
                    paidTotal: '0.0000',
                    creditedTotal: '0.0000',
                    returnedTotal: '0.0000',
                    outstandingAmount: '80000.0000',
                  ),
                ]),
          );

          when(
            () => portalRepo.listReceipts(
              page: any(named: 'page'),
              limit: any(named: 'limit'),
            ),
          ).thenAnswer(
            (_) async =>
                const PortalPaginatedList<PortalReceiptSummary>.singlePage(<PortalReceiptSummary>[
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
                  PortalReceiptSummary(
                    id: 'rcp-2',
                    paymentId: 'pay-2',
                    receiptNumber: 'RCP-2026-0002',
                    paymentNumber: 'PAY-2026-0002',
                    paymentMethod: 'LOYALTY',
                    paymentStatus: 'POSTED',
                    amount: '25000.0000',
                    issuedAt: '2026-11-20T09:00:00.000Z',
                  ),
                ]),
          );

          await tester.pumpWidget(
            ProviderScope(
              overrides: [
                authRepositoryProvider.overrideWithValue(authRepo),
                portalRepositoryProvider.overrideWithValue(portalRepo),
                preferencesRepositoryProvider.overrideWithValue(prefsRepo),
                tokenStorageProvider.overrideWithValue(InMemoryTokenStorage()),
              ],
              child: const RetailErpApp(),
            ),
          );
          await tester.pumpAndSettle();

          // 1. Invoices tab: Myanmar script search + circular clear icon + empty-search Clear Search CTA
          await tester.tap(find.text(AppL10n.my.portalNavInvoices).last);
          await tester.pumpAndSettle();
          expect(find.text('INV-2026-0001'), findsOneWidget);
          expect(find.text('INV-2026-0002'), findsOneWidget);

          final Finder invoiceSearchInput = find.descendant(
            of: find.byType(AppSearchField),
            matching: find.byType(TextField),
          );
          // Filter by Burmese localized sourceType ('တိုက်ရိုက်အရောင်း' -> LIVE_SALE -> INV-2026-0001)
          await tester.enterText(invoiceSearchInput, 'တိုက်ရိုက်');
          await tester.pumpAndSettle();
          expect(find.text('INV-2026-0001'), findsOneWidget);
          expect(find.text('INV-2026-0002'), findsNothing);
          await expectAccessible(tester);

          // Tap circular clear button in AppSearchField -> restores both invoices
          await tester.tap(find.byTooltip(AppL10n.my.clearSearchTooltip));
          await tester.pumpAndSettle();
          expect(find.text('INV-2026-0001'), findsOneWidget);
          expect(find.text('INV-2026-0002'), findsOneWidget);

          // Non-matching query -> shows AppEmptyState with Clear Search recovery button
          await tester.enterText(invoiceSearchInput, 'NO-SUCH-INV');
          await tester.pumpAndSettle();
          expect(find.text(AppL10n.my.noMatchingInvoicesTitle), findsOneWidget);
          expect(find.text(AppL10n.my.clearFiltersAction), findsOneWidget);
          await expectAccessible(tester);

          await tester.tap(find.text(AppL10n.my.clearFiltersAction));
          await tester.pumpAndSettle();
          expect(find.text('INV-2026-0001'), findsOneWidget);
          expect(find.text('INV-2026-0002'), findsOneWidget);

          // 2. Receipts tab: Myanmar script search ('ဖောက်သည်အမှတ်' -> LOYALTY -> RCP-2026-0002) + recovery
          await tester.tap(find.text(AppL10n.my.portalNavReceipts).last);
          await tester.pumpAndSettle();
          expect(find.text('RCP-2026-0001'), findsOneWidget);
          expect(find.text('RCP-2026-0002'), findsOneWidget);

          final Finder receiptSearchInput = find.descendant(
            of: find.byType(AppSearchField),
            matching: find.byType(TextField),
          );
          await tester.enterText(receiptSearchInput, 'ဖောက်သည်အမှတ်');
          await tester.pumpAndSettle();
          expect(find.text('RCP-2026-0002'), findsOneWidget);
          expect(find.text('RCP-2026-0001'), findsNothing);
          await expectAccessible(tester);

          await tester.enterText(receiptSearchInput, 'NO-SUCH-RCP');
          await tester.pumpAndSettle();
          expect(find.text(AppL10n.my.clearFiltersAction), findsOneWidget);
          await tester.tap(find.text(AppL10n.my.clearFiltersAction));
          await tester.pumpAndSettle();
          expect(find.text('RCP-2026-0001'), findsOneWidget);
          expect(find.text('RCP-2026-0002'), findsOneWidget);
        } finally {
          handle.dispose();
        }
      },
    );

    testWidgets(
      'PreferencesSheet omits Sign Out on LoginScreen and displays account summary + Sign Out when authenticated',
      (WidgetTester tester) async {
        tester.view.physicalSize = const Size(390, 844);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.reset);

        final handle = tester.ensureSemantics();
        try {
          // 1. Unauthenticated LoginScreen -> PreferencesSheet hides account summary & Sign Out
          final unauthRepo = _MockAuthRepository();
          final portalRepo = _MockPortalRepository();
          when(() => unauthRepo.restoreSession()).thenAnswer((_) async => null);

          await tester.pumpWidget(
            ProviderScope(
              key: const ValueKey<String>('pre-auth-prefs'),
              overrides: [
                authRepositoryProvider.overrideWithValue(unauthRepo),
                portalRepositoryProvider.overrideWithValue(portalRepo),
                tokenStorageProvider.overrideWithValue(InMemoryTokenStorage()),
              ],
              child: const RetailErpApp(),
            ),
          );
          await tester.pumpAndSettle();
          expect(find.byType(LoginScreen), findsOneWidget);

          await tester.tap(find.byTooltip(AppL10n.en.preferencesTooltip));
          await tester.pumpAndSettle();
          expect(find.byType(CustomerSettingsScreen), findsOneWidget);
          expect(find.text(AppL10n.en.accountSectionLabel), findsNothing);
          expect(find.text(AppL10n.en.signOutLabel), findsNothing);
          await expectAccessible(tester);

          await tester.tap(find.byType(BackButton));
          await tester.pumpAndSettle();

          // 2. Authenticated PortalShellScreen -> toolbar omits 1-tap logout; CustomerSettingsScreen shows account + Sign Out with confirmation
          final authRepo = _MockAuthRepository();
          _stubPortal(authRepo, portalRepo);
          when(() => authRepo.logout()).thenAnswer((_) async {});

          await tester.pumpWidget(
            ProviderScope(
              key: const ValueKey<String>('authed-prefs'),
              overrides: [
                authRepositoryProvider.overrideWithValue(authRepo),
                portalRepositoryProvider.overrideWithValue(portalRepo),
                tokenStorageProvider.overrideWithValue(InMemoryTokenStorage()),
              ],
              child: const RetailErpApp(),
            ),
          );
          await tester.pumpAndSettle();
          expect(find.byType(PortalOverviewScreen), findsOneWidget);
          expect(find.byIcon(Icons.logout), findsNothing);
          expect(find.byIcon(Icons.logout_rounded), findsNothing);

          await tester.tap(find.byTooltip(AppL10n.en.preferencesTooltip));
          await tester.pumpAndSettle();
          expect(
            find.descendant(
              of: find.byType(CustomerSettingsScreen),
              matching: find.text(AppL10n.en.accountSectionLabel),
            ),
            findsOneWidget,
          );
          expect(
            find.descendant(
              of: find.byType(CustomerSettingsScreen),
              matching: find.text('CUST-0001 • 09400000001'),
            ),
            findsOneWidget,
          );
          expect(
            find.descendant(
              of: find.byType(CustomerSettingsScreen),
              matching: find.text(AppL10n.en.signOutLabel),
            ),
            findsOneWidget,
          );
          await expectAccessible(tester);

          final signOutBtn = find.byKey(const ValueKey<String>('vela-settings-sign-out-btn'));
          await tester.ensureVisible(signOutBtn);
          await tester.pumpAndSettle();
          await tester.tap(signOutBtn);
          await tester.pumpAndSettle();

          // Confirm Sign Out via showVelaConfirmDialog
          expect(find.text(AppL10n.en.signOutConfirmTitle), findsOneWidget);
          await expectAccessible(tester);
          await tester.tap(
            find.descendant(of: find.byType(Dialog), matching: find.text(AppL10n.en.signOutLabel)),
          );
          await tester.pumpAndSettle();
          verify(() => authRepo.logout()).called(1);
          expect(find.byType(LoginScreen), findsOneWidget);
        } finally {
          handle.dispose();
        }
      },
    );

    testWidgets(
      'Material 3 a11y audit guards: clamped 1.34x AppBar title, clean sibling suffixIcon semantics, Dark progress/chip contrast, highContrast search border, loading liveRegion, and native NavigationBar semantics',
      (WidgetTester tester) async {
        final handle = tester.ensureSemantics();
        try {
          // Dark mode progressIndicatorTheme uses Periwinkle Sky accent (8.48:1) & selected chip uses 1.5dp accent border
          final ThemeData darkTheme = AppTheme.dark();
          expect(darkTheme.progressIndicatorTheme.color, AppSemanticColors.dark.accent);
          final WidgetStateBorderSide? chipSide =
              darkTheme.chipTheme.side as WidgetStateBorderSide?;
          final BorderSide? selectedChipBorder = chipSide?.resolve(<WidgetState>{
            WidgetState.selected,
          });
          final BorderSide? unselectedChipBorder = chipSide?.resolve(<WidgetState>{});
          expect(selectedChipBorder?.color, AppSemanticColors.dark.accent);
          expect(selectedChipBorder?.width, 1.5);
          expect(unselectedChipBorder?.width, 1.0);

          final searchController = TextEditingController(text: 'INV-2026');
          addTearDown(searchController.dispose);

          await tester.pumpWidget(
            MaterialApp(
              theme: darkTheme,
              home: MediaQuery(
                data: const MediaQueryData(textScaler: TextScaler.linear(2.0), highContrast: true),
                child: Scaffold(
                  appBar: AppBar(
                    title: MediaQuery.withClampedTextScaling(
                      maxScaleFactor: 1.34,
                      child: const Text('Invoice Detail'),
                    ),
                  ),
                  body: SingleChildScrollView(
                    padding: const EdgeInsets.all(16),
                    child: Column(
                      children: <Widget>[
                        AppSearchField(
                          label: 'Search invoices',
                          controller: searchController,
                          showClearButton: true,
                          onClear: () {},
                        ),
                        const SizedBox(height: 12),
                        AppTextField(
                          label: 'Passcode',
                          suffixIcon: IconButton(
                            tooltip: 'Show passcode',
                            onPressed: () {},
                            icon: const Icon(Icons.visibility_outlined),
                          ),
                        ),
                        const SizedBox(height: 12),
                        AppButton(label: 'Sign In', isLoading: true, onPressed: () {}),
                      ],
                    ),
                  ),
                  bottomNavigationBar: MediaQuery.withClampedTextScaling(
                    maxScaleFactor: 1.25,
                    child: NavigationBar(
                      selectedIndex: 0,
                      onDestinationSelected: (_) {},
                      destinations: const <NavigationDestination>[
                        NavigationDestination(
                          icon: Icon(Icons.home_outlined),
                          selectedIcon: Icon(Icons.home_rounded),
                          label: 'Overview',
                        ),
                        NavigationDestination(
                          icon: Icon(Icons.receipt_long_outlined),
                          selectedIcon: Icon(Icons.receipt_long_rounded),
                          label: 'Invoices',
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            ),
          );
          await tester.pump();

          expect(find.byType(BackdropFilter), findsNothing);

          // Clamped AppBar title text scaling stays <= 1.34 even at 2.0x outer TextScaler
          final BuildContext titleContext = tester.element(find.text('Invoice Detail'));
          expect(MediaQuery.textScalerOf(titleContext).scale(1), closeTo(1.34, 0.001));

          // High-contrast AppSearchField resting border upgrades to controlBorder
          final AnimatedContainer searchPill = tester.widget<AnimatedContainer>(
            find.descendant(
              of: find.byType(AppSearchField),
              matching: find.byType(AnimatedContainer),
            ),
          );
          final Border? searchBorder = (searchPill.decoration as BoxDecoration?)?.border as Border?;
          expect(searchBorder?.top.color, AppSemanticColors.dark.controlBorder);

          // Zero custom outer Semantics(textField: true) wrapper around TextFormField + suffixIcon
          expect(
            find.descendant(
              of: find.byType(AppSearchField),
              matching: find.byWidgetPredicate(
                (Widget w) => w is Semantics && (w.properties.textField ?? false),
              ),
            ),
            findsNothing,
          );
          expect(
            find.descendant(
              of: find.byType(AppTextField),
              matching: find.byWidgetPredicate(
                (Widget w) => w is Semantics && (w.properties.textField ?? false),
              ),
            ),
            findsNothing,
          );
          final SemanticsNode clearSemantics = tester.getSemantics(
            find.byTooltip(AppL10n.en.clearSearchTooltip),
          );
          expect(clearSemantics.flagsCollection.isTextField, isFalse);
          expect(clearSemantics.parent?.parent?.flagsCollection.isTextField ?? false, isFalse);

          final SemanticsNode toggleSemantics = tester.getSemantics(
            find.byTooltip('Show passcode'),
          );
          expect(toggleSemantics.flagsCollection.isTextField, isFalse);
          expect(toggleSemantics.parent?.parent?.flagsCollection.isTextField ?? false, isFalse);

          // Loading AppButton announces liveRegion loading value safely even without AppL10n.delegate
          final SemanticsNode loadingBtnSemantics = tester.getSemantics(find.byType(AppButton));
          expect(loadingBtnSemantics.flagsCollection.isLiveRegion, isTrue);
          expect(loadingBtnSemantics.value, 'Loading...');

          // Native Material 3 NavigationBar clamps label scaling to 1.25 and exposes destination labels cleanly
          final BuildContext navLabelContext = tester.element(find.text('Overview'));
          expect(MediaQuery.textScalerOf(navLabelContext).scale(1), closeTo(1.25, 0.001));
          expect(find.byType(NavigationBar), findsOneWidget);
        } finally {
          handle.dispose();
        }
      },
    );

    testWidgets(
      'AppBottomSheetScaffold and showAppModalBottomSheet render opaque Material 3 surfaces with 28dp corners and zero BackdropFilters across all 4 themes',
      (WidgetTester tester) async {
        for (final ({ThemeData theme, AppSemanticColors colors, bool expectControlBorder}) entry
            in <({ThemeData theme, AppSemanticColors colors, bool expectControlBorder})>[
              (
                theme: AppTheme.light(),
                colors: AppSemanticColors.light,
                expectControlBorder: false,
              ),
              (theme: AppTheme.dark(), colors: AppSemanticColors.dark, expectControlBorder: false),
              (
                theme: AppTheme.highContrastLight(),
                colors: AppSemanticColors.highContrastLight,
                expectControlBorder: true,
              ),
              (
                theme: AppTheme.highContrastDark(),
                colors: AppSemanticColors.highContrastDark,
                expectControlBorder: true,
              ),
            ]) {
          await tester.pumpWidget(
            MaterialApp(
              themeAnimationDuration: Duration.zero,
              theme: entry.theme,
              localizationsDelegates: const <LocalizationsDelegate<dynamic>>[
                AppL10n.delegate,
                ...GlobalMaterialLocalizations.delegates,
              ],
              supportedLocales: const <Locale>[Locale('en'), Locale('my')],
              home: Scaffold(
                body: Builder(
                  builder: (BuildContext context) => Center(
                    child: AppButton(
                      label: 'Open Sheet',
                      onPressed: () {
                        showAppModalBottomSheet<void>(
                          context: context,
                          builder: (_) => const AppBottomSheetScaffold(
                            title: 'Opaque Sheet',
                            child: Text('Clean Material 3 Content'),
                          ),
                        );
                      },
                    ),
                  ),
                ),
              ),
            ),
          );
          await tester.pumpAndSettle();

          await tester.tap(find.text('Open Sheet'));
          await tester.pumpAndSettle();

          expect(find.text('Clean Material 3 Content'), findsOneWidget);
          expect(find.byType(BackdropFilter), findsNothing);

          final Material sheetMaterial = tester.widget<Material>(
            find
                .descendant(
                  of: find.byType(AppBottomSheetScaffold),
                  matching: find.byType(Material),
                )
                .first,
          );
          expect(sheetMaterial.color, entry.colors.surfaceElevated);
          final RoundedRectangleBorder shape = sheetMaterial.shape! as RoundedRectangleBorder;
          expect(
            shape.borderRadius,
            const BorderRadius.vertical(top: Radius.circular(AppRadius.sheet)),
          );
          expect(
            shape.side.color,
            entry.expectControlBorder ? entry.colors.controlBorder : entry.colors.border,
          );

          await tester.tap(find.byIcon(Icons.close));
          await tester.pumpAndSettle();
        }
      },
    );

    testWidgets(
      'Indigo Ledger AppCardGroupPosition, onHero/softDanger buttons, and tap-to-copy AppReceiptWalletCard work across Light, Dark, and High Contrast',
      (WidgetTester tester) async {
        String? copiedText;
        TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(
          SystemChannels.platform,
          (MethodCall call) async {
            if (call.method == 'Clipboard.setData') {
              copiedText = (call.arguments as Map<dynamic, dynamic>)['text'] as String?;
            }
            return null;
          },
        );
        addTearDown(
          () => TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
              .setMockMethodCallHandler(SystemChannels.platform, null),
        );

        final handle = tester.ensureSemantics();
        try {
          expect(AppCardGroupPosition.forIndex(0, 1), AppCardGroupPosition.standalone);
          expect(AppCardGroupPosition.forIndex(0, 3), AppCardGroupPosition.first);
          expect(AppCardGroupPosition.forIndex(1, 3), AppCardGroupPosition.middle);
          expect(AppCardGroupPosition.forIndex(2, 3), AppCardGroupPosition.last);

          for (final ({ThemeData theme, AppSemanticColors colors, bool highContrast}) entry
              in <({ThemeData theme, AppSemanticColors colors, bool highContrast})>[
                (theme: AppTheme.light(), colors: AppSemanticColors.light, highContrast: false),
                (theme: AppTheme.dark(), colors: AppSemanticColors.dark, highContrast: false),
                (
                  theme: AppTheme.highContrastLight(),
                  colors: AppSemanticColors.highContrastLight,
                  highContrast: true,
                ),
              ]) {
            await tester.pumpWidget(
              MaterialApp(
                themeAnimationDuration: Duration.zero,
                theme: entry.theme,
                localizationsDelegates: const <LocalizationsDelegate<dynamic>>[
                  AppL10n.delegate,
                  ...GlobalMaterialLocalizations.delegates,
                ],
                supportedLocales: const <Locale>[Locale('en'), Locale('my')],
                home: Scaffold(
                  body: SingleChildScrollView(
                    padding: const EdgeInsets.all(16),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: <Widget>[
                        const AppCard(
                          groupPosition: AppCardGroupPosition.first,
                          child: Text('Grouped Row 1'),
                        ),
                        const AppCard(
                          groupPosition: AppCardGroupPosition.middle,
                          child: Text('Grouped Row 2'),
                        ),
                        const AppCard(
                          groupPosition: AppCardGroupPosition.last,
                          child: Text('Grouped Row 3'),
                        ),
                        const SizedBox(height: 12),
                        Container(
                          color: entry.colors.primary,
                          padding: const EdgeInsets.all(12),
                          child: AppButton(
                            label: 'Hero Action',
                            variant: AppButtonVariant.onHero,
                            onPressed: () {},
                          ),
                        ),
                        const SizedBox(height: 12),
                        AppButton(
                          label: 'Sign Out',
                          variant: AppButtonVariant.softDanger,
                          onPressed: () {},
                        ),
                        const SizedBox(height: 12),
                        const AppReceiptWalletCard(
                          kbzPayPhone: '09798881200',
                          kbzPayName: 'Duwun Star',
                          wavePayPhone: '09450088120',
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            );
            await tester.pumpAndSettle();

            final List<Material> groupedMaterials =
                <String>['Grouped Row 1', 'Grouped Row 2', 'Grouped Row 3']
                    .map(
                      (label) => tester.widget<Material>(
                        find.descendant(
                          of: find.ancestor(of: find.text(label), matching: find.byType(AppCard)),
                          matching: find.byType(Material),
                        ),
                      ),
                    )
                    .toList();

            final firstShape = groupedMaterials[0].shape! as RoundedRectangleBorder;
            final middleShape = groupedMaterials[1].shape! as RoundedRectangleBorder;
            final lastShape = groupedMaterials[2].shape! as RoundedRectangleBorder;

            expect(firstShape.borderRadius, const BorderRadius.vertical(top: Radius.circular(20)));
            expect(middleShape.borderRadius, BorderRadius.zero);
            expect(
              lastShape.borderRadius,
              const BorderRadius.vertical(bottom: Radius.circular(20)),
            );
            expect(
              firstShape.side,
              entry.highContrast ? BorderSide(color: entry.colors.controlBorder) : BorderSide.none,
            );

            await expectAccessible(tester);
          }

          // Tap KBZPay wallet row -> copies clean phone number to Clipboard + shows SnackBar.
          copiedText = null;
          await tester.tap(find.text('09798881200 (Duwun Star)'));
          await tester.pumpAndSettle();
          expect(copiedText, '09798881200');
          expect(find.text(AppL10n.en.walletCopiedMessage), findsOneWidget);
        } finally {
          handle.dispose();
        }
      },
    );
  });
}
