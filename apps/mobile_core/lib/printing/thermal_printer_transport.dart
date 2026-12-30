import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

enum ThermalPrinterConnectionType { lanTcp, bluetooth }

@immutable
class ThermalPrinterConfig {
  const ThermalPrinterConfig({
    this.connectionType = ThermalPrinterConnectionType.lanTcp,
    this.host = '',
    this.port = 9100,
    this.bluetoothAddress = '',
    this.bluetoothName = '',
    this.paperWidthMm = 80,
    this.autoOpenCashDrawer = false,
    this.preferBitmapForMyanmar = true,
  });

  final ThermalPrinterConnectionType connectionType;
  final String host;
  final int port;
  final String bluetoothAddress;
  final String bluetoothName;
  final int paperWidthMm;
  final bool autoOpenCashDrawer;
  final bool preferBitmapForMyanmar;

  bool get isConfigured => switch (connectionType) {
    ThermalPrinterConnectionType.lanTcp => host.trim().isNotEmpty && port > 0 && port <= 65535,
    ThermalPrinterConnectionType.bluetooth => bluetoothAddress.trim().isNotEmpty,
  };

  String get displayLabel => switch (connectionType) {
    ThermalPrinterConnectionType.lanTcp =>
      host.trim().isEmpty ? 'LAN Printer (not set)' : '${host.trim()}:$port',
    ThermalPrinterConnectionType.bluetooth =>
      bluetoothName.trim().isNotEmpty
          ? bluetoothName.trim()
          : (bluetoothAddress.trim().isEmpty
                ? 'Bluetooth Printer (not set)'
                : bluetoothAddress.trim()),
  };

  ThermalPrinterConfig copyWith({
    ThermalPrinterConnectionType? connectionType,
    String? host,
    int? port,
    String? bluetoothAddress,
    String? bluetoothName,
    int? paperWidthMm,
    bool? autoOpenCashDrawer,
    bool? preferBitmapForMyanmar,
  }) {
    return ThermalPrinterConfig(
      connectionType: connectionType ?? this.connectionType,
      host: host ?? this.host,
      port: port ?? this.port,
      bluetoothAddress: bluetoothAddress ?? this.bluetoothAddress,
      bluetoothName: bluetoothName ?? this.bluetoothName,
      paperWidthMm: paperWidthMm ?? this.paperWidthMm,
      autoOpenCashDrawer: autoOpenCashDrawer ?? this.autoOpenCashDrawer,
      preferBitmapForMyanmar: preferBitmapForMyanmar ?? this.preferBitmapForMyanmar,
    );
  }
}

@immutable
class BluetoothPrinterDevice {
  const BluetoothPrinterDevice({
    required this.name,
    required this.address,
    this.isConnected = false,
  });

  factory BluetoothPrinterDevice.fromMap(Map<Object?, Object?> map) {
    final rawAddress = map['address'] is String ? (map['address']! as String).trim() : '';
    final rawName = map['name'] is String ? (map['name']! as String).trim() : '';
    final rawConnected = map['isConnected'];
    return BluetoothPrinterDevice(
      name: rawName.isNotEmpty
          ? rawName
          : (rawAddress.isNotEmpty ? rawAddress : 'Bluetooth Printer'),
      address: rawAddress,
      isConnected: rawConnected is bool ? rawConnected : false,
    );
  }

  final String name;
  final String address;
  final bool isConnected;

  @override
  bool operator ==(Object other) {
    if (identical(this, other)) return true;
    return other is BluetoothPrinterDevice &&
        other.name == name &&
        other.address == address &&
        other.isConnected == isConnected;
  }

  @override
  int get hashCode => Object.hash(name, address, isConnected);

  @override
  String toString() =>
      'BluetoothPrinterDevice(name: $name, address: $address, isConnected: $isConnected)';
}

/// Port for discovering paired (Android RFCOMM) or nearby/connected (iOS BLE)
/// Bluetooth thermal printers.
abstract interface class BluetoothPrinterDiscovery {
  Future<List<BluetoothPrinterDevice>> listPairedDevices();
}

@immutable
class ThermalPrintResult {
  const ThermalPrintResult({required this.ok, required this.message});

