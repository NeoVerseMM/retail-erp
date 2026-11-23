import 'package:flutter/semantics.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:mocktail/mocktail.dart';
import 'package:retail_erp_mobile/app.dart';
import 'package:retail_erp_mobile/core/di/core_providers.dart';
import 'package:retail_erp_mobile/core/errors/app_failure.dart';
import 'package:retail_erp_mobile/core/l10n/app_l10n.dart';
import 'package:retail_erp_mobile/core/offline/offline_checkout_queue.dart';
import 'package:retail_erp_mobile/core/preferences/preferences_models.dart';
import 'package:retail_erp_mobile/core/preferences/preferences_repository.dart';
import 'package:retail_erp_mobile/core/security/token_storage.dart';
import 'package:retail_erp_mobile/core/theme/app_theme.dart';
import 'package:retail_erp_mobile/core/widgets/app_widgets.dart';
import 'package:retail_erp_mobile/features/auth/domain/auth_models.dart';
import 'package:retail_erp_mobile/features/auth/domain/auth_repository.dart';
import 'package:retail_erp_mobile/features/portal/domain/portal_models.dart';
import 'package:retail_erp_mobile/features/portal/domain/portal_repository.dart';
import 'package:retail_erp_mobile/features/portal/presentation/portal_overview_screen.dart';
import 'package:retail_erp_mobile/features/staff/domain/staff_models.dart';
import 'package:retail_erp_mobile/features/staff/domain/staff_repository.dart';
import 'package:retail_erp_mobile/features/staff/presentation/staff_pos_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'a11y_test_helper.dart';

class MockAuthRepository extends Mock implements AuthRepository {}

class MockPortalRepository extends Mock implements PortalRepository {}

class MockStaffRepository extends Mock implements StaffRepository {}

class MockPreferencesRepository extends Mock implements PreferencesRepository {}

const String _duwunShopPrimary = 'Duwun Star — Demo Workspace';
const String _duwunShopBurmese = 'ဓူ၀ံကြယ် လျှပ်စစ်နှင့် အီလက်ထရောနစ် ပစ္စည်းဆိုင်';
const String _copperCableBurmese = 'ကြေးကြိုး ၂.၅ မီလီ (90m ခွေ)';
const String _copperCableSecondary = '2.5mm Pure Copper Cable (90m Roll)';
const String _contractorBurmese = 'ဦးကျော်မင်း (လျှပ်စစ်ကန်ထရိုက်)';
const String _contractorSecondary = 'U Kyaw Min (Electrical Contractor)';

AuthSession _myanmarCustomerSession({
  AppThemePreference themeMode = AppThemePreference.light,
  AppLocaleCode locale = AppLocaleCode.my,
}) => AuthSession(
  actorType: AppActorType.customer,
  audience: 'retail-erp:portal',
  requiresTenantSelection: false,
  user: const AuthUser(id: 'cu-1', fullName: _contractorBurmese, phone: '09400000001'),
  tenant: const AuthTenant(
    id: 't-demo',
    slug: 'duwun-star-demo',
    name: _duwunShopBurmese,
    nameSecondary: _duwunShopPrimary,
    status: 'ACTIVE',
    workspaceMode: AppWorkspaceMode.demo,
    organizationGroupSlug: 'duwun-star',
    defaultCurrency: 'MMK',
    currencyScale: 0,
    timezone: 'Asia/Yangon',
  ),
  customer: const AuthCustomerSummary(
    id: 'c-1',
    code: 'CUST-0001',
    name: _contractorBurmese,
    nameSecondary: _contractorSecondary,
    phone: '09400000001',
  ),
  portalPreferences: PortalPreferences(themeMode: themeMode, locale: locale),
);

