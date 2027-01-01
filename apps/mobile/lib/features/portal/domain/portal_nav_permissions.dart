import 'package:flutter/foundation.dart' show immutable, setEquals;
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../auth/domain/auth_models.dart';
import '../../auth/presentation/auth_controller.dart';

/// Canonical top-level navigation destinations for the Vela Customer Portal.
///
/// Each value binds explicitly to its `StatefulShellRoute.indexedStack`
/// [branchIndex] so dynamically filtering visible tabs never shifts or
/// misroutes shell branches.
enum PortalNavTab {
  overview(branchIndex: 0, routePath: '/portal', permissionKey: 'portal.overview.view'),
  invoices(branchIndex: 1, routePath: '/portal/invoices', permissionKey: 'portal.invoices.view'),
  receipts(branchIndex: 2, routePath: '/portal/receipts', permissionKey: 'portal.receipts.view'),
  loyalty(branchIndex: 3, routePath: '/portal/loyalty', permissionKey: 'portal.loyalty.view'),
  settings(branchIndex: 4, routePath: '/portal/settings', permissionKey: 'portal.settings.view');

  const PortalNavTab({
    required this.branchIndex,
    required this.routePath,
    required this.permissionKey,
  });

  final int branchIndex;
  final String routePath;
  final String permissionKey;

  static PortalNavTab fromBranchIndex(int index) {
    for (final tab in values) {
      if (tab.branchIndex == index) {
        return tab;
      }
    }
    return PortalNavTab.overview;
  }
}

/// Pure, testable permission and capability resolver driving visible
/// navigation destinations in `PortalShellScreen` (`VelaBottomNavBar` and
/// `NavigationRail`).
///
/// Defaults all 5 customer portal tabs visible when [allowedPermissions] and
/// [disabledModules] are omitted so standard customer sessions behave
/// identically while supporting dynamic module restrictions per tenant/account.
///
/// Mirrors Vela POS (`PosPermissions.canAccessSettings => true`):
/// [PortalNavTab.settings] remains visible whenever [settingsEnabled] is `true`
/// so customers can always access Appearance, Language, Profile, API Logs,
/// Diagnostics, and Sign Out even when optional portal modules are restricted.
@immutable
class PortalNavPermissions {
  const PortalNavPermissions({
    this.allowedPermissions,
    this.disabledModules,
    this.invoicesEnabled = true,
    this.receiptsEnabled = true,
    this.loyaltyEnabled = true,
    this.settingsEnabled = true,
  });

  const PortalNavPermissions.unrestricted()
    : allowedPermissions = null,
      disabledModules = null,
      invoicesEnabled = true,
      receiptsEnabled = true,
      loyaltyEnabled = true,
      settingsEnabled = true;

  factory PortalNavPermissions.fromSession(AuthSession? session) {
    if (session == null) {
      return const PortalNavPermissions.unrestricted();
    }
    final perms = session.permissions;
    return PortalNavPermissions(
      allowedPermissions: (perms == null || perms.isEmpty) ? null : perms,
      disabledModules: session.disabledModules,
    );
  }

  /// Optional explicit allow-list of permission / capability keys from the
  /// authenticated session. When `null`, all non-disabled tabs are permitted.
  final Set<String>? allowedPermissions;

  /// Optional module keys explicitly disabled for the active tenant or account
  /// (for example `{'loyalty'}` or `{'receipts'}`).
  final Set<String>? disabledModules;

  final bool invoicesEnabled;
  final bool receiptsEnabled;
  final bool loyaltyEnabled;
  final bool settingsEnabled;

  static const Set<String> _wildcardTokens = <String>{'*', 'portal.*', 'all'};

  static const Map<PortalNavTab, Set<String>> _tabAliases = <PortalNavTab, Set<String>>{
    PortalNavTab.overview: <String>{
      'overview',
      'home',
      'portal.overview',
      'portal.overview.view',
      'portal:overview',
      'portal.profile.view',
    },
    PortalNavTab.invoices: <String>{
      'invoices',
      'invoice',
      'portal.invoices',
      'portal.invoices.view',
      'portal:invoices',
      'sales.invoices.view',
    },
    PortalNavTab.receipts: <String>{
      'receipts',
      'receipt',
      'payments',
      'payment',
      'portal.receipts',
      'portal.receipts.view',
      'portal:receipts',
    },
    PortalNavTab.loyalty: <String>{
      'loyalty',
      'points',
      'rewards',
      'portal.loyalty',
      'portal.loyalty.view',
      'portal:loyalty',
    },
    PortalNavTab.settings: <String>{
      'settings',
      'preferences',
      'portal.settings',
      'portal.settings.view',
      'portal:settings',
    },
  };

