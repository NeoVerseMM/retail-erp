import 'package:flutter_test/flutter_test.dart';
import 'package:retail_erp_mobile/core/preferences/preferences_models.dart';
import 'package:retail_erp_mobile/features/auth/domain/auth_models.dart';
import 'package:retail_erp_mobile/features/portal/domain/portal_models.dart';
import 'package:retail_erp_mobile/features/staff/domain/staff_models.dart';

void main() {
  group('DTO JSON parsing', () {
    test('parses staff auth session with tenant, workspaceMode, preferences, and memberships', () {
      final session = AuthSession.fromJson(<String, dynamic>{
        'actorType': 'STAFF',
        'audience': 'retail-erp:staff',
        'requiresTenantSelection': false,
        'user': <String, dynamic>{'id': 'u-1', 'fullName': 'Kyaw Thu', 'email': 'owner@shop.test'},
        'tenant': <String, dynamic>{
          'id': 't-1',
          'slug': 'duwun-star-demo',
          'name': 'Duwun Star — Demo Workspace',
          'nameSecondary': 'ဓူ၀ံကြယ် လျှပ်စစ်နှင့် အီလက်ထရောနစ် ပစ္စည်းဆိုင်',
          'status': 'ACTIVE',
          'workspaceMode': 'DEMO',
          'organizationGroupSlug': 'duwun-star',
          'defaultCurrency': 'MMK',
          'currencyScale': 0,
          'timezone': 'Asia/Yangon',
        },
        'permissions': <String>['sales.create', 'inventory.adjust'],
        'preferences': <String, dynamic>{
          'navigationLayout': 'TILES',
          'themeMode': 'DARK',
          'locale': 'MY',
          'tableDensity': 'COMPACT',
          'defaultWorkspaceMode': 'DEMO',
          'sidebarCollapsed': true,
          'updatedAt': '2026-11-21T10:00:00.000Z',
        },
        'memberships': <Map<String, dynamic>>[
          <String, dynamic>{
            'membershipId': 'm-1',
            'tenantId': 't-1',
            'tenantSlug': 'duwun-star-demo',
            'tenantName': 'Duwun Star — Demo Workspace',
            'tenantNameSecondary': 'ဓူ၀ံကြယ် လျှပ်စစ်နှင့် အီလက်ထရောနစ် ပစ္စည်းဆိုင်',
            'tenantStatus': 'ACTIVE',
            'workspaceMode': 'DEMO',
            'organizationGroupSlug': 'duwun-star',
            'defaultCurrency': 'MMK',
            'currencyScale': 0,
            'timezone': 'Asia/Yangon',
            'isOwner': true,
            'status': 'ACTIVE',
          },
        ],
      });

      expect(session.actorType, AppActorType.staff);
      expect(session.tenant?.defaultCurrency, 'MMK');
      expect(session.tenant?.workspaceMode, AppWorkspaceMode.demo);
      expect(session.tenant?.organizationGroupSlug, 'duwun-star');
      expect(session.tenant?.nameSecondary, 'ဓူ၀ံကြယ် လျှပ်စစ်နှင့် အီလက်ထရောနစ် ပစ္စည်းဆိုင်');
      expect(session.preferences?.themeMode, AppThemePreference.dark);
      expect(session.preferences?.locale, AppLocaleCode.my);
      expect(session.preferences?.defaultWorkspaceMode, AppWorkspaceMode.demo);
      expect(session.hasPermission('sales.create'), isTrue);
      expect(session.hasPermission('expenses.void'), isFalse);
      expect(session.memberships, hasLength(1));
      expect(session.memberships.single.workspaceMode, AppWorkspaceMode.demo);
      expect(
        session.memberships.single.tenantNameSecondary,
        'ဓူ၀ံကြယ် လျှပ်စစ်နှင့် အီလက်ထရောနစ် ပစ္စည်းဆိုင်',
      );
    });

    test('parses customer auth session with portalPreferences', () {
      final session = AuthSession.fromJson(<String, dynamic>{
        'actorType': 'CUSTOMER',
        'audience': 'retail-erp:portal',
        'requiresTenantSelection': false,
        'user': <String, dynamic>{'id': 'cu-1', 'fullName': 'ဦးကျော်မင်း', 'phone': '09400000001'},
        'tenant': <String, dynamic>{
          'id': 't-1',
          'slug': 'duwun-star-demo',
          'name': 'Duwun Star',
          'nameSecondary': 'ဓူ၀ံကြယ် လျှပ်စစ်နှင့် အီလက်ထရောနစ် ပစ္စည်းဆိုင်',
          'status': 'ACTIVE',
          'workspaceMode': 'DEMO',
          'organizationGroupSlug': 'duwun-star',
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
      expect(session.portalPreferences?.themeMode, AppThemePreference.light);
      expect(session.portalPreferences?.locale, AppLocaleCode.my);
      expect(session.customer?.nameSecondary, 'U Kyaw Min');
    });

    test('parses customer portal profile with nameSecondary and preferences', () {
      final profile = PortalProfile.fromJson(<String, dynamic>{
        'customerId': 'c-1',
        'customerUserId': 'cu-1',
        'tenantId': 't-1',
        'tenantSlug': 'duwun-star-demo',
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
    });

    test('parses bilingual master data DTOs (Product, Category, Unit, Customer, Branch, Invoice, Receipt)', () {
      final branch = StaffBranch.fromJson(<String, dynamic>{
        'id': 'b-1',
        'code': 'MAIN',
        'name': 'Main Showroom',
        'nameSecondary': 'ပင်မဆိုင်ခွဲ',
        'isDefault': true,
        'isActive': true,
      });
      expect(branch.nameSecondary, 'ပင်မဆိုင်ခွဲ');

      final category = StaffCategory.fromJson(<String, dynamic>{
        'id': 'cat-1',
        'tenantId': 't-1',
        'name': 'ဝါယာနှင့် ကေဘယ်ကြိုးများ',
        'nameSecondary': 'Wires & Cables',
        'isActive': true,
      });
      expect(category.nameSecondary, 'Wires & Cables');

      final unit = StaffUnit.fromJson(<String, dynamic>{
        'id': 'unit-1',
        'tenantId': 't-1',
        'code': 'MTR',
        'name': 'မီတာ',
        'nameSecondary': 'Meter',
        'allowsDecimal': true,
      });
      expect(unit.nameSecondary, 'Meter');
      expect(unit.allowsDecimal, isTrue);

      final product = StaffProduct.fromJson(<String, dynamic>{
        'id': 'p-1',
        'sku': 'DW-CBL-25',
        'name': 'ကြေးကြိုး ၂.၅ မီလီ (90m ခွေ)',
        'nameSecondary': '2.5mm Pure Copper Cable (90m Roll)',
        'baseUnitId': 'unit-1',
        'baseUnitCode': 'MTR',
        'baseUnitName': 'မီတာ',
        'baseUnitAllowsDecimal': true,
        'defaultSellingPrice': '1200.0000',
        'averageCost': '950.0000',
        'taxRate': '0.00',
        'isActive': true,
      });
      expect(product.nameSecondary, '2.5mm Pure Copper Cable (90m Roll)');
      expect(product.baseUnitName, 'မီတာ');

      final customer = StaffCustomer.fromJson(<String, dynamic>{
        'id': 'c-1',
        'code': 'CUST-001',
        'name': 'ဦးကျော်မင်း',
        'nameSecondary': 'U Kyaw Min',
        'isWalkIn': false,
        'isActive': true,
        'outstandingArBalance': '45000.0000',
      });
      expect(customer.nameSecondary, 'U Kyaw Min');

      final invBalance = InventoryBalanceItem.fromJson(<String, dynamic>{
        'id': 'ib-1',
        'branchId': 'b-1',
        'branchCode': 'MAIN',
        'branchName': 'Main Showroom',
        'branchNameSecondary': 'ပင်မဆိုင်ခွဲ',
        'productId': 'p-1',
        'sku': 'DW-CBL-25',
        'productName': 'ကြေးကြိုး ၂.၅ မီလီ (90m ခွေ)',
        'productNameSecondary': '2.5mm Pure Copper Cable (90m Roll)',
        'baseUnitId': 'unit-1',
        'baseUnitCode': 'MTR',
        'baseUnitAllowsDecimal': true,
        'quantityOnHand': '50.0000',
        'reservedQuantity': '0.0000',
        'averageCost': '950.0000',
        'reorderLevel': '180.0000',
        'isLowStock': true,
      });
      expect(invBalance.productNameSecondary, '2.5mm Pure Copper Cable (90m Roll)');
      expect(invBalance.branchNameSecondary, 'ပင်မဆိုင်ခွဲ');

      final staffInvoice = StaffInvoiceDetail.fromJson(<String, dynamic>{
        'id': 'inv-1',
        'branchCode': 'MAIN',
        'branchName': 'Main Showroom',
        'branchNameSecondary': 'ပင်မဆိုင်ခွဲ',
        'customerCode': 'CUST-001',
        'customerName': 'ဦးကျော်မင်း',
        'customerNameSecondary': 'U Kyaw Min',
        'invoiceNumber': 'INV-2026-0001',
        'sourceType': 'LIVE_SALE',
        'status': 'FINALIZED',
        'issuedAt': '2026-11-20T10:00:00.000Z',
        'subtotal': '12000.0000',
        'discountTotal': '0.0000',
        'taxTotal': '0.0000',
        'grandTotal': '12000.0000',
        'paidTotal': '12000.0000',
        'outstandingAmount': '0.0000',
      });
      expect(staffInvoice.customerNameSecondary, 'U Kyaw Min');
      expect(staffInvoice.branchNameSecondary, 'ပင်မဆိုင်ခွဲ');

      final staffReceipt = StaffReceiptDetail.fromJson(<String, dynamic>{
        'id': 'rcp-1',
        'paymentId': 'pay-1',
        'paymentNumber': 'PAY-2026-0001',
        'paymentMethod': 'CASH',
        'paymentStatus': 'POSTED',
        'branchCode': 'MAIN',
        'branchName': 'Main Showroom',
        'branchNameSecondary': 'ပင်မဆိုင်ခွဲ',
        'customerCode': 'CUST-001',
        'customerName': 'ဦးကျော်မင်း',
        'customerNameSecondary': 'U Kyaw Min',
        'tenantName': 'Duwun Star',
        'tenantNameSecondary': 'ဓူ၀ံကြယ် လျှပ်စစ်နှင့် အီလက်ထရောနစ် ပစ္စည်းဆိုင်',
        'receiptNumber': 'RCP-2026-0001',
        'issuedAt': '2026-11-20T10:05:00.000Z',
        'amount': '12000.0000',
        'defaultCurrency': 'MMK',
        'currencyScale': 0,
      });
      expect(staffReceipt.customerNameSecondary, 'U Kyaw Min');
      expect(staffReceipt.tenantNameSecondary, 'ဓူ၀ံကြယ် လျှပ်စစ်နှင့် အီလက်ထရောနစ် ပစ္စည်းဆိုင်');
    });

    test('parses staff cart calculate and checkout payloads', () {
      final preview = CalculatedCartPreview.fromJson(<String, dynamic>{
        'branchId': 'b-1',
        'customerId': 'c-1',
        'customerIsWalkIn': true,
        'catalogSubtotal': '15000.0000',
        'subtotal': '15000.0000',
        'discountTotal': '0.0000',
        'taxTotal': '0.0000',
        'grandTotal': '15000.0000',
        'effectiveDiscountPercent': '0.00',
        'requiresDiscountOverride': false,
        'lines': <Map<String, dynamic>>[
          <String, dynamic>{
            'productId': 'p-1',
            'sku': 'LED-9W',
            'unitId': 'u-pcs',
            'unitCode': 'PCS',
            'descriptionSnapshot': 'LED Bulb 9W',
            'quantity': '3.0000',
            'actualUnitPrice': '5000.0000',
            'lineTotal': '15000.0000',
            'availableBranchStock': '25.0000',
            'hasSufficientStock': true,
          },
        ],
      });
      expect(preview.grandTotal, '15000.0000');
      expect(preview.lines.single.hasSufficientStock, isTrue);

      final checkout = StaffCheckoutResponse.fromJson(<String, dynamic>{
        'sale': <String, dynamic>{'saleNumber': 'SAL-2026-0001'},
        'invoice': <String, dynamic>{
          'id': 'inv-9',
          'branchCode': 'MAIN',
          'branchName': 'Main Shop',
          'customerCode': 'WALKIN',
          'customerName': 'Walk-In Customer',
          'sourceType': 'LIVE_SALE',
          'status': 'FINALIZED',
          'issuedAt': '2026-11-20T11:00:00.000Z',
          'grandTotal': '15000.0000',
          'paidTotal': '15000.0000',
          'outstandingAmount': '0.0000',
        },
      });
      expect(checkout.saleNumber, 'SAL-2026-0001');
      expect(checkout.invoice.status, 'FINALIZED');
    });

    test('parses StaffShopProfile, StaffProduct categoryId & enriched receipt fields', () {
      final shop = StaffShopProfile.fromJson(<String, dynamic>{
        'tenantId': 't-duwun',
        'slug': 'duwun-star-demo',
        'name': 'Duwun Star Demo',
        'nameSecondary': 'ဓူဝံကြယ် လျှပ်စစ်နှင့် အီလက်ထရောနစ် ပစ္စည်းဆိုင်',
        'workspaceMode': 'DEMO',
        'defaultCurrency': 'MMK',
        'currencyScale': 0,
        'timezone': 'Asia/Yangon',
        'tagline': 'Trusted Wholesale Electrical Supplier',
        'phone': '09777000111',
        'address': 'No. 42, Hlaing Township, Yangon',
        'kbzPayPhone': '09777111222',
        'kbzPayName': 'U Zaw Min',
        'wavePayPhone': '09444555666',
        'wavePayName': 'Daw Aye Aye',
        'receiptHeaderNote': 'Thank you for shopping with Duwun Star!',
        'receiptFooterNote': 'Goods sold can be exchanged within 7 days.',
      });
      expect(shop.hasKbzPay, isTrue);
      expect(shop.hasWavePay, isTrue);
      expect(shop.hasWalletReceiver, isTrue);
      expect(shop.tagline, 'Trusted Wholesale Electrical Supplier');

      final partialShop = StaffShopProfile.fromJson(<String, dynamic>{
        'tenantId': 't-min',
        'slug': 'min-shop',
        'name': 'Minimal Shop',
      });
      expect(partialShop.hasWalletReceiver, isFalse);
      expect(partialShop.workspaceMode, 'LIVE');

      final product = StaffProduct.fromJson(<String, dynamic>{
        'id': 'prod-c1',
        'sku': 'DW-25',
        'name': '2.5mm Copper Cable',
        'categoryId': 'cat-cables',
        'categoryName': 'Cables',
        'baseUnitId': 'u-roll',
        'baseUnitCode': 'ROLL',
        'baseUnitAllowsDecimal': false,
        'defaultSellingPrice': '85000.0000',
        'averageCost': '72000.0000',
        'taxRate': '0.00',
        'isActive': true,
      });
      expect(product.categoryId, 'cat-cables');
      expect(product.categoryName, 'Cables');

      final staffReceipt = StaffReceiptDetail.fromJson(<String, dynamic>{
        'id': 'rcp-9',
        'paymentId': 'pay-9',
        'paymentNumber': 'PAY-9',
        'paymentMethod': 'BANK_TRANSFER',
        'paymentStatus': 'POSTED',
        'branchCode': 'MAIN',
        'branchName': 'Main Showroom',
        'branchAddress': 'Branch No. 1, Yangon',
        'branchPhone': '09111222333',
        'customerCode': 'CUST-1',
        'customerName': 'U Kyaw Min',
        'customerPhone': '09400000001',
        'tenantName': 'Duwun Star Demo',
        'tenantNameSecondary': 'ဓူဝံကြယ်',
        'receiptNumber': 'RCP-9',
        'issuedAt': '2026-11-23T08:00:00.000Z',
        'amount': '50000.0000',
        'shopTagline': 'ဓူဝံကြယ်',
        'shopPhone': '09777000111',
        'shopAddress': 'Yangon',
        'kbzPayPhone': '09777111222',
        'kbzPayName': 'U Zaw Min',
        'wavePayPhone': '09444555666',
        'wavePayName': 'Daw Aye Aye',
        'receiptHeaderNote': 'Wholesale Official Receipt',
      });
      expect(staffReceipt.shopPhone, '09777000111');
      expect(staffReceipt.kbzPayPhone, '09777111222');
      expect(staffReceipt.branchAddress, 'Branch No. 1, Yangon');

      final portalReceipt = PortalReceiptDetail.fromJson(<String, dynamic>{
        'id': 'prcp-1',
        'paymentId': 'pay-1',
        'receiptNumber': 'RCP-1',
        'paymentNumber': 'PAY-1',
        'paymentMethod': 'BANK_TRANSFER',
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
    });
  });
}
