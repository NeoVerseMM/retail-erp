import 'package:flutter/foundation.dart';

import '../../pos/domain/pos_models.dart';

enum ProductLookupMatchType {
  exact('EXACT'),
  search('SEARCH');

  const ProductLookupMatchType(this.apiValue);

  final String apiValue;

  static ProductLookupMatchType fromApi(String? raw) => (raw ?? '').trim().toUpperCase() == 'EXACT'
      ? ProductLookupMatchType.exact
      : ProductLookupMatchType.search;
}

@immutable
class ProductLookupResult {
  const ProductLookupResult({required this.matchType, required this.matches});

  final ProductLookupMatchType matchType;
  final List<PosCatalogItem> matches;

  bool get isExactSingleMatch => matchType == ProductLookupMatchType.exact && matches.length == 1;
}

abstract interface class ProductLookupRepository {
  Future<ProductLookupResult> lookup({required String code, String? branchId, int limit = 20});
}
