import '../../../core/network/pos_api_client.dart';
import '../domain/owner_dashboard_models.dart';
import '../domain/owner_dashboard_repository.dart';

class RemoteOwnerDashboardRepository implements OwnerDashboardRepository {
  const RemoteOwnerDashboardRepository({required this._apiClient});

  final PosApiClient _apiClient;

  @override
  Future<OwnerDashboardReport> fetchOwnerDashboard({String? branchId, String? businessDate}) async {
    final trimmedBranch = branchId?.trim();
    final trimmedDate = businessDate?.trim();
    final query = <String, Object?>{
      if (trimmedBranch != null && trimmedBranch.isNotEmpty) 'branchId': trimmedBranch,
      if (trimmedDate != null && trimmedDate.isNotEmpty) 'businessDate': trimmedDate,
    };

    final response = await _apiClient.get<Map<String, dynamic>>(
      '/api/v1/reports/owner-dashboard',
      queryParameters: query.isEmpty ? null : query,
    );
    return OwnerDashboardReport.fromJson(response.data ?? const <String, dynamic>{});
  }
}
