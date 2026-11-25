import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:mocktail/mocktail.dart';
import 'package:retail_erp_mobile/app.dart';
import 'package:retail_erp_mobile/core/di/core_providers.dart';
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
      (_) async => const [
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
      ],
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
}
