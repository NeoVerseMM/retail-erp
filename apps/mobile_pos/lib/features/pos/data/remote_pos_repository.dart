import 'package:decimal/decimal.dart';
import 'package:flutter/foundation.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart';

import '../../../core/network/pos_api_client.dart';
import '../domain/pos_models.dart';

@immutable
class PosSyncSnapshot {
  const PosSyncSnapshot({
    required this.resolvedBranchId,
    required this.branches,
    required this.catalog,
    required this.customers,
    required this.walkInCustomerId,
    this.shopProfile,
    this.ownerSnapshot,
    this.isDelta = false,
    this.productsIsDelta,
    this.inventoryIsDelta,
    this.customersIsDelta,
    this.productsServerTime,
    this.inventoryServerTime,
    this.customersServerTime,
    this.tombstonedProductIds = const <String>{},
    this.tombstonedCustomerIds = const <String>{},
    this.inventoryStockDelta = const <String, String>{},
  });

  final String resolvedBranchId;
  final List<PosBranch> branches;
  final List<PosCatalogItem> catalog;
  final List<PosCustomer> customers;
  final String? walkInCustomerId;
  final PosShopProfile? shopProfile;
  final PosOwnerSnapshot? ownerSnapshot;
  final bool isDelta;
  final bool? productsIsDelta;
  final bool? inventoryIsDelta;
  final bool? customersIsDelta;
  final String? productsServerTime;
  final String? inventoryServerTime;
  final String? customersServerTime;
  final Set<String> tombstonedProductIds;
  final Set<String> tombstonedCustomerIds;
  final Map<String, String> inventoryStockDelta;

  bool get effectiveProductsDelta => productsIsDelta ?? isDelta;
  bool get effectiveInventoryDelta => inventoryIsDelta ?? isDelta;
  bool get effectiveCustomersDelta => customersIsDelta ?? isDelta;
}

@immutable
class PosCheckoutResponse {
  const PosCheckoutResponse({required this.invoiceNumber, required this.saleNumber});

  final String invoiceNumber;
  final String saleNumber;
}

enum OfflineSyncSaleOutcomeStatus {
  synced('SYNCED'),
  syncedOversold('SYNCED_OVERSOLD'),
  alreadySynced('ALREADY_SYNCED'),
  rejected('REJECTED');

  const OfflineSyncSaleOutcomeStatus(this.apiValue);

  final String apiValue;

  static OfflineSyncSaleOutcomeStatus fromApi(String? raw) {
    switch ((raw ?? '').trim().toUpperCase()) {
      case 'SYNCED':
        return OfflineSyncSaleOutcomeStatus.synced;
      case 'SYNCED_OVERSOLD':
      case 'OVERSOLD_OFFLINE':
        return OfflineSyncSaleOutcomeStatus.syncedOversold;
      case 'ALREADY_SYNCED':
        return OfflineSyncSaleOutcomeStatus.alreadySynced;
      case 'REJECTED':
      case 'FAILED':
      default:
        return OfflineSyncSaleOutcomeStatus.rejected;
    }
  }
}

@immutable
class OfflineSyncSaleResult {
  const OfflineSyncSaleResult({
    required this.idempotencyKey,
    required this.offlineReceiptNumber,
    required this.status,
    this.invoiceNumber,
    this.saleNumber,
    this.reconciliationStatus,
    this.isLateOfflineSync = false,
    this.oversoldItems = const <OfflineOversoldItem>[],
    this.errorCode,
    this.errorMessage,
  });

  final String idempotencyKey;
  final String offlineReceiptNumber;
  final OfflineSyncSaleOutcomeStatus status;
  final String? invoiceNumber;
  final String? saleNumber;
  final String? reconciliationStatus;
  final bool isLateOfflineSync;
  final List<OfflineOversoldItem> oversoldItems;
  final String? errorCode;
  final String? errorMessage;

