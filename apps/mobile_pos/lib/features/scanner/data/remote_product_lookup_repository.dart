import 'package:decimal/decimal.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart';

import '../../../core/network/pos_api_client.dart';
import '../../auth/presentation/staff_auth_controller.dart';
import '../../pos/domain/pos_models.dart';
import '../domain/product_lookup_repository.dart';

class RemoteProductLookupRepository implements ProductLookupRepository {
  const RemoteProductLookupRepository({required this._apiClient});

  final PosApiClient _apiClient;

  @override
  Future<ProductLookupResult> lookup({
    required String code,
    String? branchId,
    int limit = 20,
  }) async {
    final normalizedCode = normalizeMyanmarDigits(code).trim();
    final trimmedBranch = branchId?.trim();
    final response = await _apiClient.get<Map<String, dynamic>>(
      '/api/v1/products/lookup',
      queryParameters: <String, Object?>{
        'code': normalizedCode,
        if (trimmedBranch != null && trimmedBranch.isNotEmpty) 'branchId': trimmedBranch,
        'limit': limit.clamp(1, 50),
      },
    );

    final body = response.data ?? const <String, dynamic>{};
    final matchType = ProductLookupMatchType.fromApi(body['matchType'] as String?);
    final rawMatches = (body['matches'] as List<dynamic>?) ?? const <dynamic>[];
    final items = rawMatches
        .whereType<Map<String, dynamic>>()
        .map(_parseLookupItem)
        .where((item) => item.productId.isNotEmpty)
        .toList(growable: false);

    return ProductLookupResult(matchType: matchType, matches: items);
  }

  PosCatalogItem _parseLookupItem(Map<String, dynamic> row) {
    final id = row['id'] as String? ?? row['productId'] as String? ?? '';
    final baseUnitId = row['baseUnitId'] as String? ?? '';
    final baseUnitCode = row['baseUnitCode'] as String? ?? 'PCS';
    final baseUnitName = row['baseUnitName'] as String? ?? baseUnitCode;
    final baseAllowsDecimal = row['baseUnitAllowsDecimal'] == true;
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
          unitCode: conv['unitCode'] as String? ?? 'UNIT',
          unitName: conv['unitName'] as String? ?? 'Unit',
          factorToBase: factorRaw,
          defaultUnitPrice: resolvedUnitPrice,
          allowsDecimal: conv['allowsDecimal'] == true,
          isDefaultSaleUnit: conv['isDefaultSaleUnit'] == true,
        ),
      );
    }

    final rawBranchQty = row['branchQuantityOnHand']?.toString();
    final stockDec = rawBranchQty != null ? MoneyFormatter.parseOrZero(rawBranchQty) : Decimal.zero;
    final stockStr = stockDec.toString();
    final cleanStock = stockStr.contains('.')
        ? stockStr.replaceAll(RegExp(r'0+$'), '').replaceAll(RegExp(r'\.$'), '')
        : stockStr;

    return PosCatalogItem(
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
      availableStock: cleanStock,
      units: units,
    );
  }
}

final productLookupRepositoryProvider = Provider<ProductLookupRepository>((ref) {
  return RemoteProductLookupRepository(apiClient: ref.watch(posApiClientProvider));
});
