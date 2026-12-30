import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:mocktail/mocktail.dart';
import 'package:retail_erp_mobile/core/config/app_config.dart';
import 'package:retail_erp_mobile/core/di/core_providers.dart';
import 'package:retail_erp_mobile/core/format/document_share_formatter.dart';
import 'package:retail_erp_mobile/core/l10n/app_l10n.dart';
import 'package:retail_erp_mobile/core/security/shop_wallet_store.dart';
import 'package:retail_erp_mobile/core/security/token_storage.dart';
import 'package:retail_erp_mobile/core/theme/app_theme.dart';
import 'package:retail_erp_mobile/core/widgets/app_widgets.dart';
import 'package:retail_erp_mobile/features/auth/domain/auth_models.dart';
import 'package:retail_erp_mobile/features/auth/domain/auth_repository.dart';
import 'package:retail_erp_mobile/features/auth/presentation/auth_controller.dart';
import 'package:retail_erp_mobile/features/auth/presentation/login_screen.dart';
import 'package:retail_erp_mobile/features/portal/domain/portal_models.dart';
import 'package:retail_erp_mobile/features/portal/domain/portal_repository.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart' show VelaQrCodeCard;

import 'a11y_test_helper.dart';

class _MockAuthRepository extends Mock implements AuthRepository {}

class _MockPortalRepository extends Mock implements PortalRepository {}

