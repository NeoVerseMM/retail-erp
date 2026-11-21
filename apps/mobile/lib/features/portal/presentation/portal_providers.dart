import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/di/core_providers.dart';
import '../../../core/l10n/app_l10n.dart';
import '../../../core/preferences/preferences_controller.dart';
import '../../auth/domain/auth_models.dart';
import '../../auth/presentation/auth_controller.dart';
import '../domain/portal_models.dart';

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

String _portalScopeKey(Ref ref) {
  return ref.watch(
    authControllerProvider.select((async) {
      final session = async.asData?.value;
      if (session == null || session.actorType != AppActorType.customer) {
        return 'none';
      }
      return '${session.tenant?.id ?? ''}:${session.customer?.id ?? ''}';
    }),
  );
}

final portalProfileProvider = FutureProvider.autoDispose<PortalProfile>((ref) async {
  _portalScopeKey(ref);
  final profile = await ref.read(portalRepositoryProvider).getProfile();
  if (ref.mounted && profile.preferences != null) {
    ref.read(preferencesControllerProvider.notifier).hydrateFromPortalProfile(profile.preferences!);
  }
  return profile;
});

final portalInvoicesProvider = FutureProvider.autoDispose<List<PortalInvoiceSummary>>((ref) async {
  _portalScopeKey(ref);
  final filter = ref.watch(portalInvoiceFilterProvider);
  return ref
      .read(portalRepositoryProvider)
      .listInvoices(status: filter.statusParam, unpaidOnly: filter.unpaidOnly);
});

final portalInvoiceDetailProvider = FutureProvider.autoDispose.family<PortalInvoiceDetail, String>((
  ref,
  invoiceId,
) async {
  _portalScopeKey(ref);
  return ref.read(portalRepositoryProvider).getInvoiceDetail(invoiceId);
});

final portalReceiptsProvider = FutureProvider.autoDispose<List<PortalReceiptSummary>>((ref) async {
  _portalScopeKey(ref);
  return ref.read(portalRepositoryProvider).listReceipts();
});

final portalReceiptDetailProvider = FutureProvider.autoDispose.family<PortalReceiptDetail, String>((
  ref,
  receiptId,
) async {
  _portalScopeKey(ref);
  return ref.read(portalRepositoryProvider).getReceiptDetail(receiptId);
});

final portalLoyaltyProvider = FutureProvider.autoDispose<PortalLoyaltySummary>((ref) async {
  _portalScopeKey(ref);
  return ref.read(portalRepositoryProvider).getLoyalty();
});
