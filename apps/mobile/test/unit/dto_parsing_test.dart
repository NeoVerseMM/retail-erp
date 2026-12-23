import 'package:flutter_test/flutter_test.dart';
import 'package:retail_erp_mobile/core/preferences/preferences_models.dart';
import 'package:retail_erp_mobile/features/auth/domain/auth_models.dart';
import 'package:retail_erp_mobile/features/portal/domain/portal_models.dart';

void main() {
  group('DTO JSON parsing', () {
    test('parses customer auth session with domainCode and portalPreferences', () {
      final session = AuthSession.fromJson(<String, dynamic>{
        'actorType': 'CUSTOMER',
        'audience': 'retail-erp:portal',
        'user': <String, dynamic>{'id': 'cu-1', 'fullName': 'ဦးကျော်မင်း', 'phone': '09400000001'},
        'tenant': <String, dynamic>{
          'id': 't-1',
          'slug': 'duwun-star',
          'domainCode': 'DUWUNSTAR',
          'name': 'Duwun Star Electronic Shop',
          'nameSecondary': 'ဓူ၀ံကြယ် လျှပ်စစ်နှင့် အီလက်ထရောနစ် ပစ္စည်းဆိုင်',
          'status': 'ACTIVE',
          'defaultCurrency': 'MMK',
          'currencyScale': 0,
          'timezone': 'Asia/Yangon',
        },
        'customer': <String, dynamic>{
          'id': 'c-1',
          'code': 'CUST-001',
          'name': 'ဦးကျော်မင်း (လျှပ်စစ်ကန်ထရိုက်)',
          'nameSecondary': 'U Kyaw Min',
          'phone': '09400000001',
        },
        'portalPreferences': <String, dynamic>{
          'themeMode': 'LIGHT',
          'locale': 'MY',
          'updatedAt': '2026-11-21T10:00:00.000Z',
        },
      });

      expect(session.actorType, AppActorType.customer);
      expect(session.tenant?.domainCode, 'DUWUNSTAR');
      expect(session.tenant?.nameSecondary, 'ဓူ၀ံကြယ် လျှပ်စစ်နှင့် အီလက်ထရောနစ် ပစ္စည်းဆိုင်');
      expect(session.portalPreferences?.themeMode, AppThemePreference.light);
      expect(session.portalPreferences?.locale, AppLocaleCode.my);
      expect(session.customer?.nameSecondary, 'U Kyaw Min');
    });

    test('maps non-customer actorType values defensively to AppActorType.unknown', () {
      final staffSession = AuthSession.fromJson(<String, dynamic>{
        'actorType': 'STAFF',
        'audience': 'retail-erp:staff',
        'user': <String, dynamic>{'id': 'u-1', 'fullName': 'Owner', 'email': 'owner@duwunstar.com'},
      });
      final platformSession = AuthSession.fromJson(<String, dynamic>{
        'actorType': 'PLATFORM',
        'audience': 'retail-erp:platform',
        'user': <String, dynamic>{'id': 'p-1', 'fullName': 'Super Admin'},
      });

      expect(staffSession.actorType, AppActorType.unknown);
      expect(platformSession.actorType, AppActorType.unknown);
    });

    test('parses customer portal profile, invoice detail, receipt detail, and loyalty', () {
      final profile = PortalProfile.fromJson(<String, dynamic>{
        'customerId': 'c-1',
        'customerUserId': 'cu-1',
        'tenantId': 't-1',
        'tenantSlug': 'duwun-star',
        'tenantName': 'Duwun Star',
        'tenantNameSecondary': 'ဓူ၀ံကြယ် လျှပ်စစ်နှင့် အီလက်ထရောနစ် ပစ္စည်းဆိုင်',
        'defaultCurrency': 'MMK',
        'currencyScale': 0,
        'code': 'CUST-001',
        'name': 'ဦးကျော်မင်း (လျှပ်စစ်ကန်ထရိုက်)',
        'nameSecondary': 'U Kyaw Min (Electrical Contractor)',
        'phone': '09400000001',
        'outstandingArBalance': '125000.0000',
        'loyaltyBalance': '340.0000',
        'isActive': true,
        'preferences': <String, dynamic>{
          'themeMode': 'DARK',
          'locale': 'MY',
          'updatedAt': '2026-11-21T10:00:00.000Z',
        },
      });
      expect(profile.outstandingArBalance, '125000.0000');
      expect(profile.tenantNameSecondary, 'ဓူ၀ံကြယ် လျှပ်စစ်နှင့် အီလက်ထရောနစ် ပစ္စည်းဆိုင်');
      expect(profile.nameSecondary, 'U Kyaw Min (Electrical Contractor)');
      expect(profile.preferences?.themeMode, AppThemePreference.dark);
      expect(profile.preferences?.locale, AppLocaleCode.my);

      final invoice = PortalInvoiceDetail.fromJson(<String, dynamic>{
        'id': 'inv-1',
        'invoiceNumber': 'INV-2026-0001',
        'sourceType': 'LIVE_SALE',
        'status': 'FINALIZED',
        'issuedAt': '2026-11-20T10:00:00.000Z',
        'subtotal': '50000.0000',
        'discountTotal': '0.0000',
        'taxTotal': '0.0000',
        'grandTotal': '50000.0000',
        'paidTotal': '20000.0000',
        'creditedTotal': '0.0000',
        'returnedTotal': '0.0000',
        'outstandingAmount': '30000.0000',
        'items': <Map<String, dynamic>>[
          <String, dynamic>{
            'id': 'line-1',
            'descriptionSnapshot':
                'ကြေးကြိုး ၂.၅ မီလီ (90m ခွေ) / 2.5mm Pure Copper Cable (90m Roll)',
            'quantity': '10.0000',
            'unitPrice': '5000.0000',
            'discountAmount': '0.0000',
            'taxRate': '0.00',
            'taxAmount': '0.0000',
            'lineTotal': '50000.0000',
          },
        ],
      });
      expect(invoice.displayNumber, 'INV-2026-0001');
      expect(
        invoice.items.single.descriptionSnapshot,
        'ကြေးကြိုး ၂.၅ မီလီ (90m ခွေ) / 2.5mm Pure Copper Cable (90m Roll)',
      );

      final loyalty = PortalLoyaltySummary.fromJson(<String, dynamic>{
        'currentBalance': '340.0000',
        'lifetimeEarned': '500.0000',
        'lifetimeRedeemed': '160.0000',
        'transactions': <Map<String, dynamic>>[
          <String, dynamic>{
            'id': 'ltx-1',
            'txType': 'EARN',
            'pointsDelta': '50.0000',
            'balanceAfter': '340.0000',
            'referenceType': 'INVOICE',
            'createdAt': '2026-11-20T10:00:00.000Z',
          },
        ],
        'meta': <String, dynamic>{'totalItems': 1},
      });
      expect(loyalty.transactions.single.pointsDelta, '50.0000');

      final portalReceipt = PortalReceiptDetail.fromJson(<String, dynamic>{
        'id': 'prcp-1',
        'paymentId': 'pay-1',
        'receiptNumber': 'RCP-1',
        'paymentNumber': 'PAY-1',
        'paymentMethod': 'BANK_TRANSFER',
        'paymentMethodLabel': 'AYA Pay',
        'paymentStatus': 'POSTED',
        'amount': '25000.0000',
        'issuedAt': '2026-11-23T08:00:00.000Z',
        'unallocatedAmount': '0.0000',
        'shopTagline': 'Duwun Tagline',
        'kbzPayPhone': '09777111222',
      });
      expect(portalReceipt.shopTagline, 'Duwun Tagline');
      expect(portalReceipt.kbzPayPhone, '09777111222');
      expect(portalReceipt.wavePayPhone, isNull);
      expect(portalReceipt.paymentMethodLabel, 'AYA Pay');
      expect(portalReceipt.resolvePaymentMethodDisplay((code) => 'Fallback:$code'), 'AYA Pay');

      final defaultLabelAllocation = PortalInvoiceAllocation.fromJson(<String, dynamic>{
        'id': 'alloc-1',
        'paymentId': 'pay-2',
        'paymentNumber': 'PAY-2',
        'paymentMethod': 'KPAY',
        'paymentMethodLabel': '   ',
        'allocatedAmount': '1000.00',
        'paidAt': '2026-11-23T08:00:00.000Z',
      });
      expect(
        defaultLabelAllocation.resolvePaymentMethodDisplay((code) => 'Localized:$code'),
        'Localized:KPAY',
      );

      final page1Meta = PortalPageMeta.fromJson(<String, dynamic>{
        'page': 1,
        'limit': 25,
        'totalItems': 42,
        'totalPages': 2,
        'hasNextPage': true,
      });
      expect(page1Meta.page, 1);
      expect(page1Meta.totalItems, 42);
      expect(page1Meta.totalPages, 2);
      expect(page1Meta.hasMore, isTrue);

      final page2Meta = PortalPageMeta.fromJson(<String, dynamic>{
        'page': 2,
        'limit': 25,
        'totalItems': 42,
        'totalPages': 2,
        'hasNextPage': false,
      });
      expect(page2Meta.hasMore, isFalse);
    });

    test(
      'parses PortalInvoiceDetail discounts, dueAt, creditedTotal, and returnedTotal cleanly',
      () {
        final detail = PortalInvoiceDetail.fromJson(<String, dynamic>{
          'id': 'inv-fin-1',
          'invoiceNumber': 'INV-2026-0088',
          'sourceType': 'LIVE_SALE',
          'status': 'FINALIZED',
          'issuedAt': '2026-11-20T10:00:00.000Z',
          'dueAt': '2026-12-20T00:00:00.000Z',
          'subtotal': '200000.0000',
          'discountTotal': '25000.0000',
          'taxTotal': '0.0000',
          'grandTotal': '175000.0000',
          'paidTotal': '100000.0000',
          'creditedTotal': '15000.0000',
          'returnedTotal': '20000.0000',
          'outstandingAmount': '40000.0000',
          'discounts': <Map<String, dynamic>>[
            <String, dynamic>{
              'id': 'disc-1',
              'discountType': 'PERCENTAGE',
              'discountValue': '10.00',
              'computedAmount': '20000.0000',
              'reason': 'Contractor VIP 10%',
            },
            <String, dynamic>{
              'id': 'disc-2',
              'discountType': 'FIXED',
              'discountValue': '5000.0000',
              'computedAmount': '5000.0000',
              'reason': null,
            },
          ],
        });

        expect(detail.dueAt, '2026-12-20T00:00:00.000Z');
        expect(detail.creditedTotal, '15000.0000');
        expect(detail.returnedTotal, '20000.0000');
        expect(detail.outstandingAmount, '40000.0000');
        expect(detail.discounts, hasLength(2));
        expect(detail.discounts[0].id, 'disc-1');
        expect(detail.discounts[0].discountType, 'PERCENTAGE');
        expect(detail.discounts[0].discountValue, '10.00');
        expect(detail.discounts[0].computedAmount, '20000.0000');
        expect(detail.discounts[0].reason, 'Contractor VIP 10%');
        expect(detail.discounts[1].id, 'disc-2');
        expect(detail.discounts[1].discountType, 'FIXED');
        expect(detail.discounts[1].discountValue, '5000.0000');
        expect(detail.discounts[1].computedAmount, '5000.0000');
        expect(detail.discounts[1].reason, isNull);

        // Missing discounts defaults to empty list for backwards compatibility.
        final withoutDiscounts = PortalInvoiceDetail.fromJson(<String, dynamic>{
          'id': 'inv-no-disc',
          'sourceType': 'LIVE_SALE',
          'status': 'FINALIZED',
          'issuedAt': '2026-11-20T10:00:00.000Z',
        });
        expect(withoutDiscounts.discounts, isEmpty);
      },
    );

    test('parses PortalReceiptDetail with all 11 branding and wallet fields', () {
      final receipt = PortalReceiptDetail.fromJson(<String, dynamic>{
        'id': 'prcp-full',
        'paymentId': 'pay-full',
        'receiptNumber': 'RCP-2026-0099',
        'paymentNumber': 'PAY-2026-0099',
        'paymentMethod': 'BANK_TRANSFER',
        'paymentMethodLabel': 'KBZPay',
        'paymentStatus': 'POSTED',
        'amount': '75000.0000',
        'issuedAt': '2026-11-23T08:00:00.000Z',
        'referenceNo': 'TXN-889900',
        'unallocatedAmount': '5000.0000',
        'tenantName': 'Duwun Star Electronic Shop',
        'tenantNameSecondary': 'ဓူ၀ံကြယ် လျှပ်စစ်နှင့် အီလက်ထရောနစ် ပစ္စည်းဆိုင်',
        'shopTagline': 'Trusted Electrical & Lighting Partner',
        'shopPhone': '09777000111',
        'shopAddress': 'No. 123, Bogyoke Road, Yangon',
        'receiptHeaderNote': 'Official Digital Receipt',
        'footerNote': 'Thank you for shopping with Duwun Star.',
        'kbzPayPhone': '09777111222',
        'kbzPayName': 'Duwun Star Official',
        'wavePayPhone': '09444555666',
        'wavePayName': 'Duwun Star Wave',
      });

      expect(receipt.referenceNo, 'TXN-889900');
      expect(receipt.unallocatedAmount, '5000.0000');
      expect(receipt.tenantName, 'Duwun Star Electronic Shop');
      expect(receipt.tenantNameSecondary, 'ဓူ၀ံကြယ် လျှပ်စစ်နှင့် အီလက်ထရောနစ် ပစ္စည်းဆိုင်');
      expect(receipt.shopTagline, 'Trusted Electrical & Lighting Partner');
      expect(receipt.shopPhone, '09777000111');
      expect(receipt.shopAddress, 'No. 123, Bogyoke Road, Yangon');
      expect(receipt.receiptHeaderNote, 'Official Digital Receipt');
      expect(receipt.footerNote, 'Thank you for shopping with Duwun Star.');
      expect(receipt.kbzPayPhone, '09777111222');
      expect(receipt.kbzPayName, 'Duwun Star Official');
      expect(receipt.wavePayPhone, '09444555666');
      expect(receipt.wavePayName, 'Duwun Star Wave');
    });
  });
}