  final bool ok;
  final String message;
}

/// Clean transport port so LAN TCP (`:9100`), Bluetooth Classic/BLE, or Sunmi
/// hardware SDKs can be plugged into Vela POS without coupling UI or domain code.
abstract interface class ThermalPrinterTransport {
  Future<ThermalPrintResult> sendBytes({
    required ThermalPrinterConfig config,
    required Uint8List bytes,
  });
}

/// Built-in zero-dependency LAN Wi-Fi / Ethernet ESC/POS socket printer (`TCP :9100`).
class LanTcpThermalPrinterTransport implements ThermalPrinterTransport {
  const LanTcpThermalPrinterTransport({this.timeout = const Duration(seconds: 5)});

  final Duration timeout;

  @override
  Future<ThermalPrintResult> sendBytes({
    required ThermalPrinterConfig config,
    required Uint8List bytes,
  }) async {
    if (config.connectionType == ThermalPrinterConnectionType.bluetooth) {
      return const ThermalPrintResult(
        ok: false,
        message: 'Bluetooth hardware bridge is not attached on this build. Connect a LAN thermal printer (port 9100) or enable the Android Bluetooth plugin.',
      );
    }

    final host = config.host.trim();
    if (host.isEmpty || config.port <= 0 || config.port > 65535) {
      return const ThermalPrintResult(
        ok: false,
        message: 'Enter a valid thermal printer IP address and port (default 9100).',
      );
    }

    Socket? socket;
    try {
      socket = await Socket.connect(host, config.port, timeout: timeout);
      socket.add(bytes);
      await socket.flush();
      return ThermalPrintResult(
        ok: true,
        message: 'Printed ${bytes.length} bytes to $host:${config.port}.',
      );
    } on SocketException catch (err) {
      return ThermalPrintResult(
        ok: false,
        message: 'Could not reach printer at $host:${config.port} (${err.message}).',
      );
    } catch (err) {
      return ThermalPrintResult(ok: false, message: 'Printer error: $err');
    } finally {
      await socket?.close();
    }
  }
}

