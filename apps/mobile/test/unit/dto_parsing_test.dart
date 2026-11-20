import 'package:flutter_test/flutter_test.dart';
import 'package:retail_erp_mobile/features/auth/domain/auth_models.dart';
import 'package:retail_erp_mobile/features/portal/domain/portal_models.dart';
import 'package:retail_erp_mobile/features/staff/domain/staff_models.dart';

void main() {
  group('DTO JSON parsing', () {
    test('parses staff auth session with tenant, permissions, and memberships', () {
      final session = AuthSession.fromJson(<String, dynamic>{
        'actorType': 'STAFF',
        'audience': 'staff_erp',
        'requiresTenantSelection': false,
        'user': <String, dynamic>{'id': 'u-1', 'fullName': 'Kyaw Thu', 'email': 'owner@shop.test'},
        'tenant': <String, dynamic>{
          'id': 't-1',
          'slug': 'yangon-elec',
          'name': 'Yangon Electronics',
          'status': 'ACTIVE',
          'defaultCurrency': 'MMK',
          'currencyScale': 0,
          'timezone': 'Asia/Yangon',
        },
        'permissions': <String>['sales.create', 'inventory.adjust'],
        'memberships': <Map<String, dynamic>>[
          <String, dynamic>{
            'membershipId': 'm-1',
            'tenantId': 't-1',
            'tenantSlug': 'yangon-elec',
            'tenantName': 'Yangon Electronics',
            'tenantStatus': 'ACTIVE',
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
      expect(session.hasPermission('sales.create'), isTrue);
      expect(session.hasPermission('expenses.void'), isFalse);
      expect(session.memberships, hasLength(1));
    });

    test('parses customer portal profile, invoice detail, receipt detail, and loyalty summary', () {
      final profile = PortalProfile.fromJson(<String, dynamic>{
        'customerId': 'c-1',
        'customerUserId': 'cu-1',
        'tenantId': 't-1',
        'tenantSlug': 'yangon-elec',
        'tenantName': 'Yangon Electronics',
        'defaultCurrency': 'MMK',
        'currencyScale': 0,
        'code': 'CUST-001',
        'name': 'Min Aung',
        'phone': '091234567',
        'outstandingArBalance': '125000.0000',
        'loyaltyBalance': '340.0000',
        'isActive': true,
      });
      expect(profile.outstandingArBalance, '125000.0000');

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
            'descriptionSnapshot': 'Copper Wire 2.5mm',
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
      expect(invoice.items.single.descriptionSnapshot, 'Copper Wire 2.5mm');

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
  });
}
