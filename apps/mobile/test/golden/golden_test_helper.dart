import 'dart:convert';

import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:mocktail/mocktail.dart';
import 'package:retail_erp_mobile/app.dart';
import 'package:retail_erp_mobile/core/di/core_providers.dart';
import 'package:retail_erp_mobile/core/logging/app_logger.dart';
import 'package:retail_erp_mobile/core/preferences/preferences_models.dart';
import 'package:retail_erp_mobile/core/preferences/preferences_repository.dart';
import 'package:retail_erp_mobile/core/security/token_storage.dart';
import 'package:retail_erp_mobile/features/auth/domain/auth_models.dart';
import 'package:retail_erp_mobile/features/auth/domain/auth_repository.dart';
import 'package:retail_erp_mobile/features/portal/domain/portal_models.dart';
import 'package:retail_erp_mobile/features/portal/domain/portal_repository.dart';

class GoldenMockAuthRepository extends Mock implements AuthRepository {}

class GoldenMockPortalRepository extends Mock implements PortalRepository {}

class GoldenMockPreferencesRepository extends Mock implements PreferencesRepository {}

class _FixedGoldenLogEntriesNotifier extends AppLogEntriesNotifier {
  _FixedGoldenLogEntriesNotifier(this._fixedEntries);

  final List<AppLogEntry> _fixedEntries;

  @override
  List<AppLogEntry> build() => _fixedEntries;
}

const String goldenShopEn = 'Duwun Star Electronic Shop';
const String goldenShopMy = 'ဓူ၀ံကြယ် လျှပ်စစ်နှင့် အီလက်ထရောနစ် ပစ္စည်းဆိုင်';
const String goldenCustomerEn = 'U Kyaw Min';
const String goldenCustomerMy = 'ဦးကျော်မင်း (လျှပ်စစ်ကန်ထရိုက်)';
const String goldenItemEn = '2.5mm Pure Copper Cable (90m Roll)';
const String goldenItemMy = 'ကြေးကြိုး ၂.၅ မီလီ (90m ခွေ)';

bool _fontsLoaded = false;

/// Loads bundled OFL `Inter`, `NotoSansMyanmar`, and Flutter `MaterialIcons`
/// fonts from `rootBundle` so golden screenshots render real glyphs instead of
/// Ahem fallback blocks.
Future<void> loadGoldenFonts() async {
  if (_fontsLoaded) {
    return;
  }
  _fontsLoaded = true;

  final interLoader = FontLoader('Inter')
    ..addFont(rootBundle.load('assets/fonts/inter/Inter-Regular.ttf'))
    ..addFont(rootBundle.load('assets/fonts/inter/Inter-Medium.ttf'))
    ..addFont(rootBundle.load('assets/fonts/inter/Inter-SemiBold.ttf'))
    ..addFont(rootBundle.load('assets/fonts/inter/Inter-Bold.ttf'));
  await interLoader.load();

  final myanmarLoader = FontLoader('NotoSansMyanmar')
    ..addFont(rootBundle.load('assets/fonts/noto_sans_myanmar/NotoSansMyanmar-Regular.ttf'))
    ..addFont(rootBundle.load('assets/fonts/noto_sans_myanmar/NotoSansMyanmar-Medium.ttf'))
    ..addFont(rootBundle.load('assets/fonts/noto_sans_myanmar/NotoSansMyanmar-SemiBold.ttf'))
    ..addFont(rootBundle.load('assets/fonts/noto_sans_myanmar/NotoSansMyanmar-Bold.ttf'));
  await myanmarLoader.load();

  try {
    final manifestJson = await rootBundle.loadString('FontManifest.json');
    final manifest = jsonDecode(manifestJson) as List<dynamic>;
    for (final entry in manifest.whereType<Map<String, dynamic>>()) {
      final family = entry['family'] as String?;
      final fonts = entry['fonts'] as List<dynamic>?;
      if (family == null || fonts == null || family == 'Inter' || family == 'NotoSansMyanmar') {
        continue;
      }
      final loader = FontLoader(family);
      for (final fontEntry in fonts.whereType<Map<String, dynamic>>()) {
        final asset = fontEntry['asset'] as String?;
        if (asset != null) {
          loader.addFont(rootBundle.load(asset));
        }
      }
      await loader.load();
    }
  } catch (_) {
    // Non-fatal if FontManifest is absent in minimal test bundles.
  }
}