/// Native MethodChannel transport for Android RFCOMM (SPP) and iOS CoreBluetooth
/// (BLE) thermal receipt printers.
class MethodChannelBluetoothPrinterTransport
    implements ThermalPrinterTransport, BluetoothPrinterDiscovery {
  const MethodChannelBluetoothPrinterTransport({this.channel = defaultChannel});

  static const String channelName = 'com.duwunstar.velapos/bluetooth_printer';
  static const MethodChannel defaultChannel = MethodChannel(channelName);

  final MethodChannel channel;

  @override
  Future<List<BluetoothPrinterDevice>> listPairedDevices() async {
    try {
      final rawList = await channel.invokeListMethod<Object?>('listPairedDevices');
      if (rawList == null) {
        return const <BluetoothPrinterDevice>[];
      }
      final devices = <BluetoothPrinterDevice>[];
      for (final item in rawList) {
        if (item is Map<Object?, Object?>) {
          final device = BluetoothPrinterDevice.fromMap(item);
          if (device.address.isNotEmpty) {
            devices.add(device);
          }
        }
      }
      return List<BluetoothPrinterDevice>.unmodifiable(devices);
    } on MissingPluginException {
      return const <BluetoothPrinterDevice>[];
    } on PlatformException catch (err) {
      throw PlatformException(
        code: err.code,
        message: _friendlyPlatformError(err),
        details: err.details,
        stacktrace: err.stacktrace,
      );
    }
  }

  @override
  Future<ThermalPrintResult> sendBytes({
    required ThermalPrinterConfig config,
    required Uint8List bytes,
  }) async {
    if (config.connectionType != ThermalPrinterConnectionType.bluetooth) {
      return const ThermalPrintResult(
        ok: false,
        message: 'Bluetooth transport only supports Bluetooth thermal printers.',
      );
    }

    final address = config.bluetoothAddress.trim();
    if (address.isEmpty) {
      return const ThermalPrintResult(
        ok: false,
        message: 'Select a paired Bluetooth thermal printer first.',
      );
    }

    if (bytes.isEmpty) {
      return const ThermalPrintResult(ok: false, message: 'Nothing to print.');
    }

    try {
      final response = await channel.invokeMethod<Object?>('printBytes', <String, Object?>{
        'address': address,
        'bytes': bytes,
      });

      if (response is Map<Object?, Object?>) {
        final ok = response['ok'] == true;
        final rawMessage = response['message'];
        final message = rawMessage is String && rawMessage.trim().isNotEmpty
            ? rawMessage.trim()
            : (ok
                  ? 'Printed ${bytes.length} bytes to ${config.displayLabel}.'
                  : 'Bluetooth printer rejected the print job.');
        return ThermalPrintResult(ok: ok, message: message);
      }

      if (response == false) {
        return const ThermalPrintResult(
          ok: false,
          message: 'Bluetooth printer rejected the print job.',
        );
      }

      return ThermalPrintResult(
        ok: true,
        message: 'Printed ${bytes.length} bytes to ${config.displayLabel}.',
      );
    } on MissingPluginException {
      return const ThermalPrintResult(
        ok: false,
        message: 'Bluetooth printing is not supported on this platform. Connect a LAN thermal printer (port 9100) or use Android/iOS.',
      );
    } on PlatformException catch (err) {
      return ThermalPrintResult(ok: false, message: _friendlyPlatformError(err));
    } catch (err) {
      return ThermalPrintResult(ok: false, message: 'Bluetooth printer error: $err');
    }
  }

  static String _friendlyPlatformError(PlatformException err) {
    final msg = err.message?.trim();
    if (msg != null && msg.isNotEmpty) {
      return msg;
    }
    return switch (err.code) {
      'BLUETOOTH_PERMISSION_DENIED' => 'Bluetooth permission is required to connect to thermal printers. Grant permission in device settings.',
      'BLUETOOTH_OFF' => 'Bluetooth is turned off. Enable Bluetooth and try again.',
      'BLUETOOTH_UNAVAILABLE' => 'Bluetooth hardware is not available on this device.',
      'DEVICE_NOT_FOUND' =>
        'Bluetooth printer not found. Pair the printer in device settings and try again.',
      'CHARACTERISTIC_NOT_FOUND' =>
        'Connected Bluetooth device does not expose a writable thermal printer characteristic.',
      'PRINTER_BUSY' => 'Bluetooth printer is currently busy with another print job.',
      'CONNECTION_FAILED' =>
        'Could not connect to the Bluetooth thermal printer. Check power and range.',
      _ => 'Bluetooth printer error (${err.code}).',
    };
  }
}

/// Unified transport delegating LAN TCP (`:9100`) and Bluetooth RFCOMM/BLE
/// thermal printing to their respective platform adapters.
class CompositeThermalPrinterTransport
    implements ThermalPrinterTransport, BluetoothPrinterDiscovery {
  const CompositeThermalPrinterTransport({
    this.lanTransport = const LanTcpThermalPrinterTransport(),
    this.bluetoothTransport = const MethodChannelBluetoothPrinterTransport(),
    this.bluetoothDiscovery,
  });

  final ThermalPrinterTransport lanTransport;
  final ThermalPrinterTransport bluetoothTransport;
  final BluetoothPrinterDiscovery? bluetoothDiscovery;

  @override
  Future<List<BluetoothPrinterDevice>> listPairedDevices() async {
    final discovery = bluetoothDiscovery;
    if (discovery != null) {
      return discovery.listPairedDevices();
    }
    if (bluetoothTransport case final BluetoothPrinterDiscovery btDiscovery) {
      return btDiscovery.listPairedDevices();
    }
    return const <BluetoothPrinterDevice>[];
  }

  @override
  Future<ThermalPrintResult> sendBytes({
    required ThermalPrinterConfig config,
    required Uint8List bytes,
  }) {
    return switch (config.connectionType) {
      ThermalPrinterConnectionType.lanTcp => lanTransport.sendBytes(config: config, bytes: bytes),
      ThermalPrinterConnectionType.bluetooth => bluetoothTransport.sendBytes(
        config: config,
        bytes: bytes,
      ),
    };
  }
}
