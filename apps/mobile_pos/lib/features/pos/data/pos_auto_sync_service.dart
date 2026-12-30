import 'dart:async';

import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart';

/// Platform-neutral connectivity adapter emitting `true` when any network
/// transport is available and `false` when the device is offline.
abstract interface class ConnectivityStreamAdapter {
  Future<bool> checkOnline();
  Stream<bool> get onOnlineChanged;
}

/// Production [ConnectivityStreamAdapter] backed by `connectivity_plus`.
class ConnectivityPlusAdapter implements ConnectivityStreamAdapter {
  ConnectivityPlusAdapter({Connectivity? connectivity})
    : _connectivity = connectivity ?? Connectivity();

  final Connectivity _connectivity;

  /// Returns `true` when at least one active network interface is present.
  static bool isOnlineFromResults(List<ConnectivityResult> results) {
    return results.any((ConnectivityResult result) => result != ConnectivityResult.none);
  }

  @override
  Future<bool> checkOnline() async {
    final results = await _connectivity.checkConnectivity();
    return isOnlineFromResults(results);
  }

  @override
  Stream<bool> get onOnlineChanged {
    return _connectivity.onConnectivityChanged.map(isOnlineFromResults).distinct();
  }
}

/// Callback invoked by [PosAutoSyncService] when an automatic or manual sync
/// pass should run.
typedef PosSyncTriggerCallback = Future<void> Function({required bool hasPendingOutbox});

/// Coordinates automatic offline outbox replay and background catalog sync for
/// Vela POS across connectivity transitions (`offline -> online`), periodic
/// background ticks, and explicit counter pokes (`triggerNow`).
///
/// Guarantees:
/// - Debounces rapid connectivity flaps so unstable 4G/Wi-Fi never storms the API.
/// - Single-flight locking prevents overlapping triggers from double-submitting.
/// - Exponential backoff (`15s -> 30s -> 60s ... max 5m`) dampens retries while
///   the API or network is degraded, resetting immediately upon success or reconnect.
/// - Clean [stop] / [dispose] tears down all subscriptions and timers safely.
class PosAutoSyncService {
  PosAutoSyncService({
    required this._onTriggerSync,
    ConnectivityStreamAdapter? connectivityAdapter,
    this._connectivityTracker,
    this._hasPendingOutbox,
    this.periodicInterval = const Duration(seconds: 45),
    this.debounceDuration = const Duration(milliseconds: 500),
    this.initialBackoff = const Duration(seconds: 15),
    this.maxBackoff = const Duration(minutes: 5),
    this.syncOnStartIfPending = true,
    DateTime Function()? clock,
  }) : _connectivityAdapter = connectivityAdapter ?? ConnectivityPlusAdapter(),
       _clock = clock ?? DateTime.now;

  final PosSyncTriggerCallback _onTriggerSync;
  final ConnectivityStreamAdapter _connectivityAdapter;
  final NetworkConnectivityTracker? _connectivityTracker;
  final FutureOr<bool> Function()? _hasPendingOutbox;
  final Duration periodicInterval;
  final Duration debounceDuration;
  final Duration initialBackoff;
  final Duration maxBackoff;
  final bool syncOnStartIfPending;
  final DateTime Function() _clock;

  StreamSubscription<bool>? _connectivitySub;
  Timer? _periodicTimer;
  Timer? _debounceTimer;
  Timer? _backoffTimer;

  Future<void>? _inFlightSync;
  bool _pendingFollowUp = false;
  bool? _pendingFollowUpHasOutboxOverride;

  bool _isRunning = false;
  bool _disposed = false;
  bool _receivedStreamEvent = false;
  bool? _isOnline;

  DateTime? _lastAutoSyncAt;
  DateTime? _nextRetryAt;
  int _consecutiveFailures = 0;
  Object? _lastError;

  bool get isRunning => _isRunning;
  bool get isDisposed => _disposed;
  bool get isSyncing => _inFlightSync != null;
  bool get isOnline => _isOnline ?? !(_connectivityTracker?.isOffline ?? false);
  DateTime? get lastAutoSyncAt => _lastAutoSyncAt;
  DateTime? get nextRetryAt => _nextRetryAt;
  int get consecutiveFailures => _consecutiveFailures;
  Object? get lastError => _lastError;

