import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/l10n/app_l10n.dart';

enum PortalInvoiceFilter {
  all('All', null, false),
  unpaid('Unpaid', null, true),
  finalized('Finalized', 'FINALIZED', false),
  migrated('Migrated', 'MIGRATED', false),
  voided('Voided', 'VOIDED', false);

  const PortalInvoiceFilter(this.label, this.statusParam, this.unpaidOnly);

  final String label;
  final String? statusParam;
  final bool unpaidOnly;

  String localizedLabel(AppL10n l10n) => switch (this) {
    PortalInvoiceFilter.all => l10n.filterAll,
    PortalInvoiceFilter.unpaid => l10n.filterUnpaid,
    PortalInvoiceFilter.finalized => l10n.filterFinalized,
    PortalInvoiceFilter.migrated => l10n.filterMigrated,
    PortalInvoiceFilter.voided => l10n.filterVoided,
  };
}

class PortalInvoiceFilterNotifier extends Notifier<PortalInvoiceFilter> {
  @override
  PortalInvoiceFilter build() => PortalInvoiceFilter.all;

  void setFilter(PortalInvoiceFilter filter) {
    state = filter;
  }
}

final portalInvoiceFilterProvider =
    NotifierProvider<PortalInvoiceFilterNotifier, PortalInvoiceFilter>(
      PortalInvoiceFilterNotifier.new,
    );
