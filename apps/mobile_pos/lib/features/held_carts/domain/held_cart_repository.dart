import 'held_cart_models.dart';

abstract interface class HeldCartRepository {
  Future<List<HeldSaleRecord>> listDrafts({required String branchId, int page = 1, int limit = 50});

  Future<HeldSaleRecord> parkCart(ParkCartRequest request);

  Future<HeldSaleRecord> updateDraft({
    required String saleId,
    required UpdateHeldCartRequest request,
  });

  Future<HeldSaleRecord> voidDraft(String saleId);
}