  /// Computes the exponential backoff duration for [failureCount] (`1 -> 15s`,
  /// `2 -> 30s`, `3 -> 60s`, ..., capped at [maxBackoff]).
  Duration computeBackoffDelay(int failureCount) {
    if (failureCount <= 0) {
      return Duration.zero;
    }
    var delayMs = initialBackoff.inMilliseconds;
    final maxMs = maxBackoff.inMilliseconds;
    if (delayMs <= 0 || maxMs <= 0) {
      return Duration.zero;
    }
    final doublings = (failureCount - 1).clamp(0, 20);
    for (var i = 0; i < doublings; i++) {
      if (delayMs >= maxMs) {
        return Duration(milliseconds: maxMs);
      }
      delayMs *= 2;
    }
    return Duration(milliseconds: delayMs > maxMs ? maxMs : delayMs);
  }

  /// Starts connectivity observation and periodic background sync ticks.
  void start() {
    if (_disposed || _isRunning) {
      return;
    }
    _isRunning = true;
    _receivedStreamEvent = false;

    _connectivitySub = _connectivityAdapter.onOnlineChanged.listen(
      _handleConnectivityEvent,
      onError: (Object _) {
        // Ignore transient platform connectivity plugin errors; periodic timer still runs.
      },
    );

    if (periodicInterval > Duration.zero) {
      _periodicTimer = Timer.periodic(periodicInterval, (_) => _onPeriodicTick());
    }

    unawaited(_probeInitialConnectivity());
  }

  /// Stops connectivity listeners and cancels all scheduled timers without
  /// permanently disposing the service.
  void stop() {
    _isRunning = false;
    unawaited(_connectivitySub?.cancel());
    _connectivitySub = null;
    _periodicTimer?.cancel();
    _periodicTimer = null;
    _debounceTimer?.cancel();
    _debounceTimer = null;
    _backoffTimer?.cancel();
    _backoffTimer = null;
    _nextRetryAt = null;
    _pendingFollowUp = false;
    _pendingFollowUpHasOutboxOverride = null;
  }

  /// Permanently stops the service and cancels all timers and subscriptions.
  void dispose() {
    if (_disposed) {
      return;
    }
    _disposed = true;
    stop();
  }

  /// Manually pokes the sync pipeline (e.g., immediately after queuing a sale,
  /// tapping "Sync Now", or returning to the foreground on app resume).
  ///
  /// Overlapping calls while a sync is already in flight coalesce onto the
  /// active flight by default so the server is never double-submitted. Set
  /// [forceFollowUp] to `true` when new local outbox data was queued mid-flight
  /// and needs one trailing pass after the current flight completes.
  Future<void> triggerNow({bool? hasPendingOutbox, bool forceFollowUp = false}) {
    if (_disposed) {
      return Future<void>.value();
    }
    _debounceTimer?.cancel();
    _debounceTimer = null;
    _backoffTimer?.cancel();
    _backoffTimer = null;
    _nextRetryAt = null;

    final inFlight = _inFlightSync;
    if (inFlight != null) {
      if (forceFollowUp) {
        _pendingFollowUp = true;
        if (hasPendingOutbox != null) {
          _pendingFollowUpHasOutboxOverride =
              (_pendingFollowUpHasOutboxOverride ?? false) || hasPendingOutbox;
        }
      }
      return inFlight;
    }

    return _runSingleFlight(hasPendingOutboxOverride: hasPendingOutbox);
  }

  Future<void> _probeInitialConnectivity() async {
    try {
      final online = await _connectivityAdapter.checkOnline();
      if (_disposed || !_isRunning || _receivedStreamEvent) {
        return;
      }
      _isOnline = online;
      if (!online) {
        _connectivityTracker?.reportOffline();
        return;
      }
      _connectivityTracker?.reportOnline();
      if (syncOnStartIfPending && _hasPendingOutbox != null) {
        final pending = await _hasPendingOutbox();
        if (pending && _isRunning && !_disposed && _isOnline == true) {
          _scheduleDebouncedSync();
        }
      }
    } catch (_) {
      // If initial connectivity probe fails, stay resilient and await stream events.
    }
  }