AuthSession buildGoldenSession({
  required AppThemePreference themeMode,
  required AppLocaleCode locale,
}) {
  return AuthSession(
    actorType: AppActorType.customer,
    audience: 'retail-erp:portal',
    user: AuthUser(
      id: 'cu-golden',
      fullName: locale == AppLocaleCode.my ? goldenCustomerMy : goldenCustomerEn,
      phone: '09400000001',
    ),
    tenant: AuthTenant(
      id: 't-duwun',
      slug: 'duwun-star',
      domainCode: 'DUWUNSTAR',
      name: locale == AppLocaleCode.my ? goldenShopMy : goldenShopEn,
      nameSecondary: locale == AppLocaleCode.my ? goldenShopEn : goldenShopMy,
      status: 'ACTIVE',
      defaultCurrency: 'MMK',
      currencyScale: 0,
      timezone: 'Asia/Yangon',
    ),
    customer: AuthCustomerSummary(
      id: 'c-1',
      code: 'CUST-0001',
      name: locale == AppLocaleCode.my ? goldenCustomerMy : goldenCustomerEn,
      nameSecondary: locale == AppLocaleCode.my ? goldenCustomerEn : goldenCustomerMy,
      phone: '09400000001',
    ),
    portalPreferences: PortalPreferences(themeMode: themeMode, locale: locale),
  );
}

void stubGoldenPortalData(
  GoldenMockAuthRepository authRepo,
  GoldenMockPortalRepository portalRepo,
  GoldenMockPreferencesRepository prefsRepo, {
  required AppThemePreference themeMode,
  required AppLocaleCode locale,
}) {
  when(() => authRepo.restoreSession())
      .thenAnswer((_) async => buildGoldenSession(themeMode: themeMode, locale: locale));
  when(
    () => prefsRepo.updatePortalPreferences(
      themeMode: any(named: 'themeMode'),
      locale: any(named: 'locale'),
    ),
  ).thenAnswer((invocation) async {
    return PortalPreferences(
      themeMode: (invocation.namedArguments[#themeMode] as AppThemePreference?) ?? themeMode,
      locale: (invocation.namedArguments[#locale] as AppLocaleCode?) ?? locale,
    );
  });

  when(() => portalRepo.getProfile()).thenAnswer(
    (_) async => PortalProfile(
      customerId: 'c-1',
      customerUserId: 'cu-golden',
      tenantId: 't-duwun',
      tenantSlug: 'duwun-star',
      tenantName: locale == AppLocaleCode.my ? goldenShopMy : goldenShopEn,
      tenantNameSecondary: locale == AppLocaleCode.my ? goldenShopEn : goldenShopMy,
      defaultCurrency: 'MMK',
      currencyScale: 0,
      code: 'CUST-0001',
      name: locale == AppLocaleCode.my ? goldenCustomerMy : goldenCustomerEn,
      nameSecondary: locale == AppLocaleCode.my ? goldenCustomerEn : goldenCustomerMy,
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
      PortalInvoiceSummary(
        id: 'inv-2',
        invoiceNumber: 'INV-2026-0002',
        sourceType: 'LIVE_SALE',
        status: 'FINALIZED',
        issuedAt: '2026-11-18T14:30:00.000Z',
        subtotal: '80000.0000',
        discountTotal: '0.0000',
        taxTotal: '0.0000',
        grandTotal: '80000.0000',
        paidTotal: '80000.0000',
        creditedTotal: '0.0000',
        returnedTotal: '0.0000',
        outstandingAmount: '0.0000',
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
      notes: 'Deliver to main site gate',
      items: <PortalInvoiceItem>[
        PortalInvoiceItem(
          id: 'item-1',
          descriptionSnapshot: '$goldenItemMy / $goldenItemEn',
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
        paymentMethod: 'BANK_TRANSFER',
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
      paymentMethod: 'BANK_TRANSFER',
      paymentStatus: 'POSTED',
      amount: '50000.0000',
      issuedAt: '2026-11-19T09:00:00.000Z',
      unallocatedAmount: '0.0000',
      tenantName: goldenShopEn,
      tenantNameSecondary: goldenShopMy,
      shopPhone: '09777000111',
      shopAddress: 'Yangon Main Road',
      kbzPayPhone: '09777111222',
      kbzPayName: 'Duwun Official',
      receiptHeaderNote: 'Official Digital Payment Receipt',
      footerNote: 'Thank you for your business.',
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

Widget buildGoldenApp(
  GoldenMockAuthRepository authRepo,
  GoldenMockPortalRepository portalRepo,
  GoldenMockPreferencesRepository prefsRepo, {
  Key? scopeKey,
  List<AppLogEntry>? fixedLogEntries,
}) {
  return ProviderScope(
    key: scopeKey,
    overrides: [
      authRepositoryProvider.overrideWithValue(authRepo),
      portalRepositoryProvider.overrideWithValue(portalRepo),
      preferencesRepositoryProvider.overrideWithValue(prefsRepo),
      tokenStorageProvider.overrideWithValue(InMemoryTokenStorage()),
      if (fixedLogEntries != null)
        appLogEntriesProvider.overrideWith(() => _FixedGoldenLogEntriesNotifier(fixedLogEntries)),
    ],
    child: const RetailErpApp(),
  );
}
