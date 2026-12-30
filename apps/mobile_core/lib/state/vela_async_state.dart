import 'package:flutter/foundation.dart' show immutable, listEquals;

/// Standardized immutable pagination state for Riverpod list controllers.
@immutable
class VelaPaginatedState<T> {
  const VelaPaginatedState({
    this.items = const <Never>[],
    this.page = 1,
    this.totalItems = 0,
    this.hasMore = false,
    this.isLoadingInitial = false,
    this.isLoadingMore = false,
    this.isRefreshing = false,
    this.errorMessage,
    this.errorRequestId,
  });

  final List<T> items;
  final int page;
  final int totalItems;
  final bool hasMore;
  final bool isLoadingInitial;
  final bool isLoadingMore;
  final bool isRefreshing;
  final String? errorMessage;
  final String? errorRequestId;

  /// Whether no items are currently loaded.
  bool get isEmpty => items.isEmpty;

  /// Whether a non-empty error message is currently present.
  bool get hasError => errorMessage != null && errorMessage!.trim().isNotEmpty;

  /// Whether any initial load, pagination load, or pull-to-refresh operation is in flight.
  bool get isBusy => isLoadingInitial || isLoadingMore || isRefreshing;

  /// Whether the next page can safely be requested right now.
  bool get canLoadMore => hasMore && !isBusy;

  VelaPaginatedState<T> copyWith({
    List<T>? items,
    int? page,
    int? totalItems,
    bool? hasMore,
    bool? isLoadingInitial,
    bool? isLoadingMore,
    bool? isRefreshing,
    String? errorMessage,
    String? errorRequestId,
    bool clearError = false,
  }) {
    return VelaPaginatedState<T>(
      items: items != null ? List<T>.unmodifiable(items) : this.items,
      page: page ?? this.page,
      totalItems: totalItems ?? this.totalItems,
      hasMore: hasMore ?? this.hasMore,
      isLoadingInitial: isLoadingInitial ?? this.isLoadingInitial,
      isLoadingMore: isLoadingMore ?? this.isLoadingMore,
      isRefreshing: isRefreshing ?? this.isRefreshing,
      errorMessage: clearError ? null : (errorMessage ?? this.errorMessage),
      errorRequestId: clearError ? null : (errorRequestId ?? this.errorRequestId),
    );
  }

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is VelaPaginatedState<T> &&
          runtimeType == other.runtimeType &&
          listEquals(items, other.items) &&
          page == other.page &&
          totalItems == other.totalItems &&
          hasMore == other.hasMore &&
          isLoadingInitial == other.isLoadingInitial &&
          isLoadingMore == other.isLoadingMore &&
          isRefreshing == other.isRefreshing &&
          errorMessage == other.errorMessage &&
          errorRequestId == other.errorRequestId;

  @override
  int get hashCode => Object.hash(
    Object.hashAll(items),
    page,
    totalItems,
    hasMore,
    isLoadingInitial,
    isLoadingMore,
    isRefreshing,
    errorMessage,
    errorRequestId,
  );

  @override
  String toString() =>
      'VelaPaginatedState<$T>(items: ${items.length}, page: $page, totalItems: $totalItems, '
      'hasMore: $hasMore, isLoadingInitial: $isLoadingInitial, isLoadingMore: $isLoadingMore, '
      'isRefreshing: $isRefreshing, hasError: $hasError)';
}

/// Standardized immutable mutation return envelope for Riverpod controllers.
@immutable
class VelaActionResult<T> {
  const VelaActionResult({
    required this.ok,
    this.data,
    this.errorMessage,
    this.errorCode,
    this.requestId,
  });

  /// Creates a successful mutation outcome carrying optional [data].
  const VelaActionResult.success([this.data])
    : ok = true,
      errorMessage = null,
      errorCode = null,
      requestId = null;

  /// Creates a failed mutation outcome with a user-safe [errorMessage] and optional diagnostics.
  const VelaActionResult.failure(String this.errorMessage, {this.errorCode, this.requestId})
    : ok = false,
      data = null;

  final bool ok;
  final T? data;
  final String? errorMessage;
  final String? errorCode;
  final String? requestId;

  bool get isSuccess => ok;
  bool get isFailure => !ok;

  /// Pattern-matches on [ok] without losing type safety.
  R when<R>({
    required R Function(T? data) success,
    required R Function(String errorMessage, String? errorCode, String? requestId) failure,
  }) {
    if (ok) {
      return success(data);
    }
    return failure(errorMessage ?? '', errorCode, requestId);
  }

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is VelaActionResult<T> &&
          runtimeType == other.runtimeType &&
          ok == other.ok &&
          data == other.data &&
          errorMessage == other.errorMessage &&
          errorCode == other.errorCode &&
          requestId == other.requestId;

  @override
  int get hashCode => Object.hash(ok, data, errorMessage, errorCode, requestId);

  @override
  String toString() => ok
      ? 'VelaActionResult<$T>.success(hasData: ${data != null})'
      : 'VelaActionResult<$T>.failure(errorCode: $errorCode, requestId: $requestId, '
            'errorMessage: $errorMessage)';
}