  factory OfflineSyncSaleResult.fromJson(Map<String, dynamic> json) {
    final invoiceMap = json['invoice'] as Map<String, dynamic>?;
    final saleMap = json['sale'] as Map<String, dynamic>?;
    final rawStatus = json['status'] as String?;
    final parsedStatus = OfflineSyncSaleOutcomeStatus.fromApi(rawStatus);
    final rawReconciliation =
        (json['reconciliationStatus'] as String?) ?? (saleMap?['reconciliationStatus'] as String?);
    final oversoldRaw =
        (json['oversoldItems'] as List<dynamic>?) ??
        (json['conflicts'] as List<dynamic>?) ??
        const <dynamic>[];

    return OfflineSyncSaleResult(
      idempotencyKey: (json['idempotencyKey'] as String? ?? '').trim(),
      offlineReceiptNumber: (json['offlineReceiptNumber'] as String? ?? '').trim(),
      status: parsedStatus,
      invoiceNumber:
          (json['invoiceNumber'] as String?)?.trim() ??
          (invoiceMap?['invoiceNumber'] as String?)?.trim(),
      saleNumber:
          (json['saleNumber'] as String?)?.trim() ?? (saleMap?['saleNumber'] as String?)?.trim(),
      reconciliationStatus: rawReconciliation?.trim(),
      isLateOfflineSync: json['isLateOfflineSync'] == true || saleMap?['isLateOfflineSync'] == true,
      oversoldItems: oversoldRaw
          .whereType<Map<String, dynamic>>()
          .map(OfflineOversoldItem.fromJson)
          .toList(growable: false),
      errorCode: (json['errorCode'] as String?)?.trim() ?? (json['code'] as String?)?.trim(),
      errorMessage:
          (json['errorMessage'] as String?)?.trim() ?? (json['message'] as String?)?.trim(),
    );
  }
}

@immutable
class OfflineSyncBatchResponse {
  const OfflineSyncBatchResponse({
    this.serverTime,
    required this.syncedCount,
    required this.oversoldCount,
    required this.alreadySyncedCount,
    required this.rejectedCount,
    required this.results,
  });

  final String? serverTime;
  final int syncedCount;
  final int oversoldCount;
  final int alreadySyncedCount;
  final int rejectedCount;
  final List<OfflineSyncSaleResult> results;

  factory OfflineSyncBatchResponse.fromJson(Map<String, dynamic> json) {
    final resultsList = ((json['results'] as List<dynamic>?) ?? const <dynamic>[])
        .whereType<Map<String, dynamic>>()
        .map(OfflineSyncSaleResult.fromJson)
        .toList(growable: false);

    final computedSynced = resultsList
        .where((r) => r.status == OfflineSyncSaleOutcomeStatus.synced)
        .length;
    final computedOversold = resultsList
        .where((r) => r.status == OfflineSyncSaleOutcomeStatus.syncedOversold)
        .length;
    final computedAlready = resultsList
        .where((r) => r.status == OfflineSyncSaleOutcomeStatus.alreadySynced)
        .length;
    final computedRejected = resultsList
        .where((r) => r.status == OfflineSyncSaleOutcomeStatus.rejected)
        .length;

    return OfflineSyncBatchResponse(
      serverTime: (json['serverTime'] as String?)?.trim(),
      syncedCount: (json['syncedCount'] as num?)?.toInt() ?? computedSynced,
      oversoldCount: (json['oversoldCount'] as num?)?.toInt() ?? computedOversold,
      alreadySyncedCount: (json['alreadySyncedCount'] as num?)?.toInt() ?? computedAlready,
      rejectedCount: (json['rejectedCount'] as num?)?.toInt() ?? computedRejected,
      results: resultsList,
    );
  }
}

abstract interface class PosRemoteRepository {
  Future<PosSyncSnapshot> syncBranchData({
    required String branchId,
    List<String> allowedBranchIds = const <String>[],
    String? productsUpdatedSince,
    String? inventoryUpdatedSince,
    String? customersUpdatedSince,
  });

  Future<PosCheckoutResponse> submitCheckout(OfflineQueuedSale sale);

  Future<OfflineSyncBatchResponse> submitOfflineSyncBatch(List<OfflineQueuedSale> sales);
}

class RemotePosRepository implements PosRemoteRepository {
  RemotePosRepository({required this._apiClient, DateTime Function()? clock})
    : _clock = clock ?? DateTime.now;

  static const int _pageLimit = 100;
  static const int _maxPages = 20;
  static const int maxOfflineSyncBatchSize = 50;
  static const Duration maxDeltaCursorAge = Duration(days: 30);

  final PosApiClient _apiClient;
  final DateTime Function() _clock;

  String _formatApiMoney(String raw) {
    final dec = MoneyFormatter.parseOrZero(raw).round(scale: 2);
    return dec.toStringAsFixed(2);
  }

