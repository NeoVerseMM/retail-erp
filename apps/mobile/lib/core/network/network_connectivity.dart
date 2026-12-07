import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// Callback bridge updated by [ApiClient] transport interceptors and portal
/// controllers without creating circular provider dependencies.
class NetworkConnectivityTracker {
  ValueChanged<bool>? _listener;
  bool _isOffline = false;

  bool get isOffline => _isOffline;

  void setListener(ValueChanged<bool>? listener) {
    _listener = listener;
  }

  void reportOffline() {
    if (_isOffline) {
      return;
    }
    _isOffline = true;
    _listener?.call(true);
  }

  void reportOnline() {
    if (!_isOffline) {
      return;
    }
    _isOffline = false;
    _listener?.call(false);
  }
}

@immutable
class NetworkConnectivityState {
  const NetworkConnectivityState({this.isOffline = false, this.isReconnecting = false});

  final bool isOffline;
  final bool isReconnecting;

  NetworkConnectivityState copyWith({bool? isOffline, bool? isReconnecting}) {
    return NetworkConnectivityState(
      isOffline: isOffline ?? this.isOffline,
      isReconnecting: isReconnecting ?? this.isReconnecting,
    );
  }

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is NetworkConnectivityState &&
          runtimeType == other.runtimeType &&
          isOffline == other.isOffline &&
          isReconnecting == other.isReconnecting;

  @override
  int get hashCode => Object.hash(isOffline, isReconnecting);
}

final networkConnectivityTrackerProvider = Provider<NetworkConnectivityTracker>((ref) {
  return NetworkConnectivityTracker();
});

class NetworkConnectivityNotifier extends Notifier<NetworkConnectivityState> {
  @override
  NetworkConnectivityState build() {
    final tracker = ref.watch(networkConnectivityTrackerProvider);
    tracker.setListener(_handleTrackerChange);
    ref.onDispose(() {
      tracker.setListener(null);
    });
    return NetworkConnectivityState(isOffline: tracker.isOffline);
  }

  void _handleTrackerChange(bool isOffline) {
    if (state.isOffline == isOffline) {
      return;
    }
    state = state.copyWith(isOffline: isOffline);
  }

  void setOffline(bool value) {
    final tracker = ref.read(networkConnectivityTrackerProvider);
    if (value) {
      tracker.reportOffline();
    } else {
      tracker.reportOnline();
    }
    if (state.isOffline != value) {
      state = state.copyWith(isOffline: value);
    }
  }

  void setReconnecting(bool value) {
    if (state.isReconnecting == value) {
      return;
    }
    state = state.copyWith(isReconnecting: value);
  }

  void reset() {
    ref.read(networkConnectivityTrackerProvider).reportOnline();
    if (state.isOffline || state.isReconnecting) {
      state = const NetworkConnectivityState();
    }
  }
}

final networkConnectivityProvider =
    NotifierProvider<NetworkConnectivityNotifier, NetworkConnectivityState>(
      NetworkConnectivityNotifier.new,
    );
