import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:permission_handler/permission_handler.dart' as ph;

/// Cross-app runtime permissions managed by Vela and Vela POS.
enum VelaAppPermission {
  /// Camera permission for QR / barcode scanning and receipt capture.
  camera,

  /// Android 12+ / Bluetooth runtime permission to connect to paired thermal printers.
  bluetoothConnect,

  /// Android 12+ / Bluetooth runtime permission to scan for nearby thermal printers.
  bluetoothScan,
}

/// Platform-agnostic permission state decoupled from `package:permission_handler`.
enum VelaPermissionStatus { granted, denied, permanentlyDenied, restricted, unsupported }

/// Outcome of a [VelaPermissionService.request] workflow.
@immutable
class VelaPermissionResult {
  const VelaPermissionResult({
    required this.permission,
    required this.status,
    this.rationaleShown = false,
  });

  final VelaAppPermission permission;
  final VelaPermissionStatus status;
  final bool rationaleShown;

  /// Whether the requested permission is granted for runtime use.
  bool get isGranted => status == VelaPermissionStatus.granted;

  /// Whether the user must navigate to OS App Settings to enable this permission.
  bool get needsAppSettings =>
      status == VelaPermissionStatus.permanentlyDenied || status == VelaPermissionStatus.restricted;

  VelaPermissionResult copyWith({
    VelaAppPermission? permission,
    VelaPermissionStatus? status,
    bool? rationaleShown,
  }) {
    return VelaPermissionResult(
      permission: permission ?? this.permission,
      status: status ?? this.status,
      rationaleShown: rationaleShown ?? this.rationaleShown,
    );
  }

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is VelaPermissionResult &&
          runtimeType == other.runtimeType &&
          permission == other.permission &&
          status == other.status &&
          rationaleShown == other.rationaleShown;

  @override
  int get hashCode => Object.hash(permission, status, rationaleShown);

  @override
  String toString() =>
      'VelaPermissionResult(permission: ${permission.name}, status: ${status.name}, '
      'rationaleShown: $rationaleShown)';
}

/// Clean Architecture domain port for runtime permission checks and requests.
abstract interface class VelaPermissionService {
  /// Checks the current status of [permission] without prompting the user.
  Future<VelaPermissionStatus> check(VelaAppPermission permission);

  /// Requests [permission] with optional rationale confirmation.
  ///
  /// - If already granted, returns `granted` immediately without calling [showRationale]
  ///   or invoking the OS dialog.
  /// - If permanently denied, restricted, or unsupported, returns immediately without
  ///   showing rationale or prompting the OS.
  /// - If denied and [showRationale] is provided, awaits [showRationale] first and
  ///   returns `denied` with `rationaleShown: true` if the user cancels.
  /// - Otherwise invokes the underlying OS permission prompt.
  Future<VelaPermissionResult> request(
    VelaAppPermission permission, {
    Future<bool> Function()? showRationale,
  });

  /// Opens the operating system's application settings screen for this app.
  Future<bool> openSettings();
}

/// Production [VelaPermissionService] backed by `package:permission_handler`.
///
/// Gracefully handles `MissingPluginException`, `UnsupportedError`, and
/// `PlatformException` (including concurrent request rejections) and maps
/// Bluetooth permissions to iOS CoreBluetooth (`Permission.bluetooth`) on iOS
/// while using Android 12+ granular permissions on Android.
class PlatformVelaPermissionService implements VelaPermissionService {
  const PlatformVelaPermissionService();

  static final Map<VelaAppPermission, Future<VelaPermissionResult>> _inFlightRequests =
      <VelaAppPermission, Future<VelaPermissionResult>>{};

  @override
  Future<VelaPermissionStatus> check(VelaAppPermission permission) async {
    try {
      final status = await resolvePlatformPermission(permission).status;
      return _mapStatus(status);
    } on MissingPluginException {
      return VelaPermissionStatus.unsupported;
    } on UnsupportedError {
      return VelaPermissionStatus.unsupported;
    } on PlatformException {
      return VelaPermissionStatus.denied;
    }
  }