AuthSession _sessionFor({
  required String tenantId,
  required String domainCode,
  required String shopName,
  required String customerId,
  required String customerCode,
  required String customerName,
  required String phone,
}) {
  return AuthSession(
    actorType: AppActorType.customer,
    audience: 'retail-erp:portal',
    user: AuthUser(id: 'cu-$domainCode', fullName: customerName, phone: phone),
    tenant: AuthTenant(
      id: tenantId,
      slug: domainCode.toLowerCase(),
      domainCode: domainCode,
      name: shopName,
      status: 'ACTIVE',
      defaultCurrency: 'MMK',
      currencyScale: 0,
      timezone: 'Asia/Yangon',
    ),
    customer: AuthCustomerSummary(
      id: customerId,
      code: customerCode,
      name: customerName,
      phone: phone,
    ),
  );
}

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues(<String, Object>{});
  });

  group('Vela Multi-Shop Wallet & White-Label Lock', () {
    testWidgets('supports signing into multiple shops (e.g. URBANCAFE) and switching via vault', (
      tester,
    ) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final storage = InMemoryTokenStorage();
      final authRepo = _MockAuthRepository();
      final urbanSession = _sessionFor(
        tenantId: 't-urban',
        domainCode: 'URBANCAFE',
        shopName: 'Urban Cafe',
        customerId: 'c-urban',
        customerCode: 'CUST-0099',
        customerName: 'Su Myat',
        phone: '09777777777',
      );
      when(() => authRepo.restoreSession()).thenAnswer((_) async => null);
      when(
        () =>
            authRepo.portalLogin(tenantCode: 'URBANCAFE', phone: '09777777777', passcode: '847291'),
      ).thenAnswer((_) async {
        await storage.writeTokens(accessToken: 'acc-urban', refreshToken: 'ref-urban');
        await storage.writeTokensForShop(
          tenantCode: 'URBANCAFE',
          accessToken: 'acc-urban',
          refreshToken: 'ref-urban',
        );
        return urbanSession;
      });

      final container = ProviderContainer(
        overrides: [
          authRepositoryProvider.overrideWithValue(authRepo),
          tokenStorageProvider.overrideWithValue(storage),
        ],
      );
      addTearDown(container.dispose);

      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: container,
          child: MaterialApp(
            theme: AppTheme.light(),
            supportedLocales: const <Locale>[Locale('en'), Locale('my')],
            localizationsDelegates: const <LocalizationsDelegate<dynamic>>[
              AppL10n.delegate,
              ...GlobalMaterialLocalizations.delegates,
            ],
            home: const LoginScreen(),
          ),
        ),
      );
      await tester.pumpAndSettle();

      await tester.enterText(find.byType(TextFormField).at(0), 'urbancafe');
      await tester.enterText(find.byType(TextFormField).at(1), '09777777777');
      await tester.enterText(find.byType(TextFormField).at(2), '847291');
      await tester.ensureVisible(find.text(AppL10n.en.signInCustomerPortal));
      await tester.tap(find.text(AppL10n.en.signInCustomerPortal));
      await tester.pumpAndSettle();

      verify(
        () =>
            authRepo.portalLogin(tenantCode: 'URBANCAFE', phone: '09777777777', passcode: '847291'),
      ).called(1);

      final wallet = container.read(shopWalletControllerProvider);
      expect(wallet.shops.map((s) => s.tenantCode), contains('URBANCAFE'));
      final savedTokens = await storage.readTokensForShop('URBANCAFE');
      expect(savedTokens?.accessToken, 'acc-urban');
    });

    testWidgets('white-label locked mode hides Shop Code field and enforces lockedTenantCode', (
      tester,
    ) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final authRepo = _MockAuthRepository();
      when(() => authRepo.restoreSession()).thenAnswer((_) async => null);
      when(
        () =>
            authRepo.portalLogin(tenantCode: 'DUWUNSTAR', phone: '09123456789', passcode: '847291'),
      ).thenAnswer(
        (_) async => _sessionFor(
          tenantId: 't-duwun',
          domainCode: 'DUWUNSTAR',
          shopName: 'Duwun Star',
          customerId: 'c-1',
          customerCode: 'CUST-0001',
          customerName: 'U Kyaw',
          phone: '09123456789',
        ),
      );

      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            appConfigProvider.overrideWithValue(
              const AppConfig(apiBaseUrl: 'https://api.example.com', lockedTenantCode: 'DUWUNSTAR'),
            ),
            authRepositoryProvider.overrideWithValue(authRepo),
            tokenStorageProvider.overrideWithValue(InMemoryTokenStorage()),
          ],
          child: MaterialApp(theme: AppTheme.light(), home: const LoginScreen()),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.byType(TextFormField), findsNWidgets(2));
      expect(find.text(AppL10n.en.shopCodeLabel), findsNothing);

      await tester.enterText(find.byType(TextFormField).at(0), '09123456789');
      await tester.enterText(find.byType(TextFormField).at(1), '847291');
      await tester.ensureVisible(find.text(AppL10n.en.signInCustomerPortal));
      await tester.tap(find.text(AppL10n.en.signInCustomerPortal));
      await tester.pumpAndSettle();

      verify(
        () =>
            authRepo.portalLogin(tenantCode: 'DUWUNSTAR', phone: '09123456789', passcode: '847291'),
      ).called(1);
    });
  });

  group('Store Compliance Sheets, Member Pass & Share Formatters', () {
    testWidgets('pre-login How to get access and Privacy & Legal sheets render and pass a11y', (
      tester,
    ) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);
      final handle = tester.ensureSemantics();
      try {
        final authRepo = _MockAuthRepository();
        when(() => authRepo.restoreSession()).thenAnswer((_) async => null);

        await tester.pumpWidget(
          ProviderScope(
            overrides: [
              appConfigProvider.overrideWithValue(
                const AppConfig(
                  apiBaseUrl: 'https://api.example.com',
                  privacyPolicyUrl: 'https://vela.example.com/privacy',
                  supportUrl: 'https://vela.example.com/support',
                ),
              ),
              authRepositoryProvider.overrideWithValue(authRepo),
              tokenStorageProvider.overrideWithValue(InMemoryTokenStorage()),
            ],
            child: MaterialApp(theme: AppTheme.light(), home: const LoginScreen()),
          ),
        );
        await tester.pumpAndSettle();

        final helpBtn = find.text(AppL10n.en.howToGetAccessLabel);
        await tester.ensureVisible(helpBtn);
        await tester.tap(helpBtn);
        await tester.pumpAndSettle();
        expect(find.text(AppL10n.en.howToGetAccessTitle), findsOneWidget);
        await expectAccessible(tester);
        await tester.tap(find.byTooltip(AppL10n.en.closeTooltip).last);
        await tester.pumpAndSettle();

        final privacyBtn = find.text(AppL10n.en.privacyAndLegalLabel);
        await tester.ensureVisible(privacyBtn);
        await tester.tap(privacyBtn);
        await tester.pumpAndSettle();
        expect(find.text(AppL10n.en.privacyAndLegalTitle), findsOneWidget);
        expect(find.text('https://vela.example.com/privacy'), findsOneWidget);
        expect(find.text('https://vela.example.com/support'), findsOneWidget);
        await expectAccessible(tester);
      } finally {
        handle.dispose();
      }
    });

    testWidgets('MemberPassSheet renders scannable QR code card and passes Dark Mode a11y', (
      tester,
    ) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      expect(VelaQrCodeCard.buildMemberQrPayload('CUST-0001'), 'vela://member/CUST-0001');
      expect(VelaQrCodeCard.buildMemberQrPayload('cust-၀၀၀၁'), 'vela://member/CUST-0001');

      const profile = PortalProfile(
        customerId: 'c-1',
        customerUserId: 'cu-1',
        tenantId: 't-1',
        tenantSlug: 'duwun-star',
        tenantName: 'Duwun Star Electronic Shop',
        tenantNameSecondary: 'ဓူဝံကြယ်',
        defaultCurrency: 'MMK',
        currencyScale: 0,
        code: 'CUST-0001',
        name: 'U Kyaw Min',
        phone: '09400000001',
        outstandingArBalance: '15000.00',
        loyaltyBalance: '420.0000',
        isActive: true,
      );

      final handle = tester.ensureSemantics();
      try {
        await tester.pumpWidget(
          MaterialApp(
            theme: AppTheme.dark(),
            home: const Scaffold(body: MemberPassSheet(profile: profile)),
          ),
        );
        await tester.pumpAndSettle();

        expect(find.byType(VelaQrCodeCard), findsOneWidget);
        final qrCard = tester.widget<VelaQrCodeCard>(find.byType(VelaQrCodeCard));
        expect(qrCard.data, 'vela://member/CUST-0001');
        expect(
          find.byWidgetPredicate((widget) => widget.runtimeType.toString() == 'QrImageView'),
          findsOneWidget,
        );
        final quietZone = tester.widget<Container>(
          find.byKey(const ValueKey<String>('vela_qr_quiet_zone')),
        );
        expect((quietZone.decoration! as BoxDecoration).color, const Color(0xFFFFFFFF));
        expect(find.text('CUST-0001'), findsOneWidget);
        expect(find.text('U Kyaw Min'), findsOneWidget);
        expect(find.text(AppL10n.en.memberPassCounterHint), findsOneWidget);
        await expectAccessible(tester);
      } finally {
        handle.dispose();
      }
    });

    testWidgets('self-service Deactivate Portal Access calls repository and clears tokens', (
      tester,
    ) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final storage = InMemoryTokenStorage();
      await storage.writeTokens(accessToken: 'acc-1', refreshToken: 'ref-1');
      await storage.writeTokensForShop(
        tenantCode: 'DUWUNSTAR',
        accessToken: 'acc-1',
        refreshToken: 'ref-1',
      );

      final authRepo = _MockAuthRepository();
      final portalRepo = _MockPortalRepository();
      final session = _sessionFor(
        tenantId: 't-duwun',
        domainCode: 'DUWUNSTAR',
        shopName: 'Duwun Star',
        customerId: 'c-1',
        customerCode: 'CUST-0001',
        customerName: 'U Kyaw Min',
        phone: '09400000001',
      );
      when(() => authRepo.restoreSession()).thenAnswer((_) async => session);
      when(
        () => portalRepo.deactivateOwnAccess(
          passcode: '847291',
          reason: any(named: 'reason'),
        ),
      ).thenAnswer((_) async {});

      final container = ProviderContainer(
        overrides: [
          authRepositoryProvider.overrideWithValue(authRepo),
          portalRepositoryProvider.overrideWithValue(portalRepo),
          tokenStorageProvider.overrideWithValue(storage),
        ],
      );
      addTearDown(container.dispose);
      await container.read(authControllerProvider.future);

      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: container,
          child: MaterialApp(
            theme: AppTheme.light(),
            home: Scaffold(
              body: Builder(
                builder: (context) => ElevatedButton(
                  onPressed: () => showDeactivateAccessSheet(context),
                  child: const Text('Open Deactivate'),
                ),
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      await tester.tap(find.text('Open Deactivate'));
      await tester.pumpAndSettle();

      await tester.enterText(find.byType(TextFormField), '၈၄၇၂၉၁');
      await tester.tap(find.text(AppL10n.en.deactivateAccessConfirmAction));
      await tester.pumpAndSettle();

      verify(
        () => portalRepo.deactivateOwnAccess(
          passcode: '847291',
          reason: any(named: 'reason'),
        ),
      ).called(1);
      expect(await storage.readTokens(), isNull);
      expect(await storage.readTokensForShop('DUWUNSTAR'), isNull);
      expect(container.read(authControllerProvider).asData?.value, isNull);
      expect(container.read(authActionNoticeProvider), AppL10n.en.deactivateAccessSuccessNotice);
    });

    test('formats clean bilingual receipt and invoice summaries for sharing', () {
      const invoice = PortalInvoiceDetail(
        id: 'inv-1',
        invoiceNumber: 'INV-2026-00042',
        sourceType: 'LIVE_SALE',
        status: 'FINALIZED',
        issuedAt: '2026-12-20T09:00:00.000Z',
        subtotal: '25000.00',
        discountTotal: '0.00',
        taxTotal: '0.00',
        grandTotal: '25000.00',
        paidTotal: '15000.00',
        creditedTotal: '0.00',
        returnedTotal: '0.00',
        outstandingAmount: '10000.00',
        items: <PortalInvoiceItem>[
          PortalInvoiceItem(
            id: 'item-1',
            descriptionSnapshot: 'LED Bulb 12W',
            quantity: '5.0000',
            unitPrice: '5000.00',
            discountAmount: '0.00',
            taxRate: '0.00',
            taxAmount: '0.00',
            lineTotal: '25000.00',
          ),
        ],
        discounts: <PortalInvoiceDiscount>[],
        allocations: <PortalInvoiceAllocation>[],
      );

      final summary = formatInvoiceSummaryForShare(
        detail: invoice,
        l10n: AppL10n.en,
        currency: 'MMK',
        scale: 0,
        shopName: 'Duwun Star',
      );
      expect(summary, contains('Duwun Star'));
      expect(summary, contains('INV-2026-00042'));
      expect(summary, contains('LED Bulb 12W (5)'));
      expect(summary, contains('10,000 MMK'));
    });
  });
}