  String _formatApiQuantity(String raw) {
    final dec = MoneyFormatter.parseOrZero(raw).round(scale: 4);
    final str = dec.toString();
    return str.contains('.')
        ? str.replaceAll(RegExp(r'0+$'), '').replaceAll(RegExp(r'\.$'), '')
        : str;
  }

  String? _usableUpdatedSince(String? rawCursor) {
    final trimmed = rawCursor?.trim();
    if (trimmed == null || trimmed.isEmpty) return null;
    final parsed = DateTime.tryParse(trimmed)?.toUtc();
    if (parsed == null) return null;
    if (_clock().toUtc().difference(parsed) > maxDeltaCursorAge) {
      return null;
    }
    return trimmed;
  }

  Future<({List<Map<String, dynamic>> rows, String? serverTime})> _fetchAllPages(
    String path, {
    Map<String, Object?> extraQuery = const <String, Object?>{},
  }) async {
    final allRows = <Map<String, dynamic>>[];
    String? firstPageServerTime;
    for (var page = 1; page <= _maxPages; page++) {
      final response = await _apiClient.get<Map<String, dynamic>>(
        path,
        queryParameters: <String, Object?>{...extraQuery, 'page': page, 'limit': _pageLimit},
      );
      final data = (response.data?['data'] as List<dynamic>?) ?? const <dynamic>[];
      allRows.addAll(data.whereType<Map<String, dynamic>>());
      final meta = response.data?['meta'] as Map<String, dynamic>?;
      if (page == 1) {
        final rawServerTime = (meta?['serverTime'] as String?)?.trim();
        if (rawServerTime != null && rawServerTime.isNotEmpty) {
          firstPageServerTime = rawServerTime;
        }
      }
      final hasNext = meta?['hasNextPage'] == true;
      if (!hasNext || data.isEmpty) {
        break;
      }
    }
    return (rows: allRows, serverTime: firstPageServerTime);
  }

  List<Map<String, Object?>> _buildPaymentsPayload(OfflineQueuedSale sale) {
    if (sale.splitPayments.isNotEmpty) {
      return sale.splitPayments
          .where((p) => MoneyFormatter.parseOrZero(p.amount) > Decimal.zero)
          .map(
            (p) => <String, Object?>{
              'paymentMethod': p.paymentMethod.apiValue,
              'amount': _formatApiMoney(p.amount),
              if (p.referenceNo != null && p.referenceNo!.trim().isNotEmpty)
                'referenceNo': p.referenceNo!.trim(),
            },
          )
          .toList(growable: false);
    }
    if (sale.isCreditSale) {
      return const <Map<String, Object?>>[];
    }
    return <Map<String, Object?>>[
      <String, Object?>{
        'paymentMethod': sale.paymentMethod.apiValue,
        'amount': _formatApiMoney(sale.grandTotal),
      },
    ];
  }