  @override
  Future<VelaPermissionResult> request(
    VelaAppPermission permission, {
    Future<bool> Function()? showRationale,
  }) {
    final existing = _inFlightRequests[permission];
    if (existing != null) {
      return existing;
    }
    final future = _executeRequest(permission, showRationale: showRationale);
    _inFlightRequests[permission] = future;
    future.whenComplete(() {
      if (identical(_inFlightRequests[permission], future)) {
        _inFlightRequests.remove(permission);
      }
    });
    return future;
  }

  Future<VelaPermissionResult> _executeRequest(
    VelaAppPermission permission, {
    Future<bool> Function()? showRationale,
  }) async {
    final current = await check(permission);
    if (current == VelaPermissionStatus.granted) {
      return VelaPermissionResult(
        permission: permission,
        status: VelaPermissionStatus.granted,
        rationaleShown: false,
      );
    }
    if (current == VelaPermissionStatus.permanentlyDenied ||
        current == VelaPermissionStatus.restricted ||
        current == VelaPermissionStatus.unsupported) {
      return VelaPermissionResult(permission: permission, status: current, rationaleShown: false);
    }

    var rationaleShown = false;
    if (showRationale != null) {
      rationaleShown = true;
      final proceed = await showRationale();
      if (!proceed) {
        return VelaPermissionResult(
          permission: permission,
          status: VelaPermissionStatus.denied,
          rationaleShown: true,
        );
      }
    }

    try {
      final next = await resolvePlatformPermission(permission).request();
      return VelaPermissionResult(
        permission: permission,
        status: _mapStatus(next),
        rationaleShown: rationaleShown,
      );
    } on MissingPluginException {
      return VelaPermissionResult(
        permission: permission,
        status: VelaPermissionStatus.unsupported,
        rationaleShown: rationaleShown,
      );
    } on UnsupportedError {
      return VelaPermissionResult(
        permission: permission,
        status: VelaPermissionStatus.unsupported,
        rationaleShown: rationaleShown,
      );
    } on PlatformException {
      return VelaPermissionResult(
        permission: permission,
        status: VelaPermissionStatus.denied,
        rationaleShown: rationaleShown,
      );
    }
  }

  @override
  Future<bool> openSettings() async {
    try {
      return await ph.openAppSettings();
    } on MissingPluginException {
      return false;
    } on UnsupportedError {
      return false;
    } on PlatformException {
      return false;
    }
  }

  /// Resolves the platform-specific `permission_handler` permission for [permission].
  ///
  /// On iOS, `permission_handler_apple` implements Bluetooth authorization solely
  /// through [ph.Permission.bluetooth]; Android 12+ requires granular
  /// [ph.Permission.bluetoothConnect] and [ph.Permission.bluetoothScan].
  @visibleForTesting
  static ph.Permission resolvePlatformPermission(
    VelaAppPermission permission, {
    TargetPlatform? platform,
  }) {
    final target = platform ?? defaultTargetPlatform;
    if (target == TargetPlatform.iOS) {
      return switch (permission) {
        VelaAppPermission.camera => ph.Permission.camera,
        VelaAppPermission.bluetoothConnect ||
        VelaAppPermission.bluetoothScan => ph.Permission.bluetooth,
      };
    }
    return switch (permission) {
      VelaAppPermission.camera => ph.Permission.camera,
      VelaAppPermission.bluetoothConnect => ph.Permission.bluetoothConnect,
      VelaAppPermission.bluetoothScan => ph.Permission.bluetoothScan,
    };
  }

  static VelaPermissionStatus _mapStatus(ph.PermissionStatus status) {
    return switch (status) {
      ph.PermissionStatus.granted ||
      ph.PermissionStatus.limited ||
      ph.PermissionStatus.provisional => VelaPermissionStatus.granted,
      ph.PermissionStatus.denied => VelaPermissionStatus.denied,
      ph.PermissionStatus.permanentlyDenied => VelaPermissionStatus.permanentlyDenied,
      ph.PermissionStatus.restricted => VelaPermissionStatus.restricted,
    };
  }
}

