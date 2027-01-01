import 'package:flutter_test/flutter_test.dart';
import 'package:retail_erp_mobile/features/auth/domain/auth_models.dart';
import 'package:retail_erp_mobile/features/portal/domain/portal_nav_permissions.dart';

void main() {
  group('PortalNavPermissions', () {
    test('unrestricted default resolves all 4 tabs in canonical order', () {
      const unrestricted = PortalNavPermissions.unrestricted();
      expect(unrestricted.resolveVisibleTabs(), const <PortalNavTab>[
        PortalNavTab.overview,
        PortalNavTab.invoices,
        PortalNavTab.receipts,
        PortalNavTab.loyalty,
      ]);
      expect(PortalNavPermissions.fromSession(null), unrestricted);

      const standardSession = AuthSession(
        actorType: AppActorType.customer,
        audience: 'retail-erp:portal',
        user: AuthUser(id: 'cu-1', fullName: 'U Kyaw Min'),
      );
      expect(
        PortalNavPermissions.fromSession(standardSession).resolveVisibleTabs(),
        PortalNavTab.values,
      );
    });

    test(
      'hides tabs disabled via disabledModules or module flags and preserves branch mapping',
      () {
        const noReceipts = PortalNavPermissions(disabledModules: <String>{'receipts'});
        expect(noReceipts.resolveVisibleTabs(), const <PortalNavTab>[
          PortalNavTab.overview,
          PortalNavTab.invoices,
          PortalNavTab.loyalty,
        ]);
        expect(noReceipts.isTabVisible(PortalNavTab.receipts), isFalse);
        expect(noReceipts.isTabVisible(PortalNavTab.loyalty), isTrue);

        // Loyalty stays at branchIndex 3 even though its visible index is 2.
        expect(noReceipts.visibleIndexForBranch(PortalNavTab.loyalty.branchIndex), 2);
        expect(noReceipts.tabForVisibleIndex(2), PortalNavTab.loyalty);
        expect(noReceipts.tabForVisibleIndex(2).branchIndex, 3);

        // Hidden branch index clamps safely back to 0 (Overview).
        expect(noReceipts.visibleIndexForBranch(PortalNavTab.receipts.branchIndex), 0);

        const flagsDisabled = PortalNavPermissions(loyaltyEnabled: false, receiptsEnabled: false);
        expect(flagsDisabled.resolveVisibleTabs(), const <PortalNavTab>[
          PortalNavTab.overview,
          PortalNavTab.invoices,
        ]);
      },
    );

    test('filters tabs dynamically from explicit allowedPermissions and wildcards', () {
      const restricted = PortalNavPermissions(
        allowedPermissions: <String>{'portal.overview.view', 'portal.loyalty.view'},
      );
      expect(restricted.resolveVisibleTabs(), const <PortalNavTab>[
        PortalNavTab.overview,
        PortalNavTab.loyalty,
      ]);
      expect(restricted.tabForVisibleIndex(1), PortalNavTab.loyalty);
      expect(restricted.tabForVisibleIndex(99), PortalNavTab.loyalty);
      expect(restricted.tabForVisibleIndex(-5), PortalNavTab.overview);

      const wildcardWithDisabled = PortalNavPermissions(
        allowedPermissions: <String>{'portal.*'},
        disabledModules: <String>{'loyalty'},
      );
      expect(wildcardWithDisabled.resolveVisibleTabs(), const <PortalNavTab>[
        PortalNavTab.overview,
        PortalNavTab.invoices,
        PortalNavTab.receipts,
      ]);
    });

    test('always retains Overview as a fail-safe when permissions exclude all tabs', () {
      const emptyAllowed = PortalNavPermissions(allowedPermissions: <String>{});
      expect(emptyAllowed.resolveVisibleTabs(), const <PortalNavTab>[PortalNavTab.overview]);
      expect(emptyAllowed.visibleIndexForBranch(3), 0);
      expect(emptyAllowed.tabForVisibleIndex(0), PortalNavTab.overview);
    });

    test('AuthSession.fromJson parses optional permissions and tenant feature restrictions', () {
      final session = AuthSession.fromJson(<String, dynamic>{
        'actorType': 'CUSTOMER',
        'audience': 'retail-erp:portal',
        'user': <String, dynamic>{'id': 'cu-1', 'fullName': 'Min Aung'},
        'permissions': <String>[
          'portal.overview.view',
          'portal.invoices.view',
          'portal.loyalty.view',
        ],
        'tenant': <String, dynamic>{
          'id': 't-1',
          'slug': 'demo',
          'name': 'Demo Shop',
          'status': 'ACTIVE',
          'defaultCurrency': 'MMK',
          'currencyScale': 0,
          'timezone': 'Asia/Yangon',
          'features': <String, dynamic>{'loyalty': false, 'invoices': true},
        },
      });

      final navPermissions = PortalNavPermissions.fromSession(session);
      expect(navPermissions.resolveVisibleTabs(), const <PortalNavTab>[
        PortalNavTab.overview,
        PortalNavTab.invoices,
      ]);
    });

    test('treats backend empty permissions array on CUSTOMER session as full portal access', () {
      // Mirrors the actual NestJS `/api/v1/auth/customer/login` and `/auth/me`
      // payload where customer sessions emit `permissions: []`.
      final session = AuthSession.fromJson(<String, dynamic>{
        'actorType': 'CUSTOMER',
        'audience': 'retail-erp:portal',
        'user': <String, dynamic>{'id': 'cu-1', 'fullName': 'U Aung Gyi'},
        'permissions': <String>[],
      });

      expect(session.permissions, isNull);
      expect(PortalNavPermissions.fromSession(session).resolveVisibleTabs(), PortalNavTab.values);

      // Even if constructed directly with an empty Set, fromSession preserves
      // standard customer tabs while still honoring disabledModules.
      const directEmpty = AuthSession(
        actorType: AppActorType.customer,
        audience: 'retail-erp:portal',
        user: AuthUser(id: 'cu-1', fullName: 'U Aung Gyi'),
        permissions: <String>{},
        disabledModules: <String>{'loyalty'},
      );
      expect(
        PortalNavPermissions.fromSession(directEmpty).resolveVisibleTabs(),
        const <PortalNavTab>[PortalNavTab.overview, PortalNavTab.invoices, PortalNavTab.receipts],
      );

      // Empty `permissions: []` still falls back to `capabilities` when present.
      final capabilityFallback = AuthSession.fromJson(<String, dynamic>{
        'actorType': 'CUSTOMER',
        'audience': 'retail-erp:portal',
        'user': <String, dynamic>{'id': 'cu-1', 'fullName': 'U Aung Gyi'},
        'permissions': <String>[],
        'capabilities': <String>['portal.overview.view', 'portal.receipts.view'],
      });
      expect(
        PortalNavPermissions.fromSession(capabilityFallback).resolveVisibleTabs(),
        const <PortalNavTab>[PortalNavTab.overview, PortalNavTab.receipts],
      );
    });
  });
}