AuthSession _myanmarStaffSession({
  AppThemePreference themeMode = AppThemePreference.light,
  AppLocaleCode locale = AppLocaleCode.my,
  AppWorkspaceMode workspaceMode = AppWorkspaceMode.demo,
}) => AuthSession(
  actorType: AppActorType.staff,
  audience: 'retail-erp:staff',
  requiresTenantSelection: false,
  user: const AuthUser(id: 'u-1', fullName: 'မောင်မောင်', email: 'cashier@duwun-star.local'),
  tenant: AuthTenant(
    id: 't-demo',
    slug: 'duwun-star-demo',
    name: _duwunShopBurmese,
    nameSecondary: _duwunShopPrimary,
    status: 'ACTIVE',
    workspaceMode: workspaceMode,
    organizationGroupSlug: 'duwun-star',
    defaultCurrency: 'MMK',
    currencyScale: 0,
    timezone: 'Asia/Yangon',
  ),
  permissions: const <String>['sales.create', 'inventory.adjust'],
  preferences: UserPreferences(themeMode: themeMode, locale: locale),
);

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues(<String, Object>{});
  });

  test('Myanmar theme applies relaxed line height (>= 1.55) while preserving tabular figures', () {
    final lightMy = AppTheme.light(locale: AppLocaleCode.my);
    final darkMy = AppTheme.dark(locale: AppLocaleCode.my);

    expect(lightMy.textTheme.bodyMedium?.height, greaterThanOrEqualTo(1.55));
    expect(lightMy.textTheme.titleLarge?.height, greaterThanOrEqualTo(1.55));
    expect(darkMy.textTheme.bodyMedium?.height, greaterThanOrEqualTo(1.55));
    expect(
      lightMy.textTheme.headlineMedium?.fontFeatures,
      contains(const FontFeature.tabularFigures()),
    );
    expect(
      darkMy.textTheme.headlineMedium?.fontFeatures,
      contains(const FontFeature.tabularFigures()),
    );
  });

  testWidgets(
    'Login & PreferencesSheet support EN/MY toggle and Light/Dark a11y at 2.0x textScale',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final handle = tester.ensureSemantics();
      try {
        final authRepo = MockAuthRepository();
        final prefsRepo = MockPreferencesRepository();
        when(() => authRepo.restoreSession()).thenAnswer((_) async => null);

        await tester.pumpWidget(
          ProviderScope(
            overrides: [
              authRepositoryProvider.overrideWithValue(authRepo),
              preferencesRepositoryProvider.overrideWithValue(prefsRepo),
              tokenStorageProvider.overrideWithValue(InMemoryTokenStorage()),
              offlineQueueProvider.overrideWithValue(
                OfflineCheckoutQueue(prefsFactory: SharedPreferences.getInstance),
              ),
            ],
            child: const MediaQuery(
              data: MediaQueryData(textScaler: TextScaler.linear(2.0)),
              child: RetailErpApp(),
            ),
          ),
        );
        await tester.pumpAndSettle();

        // Open PreferencesSheet from Login AppBar and switch to Myanmar + Dark.
        await tester.tap(find.byTooltip(AppL10n.en.preferencesTooltip));
        await tester.pumpAndSettle();
        expect(
          find.descendant(
            of: find.byType(PreferencesSheet),
            matching: find.byIcon(Icons.check_circle),
          ),
          findsNWidgets(2),
        );
        await expectAccessible(tester);

        await tester.tap(
          find.descendant(of: find.byType(PreferencesSheet), matching: find.text('မြန်မာ')),
        );
        await tester.pumpAndSettle();
        await tester.tap(find.text(AppL10n.my.themeDark));
        await tester.pumpAndSettle();
        await expectAccessible(tester);

        await tester.tap(find.byTooltip(AppL10n.my.closeTooltip));
        await tester.pumpAndSettle();

        expect(find.text(AppL10n.my.customerPortalSignIn), findsOneWidget);
        expect(find.text(AppL10n.my.signInCustomerPortal), findsOneWidget);
        expect(
          tester
              .getSemantics(find.widgetWithText(FilledButton, AppL10n.my.signInCustomerPortal))
              .getSemanticsData()
              .hasAction(SemanticsAction.tap),
          isTrue,
        );
        await expectAccessible(tester);
      } finally {
        handle.dispose();
      }
    },
  );

  testWidgets(
    'Customer Portal in Myanmar (MY) locale passes Light & Dark a11y at 2.0x scale and handles preference PATCH rollback',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final handle = tester.ensureSemantics();
      try {
        final authRepo = MockAuthRepository();
        final portalRepo = MockPortalRepository();
        final prefsRepo = MockPreferencesRepository();

        when(() => authRepo.restoreSession())
            .thenAnswer((_) async => _myanmarCustomerSession(themeMode: AppThemePreference.light));
        when(
          () => prefsRepo.updatePortalPreferences(themeMode: AppThemePreference.dark, locale: null),
        ).thenAnswer(
          (_) async =>
              const PortalPreferences(themeMode: AppThemePreference.dark, locale: AppLocaleCode.my),
        );
        when(
          () =>
              prefsRepo.updatePortalPreferences(themeMode: AppThemePreference.light, locale: null),
        ).thenThrow(const NetworkFailure(message: 'Network offline during preference sync.'));

        when(() => portalRepo.getProfile()).thenAnswer(
          (_) async => const PortalProfile(
            customerId: 'c-1',
            customerUserId: 'cu-1',
            tenantId: 't-demo',
            tenantSlug: 'duwun-star-demo',
            tenantName: _duwunShopBurmese,
            tenantNameSecondary: _duwunShopPrimary,
            defaultCurrency: 'MMK',
            currencyScale: 0,
            code: 'CUST-0001',
            name: _contractorBurmese,
            nameSecondary: _contractorSecondary,
            phone: '09400000001',
            creditLimit: '500000.0000',
            outstandingArBalance: '125000.0000',
            loyaltyBalance: '340.0000',
            isActive: true,
            preferences: PortalPreferences(
              themeMode: AppThemePreference.light,
              locale: AppLocaleCode.my,
            ),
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
          (_) async => const [
            PortalInvoiceSummary(
              id: 'inv-1',
              invoiceNumber: 'INV-2026-0001',
              sourceType: 'LIVE_SALE',
              status: 'FINALIZED',
              issuedAt: '2026-11-20T10:00:00.000Z',
              subtotal: '108000.0000',
              discountTotal: '0.0000',
              taxTotal: '0.0000',
              grandTotal: '108000.0000',
              paidTotal: '0.0000',
              creditedTotal: '0.0000',
              returnedTotal: '0.0000',
              outstandingAmount: '108000.0000',
            ),
          ],
        );
        when(() => portalRepo.getInvoiceDetail('inv-1')).thenAnswer(
          (_) async => const PortalInvoiceDetail(
            id: 'inv-1',
            invoiceNumber: 'INV-2026-0001',
            sourceType: 'LIVE_SALE',
            status: 'FINALIZED',
            issuedAt: '2026-11-20T10:00:00.000Z',
            subtotal: '108000.0000',
            discountTotal: '0.0000',
            taxTotal: '0.0000',
            grandTotal: '108000.0000',
            paidTotal: '0.0000',
            creditedTotal: '0.0000',
            returnedTotal: '0.0000',
            outstandingAmount: '108000.0000',
            items: [
              PortalInvoiceItem(
                id: 'item-1',
                descriptionSnapshot: '$_copperCableBurmese / $_copperCableSecondary',
                quantity: '90.0000',
                unitPrice: '1200.0000',
                discountAmount: '0.0000',
                taxRate: '0.00',
                taxAmount: '0.0000',
                lineTotal: '108000.0000',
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
          (_) async => const [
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
          ],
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
            allocations: [
              PortalReceiptAllocation(
                invoiceId: 'inv-1',
                invoiceNumber: 'INV-2026-0001',
                allocatedAmount: '50000.0000',
                invoiceGrandTotal: '108000.0000',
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
            transactions: [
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

        await tester.pumpWidget(
          ProviderScope(
            overrides: [
              authRepositoryProvider.overrideWithValue(authRepo),
              portalRepositoryProvider.overrideWithValue(portalRepo),
              preferencesRepositoryProvider.overrideWithValue(prefsRepo),
              tokenStorageProvider.overrideWithValue(InMemoryTokenStorage()),
              offlineQueueProvider.overrideWithValue(
                OfflineCheckoutQueue(prefsFactory: SharedPreferences.getInstance),
              ),
            ],
            child: const MediaQuery(
              data: MediaQueryData(textScaler: TextScaler.linear(2.0)),
              child: RetailErpApp(),
            ),
          ),
        );
        await tester.pumpAndSettle();

        // Light mode Myanmar overview checks
        expect(find.text(_duwunShopBurmese), findsWidgets);
        expect(find.text(_contractorSecondary), findsOneWidget);
        expect(find.text(AppL10n.my.portalNavOverview), findsOneWidget);
        await expectAccessible(tester);

        final overviewScroll = find.descendant(
          of: find.byType(PortalOverviewScreen),
          matching: find.byType(Scrollable),
        );
        await tester.dragUntilVisible(
          find.text(AppL10n.my.statusFinalized),
          overviewScroll,
          const Offset(0, -250),
        );
        await tester.ensureVisible(find.text(AppL10n.my.statusFinalized));
        await tester.pumpAndSettle();
        expect(find.text(AppL10n.my.statusFinalized), findsOneWidget);
        await expectAccessible(tester);

        // Open PreferencesSheet, switch to Dark mode via PATCH /api/v1/portal/me/preferences
        await tester.tap(find.byTooltip(AppL10n.my.preferencesTooltip));
        await tester.pumpAndSettle();
        await expectAccessible(tester);

        await tester.tap(find.text(AppL10n.my.themeDark));
        await tester.pumpAndSettle();
        verify(
          () => prefsRepo.updatePortalPreferences(themeMode: AppThemePreference.dark, locale: null),
        ).called(1);

        // Trigger failing PATCH back to Light and verify rollback + AppErrorBanner
        await tester.tap(find.text(AppL10n.my.themeLight));
        await tester.pumpAndSettle();
        expect(
          find.descendant(
            of: find.byType(PreferencesSheet),
            matching: find.text('Network offline during preference sync.'),
          ),
          findsOneWidget,
        );
        await expectAccessible(tester);

        await tester.tap(find.byTooltip(AppL10n.my.closeTooltip));
        await tester.pumpAndSettle();
        await expectAccessible(tester);

        // Dismiss the shell preference sync error banner before inspecting tabs
        await tester.tap(find.byTooltip(AppL10n.my.dismissErrorTooltip));
        await tester.pumpAndSettle();

        // Verify all Portal tabs & detail pages in Dark Myanmar mode at 2.0x scale
        await tester.tap(find.text(AppL10n.my.portalNavInvoices).last);
        await tester.pumpAndSettle();
        await expectAccessible(tester);

        final portalInvoiceList = find.byType(ListView).last;
        await tester.dragUntilVisible(
          find.text('INV-2026-0001').first,
          portalInvoiceList,
          const Offset(0, -200),
        );
        await tester.ensureVisible(find.text('INV-2026-0001').first);
        await tester.pumpAndSettle();
        await tester.tap(find.text('INV-2026-0001').first);
        await tester.pumpAndSettle();
        await expectAccessible(tester);

        final detailList = find.byType(ListView).last;
        await tester.dragUntilVisible(
          find.text('$_copperCableBurmese / $_copperCableSecondary'),
          detailList,
          const Offset(0, -250),
        );
        await tester.ensureVisible(find.text('$_copperCableBurmese / $_copperCableSecondary'));
        await tester.pumpAndSettle();
        expect(find.text('$_copperCableBurmese / $_copperCableSecondary'), findsOneWidget);
        await expectAccessible(tester);
        await tester.tap(find.byType(BackButton));
        await tester.pumpAndSettle();

        await tester.tap(find.text(AppL10n.my.portalNavReceipts).last);
        await tester.pumpAndSettle();
        await expectAccessible(tester);

        await tester.ensureVisible(find.text('RCP-2026-0001').first);
        await tester.pumpAndSettle();
        await tester.tap(find.text('RCP-2026-0001').first);
        await tester.pumpAndSettle();
        await expectAccessible(tester);
        await tester.tap(find.byType(BackButton));
        await tester.pumpAndSettle();

        await tester.tap(find.text(AppL10n.my.portalNavLoyalty).last);
        await tester.pumpAndSettle();
        await expectAccessible(tester);
      } finally {
        handle.dispose();
      }
    },
  );

  testWidgets(
    'Staff Mobile in Myanmar (MY) locale displays DEMO badge, bilingual Burmese catalog, Myanmar search equivalence & passes Light/Dark a11y at 2.0x scale',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final handle = tester.ensureSemantics();
      try {
        final authRepo = MockAuthRepository();
        final staffRepo = MockStaffRepository();
        final prefsRepo = MockPreferencesRepository();

        when(() => authRepo.restoreSession())
            .thenAnswer((_) async => _myanmarStaffSession(themeMode: AppThemePreference.light));
        when(
          () => prefsRepo.updateUserPreferences(themeMode: AppThemePreference.dark, locale: null),
        ).thenAnswer(
          (_) async =>
              const UserPreferences(themeMode: AppThemePreference.dark, locale: AppLocaleCode.my),
        );

        when(() => staffRepo.listBranches()).thenAnswer(
          (_) async => const [
            StaffBranch(
              id: 'b-1',
              code: 'MAIN',
              name: 'ပင်မဆိုင်ခွဲ',
              nameSecondary: 'Main Showroom',
              isDefault: true,
              isActive: true,
            ),
          ],
        );
        when(() => staffRepo.listCustomers(search: any(named: 'search'))).thenAnswer(
          (_) async => const [
            StaffCustomer(
              id: 'c-1',
              code: 'CUST-0001',
              name: _contractorBurmese,
              nameSecondary: _contractorSecondary,
              isWalkIn: false,
              isActive: true,
              outstandingArBalance: '0.0000',
            ),
          ],
        );
        when(() => staffRepo.listCategories()).thenAnswer((_) async => const []);
        when(() => staffRepo.getShopProfile()).thenAnswer((_) async => null);
        when(() => staffRepo.listProducts(search: any(named: 'search'))).thenAnswer(
          (_) async => const [
            StaffProduct(
              id: 'p-1',
              sku: 'DW-CBL-25',
              name: _copperCableBurmese,
              nameSecondary: _copperCableSecondary,
              baseUnitId: 'u-mtr',
              baseUnitCode: 'MTR',
              baseUnitAllowsDecimal: true,
              defaultSellingPrice: '1200.0000',
              averageCost: '950.0000',
              taxRate: '0.00',
              isActive: true,
            ),
            StaffProduct(
              id: 'p-2',
              sku: 'DW-DUWUN-01',
              name: _duwunShopBurmese,
              nameSecondary: 'Duwun Star Starter Kit',
              baseUnitId: 'u-pcs',
              baseUnitCode: 'PCS',
              baseUnitAllowsDecimal: false,
              defaultSellingPrice: '8500.0000',
              averageCost: '6000.0000',
              taxRate: '0.00',
              isActive: true,
            ),
          ],
        );
        when(
          () => staffRepo.calculateCart(
            branchId: any(named: 'branchId'),
            customerId: any(named: 'customerId'),
            items: any(named: 'items'),
          ),
        ).thenAnswer(
          (_) async => const CalculatedCartPreview(
            branchId: 'b-1',
            customerId: 'c-1',
            customerIsWalkIn: false,
            catalogSubtotal: '1200.0000',
            subtotal: '1200.0000',
            discountTotal: '0.0000',
            taxTotal: '0.0000',
            grandTotal: '1200.0000',
            effectiveDiscountPercent: '0.00',
            requiresDiscountOverride: false,
            lines: [
              CalculatedCartLine(
                productId: 'p-1',
                sku: 'DW-CBL-25',
                unitId: 'u-mtr',
                unitCode: 'MTR',
                descriptionSnapshot: '$_copperCableBurmese / $_copperCableSecondary',
                quantity: '1.0000',
                actualUnitPrice: '1200.0000',
                lineTotal: '1200.0000',
                availableBranchStock: '900.0000',
                hasSufficientStock: true,
              ),
            ],
          ),
        );
        when(
          () => staffRepo.listInventory(
            branchId: any(named: 'branchId'),
            search: any(named: 'search'),
            lowStockOnly: any(named: 'lowStockOnly'),
          ),
        ).thenAnswer(
          (_) async => const [
            InventoryBalanceItem(
              id: 'ib-1',
              branchId: 'b-1',
              branchCode: 'MAIN',
              branchName: 'ပင်မဆိုင်ခွဲ',
              branchNameSecondary: 'Main Showroom',
              productId: 'p-1',
              sku: 'DW-CBL-25',
              productName: _copperCableBurmese,
              productNameSecondary: _copperCableSecondary,
              baseUnitId: 'u-mtr',
              baseUnitCode: 'MTR',
              baseUnitAllowsDecimal: true,
              quantityOnHand: '45.0000',
              reservedQuantity: '0.0000',
              averageCost: '950.0000',
              reorderLevel: '180.0000',
              isLowStock: true,
            ),
          ],
        );
        when(() => staffRepo.listInvoices(status: any(named: 'status'))).thenAnswer(
          (_) async => const [
            StaffInvoiceSummary(
              id: 'inv-1',
              branchCode: 'MAIN',
              branchName: 'ပင်မဆိုင်ခွဲ',
              branchNameSecondary: 'Main Showroom',
              customerCode: 'CUST-0001',
              customerName: _contractorBurmese,
              customerNameSecondary: _contractorSecondary,
              invoiceNumber: 'INV-2026-0001',
              sourceType: 'LIVE_SALE',
              status: 'FINALIZED',
              issuedAt: '2026-11-20T10:00:00.000Z',
              grandTotal: '108000.0000',
              paidTotal: '108000.0000',
              outstandingAmount: '0.0000',
            ),
          ],
        );
        when(() => staffRepo.getInvoiceDetail('inv-1')).thenAnswer(
          (_) async => const StaffInvoiceDetail(
            id: 'inv-1',
            branchCode: 'MAIN',
            branchName: 'ပင်မဆိုင်ခွဲ',
            branchNameSecondary: 'Main Showroom',
            customerCode: 'CUST-0001',
            customerName: _contractorBurmese,
            customerNameSecondary: _contractorSecondary,
            invoiceNumber: 'INV-2026-0001',
            sourceType: 'LIVE_SALE',
            status: 'FINALIZED',
            issuedAt: '2026-11-20T10:00:00.000Z',
            subtotal: '108000.0000',
            discountTotal: '0.0000',
            taxTotal: '0.0000',
            grandTotal: '108000.0000',
            paidTotal: '108000.0000',
            outstandingAmount: '0.0000',
            items: [
              StaffInvoiceItem(
                id: 'item-1',
                descriptionSnapshot: '$_copperCableBurmese / $_copperCableSecondary',
                unitCode: 'MTR',
                quantity: '90.0000',
                actualUnitPrice: '1200.0000',
                discountAmount: '0.0000',
                taxAmount: '0.0000',
                lineTotal: '108000.0000',
              ),
            ],
          ),
        );
        when(() => staffRepo.listReceipts()).thenAnswer(
          (_) async => const [
            StaffReceiptSummary(
              id: 'rcp-1',
              paymentId: 'pay-1',
              paymentNumber: 'PAY-2026-0001',
              paymentMethod: 'CASH',
              paymentStatus: 'POSTED',
              branchCode: 'MAIN',
              branchNameSecondary: 'Main Showroom',
              customerCode: 'CUST-0001',
              customerName: _contractorBurmese,
              customerNameSecondary: _contractorSecondary,
              receiptNumber: 'RCP-2026-0001',
              issuedAt: '2026-11-20T10:05:00.000Z',
              amount: '108000.0000',
            ),
          ],
        );
        when(() => staffRepo.getReceiptDetail('rcp-1')).thenAnswer(
          (_) async => const StaffReceiptDetail(
            id: 'rcp-1',
            paymentId: 'pay-1',
            paymentNumber: 'PAY-2026-0001',
            paymentMethod: 'CASH',
            paymentStatus: 'POSTED',
            branchCode: 'MAIN',
            branchName: 'ပင်မဆိုင်ခွဲ',
            branchNameSecondary: 'Main Showroom',
            customerCode: 'CUST-0001',
            customerName: _contractorBurmese,
            customerNameSecondary: _contractorSecondary,
            tenantName: _duwunShopBurmese,
            tenantNameSecondary: _duwunShopPrimary,
            receiptNumber: 'RCP-2026-0001',
            issuedAt: '2026-11-20T10:05:00.000Z',
            amount: '108000.0000',
            defaultCurrency: 'MMK',
            currencyScale: 0,
            allocatedInvoices: [
              StaffReceiptAllocation(
                invoiceId: 'inv-1',
                invoiceNumber: 'INV-2026-0001',
                allocatedAmount: '108000.0000',
              ),
            ],
          ),
        );

        await tester.pumpWidget(
          ProviderScope(
            overrides: [
              authRepositoryProvider.overrideWithValue(authRepo),
              staffRepositoryProvider.overrideWithValue(staffRepo),
              preferencesRepositoryProvider.overrideWithValue(prefsRepo),
              tokenStorageProvider.overrideWithValue(InMemoryTokenStorage()),
              offlineQueueProvider.overrideWithValue(
                OfflineCheckoutQueue(prefsFactory: SharedPreferences.getInstance),
              ),
            ],
            child: const MediaQuery(
              data: MediaQueryData(textScaler: TextScaler.linear(2.0)),
              child: RetailErpApp(),
            ),
          ),
        );
        await tester.pumpAndSettle();

        // Workspace badge clearly separates duwun-star-demo from LIVE
        expect(find.text('DEMO'), findsOneWidget);
        expect(find.textContaining('duwun-star-demo'), findsOneWidget);
        await expectAccessible(tester);

        // Search using Burmese ဝ (\u101D) + င့် (\u103A\u1037) to match ၀ (\u1040) + င့် (\u1037\u103A)
        final posListView = find.descendant(
          of: find.byType(StaffPosScreen),
          matching: find.byType(ListView),
        );
        final searchField = find.descendant(
          of: find.byType(StaffPosScreen),
          matching: find.byType(TextFormField),
        );
        await tester.dragUntilVisible(searchField, posListView, const Offset(0, -250));
        await tester.pumpAndSettle();
        await tester.enterText(searchField, 'ဓူဝံကြယ် လျှပ်စစ်နှင့်');
        await tester.pumpAndSettle();

        expect(find.text('Duwun Star Starter Kit'), findsOneWidget);
        expect(find.text(_copperCableSecondary), findsNothing);

        // Clear search and add copper cable to cart, verifying SemanticsAction.tap is preserved
        await tester.tap(find.byTooltip(AppL10n.my.clearProductSearchTooltip));
        await tester.pumpAndSettle();

        final copperTitle = find.text(_copperCableBurmese).first;
        await tester.dragUntilVisible(copperTitle, posListView, const Offset(0, -200));
        await tester.ensureVisible(copperTitle);
        await tester.pumpAndSettle();
        expect(find.text(_copperCableSecondary), findsWidgets);

        final addCopperBtn = find.bySemanticsLabel(
          AppL10n.my.addToCartSemantic(_copperCableBurmese),
        );
        await tester.dragUntilVisible(addCopperBtn, posListView, const Offset(0, -150));
        await tester.ensureVisible(addCopperBtn);
        await tester.pumpAndSettle();
        expect(
          tester.getSemantics(addCopperBtn).getSemanticsData().hasAction(SemanticsAction.tap),
          isTrue,
        );
        await tester.tap(addCopperBtn);
        await tester.pumpAndSettle();
        final decreaseCopperBtn = find.byTooltip(
          AppL10n.my.decreaseQuantitySemantic(_copperCableBurmese),
        );
        await tester.dragUntilVisible(decreaseCopperBtn, posListView, const Offset(0, -200));
        await tester.ensureVisible(decreaseCopperBtn);
        await tester.pumpAndSettle();
        expect(decreaseCopperBtn, findsOneWidget);
        expect(
          find.byTooltip(AppL10n.my.increaseQuantitySemantic(_copperCableBurmese)),
          findsOneWidget,
        );
        expect(
          find.bySemanticsLabel(AppL10n.my.editQuantitySemantic(_copperCableBurmese, '1', 'MTR')),
          findsOneWidget,
        );
        await expectAccessible(tester);

        // Switch Staff Mobile to Dark Mode via PreferencesSheet and verify a11y
        await tester.tap(find.byTooltip(AppL10n.my.preferencesTooltip));
        await tester.pumpAndSettle();
        await tester.tap(find.text(AppL10n.my.themeDark));
        await tester.pumpAndSettle();
        await tester.tap(find.byTooltip(AppL10n.my.closeTooltip));
        await tester.pumpAndSettle();
        await expectAccessible(tester);

        // Stock tab + StockAdjustSheet in Myanmar Dark Mode
        await tester.tap(find.text(AppL10n.my.staffNavStock).last);
        await tester.pumpAndSettle();
        expect(find.text(AppL10n.my.statusLowStock), findsOneWidget);
        await expectAccessible(tester);

        await tester.dragUntilVisible(
          find.text(AppL10n.my.adjustStockLabel),
          find.byType(ListView).last,
          const Offset(0, -250),
        );
        await tester.ensureVisible(find.text(AppL10n.my.adjustStockLabel));
        await tester.pumpAndSettle();
        await tester.tap(find.text(AppL10n.my.adjustStockLabel));
        await tester.pumpAndSettle();
        await expectAccessible(tester);
        await tester.ensureVisible(find.text(AppL10n.my.cancelLabel));
        await tester.pumpAndSettle();
        await tester.tap(find.text(AppL10n.my.cancelLabel));
        await tester.pumpAndSettle();

        // Staff Invoices + Detail & Staff Receipts + Detail in Myanmar Dark Mode
        await tester.tap(find.text(AppL10n.my.staffNavInvoices).last);
        await tester.pumpAndSettle();
        await expectAccessible(tester);

        await tester.tap(find.text('INV-2026-0001').first);
        await tester.pumpAndSettle();
        await expectAccessible(tester);
        await tester.tap(find.byType(BackButton));
        await tester.pumpAndSettle();

        await tester.tap(find.text(AppL10n.my.staffNavReceipts).last);
        await tester.pumpAndSettle();
        await expectAccessible(tester);

        await tester.tap(find.text('RCP-2026-0001').first);
        await tester.pumpAndSettle();
        await expectAccessible(tester);
      } finally {
        handle.dispose();
      }
    },
  );

  for (final scenario in const [
    (locale: AppLocaleCode.en, scale: 1.15),
    (locale: AppLocaleCode.en, scale: 1.2),
    (locale: AppLocaleCode.my, scale: 1.15),
    (locale: AppLocaleCode.my, scale: 1.2),
  ]) {
    testWidgets(
      'Two-line AppBars on Portal & Staff shells do not overflow at ${scenario.scale}x in ${scenario.locale.apiValue}',
      (tester) async {
        tester.view.physicalSize = const Size(390, 844);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.reset);

        final handle = tester.ensureSemantics();
        try {
          // 1. Customer Portal two-line AppBar
          final portalAuthRepo = MockAuthRepository();
          final portalRepo = MockPortalRepository();
          final prefsRepo = MockPreferencesRepository();
          when(() => portalAuthRepo.restoreSession())
              .thenAnswer((_) async => _myanmarCustomerSession(locale: scenario.locale));
          when(() => portalRepo.getProfile()).thenAnswer(
            (_) async => PortalProfile(
              customerId: 'c-1',
              customerUserId: 'cu-1',
              tenantId: 't-demo',
              tenantSlug: 'duwun-star-demo',
              tenantName: _duwunShopBurmese,
              tenantNameSecondary: _duwunShopPrimary,
              defaultCurrency: 'MMK',
              currencyScale: 0,
              code: 'CUST-0001',
              name: _contractorBurmese,
              nameSecondary: _contractorSecondary,
              phone: '09400000001',
              creditLimit: '500000.0000',
              outstandingArBalance: '0.0000',
              loyaltyBalance: '0.0000',
              isActive: true,
              preferences: PortalPreferences(
                themeMode: AppThemePreference.light,
                locale: scenario.locale,
              ),
            ),
          );
          when(
            () => portalRepo.listInvoices(
              status: any(named: 'status'),
              unpaidOnly: any(named: 'unpaidOnly'),
              page: any(named: 'page'),
              limit: any(named: 'limit'),
            ),
          ).thenAnswer((_) async => const []);

          await tester.pumpWidget(
            ProviderScope(
              key: ValueKey<String>('portal-${scenario.locale.apiValue}-${scenario.scale}'),
              overrides: [
                authRepositoryProvider.overrideWithValue(portalAuthRepo),
                portalRepositoryProvider.overrideWithValue(portalRepo),
                preferencesRepositoryProvider.overrideWithValue(prefsRepo),
                tokenStorageProvider.overrideWithValue(InMemoryTokenStorage()),
                offlineQueueProvider.overrideWithValue(
                  OfflineCheckoutQueue(prefsFactory: SharedPreferences.getInstance),
                ),
              ],
              child: MediaQuery(
                data: MediaQueryData(textScaler: TextScaler.linear(scenario.scale)),
                child: const RetailErpApp(),
              ),
            ),
          );
          await tester.pumpAndSettle();
          expect(tester.takeException(), isNull);
          await expectAccessible(tester);

          // 2. Staff Mobile two-line AppBar
          final staffAuthRepo = MockAuthRepository();
          final staffRepo = MockStaffRepository();
          when(() => staffAuthRepo.restoreSession())
              .thenAnswer((_) async => _myanmarStaffSession(locale: scenario.locale));
          when(() => staffRepo.listBranches()).thenAnswer(
            (_) async => const [
              StaffBranch(
                id: 'b-1',
                code: 'MAIN',
                name: 'ပင်မဆိုင်ခွဲ',
                nameSecondary: 'Main Showroom',
                isDefault: true,
                isActive: true,
              ),
            ],
          );
          when(() => staffRepo.listCustomers(search: any(named: 'search'))).thenAnswer(
            (_) async => const [
              StaffCustomer(
                id: 'c-1',
                code: 'CUST-0001',
                name: _contractorBurmese,
                nameSecondary: _contractorSecondary,
                isWalkIn: false,
                isActive: true,
                outstandingArBalance: '0.0000',
              ),
            ],
          );
          when(() => staffRepo.listProducts(search: any(named: 'search')))
              .thenAnswer((_) async => const []);

          await tester.pumpWidget(
            ProviderScope(
              key: ValueKey<String>('staff-${scenario.locale.apiValue}-${scenario.scale}'),
              overrides: [
                authRepositoryProvider.overrideWithValue(staffAuthRepo),
                staffRepositoryProvider.overrideWithValue(staffRepo),
                preferencesRepositoryProvider.overrideWithValue(prefsRepo),
                tokenStorageProvider.overrideWithValue(InMemoryTokenStorage()),
                offlineQueueProvider.overrideWithValue(
                  OfflineCheckoutQueue(prefsFactory: SharedPreferences.getInstance),
                ),
              ],
              child: MediaQuery(
                data: MediaQueryData(textScaler: TextScaler.linear(scenario.scale)),
                child: const RetailErpApp(),
              ),
            ),
          );
          await tester.pumpAndSettle();
          expect(tester.takeException(), isNull);
          await expectAccessible(tester);
        } finally {
          handle.dispose();
        }
      },
    );
  }

  testWidgets('AppKeyValueRow enforces >= 1.55 line height for Myanmar script in EN mode', (
    tester,
  ) async {
    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.light(),
        home: const Scaffold(
          body: AppKeyValueRow(label: 'KBZPay', value: 'ဦးဇော်မင်း'),
        ),
      ),
    );
    final valueText = tester.widget<Text>(find.text('ဦးဇော်မင်း'));
    expect(valueText.style?.height, greaterThanOrEqualTo(1.55));
  });

  testWidgets('StaffShellScreen LIVE AppBar pill fits cleanly at 1.34x in MY with semantic cue', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);

    final handle = tester.ensureSemantics();
    try {
      final authRepo = MockAuthRepository();
      final staffRepo = MockStaffRepository();
      final prefsRepo = MockPreferencesRepository();
      when(() => authRepo.restoreSession()).thenAnswer(
        (_) async =>
            _myanmarStaffSession(locale: AppLocaleCode.my, workspaceMode: AppWorkspaceMode.live),
      );
      when(() => staffRepo.listBranches()).thenAnswer((_) async => const []);
      when(() => staffRepo.listCustomers(search: any(named: 'search')))
          .thenAnswer((_) async => const []);
      when(() => staffRepo.listCategories()).thenAnswer((_) async => const []);
      when(() => staffRepo.getShopProfile()).thenAnswer((_) async => null);
      when(() => staffRepo.listProducts(search: any(named: 'search')))
          .thenAnswer((_) async => const []);

      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            authRepositoryProvider.overrideWithValue(authRepo),
            staffRepositoryProvider.overrideWithValue(staffRepo),
            preferencesRepositoryProvider.overrideWithValue(prefsRepo),
            tokenStorageProvider.overrideWithValue(InMemoryTokenStorage()),
            offlineQueueProvider.overrideWithValue(
              OfflineCheckoutQueue(prefsFactory: SharedPreferences.getInstance),
            ),
          ],
          child: const MediaQuery(
            data: MediaQueryData(textScaler: TextScaler.linear(1.34)),
            child: RetailErpApp(),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      expect(find.bySemanticsLabel(AppL10n.my.workspaceLiveDesc), findsOneWidget);
      await expectAccessible(tester);
    } finally {
      handle.dispose();
    }
  });
}
