import 'package:flutter/foundation.dart';

/// Top-level navigation destinations for the Vela POS shell (`VelaBottomNavBar`
/// on phones `< 768 dp` and `NavigationRail` on tablets `>= 768 dp`).
enum PosNavTab { pos, services, stock, owner, settings }

/// Pure permission evaluator controlling which top-level navigation tabs and
/// Services grid tiles are visible to the signed-in staff session.
///
/// Backward compatibility: when [permissions] is empty (legacy/minimal stubs),
/// full access is granted so existing flows remain functional; when non-empty,
/// every permission is enforced strictly.
@immutable
class PosPermissions {
  PosPermissions(List<String> permissions)
    : _allowAll = permissions.isEmpty,
      _permissions = permissions
          .map((String p) => p.trim())
          .where((String p) => p.isNotEmpty)
          .toSet();

  final bool _allowAll;
  final Set<String> _permissions;

  bool has(String permission) => _allowAll || _permissions.contains(permission.trim());

  bool get canAccessPos => has('sales.create');

  bool get canAccessInvoices => has('invoices.read');

  bool get canAccessReturns => has('invoices.read') || has('sales_returns.read');

  bool get canAccessOutbox => has('sales.create');

  bool get canAccessShifts => has('cash.session.operate') || has('cash.session.review');

  bool get canAccessHeldCarts => has('sales.create');

  bool get canAccessServices =>
      canAccessInvoices ||
      canAccessReturns ||
      canAccessOutbox ||
      canAccessShifts ||
      canAccessHeldCarts;

  bool get canAccessStock =>
      has('inventory.read') || has('inventory.count') || has('inventory.count.manage');

  bool get canAccessOwner => has('reports.read');

  bool get canAccessSettings => true;

  /// Ordered list of shell navigation tabs permitted for the active staff user.
  /// Always includes [PosNavTab.settings] so the operator can configure printer,
  /// view diagnostics/API logs, or sign out.
  List<PosNavTab> get visibleTabs => List<PosNavTab>.unmodifiable(<PosNavTab>[
    if (canAccessPos) PosNavTab.pos,
    if (canAccessServices) PosNavTab.services,
    if (canAccessStock) PosNavTab.stock,
    if (canAccessOwner) PosNavTab.owner,
    if (canAccessSettings) PosNavTab.settings,
  ]);
}
