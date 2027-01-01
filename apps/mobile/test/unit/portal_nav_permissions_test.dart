import 'package:flutter_test/flutter_test.dart';
import 'package:retail_erp_mobile/features/auth/domain/auth_models.dart';
import 'package:retail_erp_mobile/features/portal/domain/portal_nav_permissions.dart';

void main() {
  group('PortalNavPermissions', () {
    test('unrestricted default resolves all 5 tabs in canonical order including Settings', () {
      const unrestricted = PortalNavPermissions.unrestricted();
      expect(unrestricted.resolveVisibleTabs(), const <PortalNavTab>[
        PortalNavTab.overview,
        PortalNavTab.invoices,
        PortalNavTab.receipts,
        PortalNavTab.loyalty,
        PortalNavTab.settings,
      ]);
      expect(PortalNavTab.settings.branchIndex, 4);
      expect(PortalNavTab.settings.routePath, '/portal/settings');
      expect(PortalNavTab.fromBranchIndex(4), PortalNavTab.settings);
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

    test('hides tabs disabled via disabledModules or module flags, keeps Settings visible, and preserves branch mapping', () {
      const noReceipts = PortalNavPermissions(disabledModules: <String>{'receipts'});
      expect(noReceipts.resolveVisibleTabs(), const <PortalNavTab>[
        PortalNavTab.overview,
        PortalNavTab.invoices,
        PortalNavTab.loyalty,
        PortalNavTab.settings,
      ]);
      expect(noReceipts.isTabVisible(PortalNavTab.receipts), isFalse);
      expect(noReceipts.isTabVisible(PortalNavTab.loyalty), isTrue);
      expect(noReceipts.isTabVisible(PortalNavTab.settings), isTrue);

      // Loyalty stays at branchIndex 3 (visible index 2); Settings stays at branchIndex 4 (visible index 3).
      expect(noReceipts.visibleIndexForBranch(PortalNavTab.loyalty.branchIndex), 2);
      expect(noReceipts.tabForVisibleIndex(2), PortalNavTab.loyalty);
      expect(noReceipts.tabForVisibleIndex(2).branchIndex, 3);
      expect(noReceipts.visibleIndexForBranch(PortalNavTab.settings.branchIndex), 3);
      expect(noReceipts.tabForVisibleIndex(3), PortalNavTab.settings);
      expect(noReceipts.tabForVisibleIndex(3).branchIndex, 4);

      // Hidden branch index clamps safely back to 0 (Overview).
      expect(noReceipts.visibleIndexForBranch(PortalNavTab.receipts.branchIndex), 0);

      const flagsDisabled = PortalNavPermissions(loyaltyEnabled: false, receiptsEnabled: false);
      expect(flagsDisabled.resolveVisibleTabs(), const <PortalNavTab>[
        PortalNavTab.overview,
        PortalNavTab.invoices,
        PortalNavTab.settings,
      ]);

      // Even if backend feature flags include 'settings', customers retain Settings tab (Sign Out / Language / Support).
      const disabledSettingsModule = PortalNavPermissions(disabledModules: <String>{'settings'});
      expect(disabledSettingsModule.isTabVisible(PortalNavTab.settings), isTrue);
    });

    test('filters tabs dynamically from explicit allowedPermissions and wildcards while retaining Settings', () {
      const restricted = PortalNavPermissions(
        allowedPermissions: <String>{'portal.overview.view', 'portal.loyalty.view'},
      );
      expect(restricted.resolveVisibleTabs(), const <PortalNavTab>[
        PortalNavTab.overview,
        PortalNavTab.loyalty,
        PortalNavTab.settings,
      ]);
      expect(restricted.tabForVisibleIndex(1), PortalNavTab.loyalty);
      expect(restricted.tabForVisibleIndex(2), PortalNavTab.settings);
      expect(restricted.tabForVisibleIndex(99), PortalNavTab.settings);
      expect(restricted.tabForVisibleIndex(-5), PortalNavTab.overview);

      const wildcardWithDisabled = PortalNavPermissions(
        allowedPermissions: <String>{'portal.*'},
        disabledModules: <String>{'loyalty'},
      );
      expect(wildcardWithDisabled.resolveVisibleTabs(), const <PortalNavTab>[
        PortalNavTab.overview,
        PortalNavTab.invoices,
        PortalNavTab.receipts,
        PortalNavTab.settings,
      ]);
    });

    test('retains Overview + Settings by default when permissions exclude all tabs, and supports single-tab opt-out via settingsEnabled: false', () {
      const emptyAllowed = PortalNavPermissions(allowedPermissions: <String>{});
      expect(emptyAllowed.resolveVisibleTabs(), const <PortalNavTab>[
        PortalNavTab.overview,
        PortalNavTab.settings,
      ]);
      expect(emptyAllowed.visibleIndexForBranch(3), 0);
      expect(emptyAllowed.visibleIndexForBranch(4), 1);
      expect(emptyAllowed.tabForVisibleIndex(0), PortalNavTab.overview);

      const singleTabFailSafe = PortalNavPermissions(
        allowedPermissions: <String>{'portal.overview.view'},
        settingsEnabled: false,
      );
      expect(singleTabFailSafe.resolveVisibleTabs(), const <PortalNavTab>[PortalNavTab.overview]);
      expect(singleTabFailSafe.isTabVisible(PortalNavTab.settings), isFalse);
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
        PortalNavTab.settings,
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
        const <PortalNavTab>[
          PortalNavTab.overview,
          PortalNavTab.invoices,
          PortalNavTab.receipts,
          PortalNavTab.settings,
        ],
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
        const <PortalNavTab>[PortalNavTab.overview, PortalNavTab.receipts, PortalNavTab.settings],
      );
    });
  });
}