  @override
  Future<PosSyncSnapshot> syncBranchData({
    required String branchId,
    List<String> allowedBranchIds = const <String>[],
    String? productsUpdatedSince,
    String? inventoryUpdatedSince,
    String? customersUpdatedSince,
  }) async {
    // 1) Resolve active branches & choose effective branchId
    var branches = const <PosBranch>[];
    try {
      final branchResult = await _fetchAllPages(
        '/api/v1/branches',
        extraQuery: const <String, Object?>{'isActive': true},
      );
      var parsedBranches = branchResult.rows
          .map(PosBranch.fromJson)
          .where((b) => b.id.isNotEmpty)
          .toList();
      if (allowedBranchIds.isNotEmpty) {
        final allowed = allowedBranchIds.toSet();
        final filtered = parsedBranches.where((b) => allowed.contains(b.id)).toList();
        if (filtered.isNotEmpty) {
          parsedBranches = filtered;
        }
      }
      branches = parsedBranches;
    } on PosApiException catch (err) {
      if (err.isNetworkOffline) rethrow;
      // Cashiers without branches.read still operate on their JWT branchId.
    }

    var effectiveBranchId = branchId.trim();
    if (branches.isNotEmpty) {
      final matchesRequested =
          effectiveBranchId.isNotEmpty && branches.any((b) => b.id == effectiveBranchId);
      if (!matchesRequested) {
        final defaultBranch = branches.where((b) => b.isDefault).firstOrNull;
        effectiveBranchId = (defaultBranch ?? branches.first).id;
      }
    }

    final effectiveProductsSince = _usableUpdatedSince(productsUpdatedSince);
    final effectiveInventorySince = _usableUpdatedSince(inventoryUpdatedSince);
    final effectiveCustomersSince = _usableUpdatedSince(customersUpdatedSince);

    // 2) Fetch paginated products (full sync passes includeArchived=false; delta passes updatedSince so tombstones are returned)
    final prodResult = await _fetchAllPages(
      '/api/v1/products',
      extraQuery: effectiveProductsSince != null
          ? <String, Object?>{'updatedSince': effectiveProductsSince}
          : const <String, Object?>{'includeArchived': false},
    );

    // 3) Fetch paginated branch inventory balances (quantityOnHand - reservedQuantity)
    final stockByProduct = <String, String>{};
    String? inventoryServerTime;
    if (effectiveBranchId.isNotEmpty) {
      final invResult = await _fetchAllPages(
        '/api/v1/inventory',
        extraQuery: <String, Object?>{
          'branchId': effectiveBranchId,
          'updatedSince': ?effectiveInventorySince,
        },
      );
      inventoryServerTime = invResult.serverTime;
      for (final row in invResult.rows) {
        final pid = row['productId'] as String? ?? '';
        if (pid.isEmpty) continue;
        final qoh = MoneyFormatter.parseOrZero(row['quantityOnHand']?.toString());
        final reserved = MoneyFormatter.parseOrZero(row['reservedQuantity']?.toString());
        final available = (qoh - reserved) < Decimal.zero ? Decimal.zero : (qoh - reserved);
        stockByProduct[pid] = _formatApiQuantity(available.toString());
      }
    }

    // 4) Assemble catalog & collect tombstoned product IDs
    final catalog = <PosCatalogItem>[];
    final tombstonedProductIds = <String>{};
    for (final row in prodResult.rows) {
      final id = row['id'] as String? ?? '';
      if (id.isEmpty) continue;

      final isTombstone = row['isActive'] == false || row['archivedAt'] != null;
      if (isTombstone) {
        tombstonedProductIds.add(id);
        continue;
      }

      final baseUnitId = row['baseUnitId'] as String? ?? '';
      final baseUnit = row['baseUnit'] as Map<String, dynamic>?;
      final baseUnitCode = row['baseUnitCode'] as String? ?? baseUnit?['code'] as String? ?? 'PCS';
      final baseUnitName =
          row['baseUnitName'] as String? ?? baseUnit?['name'] as String? ?? baseUnitCode;
      final baseAllowsDecimal =
          row['baseUnitAllowsDecimal'] == true || baseUnit?['allowsDecimal'] == true;
      final sellingPrice = row['defaultSellingPrice']?.toString() ?? '0';
      final basePriceDec = MoneyFormatter.parseOrZero(sellingPrice);

      final conversions = (row['unitConversions'] as List<dynamic>?) ?? const <dynamic>[];
      final hasDefaultSaleConversion = conversions.whereType<Map<String, dynamic>>().any(
        (conv) =>
            conv['isDefaultSaleUnit'] == true && (conv['unitId'] as String? ?? '') != baseUnitId,
      );

      final units = <PosUnitOption>[
        PosUnitOption(
          unitId: baseUnitId,
          unitCode: baseUnitCode,
          unitName: baseUnitName,
          factorToBase: '1',
          defaultUnitPrice: sellingPrice,
          allowsDecimal: baseAllowsDecimal,
          isDefaultSaleUnit: !hasDefaultSaleConversion,
        ),
      ];

      for (final conv in conversions.whereType<Map<String, dynamic>>()) {
        final uId = conv['unitId'] as String? ?? '';
        if (uId.isEmpty || uId == baseUnitId) continue;
        final unitMap = conv['unit'] as Map<String, dynamic>?;
        final factorRaw = conv['factorToBase']?.toString() ?? '1';
        final factorDec = MoneyFormatter.parseOrZero(factorRaw);
        final explicitUnitPrice = conv['defaultUnitPrice']?.toString();
        final resolvedUnitPrice = (explicitUnitPrice != null && explicitUnitPrice.trim().isNotEmpty)
            ? explicitUnitPrice
            : (basePriceDec * (factorDec > Decimal.zero ? factorDec : Decimal.one))
                  .round(scale: 2)
                  .toString();

        units.add(
          PosUnitOption(
            unitId: uId,
            unitCode: conv['unitCode'] as String? ?? unitMap?['code'] as String? ?? 'UNIT',
            unitName: conv['unitName'] as String? ?? unitMap?['name'] as String? ?? 'Unit',
            factorToBase: factorRaw,
            defaultUnitPrice: resolvedUnitPrice,
            allowsDecimal: conv['allowsDecimal'] == true || unitMap?['allowsDecimal'] == true,
            isDefaultSaleUnit: conv['isDefaultSaleUnit'] == true,
          ),
        );
      }

      catalog.add(
        PosCatalogItem(
          productId: id,
          sku: row['sku'] as String? ?? '',
          barcode: row['barcode'] as String?,
          name: row['name'] as String? ?? '',
          nameSecondary: (row['nameSecondary'] as String?)?.trim(),
          categoryName: (row['categoryName'] as String?)?.trim(),
          baseUnitId: baseUnitId,
          baseUnitCode: baseUnitCode,
          sellingPrice: sellingPrice,
          taxRate: row['taxRate']?.toString() ?? '0',
          reorderLevel: row['reorderLevel']?.toString() ?? '0',
          availableStock: stockByProduct[id] ?? '0',
          units: units,
        ),
      );
    }

    // 5) Fetch paginated customers & collect tombstoned customer IDs
    final custResult = await _fetchAllPages(
      '/api/v1/customers',
      extraQuery: effectiveCustomersSince != null
          ? <String, Object?>{'updatedSince': effectiveCustomersSince}
          : const <String, Object?>{'includeArchived': false},
    );
    final customers = <PosCustomer>[];
    final tombstonedCustomerIds = <String>{};
    for (final row in custResult.rows) {
      final id = row['id'] as String? ?? '';
      if (id.isEmpty) continue;
      final isTombstone = row['isActive'] == false || row['archivedAt'] != null;
      if (isTombstone) {
        tombstonedCustomerIds.add(id);
        continue;
      }
      customers.add(PosCustomer.fromJson(row));
    }

    String? walkInCustomerId;
    for (final c in customers) {
      if (c.isWalkIn) {
        walkInCustomerId = c.id;
        break;
      }
    }

    // 6) Fetch shop profile for ESC/POS receipt header/footer & e-wallet branding
    PosShopProfile? shopProfile;
    try {
      final profileRes = await _apiClient.get<Map<String, dynamic>>(
        '/api/v1/settings/shop-profile',
      );
      if (profileRes.data != null) {
        shopProfile = PosShopProfile.fromJson(profileRes.data!);
      }
    } catch (_) {
      // Optional; falls back to cached profile or JWT shop name.
    }

    // 7) Fetch real OwnerDashboardResponseDto (`sales.netSales`, `sales.invoiceCount`, etc.)
    PosOwnerSnapshot? ownerSnapshot;
    try {
      final dashRes = await _apiClient.get<Map<String, dynamic>>(
        '/api/v1/reports/owner-dashboard',
        queryParameters: effectiveBranchId.isNotEmpty
            ? <String, Object?>{'branchId': effectiveBranchId}
            : null,
      );
      final body = dashRes.data;
      final sales = body?['sales'] as Map<String, dynamic>?;
      final inventory = body?['inventory'] as Map<String, dynamic>?;
      final cashControl = body?['cashControl'] as Map<String, dynamic>?;
      final credit = body?['credit'] as Map<String, dynamic>?;
      if (sales != null) {
        ownerSnapshot = PosOwnerSnapshot(
          netSales: sales['netSales']?.toString() ?? '0',
          grossSales: sales['grossSales']?.toString() ?? '0',
          cashSales: sales['cashSales']?.toString() ?? '0',
          kpaySales: sales['kpaySales']?.toString() ?? '0',
          mmqrSales: sales['mmqrSales']?.toString() ?? '0',
          creditSales: sales['creditSales']?.toString() ?? '0',
          invoiceCount: (sales['invoiceCount'] as num?)?.toInt() ?? 0,
          lowStockCount: (inventory?['lowStockCount'] as num?)?.toInt() ?? 0,
          outOfStockCount: (inventory?['outOfStockCount'] as num?)?.toInt() ?? 0,
          openSessionsCount: (cashControl?['openSessionsCount'] as num?)?.toInt() ?? 0,
          totalOpenAr: credit?['totalOpenAr']?.toString() ?? '0',
        );
      }
    } catch (_) {
      // Optional for non-owner cashiers without dashboard report permission.
    }

    final productsIsDelta = effectiveProductsSince != null;
    final inventoryIsDelta = effectiveInventorySince != null;
    final customersIsDelta = effectiveCustomersSince != null;
    final anyDelta = productsIsDelta || inventoryIsDelta || customersIsDelta;

    return PosSyncSnapshot(
      resolvedBranchId: effectiveBranchId,
      branches: branches,
      catalog: catalog,
      customers: customers,
      walkInCustomerId: walkInCustomerId,
      shopProfile: shopProfile,
      ownerSnapshot: ownerSnapshot,
      isDelta: anyDelta,
      productsIsDelta: productsIsDelta,
      inventoryIsDelta: inventoryIsDelta,
      customersIsDelta: customersIsDelta,
      productsServerTime: prodResult.serverTime,
      inventoryServerTime: inventoryServerTime,
      customersServerTime: custResult.serverTime,
      tombstonedProductIds: tombstonedProductIds,
      tombstonedCustomerIds: tombstonedCustomerIds,
      inventoryStockDelta: stockByProduct,
    );
  }