/// Deterministic in-memory fake for unit and widget tests.
class InMemoryVelaPermissionService implements VelaPermissionService {
  InMemoryVelaPermissionService({
    Map<VelaAppPermission, VelaPermissionStatus>? initialStatuses,
    Map<VelaAppPermission, VelaPermissionStatus>? requestOutcomes,
    this.grantOnRequest = true,
    this.openSettingsResult = true,
  }) : _statuses = Map<VelaAppPermission, VelaPermissionStatus>.of(
         initialStatuses ?? const <VelaAppPermission, VelaPermissionStatus>{},
       ),
       _requestOutcomes = Map<VelaAppPermission, VelaPermissionStatus>.of(
         requestOutcomes ?? const <VelaAppPermission, VelaPermissionStatus>{},
       );

  final Map<VelaAppPermission, VelaPermissionStatus> _statuses;
  final Map<VelaAppPermission, VelaPermissionStatus> _requestOutcomes;
  final List<VelaAppPermission> _checkedPermissions = <VelaAppPermission>[];
  final List<VelaAppPermission> _requestedPermissions = <VelaAppPermission>[];
  final List<VelaAppPermission> _osPromptedPermissions = <VelaAppPermission>[];

  /// Default grant behavior when [request] reaches the simulated OS prompt and
  /// no explicit per-permission outcome is configured.
  bool grantOnRequest;

  /// Return value for [openSettings].
  bool openSettingsResult;

  int _openSettingsCallCount = 0;

  /// Recorded calls to [check].
  List<VelaAppPermission> get checkedPermissions =>
      List<VelaAppPermission>.unmodifiable(_checkedPermissions);

  /// Recorded calls to [request].
  List<VelaAppPermission> get requestedPermissions =>
      List<VelaAppPermission>.unmodifiable(_requestedPermissions);

  /// Recorded calls that reached the simulated OS permission prompt.
  List<VelaAppPermission> get osPromptedPermissions =>
      List<VelaAppPermission>.unmodifiable(_osPromptedPermissions);

  /// Number of times [openSettings] was invoked.
  int get openSettingsCallCount => _openSettingsCallCount;

  /// Updates the current stored status for [permission].
  void setStatus(VelaAppPermission permission, VelaPermissionStatus status) {
    _statuses[permission] = status;
  }

  /// Configures the status returned when the simulated OS prompt runs for [permission].
  void setRequestOutcome(VelaAppPermission permission, VelaPermissionStatus status) {
    _requestOutcomes[permission] = status;
  }

  /// Clears recorded call history without resetting configured statuses.
  void resetHistory() {
    _checkedPermissions.clear();
    _requestedPermissions.clear();
    _osPromptedPermissions.clear();
    _openSettingsCallCount = 0;
  }

  @override
  Future<VelaPermissionStatus> check(VelaAppPermission permission) async {
    _checkedPermissions.add(permission);
    return _statuses[permission] ?? VelaPermissionStatus.denied;
  }

  @override
  Future<VelaPermissionResult> request(
    VelaAppPermission permission, {
    Future<bool> Function()? showRationale,
  }) async {
    _requestedPermissions.add(permission);
    final current = await check(permission);
    if (current == VelaPermissionStatus.granted) {
      return VelaPermissionResult(
        permission: permission,
        status: VelaPermissionStatus.granted,
        rationaleShown: false,
      );
    }
    if (current == VelaPermissionStatus.permanentlyDenied ||
        current == VelaPermissionStatus.restricted ||
        current == VelaPermissionStatus.unsupported) {
      return VelaPermissionResult(permission: permission, status: current, rationaleShown: false);
    }

    var rationaleShown = false;
    if (showRationale != null) {
      rationaleShown = true;
      final proceed = await showRationale();
      if (!proceed) {
        return VelaPermissionResult(
          permission: permission,
          status: VelaPermissionStatus.denied,
          rationaleShown: true,
        );
      }
    }

    _osPromptedPermissions.add(permission);
    final nextStatus =
        _requestOutcomes[permission] ??
        (grantOnRequest ? VelaPermissionStatus.granted : VelaPermissionStatus.denied);
    _statuses[permission] = nextStatus;

    return VelaPermissionResult(
      permission: permission,
      status: nextStatus,
      rationaleShown: rationaleShown,
    );
  }

  @override
  Future<bool> openSettings() async {
    _openSettingsCallCount += 1;
    return openSettingsResult;
  }
}

/// Shared Riverpod provider for runtime permission handling across Vela apps.
final velaPermissionServiceProvider = Provider<VelaPermissionService>(
  (ref) => const PlatformVelaPermissionService(),
);