  static Set<String> _normalizeSet(Set<String> raw) {
    return raw
        .map((String value) => value.trim().toLowerCase())
        .where((String s) => s.isNotEmpty)
        .toSet();
  }

  bool _isExplicitlyDisabled(PortalNavTab tab, Set<String> normalizedDisabled) {
    switch (tab) {
      case PortalNavTab.overview:
        break;
      case PortalNavTab.invoices:
        if (!invoicesEnabled) return true;
      case PortalNavTab.receipts:
        if (!receiptsEnabled) return true;
      case PortalNavTab.loyalty:
        if (!loyaltyEnabled) return true;
      case PortalNavTab.settings:
        return !settingsEnabled;
    }
    if (normalizedDisabled.isEmpty) {
      return false;
    }
    final aliases = _tabAliases[tab] ?? const <String>{};
    return normalizedDisabled.any(aliases.contains);
  }

  bool _isAllowedByPermissionSet(PortalNavTab tab, Set<String>? normalizedAllowed) {
    if (tab == PortalNavTab.settings) {
      return settingsEnabled;
    }
    if (normalizedAllowed == null) {
      return true;
    }
    if (normalizedAllowed.any(_wildcardTokens.contains)) {
      return true;
    }
    final aliases = _tabAliases[tab] ?? const <String>{};
    return normalizedAllowed.any(aliases.contains);
  }

  /// Resolves the ordered list of visible [PortalNavTab] items.
  ///
  /// Always retains at least [PortalNavTab.overview] as the fail-safe primary
  /// destination and appends [PortalNavTab.settings] whenever [settingsEnabled]
  /// is `true` so the customer shell never loses Appearance, Language, Profile,
  /// API Logs, Diagnostics, or Sign Out access.
  List<PortalNavTab> resolveVisibleTabs() {
    final normalizedAllowed = allowedPermissions == null
        ? null
        : _normalizeSet(allowedPermissions!);
    final normalizedDisabled = disabledModules == null
        ? const <String>{}
        : _normalizeSet(disabledModules!);

    final visible = <PortalNavTab>[
      for (final tab in PortalNavTab.values)
        if (tab != PortalNavTab.settings &&
            _isAllowedByPermissionSet(tab, normalizedAllowed) &&
            !_isExplicitlyDisabled(tab, normalizedDisabled))
          tab,
    ];

    if (visible.isEmpty) {
      visible.add(PortalNavTab.overview);
    }
    if (settingsEnabled) {
      visible.add(PortalNavTab.settings);
    }
    return List<PortalNavTab>.unmodifiable(visible);
  }

  bool isTabVisible(PortalNavTab tab) => resolveVisibleTabs().contains(tab);

  /// Maps a `StatefulNavigationShell.currentIndex` ([branchIndex]) to its
  /// safely clamped visible destination index within [resolveVisibleTabs].
  int visibleIndexForBranch(int branchIndex) {
    final visible = resolveVisibleTabs();
    final tab = PortalNavTab.fromBranchIndex(branchIndex);
    final idx = visible.indexOf(tab);
    if (idx < 0) {
      return 0;
    }
    return idx.clamp(0, visible.length - 1);
  }

  /// Resolves the [PortalNavTab] at [visibleIndex], safely clamped to valid bounds.
  PortalNavTab tabForVisibleIndex(int visibleIndex) {
    final visible = resolveVisibleTabs();
    final clamped = visibleIndex.clamp(0, visible.length - 1);
    return visible[clamped];
  }

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is PortalNavPermissions &&
          runtimeType == other.runtimeType &&
          setEquals(allowedPermissions, other.allowedPermissions) &&
          setEquals(disabledModules, other.disabledModules) &&
          invoicesEnabled == other.invoicesEnabled &&
          receiptsEnabled == other.receiptsEnabled &&
          loyaltyEnabled == other.loyaltyEnabled &&
          settingsEnabled == other.settingsEnabled;

  @override
  int get hashCode => Object.hash(
    allowedPermissions == null ? null : Object.hashAllUnordered(allowedPermissions!),
    disabledModules == null ? null : Object.hashAllUnordered(disabledModules!),
    invoicesEnabled,
    receiptsEnabled,
    loyaltyEnabled,
    settingsEnabled,
  );
}

/// Active customer portal navigation permissions derived from the authenticated
/// session (overridable in tests or capability-gated tenants).
final portalNavPermissionsProvider = Provider<PortalNavPermissions>((Ref ref) {
  final session = ref.watch(authControllerProvider).asData?.value;
  return PortalNavPermissions.fromSession(session);
});
