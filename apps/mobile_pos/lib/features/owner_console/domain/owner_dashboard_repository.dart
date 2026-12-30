import 'owner_dashboard_models.dart';

abstract interface class OwnerDashboardRepository {
  Future<OwnerDashboardReport> fetchOwnerDashboard({String? branchId, String? businessDate});
}