  void _handleConnectivityEvent(bool online) {
    if (_disposed || !_isRunning) {
      return;
    }
    _receivedStreamEvent = true;
    final wasOffline = _isOnline == false || (_connectivityTracker?.isOffline ?? false);
    _isOnline = online;

    if (!online) {
      _debounceTimer?.cancel();
      _debounceTimer = null;
      _backoffTimer?.cancel();
      _backoffTimer = null;
      _nextRetryAt = null;
      _connectivityTracker?.reportOffline();
      return;
    }

    _connectivityTracker?.reportOnline();
    if (wasOffline) {
      _backoffTimer?.cancel();
      _backoffTimer = null;
      _nextRetryAt = null;
      _scheduleDebouncedSync();
    }
  }

  void _scheduleDebouncedSync() {
    if (_disposed || !_isRunning || _isOnline == false) {
      return;
    }
    _debounceTimer?.cancel();
    _debounceTimer = Timer(debounceDuration, () {
      _debounceTimer = null;
      if (_disposed || !_isRunning || _isOnline == false) {
        return;
      }
      if (_inFlightSync != null) {
        return;
      }
      unawaited(_runSingleFlight());
    });
  }

  void _onPeriodicTick() {
    if (_disposed || !_isRunning || _isOnline == false) {
      return;
    }
    if (_inFlightSync != null || _debounceTimer != null) {
      return;
    }
    final retryAt = _nextRetryAt;
    if (retryAt != null && _clock().isBefore(retryAt)) {
      return;
    }
    unawaited(_runSingleFlight());
  }

  void _onBackoffTimerFired() {
    _backoffTimer = null;
    if (_disposed || !_isRunning || _isOnline == false) {
      return;
    }
    _nextRetryAt = null;
    if (_inFlightSync != null) {
      return;
    }
    unawaited(_runSingleFlight());
  }

  Future<void> _runSingleFlight({bool? hasPendingOutboxOverride}) {
    final existing = _inFlightSync;
    if (existing != null) {
      return existing;
    }

    final future = _executeSync(hasPendingOutboxOverride: hasPendingOutboxOverride);
    _inFlightSync = future;
    return future;
  }

  Future<void> _executeSync({bool? hasPendingOutboxOverride}) async {
    var succeeded = false;
    try {
      final hasPending = hasPendingOutboxOverride ?? (await _hasPendingOutbox?.call() ?? false);
      if (_disposed) {
        return;
      }
      await _onTriggerSync(hasPendingOutbox: hasPending);
      if (_disposed) {
        return;
      }
      succeeded = true;
      _consecutiveFailures = 0;
      _lastError = null;
      _nextRetryAt = null;
      _backoffTimer?.cancel();
      _backoffTimer = null;
      _lastAutoSyncAt = _clock().toUtc();
      if (_isOnline != false) {
        _connectivityTracker?.reportOnline();
      }
    } catch (error) {
      if (_disposed) {
        return;
      }
      _consecutiveFailures += 1;
      _lastError = error;
      final delay = computeBackoffDelay(_consecutiveFailures);
      if (_isRunning && _isOnline != false && delay > Duration.zero) {
        _nextRetryAt = _clock().add(delay);
        _backoffTimer?.cancel();
        _backoffTimer = Timer(delay, _onBackoffTimerFired);
      } else {
        _nextRetryAt = null;
      }
    } finally {
      _inFlightSync = null;
      final shouldFollowUp = succeeded && _pendingFollowUp && !_disposed && _isOnline != false;
      final followUpOverride = _pendingFollowUpHasOutboxOverride;
      _pendingFollowUp = false;
      _pendingFollowUpHasOutboxOverride = null;
      if (shouldFollowUp) {
        unawaited(_runSingleFlight(hasPendingOutboxOverride: followUpOverride));
      }
    }
  }
}
