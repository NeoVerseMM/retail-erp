import 'package:decimal/decimal.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart';

import '../../../core/network/pos_api_client.dart';
import '../domain/pos_models.dart';

class PosSyncSnapshot {
  const PosSyncSnapshot({
    required this.resolvedBranchId,
    required this.branches,
    required this.catalog,
    required this.customers,
    required this.walkInCustomerId,
    this.shopProfile,
    this.ownerSnapshot,
  });

  final String resolvedBranchId;
  final List<PosBranch> branches;
  final List<PosCatalogItem> catalog;
  final List<PosCustomer> customers;
  final String? walkInCustomerId;
  final PosShopProfile? shopProfile;
  final PosOwnerSnapshot? ownerSnapshot;
}

class PosCheckoutResponse {
  const PosCheckoutResponse({required this.invoiceNumber, required this.saleNumber});

  final String invoiceNumber;
  final String saleNumber;
}

abstract interface class PosRemoteRepository {
  Future<PosSyncSnapshot> syncBranchData({
    required String branchId,
    List<String> allowedBranchIds = const <String>[],
  });

  Future<PosCheckoutResponse> submitCheckout(OfflineQueuedSale sale);
}

class RemotePosRepository implements PosRemoteRepository {
  const RemotePosRepository({required this._apiClient});

  static const int _pageLimit = 100;
  static const int _maxPages = 20;

  final PosApiClient _apiClient;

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

  Future<List<Map<String, dynamic>>> _fetchAllPages(
    String path, {
    Map<String, Object?> extraQuery = const <String, Object?>{},
  }) async {
    final allRows = <Map<String, dynamic>>[];
    for (var page = 1; page <= _maxPages; page++) {
      final response = await _apiClient.get<Map<String, dynamic>>(
        path,
        queryParameters: <String, Object?>{...extraQuery, 'page': page, 'limit': _pageLimit},
      );
      final data = (response.data?['data'] as List<dynamic>?) ?? const <dynamic>[];
      allRows.addAll(data.whereType<Map<String, dynamic>>());
      final meta = response.data?['meta'] as Map<String, dynamic>?;
      final hasNext = meta?['hasNextPage'] == true;
      if (!hasNext || data.isEmpty) {
        break;
      }
    }
    return allRows;
  }

  @override
  Future<PosSyncSnapshot> syncBranchData({
    required String branchId,
    List<String> allowedBranchIds = const <String>[],
  }) async {
    // 1) Resolve active branches & choose effective branchId
    var branches = const <PosBranch>[];
    try {
      final branchRows = await _fetchAllPages(
        '/api/v1/branches',
        extraQuery: const <String, Object?>{'isActive': true},
      );
      var parsedBranches = branchRows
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

    // 2) Fetch paginated active products (includeArchived=false matches ListProductsQueryDto)
    final prodRows = await _fetchAllPages(
      '/api/v1/products',
      extraQuery: const <String, Object?>{'includeArchived': false},
    );

    // 3) Fetch paginated branch inventory balances (quantityOnHand - reservedQuantity)
    final stockByProduct = <String, String>{};
    if (effectiveBranchId.isNotEmpty) {
      final invRows = await _fetchAllPages(
        '/api/v1/inventory',
        extraQuery: <String, Object?>{'branchId': effectiveBranchId},
      );
      for (final row in invRows) {
        final pid = row['productId'] as String? ?? '';
        if (pid.isEmpty) continue;
        final qoh = MoneyFormatter.parseOrZero(row['quantityOnHand']?.toString());
        final reserved = MoneyFormatter.parseOrZero(row['reservedQuantity']?.toString());
        final available = (qoh - reserved) < Decimal.zero ? Decimal.zero : (qoh - reserved);
        stockByProduct[pid] = _formatApiQuantity(available.toString());
      }
    }

    // 4) Assemble catalog using flat ProductSummaryDto & ProductConversionItemDto fields
    final catalog = <PosCatalogItem>[];
    for (final row in prodRows) {
      final id = row['id'] as String? ?? '';
      if (id.isEmpty) continue;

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

    // 5) Fetch paginated active customers (Walk-in + registered members/contractors)
    final custRows = await _fetchAllPages(
      '/api/v1/customers',
      extraQuery: const <String, Object?>{'includeArchived': false},
    );
    final customers = custRows
        .map(PosCustomer.fromJson)
        .where((c) => c.id.isNotEmpty)
        .toList(growable: false);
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

    return PosSyncSnapshot(
      resolvedBranchId: effectiveBranchId,
      branches: branches,
      catalog: catalog,
      customers: customers,
      walkInCustomerId: walkInCustomerId,
      shopProfile: shopProfile,
      ownerSnapshot: ownerSnapshot,
    );
  }

  @override
  Future<PosCheckoutResponse> submitCheckout(OfflineQueuedSale sale) async {
    final List<Map<String, Object?>> paymentsPayload;
    if (sale.splitPayments.isNotEmpty) {
      paymentsPayload = sale.splitPayments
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
    } else if (sale.isCreditSale) {
      paymentsPayload = const <Map<String, Object?>>[];
    } else {
      paymentsPayload = <Map<String, Object?>>[
        <String, Object?>{
          'paymentMethod': sale.paymentMethod.apiValue,
          'amount': _formatApiMoney(sale.grandTotal),
        },
      ];
    }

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
}
