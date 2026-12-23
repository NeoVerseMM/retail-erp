import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:mocktail/mocktail.dart';
import 'package:retail_erp_mobile/app.dart';
import 'package:retail_erp_mobile/core/di/core_providers.dart';
import 'package:retail_erp_mobile/core/format/date_formatter.dart';
import 'package:retail_erp_mobile/core/l10n/app_l10n.dart';
import 'package:retail_erp_mobile/core/preferences/preferences_models.dart';
import 'package:retail_erp_mobile/core/router/app_router.dart';
import 'package:retail_erp_mobile/core/security/token_storage.dart';
import 'package:retail_erp_mobile/features/auth/domain/auth_models.dart';
import 'package:retail_erp_mobile/features/auth/domain/auth_repository.dart';
import 'package:retail_erp_mobile/features/portal/domain/portal_models.dart';
import 'package:retail_erp_mobile/features/portal/domain/portal_repository.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'a11y_test_helper.dart';

class MockAuthRepository extends Mock implements AuthRepository {}

class MockPortalRepository extends Mock implements PortalRepository {}

AuthSession _customerSession() => const AuthSession(
  actorType: AppActorType.customer,
  audience: 'retail-erp:portal',
  user: AuthUser(id: 'cu-1', fullName: 'Min Aung', phone: '09123456789'),
  tenant: AuthTenant(
    id: 't-1',
    slug: 'duwun-star',
    domainCode: 'DUWUNSTAR',
    name: 'Demo Electronics',
    status: 'ACTIVE',
    defaultCurrency: 'MMK',
    currencyScale: 0,
    timezone: 'Asia/Yangon',
  ),
  customer: AuthCustomerSummary(
    id: 'c-1',
    code: 'CUST-001',
    name: 'Min Aung',
    phone: '09123456789',
  ),
);

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues(<String, Object>{});
  });

  void stubPortal(MockAuthRepository authRepo, MockPortalRepository portalRepo) {
    when(() => authRepo.restoreSession()).thenAnswer((_) async => _customerSession());
    when(() => portalRepo.getProfile()).thenAnswer(
      (_) async => const PortalProfile(
        customerId: 'c-1',
        customerUserId: 'cu-1',
        tenantId: 't-1',
        tenantSlug: 'demo-shop',
        tenantName: 'Demo Electronics',
        defaultCurrency: 'MMK',
        currencyScale: 0,
        code: 'CUST-001',
        name: 'Min Aung',
        phone: '09123456789',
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
      (_) async => const PortalPaginatedList<PortalInvoiceSummary>.singlePage([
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
        items: [
          PortalInvoiceItem(
            id: 'item-1',
            descriptionSnapshot: 'LED Panel 24W',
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
      (_) async => const PortalPaginatedList<PortalReceiptSummary>.singlePage([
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
        allocations: [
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
  }

  Widget buildApp(
    MockAuthRepository authRepo,
    MockPortalRepository portalRepo, {
    double textScale = 1.0,
  }) {
    return ProviderScope(
      overrides: [
        authRepositoryProvider.overrideWithValue(authRepo),
        portalRepositoryProvider.overrideWithValue(portalRepo),
        tokenStorageProvider.overrideWithValue(InMemoryTokenStorage()),
      ],
      child: MediaQuery(
        data: MediaQueryData(textScaler: TextScaler.linear(textScale)),
        child: const RetailErpApp(),
      ),
    );
  }

  testWidgets(
    'customer portal navigates Overview -> Invoices -> Receipts -> Loyalty & blocks staff routes',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final authRepo = MockAuthRepository();
      final portalRepo = MockPortalRepository();
      stubPortal(authRepo, portalRepo);

      // Pure redirect check enforces customer-only mobile boundary.
      expect(
        redirectForAuthState(AsyncData<AuthSession?>(_customerSession()), '/staff/pos'),
        '/portal',
      );
      expect(
        redirectForAuthState(
          const AsyncData<AuthSession?>(
            AuthSession(
              actorType: AppActorType.unknown,
              audience: 'retail-erp:staff',
              user: AuthUser(id: 'u-1', fullName: 'Staff'),
            ),
          ),
          '/portal',
        ),
        '/login',
      );

      await tester.pumpWidget(buildApp(authRepo, portalRepo));
      await tester.pumpAndSettle();

      expect(find.text('Demo Electronics'), findsOneWidget);
      expect(find.text('125,000 MMK'), findsWidgets);
      expect(find.text('INV-2026-0001'), findsOneWidget);

      // Switch to Invoices tab and open detail.
      await tester.tap(find.text('Invoices').last);
      await tester.pumpAndSettle();
      await tester.tap(find.text('INV-2026-0001').first);
      await tester.pumpAndSettle();
      expect(find.text('LED Panel 24W'), findsOneWidget);

      // Navigate back and check Receipts -> Detail.
      await tester.pageBack();
      await tester.pumpAndSettle();
      await tester.tap(find.text('Receipts').last);
      await tester.pumpAndSettle();
      expect(find.text('RCP-2026-0001'), findsOneWidget);
      await tester.tap(find.text('RCP-2026-0001').first);
      await tester.pumpAndSettle();
      expect(find.text('Allocated Invoices'), findsOneWidget);

      // Navigate back and check Loyalty tab.
      await tester.pageBack();
      await tester.pumpAndSettle();
      await tester.tap(find.text('Loyalty').last);
      await tester.pumpAndSettle();
      expect(find.text('Available Loyalty Balance'), findsOneWidget);
    },
  );

  testWidgets('all customer portal tabs & details pass a11y at 2.0x scale in light and dark modes', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    addTearDown(tester.platformDispatcher.clearPlatformBrightnessTestValue);
    final handle = tester.ensureSemantics();
    try {
      final authRepo = MockAuthRepository();
      final portalRepo = MockPortalRepository();
      stubPortal(authRepo, portalRepo);

      tester.platformDispatcher.platformBrightnessTestValue = Brightness.light;
      await tester.pumpWidget(buildApp(authRepo, portalRepo, textScale: 2.0));
      await tester.pumpAndSettle();
      await expectAccessible(tester);

      // Dark mode across Overview, Invoices, Invoice Detail, Receipts, Receipt Detail, and Loyalty.
      tester.platformDispatcher.platformBrightnessTestValue = Brightness.dark;
      await tester.pumpAndSettle();
      await expectAccessible(tester);

      await tester.tap(find.text('Invoices').last);
      await tester.pumpAndSettle();
      await expectAccessible(tester);

      await tester.tap(find.text('INV-2026-0001').first);
      await tester.pumpAndSettle();
      await expectAccessible(tester);

      await tester.pageBack();
      await tester.pumpAndSettle();

      await tester.tap(find.text('Receipts').last);
      await tester.pumpAndSettle();
      await expectAccessible(tester);

      await tester.tap(find.text('RCP-2026-0001').first);
      await tester.pumpAndSettle();
      await expectAccessible(tester);

      await tester.pageBack();
      await tester.pumpAndSettle();

      await tester.tap(find.text('Loyalty').last);
      await tester.pumpAndSettle();
      await expectAccessible(tester);
    } finally {
      handle.dispose();
    }
  });

  testWidgets(
    'Overview renders Balance Due Hero -> 1-tap Review Invoices & deduplicated enriched Receipt Detail',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);
      addTearDown(tester.platformDispatcher.clearPlatformBrightnessTestValue);
      final handle = tester.ensureSemantics();
      try {
        final authRepo = MockAuthRepository();
        final portalRepo = MockPortalRepository();
        stubPortal(authRepo, portalRepo);
        when(() => portalRepo.getReceiptDetail('rcp-1')).thenAnswer(
          (_) async => const PortalReceiptDetail(
            id: 'rcp-1',
            paymentId: 'pay-1',
            receiptNumber: 'RCP-2026-0001',
            paymentNumber: 'PAY-2026-0001',
            paymentMethod: 'BANK_TRANSFER',
            paymentStatus: 'POSTED',
            amount: '50000.0000',
            issuedAt: '2026-11-19T09:00:00.000Z',
            unallocatedAmount: '0.0000',
            tenantName: 'Demo Electronics',
            tenantNameSecondary: 'ဓူဝံကြယ်',
            shopTagline: 'ဓူဝံကြယ်',
            shopPhone: '09777000111',
            shopAddress: 'Yangon Main Road',
            kbzPayPhone: '09777111222',
            kbzPayName: 'Duwun Official',
            wavePayPhone: '09444555666',
            receiptHeaderNote: 'Official Digital Payment Receipt',
            footerNote: 'Thank you for your business.',
          ),
        );

        tester.platformDispatcher.platformBrightnessTestValue = Brightness.light;
        await tester.pumpWidget(buildApp(authRepo, portalRepo, textScale: 2.0));
        await tester.pumpAndSettle();

        expect(find.text('Balance Due'), findsOneWidget);
        expect(find.text('Review Unpaid Invoices'), findsOneWidget);
        expect(find.text('500,000 MMK'), findsOneWidget);
        await expectAccessible(tester);

        await tester.tap(find.text('Review Unpaid Invoices'));
        await tester.pumpAndSettle();
        expect(find.text('INV-2026-0001'), findsOneWidget);

        await tester.tap(find.text('Receipts').last);
        await tester.pumpAndSettle();
        await tester.tap(find.text('RCP-2026-0001').first);
        await tester.pumpAndSettle();

        tester.platformDispatcher.platformBrightnessTestValue = Brightness.dark;
        await tester.pumpAndSettle();

        expect(find.text('KBZPay / WavePay / Bank'), findsOneWidget);
        expect(find.text('09777000111'), findsOneWidget);
        expect(find.textContaining('Yangon Main Road'), findsOneWidget);
        expect(find.text('09777111222 (Duwun Official)'), findsOneWidget);
        expect(find.text('09444555666'), findsOneWidget);
        expect(find.text('Official Digital Payment Receipt'), findsOneWidget);
        expect(find.text('Thank you for your business.'), findsOneWidget);
        // shopTagline matching tenantNameSecondary must NOT appear twice.
        expect(find.text('ဓူဝံကြယ်'), findsOneWidget);
        await expectAccessible(tester);
      } finally {
        handle.dispose();
      }
    },
  );

  testWidgets(
    'Customer Portal screens render localized Title Case badges and zero raw enum leaks across Invoices, Receipts, and Loyalty',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final authRepo = MockAuthRepository();
      final portalRepo = MockPortalRepository();
      stubPortal(authRepo, portalRepo);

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
          paidTotal: '75000.0000',
          creditedTotal: '0.0000',
          returnedTotal: '0.0000',
          outstandingAmount: '50000.0000',
          items: [
            PortalInvoiceItem(
              id: 'item-1',
              descriptionSnapshot: 'LED Panel 24W',
              quantity: '5.0000',
              unitPrice: '25000.0000',
              discountAmount: '0.0000',
              taxRate: '0.00',
              taxAmount: '0.0000',
              lineTotal: '125000.0000',
            ),
          ],
          allocations: [
            PortalInvoiceAllocation(
              id: 'alloc-1',
              paymentId: 'pay-1',
              paymentNumber: 'PAY-2026-0001',
              paymentMethod: 'BANK_TRANSFER',
              allocatedAmount: '50000.0000',
              paidAt: '2026-11-20T11:00:00.000Z',
            ),
            PortalInvoiceAllocation(
              id: 'alloc-2',
              paymentId: 'pay-2',
              paymentNumber: 'PAY-2026-0002',
              paymentMethod: 'LOYALTY',
              allocatedAmount: '25000.0000',
              paidAt: '2026-11-20T12:00:00.000Z',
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
        (_) async => const PortalPaginatedList<PortalReceiptSummary>.singlePage([
          PortalReceiptSummary(
            id: 'rcp-1',
            paymentId: 'pay-1',
            receiptNumber: 'RCP-2026-0001',
            paymentNumber: 'PAY-2026-0001',
            paymentMethod: 'LOYALTY',
            paymentStatus: 'POSTED',
            amount: '25000.0000',
            issuedAt: '2026-11-19T09:00:00.000Z',
          ),
          PortalReceiptSummary(
            id: 'rcp-2',
            paymentId: 'pay-2',
            receiptNumber: 'RCP-2026-0002',
            paymentNumber: 'PAY-2026-0002',
            paymentMethod: 'CREDIT_NOTE',
            paymentStatus: 'REVERSED',
            amount: '10000.0000',
            issuedAt: '2026-11-19T10:00:00.000Z',
          ),
        ]),
      );
      when(
        () => portalRepo.getLoyalty(
          page: any(named: 'page'),
          limit: any(named: 'limit'),
        ),
      ).thenAnswer(
        (_) async => const PortalLoyaltySummary(
          currentBalance: '290.0000',
          lifetimeEarned: '500.0000',
          lifetimeRedeemed: '210.0000',
          totalItems: 2,
          transactions: [
            PortalLoyaltyTransaction(
              id: 'ltx-1',
              txType: 'REVERSE',
              pointsDelta: '-50.0000',
              balanceAfter: '290.0000',
              referenceType: 'PAYMENT_ALLOCATION',
              createdAt: '2026-11-20T12:00:00.000Z',
            ),
            PortalLoyaltyTransaction(
              id: 'ltx-2',
              txType: 'EXPIRE',
              pointsDelta: '-10.0000',
              balanceAfter: '340.0000',
              referenceType: 'EXPIRY_SWEEP',
              createdAt: '2026-11-18T10:00:00.000Z',
            ),
          ],
        ),
      );

      await tester.pumpWidget(buildApp(authRepo, portalRepo));
      await tester.pumpAndSettle();

      // Overview: Title Case badge, never ALL-CAPS.
      expect(find.text('Finalized'), findsOneWidget);
      expect(find.text('FINALIZED'), findsNothing);

      // Invoices list: localized sourceType (Live Sale), never raw LIVE_SALE.
      await tester.tap(find.text('Invoices').last);
      await tester.pumpAndSettle();
      expect(find.textContaining('Live Sale'), findsOneWidget);
      expect(find.textContaining('LIVE_SALE'), findsNothing);
      expect(find.text('FINALIZED'), findsNothing);

      // Invoice detail: payment history localizes BANK_TRANSFER and LOYALTY.
      await tester.tap(find.text('INV-2026-0001').first);
      await tester.pumpAndSettle();
      expect(find.textContaining('KBZPay / WavePay / Bank'), findsOneWidget);
      expect(find.textContaining('Loyalty Points'), findsOneWidget);
      expect(find.textContaining('BANK_TRANSFER'), findsNothing);
      expect(find.textContaining('LOYALTY'), findsNothing);

      await tester.pageBack();
      await tester.pumpAndSettle();

      // Receipts list: localized LOYALTY & CREDIT_NOTE + dedicated icons + Title Case status.
      await tester.tap(find.text('Receipts').last);
      await tester.pumpAndSettle();
      expect(find.textContaining('Loyalty Points'), findsOneWidget);
      expect(find.textContaining('Shop Credit'), findsOneWidget);
      expect(find.text('Posted'), findsOneWidget);
      expect(find.text('Reversed'), findsOneWidget);
      expect(find.byIcon(Icons.stars_outlined), findsWidgets);
      expect(find.byIcon(Icons.account_balance_wallet_outlined), findsOneWidget);
      expect(find.text('POSTED'), findsNothing);
      expect(find.text('REVERSED'), findsNothing);
      expect(find.textContaining('CREDIT_NOTE'), findsNothing);

      // Loyalty tab: Prisma REVERSE & PAYMENT_ALLOCATION & EXPIRY_SWEEP localized.
      await tester.tap(find.text('Loyalty').last);
      await tester.pumpAndSettle();
      expect(find.text('Reversal'), findsOneWidget);
      expect(find.textContaining('Payment Allocation'), findsOneWidget);
      expect(find.text('Expired'), findsOneWidget);
      expect(find.textContaining('Points Expiry'), findsOneWidget);
      expect(find.text('REVERSE'), findsNothing);
      expect(find.textContaining('PAYMENT_ALLOCATION'), findsNothing);
      expect(find.textContaining('EXPIRY_SWEEP'), findsNothing);
    },
  );

  testWidgets(
    'PortalInvoiceDetailScreen renders dueAt, creditedTotal, returnedTotal, and discounts cleanly in EN & MY at 2.0x scale',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);
      addTearDown(tester.platformDispatcher.clearPlatformBrightnessTestValue);
      final handle = tester.ensureSemantics();
      try {
        for (final locale in const <AppLocaleCode>[AppLocaleCode.en, AppLocaleCode.my]) {
          final l10n = AppL10n.forLocale(locale);
          final authRepo = MockAuthRepository();
          final portalRepo = MockPortalRepository();
          stubPortal(authRepo, portalRepo);

          when(() => authRepo.restoreSession()).thenAnswer(
            (_) async => AuthSession(
              actorType: AppActorType.customer,
              audience: 'retail-erp:portal',
              user: const AuthUser(id: 'cu-1', fullName: 'Min Aung', phone: '09123456789'),
              tenant: const AuthTenant(
                id: 't-1',
                slug: 'duwun-star',
                domainCode: 'DUWUNSTAR',
                name: 'Demo Electronics',
                status: 'ACTIVE',
                defaultCurrency: 'MMK',
                currencyScale: 0,
                timezone: 'Asia/Yangon',
              ),
              customer: const AuthCustomerSummary(
                id: 'c-1',
                code: 'CUST-001',
                name: 'Min Aung',
                phone: '09123456789',
              ),
              portalPreferences: PortalPreferences(
                themeMode: AppThemePreference.light,
                locale: locale,
              ),
            ),
          );
          when(() => portalRepo.getProfile()).thenAnswer(
            (_) async => PortalProfile(
              customerId: 'c-1',
              customerUserId: 'cu-1',
              tenantId: 't-1',
              tenantSlug: 'demo-shop',
              tenantName: 'Demo Electronics',
              defaultCurrency: 'MMK',
              currencyScale: 0,
              code: 'CUST-001',
              name: 'Min Aung',
              phone: '09123456789',
              creditLimit: '500000.0000',
              outstandingArBalance: '40000.0000',
              loyaltyBalance: '340.0000',
              isActive: true,
              preferences: PortalPreferences(themeMode: AppThemePreference.light, locale: locale),
            ),
          );
          when(() => portalRepo.getInvoiceDetail('inv-1')).thenAnswer(
            (_) async => const PortalInvoiceDetail(
              id: 'inv-1',
              invoiceNumber: 'INV-2026-0001',
              sourceType: 'LIVE_SALE',
              status: 'FINALIZED',
              issuedAt: '2026-11-20T10:00:00.000Z',
              dueAt: '2026-12-20T00:00:00.000Z',
              subtotal: '200000.0000',
              discountTotal: '25000.0000',
              taxTotal: '0.0000',
              grandTotal: '175000.0000',
              paidTotal: '100000.0000',
              creditedTotal: '15000.0000',
              returnedTotal: '20000.0000',
              outstandingAmount: '40000.0000',
              items: <PortalInvoiceItem>[
                PortalInvoiceItem(
                  id: 'item-1',
                  descriptionSnapshot: 'LED Panel 24W',
                  quantity: '8.0000',
                  unitPrice: '25000.0000',
                  discountAmount: '0.0000',
                  taxRate: '0.00',
                  taxAmount: '0.0000',
                  lineTotal: '200000.0000',
                ),
              ],
              discounts: <PortalInvoiceDiscount>[
                PortalInvoiceDiscount(
                  id: 'disc-1',
                  discountType: 'PERCENTAGE',
                  discountValue: '10.00',
                  computedAmount: '20000.0000',
                  reason: 'ဖောက်သည်အထူး လျှော့ဈေး',
                ),
                PortalInvoiceDiscount(
                  id: 'disc-2',
                  discountType: 'FIXED',
                  discountValue: '5000.0000',
                  computedAmount: '5000.0000',
                  reason: 'Bulk cable bundle',
                ),
              ],
            ),
          );

          tester.platformDispatcher.platformBrightnessTestValue = locale == AppLocaleCode.my
              ? Brightness.dark
              : Brightness.light;
          await tester.pumpWidget(
            ProviderScope(
              key: ValueKey<String>('inv-detail-financials-${locale.apiValue}'),
              overrides: [
                authRepositoryProvider.overrideWithValue(authRepo),
                portalRepositoryProvider.overrideWithValue(portalRepo),
                tokenStorageProvider.overrideWithValue(InMemoryTokenStorage()),
              ],
              child: const MediaQuery(
                data: MediaQueryData(textScaler: TextScaler.linear(2.0)),
                child: RetailErpApp(),
              ),
            ),
          );
          await tester.pumpAndSettle();

          await tester.tap(find.text(l10n.portalNavInvoices).last);
          await tester.pumpAndSettle();
          await tester.tap(find.text('INV-2026-0001').first);
          await tester.pumpAndSettle();

          final expectedDue =
              '${l10n.dueDateLabel} ${DateFormatter.formatDate('2026-12-20T00:00:00.000Z')}';
          expect(find.text(expectedDue), findsOneWidget);

          final detailList = find.byType(ListView).first;
          await tester.dragUntilVisible(
            find.text(l10n.creditedTotalLabel),
            detailList,
            const Offset(0, -180),
          );
          await tester.pumpAndSettle();
          expect(find.text(l10n.creditedTotalLabel), findsOneWidget);
          expect(find.text('15,000 MMK'), findsOneWidget);

          await tester.dragUntilVisible(
            find.text(l10n.returnedTotalLabel),
            detailList,
            const Offset(0, -180),
          );
          await tester.pumpAndSettle();
          expect(find.text(l10n.returnedTotalLabel), findsOneWidget);
          expect(find.text('20,000 MMK'), findsWidgets);

          await tester.dragUntilVisible(
            find.text(l10n.discountsTitle),
            detailList,
            const Offset(0, -240),
          );
          await tester.pumpAndSettle();
          expect(find.text(l10n.discountsTitle), findsOneWidget);
          expect(find.text('${l10n.discountTypeLabel('PERCENTAGE')} (10%)'), findsOneWidget);
          expect(find.text('ဖောက်သည်အထူး လျှော့ဈေး'), findsOneWidget);
          expect(find.text(l10n.discountTypeLabel('FIXED')), findsOneWidget);
          expect(find.text('Bulk cable bundle'), findsOneWidget);
          expect(find.text('5,000 MMK'), findsOneWidget);
          expect(find.text('PERCENTAGE'), findsNothing);
          expect(find.text('FIXED'), findsNothing);
          await expectAccessible(tester);
        }
      } finally {
        handle.dispose();
      }
    },
  );
}