  @override
  Future<PosCheckoutResponse> submitCheckout(OfflineQueuedSale sale) async {
    final paymentsPayload = _buildPaymentsPayload(sale);
    final approvalToken = sale.creditLimitApprovalToken?.trim();
    final response = await _apiClient.post<Map<String, dynamic>>(
      '/api/v1/sales/checkout',
      idempotencyKey: sale.idempotencyKey,
      headers: (approvalToken != null && approvalToken.isNotEmpty)
          ? <String, Object?>{'x-approval-token': approvalToken}
          : null,
      data: <String, Object?>{
        'branchId': sale.branchId,
        'customerId': sale.customerId,
        if (sale.parkedSaleId != null && sale.parkedSaleId!.isNotEmpty) 'saleId': sale.parkedSaleId,
        'channel': 'POS',
        'notes': 'Vela POS (${sale.offlineReceiptNumber})',
        'items': sale.lines
            .map(
              (line) => <String, Object?>{
                'productId': line.productId,
                'unitId': line.unitId,
                'quantity': _formatApiQuantity(line.quantity),
                'actualUnitPrice': _formatApiMoney(line.unitPrice),
                if (line.discountType != PosDiscountType.none &&
                    line.discountValue.trim().isNotEmpty) ...<String, Object?>{
                  'discountType': line.discountType == PosDiscountType.percentage
                      ? 'PERCENTAGE'
                      : 'FIXED',
                  'discountValue': _formatApiMoney(line.discountValue.trim()),
                },
              },
            )
            .toList(growable: false),
        if (sale.discountType != PosDiscountType.none && sale.discountValue.trim().isNotEmpty)
          'invoiceDiscount': <String, Object?>{
            'discountType': sale.discountType == PosDiscountType.percentage
                ? 'PERCENTAGE'
                : 'FIXED',
            'discountValue': _formatApiMoney(sale.discountValue.trim()),
          },
        if (sale.discountOverrideToken != null && sale.discountOverrideToken!.trim().isNotEmpty)
          'discountOverrideToken': sale.discountOverrideToken!.trim(),
        if (paymentsPayload.isNotEmpty) 'payments': paymentsPayload,
      },
    );

    final body = response.data ?? const <String, dynamic>{};
    final invoice = body['invoice'] as Map<String, dynamic>?;
    final saleMap = body['sale'] as Map<String, dynamic>?;
    return PosCheckoutResponse(
      invoiceNumber: invoice?['invoiceNumber'] as String? ?? sale.offlineReceiptNumber,
      saleNumber: saleMap?['saleNumber'] as String? ?? '',
    );
  }

  @override
  Future<OfflineSyncBatchResponse> submitOfflineSyncBatch(List<OfflineQueuedSale> sales) async {
    if (sales.isEmpty) {
      return const OfflineSyncBatchResponse(
        syncedCount: 0,
        oversoldCount: 0,
        alreadySyncedCount: 0,
        rejectedCount: 0,
        results: <OfflineSyncSaleResult>[],
      );
    }

    String? latestServerTime;
    var totalSynced = 0;
    var totalOversold = 0;
    var totalAlreadySynced = 0;
    var totalRejected = 0;
    final allResults = <OfflineSyncSaleResult>[];

    for (var offset = 0; offset < sales.length; offset += maxOfflineSyncBatchSize) {
      final end = offset + maxOfflineSyncBatchSize > sales.length
          ? sales.length
          : offset + maxOfflineSyncBatchSize;
      final chunk = sales.sublist(offset, end);

      try {
        final response = await _apiClient.post<Map<String, dynamic>>(
          '/api/v1/sales/offline-sync',
          data: <String, Object?>{
            'sales': chunk
                .map((sale) {
                  final paymentsPayload = _buildPaymentsPayload(sale);
                  return <String, Object?>{
                    'idempotencyKey': sale.idempotencyKey,
                    'offlineReceiptNumber': sale.offlineReceiptNumber,
                    'offlineSoldAt': sale.soldAtIso,
                    'branchId': sale.branchId,
                    'customerId': sale.customerId,
                    'notes': 'Vela POS (${sale.offlineReceiptNumber})',
                    'items': sale.lines
                        .map(
                          (line) => <String, Object?>{
                            'productId': line.productId,
                            'unitId': line.unitId,
                            'quantity': _formatApiQuantity(line.quantity),
                            'actualUnitPrice': _formatApiMoney(line.unitPrice),
                            if (line.discountType != PosDiscountType.none &&
                                line.discountValue.trim().isNotEmpty) ...<String, Object?>{
                              'discountType': line.discountType == PosDiscountType.percentage
                                  ? 'PERCENTAGE'
                                  : 'FIXED',
                              'discountValue': _formatApiMoney(line.discountValue.trim()),
                            },
                          },
                        )
                        .toList(growable: false),
                    if (sale.discountType != PosDiscountType.none &&
                        sale.discountValue.trim().isNotEmpty)
                      'invoiceDiscount': <String, Object?>{
                        'discountType': sale.discountType == PosDiscountType.percentage
                            ? 'PERCENTAGE'
                            : 'FIXED',
                        'discountValue': _formatApiMoney(sale.discountValue.trim()),
                      },
                    'payments': paymentsPayload,
                  };
                })
                .toList(growable: false),
          },
        );
        final batch = OfflineSyncBatchResponse.fromJson(response.data ?? const <String, dynamic>{});
        latestServerTime = batch.serverTime ?? latestServerTime;
        totalSynced += batch.syncedCount;
        totalOversold += batch.oversoldCount;
        totalAlreadySynced += batch.alreadySyncedCount;
        totalRejected += batch.rejectedCount;
        allResults.addAll(batch.results);
      } on PosApiException catch (err) {
        if (err.statusCode != 404) rethrow;
        // Graceful fallback against pre-Stage-2 servers without `/api/v1/sales/offline-sync`.
        for (final sale in chunk) {
          try {
            final res = await submitCheckout(sale);
            totalSynced += 1;
            allResults.add(
              OfflineSyncSaleResult(
                idempotencyKey: sale.idempotencyKey,
                offlineReceiptNumber: sale.offlineReceiptNumber,
                status: OfflineSyncSaleOutcomeStatus.synced,
                invoiceNumber: res.invoiceNumber,
                saleNumber: res.saleNumber,
                reconciliationStatus: 'NONE',
              ),
            );
          } on PosApiException catch (singleErr) {
            if (singleErr.isNetworkOffline) rethrow;
            totalRejected += 1;
            allResults.add(
              OfflineSyncSaleResult(
                idempotencyKey: sale.idempotencyKey,
                offlineReceiptNumber: sale.offlineReceiptNumber,
                status: OfflineSyncSaleOutcomeStatus.rejected,
                errorCode: singleErr.code,
                errorMessage: singleErr.message,
              ),
            );
          }
        }
      }
    }

    return OfflineSyncBatchResponse(
      serverTime: latestServerTime,
      syncedCount: totalSynced,
      oversoldCount: totalOversold,
      alreadySyncedCount: totalAlreadySynced,
      rejectedCount: totalRejected,
      results: List<OfflineSyncSaleResult>.unmodifiable(allResults),
    );
  }
}
