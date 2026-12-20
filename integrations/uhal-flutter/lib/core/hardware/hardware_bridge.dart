// ============================================================
// File: lib/core/hardware/hardware_bridge.dart
// Beschreibung: Hardware-Bridge für UHAL Automotive OS
//              Verbindet Flutter mit Hardware-Agent
// Referenz-Integration (UHAL Automotive OS).
// ============================================================

import 'dart:async';
import 'dart:typed_data';

import 'package:flutter/services.dart';

// ============================================================
// HARDWARE BRIDGE
// ============================================================

class HardwareBridge {
  static const MethodChannel _channel = MethodChannel('com.uhal.hardware');

  // ─── Hardware Status ──────────────────────────────────────────
  final _hardwareStatusController = StreamController<Map<String, dynamic>>.broadcast();
  Stream<Map<String, dynamic>> get hardwareStatusStream => _hardwareStatusController.stream;

  // ─── Device Discovery ──────────────────────────────────────────
  final _deviceDiscoveryController = StreamController<List<Map<String, dynamic>>>.broadcast();
  final List<Map<String, dynamic>> _discoveredDevices = [];
  Stream<List<Map<String, dynamic>>> get deviceDiscoveryStream => _deviceDiscoveryController.stream;

  // ─── Telemetry ──────────────────────────────────────────────────
  final _telemetryController = StreamController<Map<String, dynamic>>.broadcast();
  Stream<Map<String, dynamic>> get telemetryStream => _telemetryController.stream;

  HardwareBridge() {
    _channel.setMethodCallHandler(_handleMethodCall);
  }

  Future<void> _handleMethodCall(MethodCall call) async {
    switch (call.method) {
      case 'onHardwareStatus':
        final data = call.arguments as Map<dynamic, dynamic>;
        _hardwareStatusController.add(Map<String, dynamic>.from(data));
        break;

      case 'onDeviceDiscovered':
        final device = Map<String, dynamic>.from(call.arguments as Map);
        final id = device['id'] ?? device['address'] ?? device['devicePath'];
        _discoveredDevices.removeWhere((item) => id != null &&
            (item['id'] ?? item['address'] ?? item['devicePath']) == id);
        _discoveredDevices.add(device);
        _deviceDiscoveryController.add(List.unmodifiable(_discoveredDevices));
        break;

      case 'onTelemetry':
        final data = call.arguments as Map<dynamic, dynamic>;
        _telemetryController.add(Map<String, dynamic>.from(data));
        break;
    }
  }

  // ============================================================
  // HARDWARE OPERATIONS
  // ============================================================

  // --- BLE ---
  Future<List<Map<String, dynamic>>> bleScan({Duration? timeout}) async {
    final result = await _channel.invokeMethod('bleScan', {
      'timeout': timeout?.inMilliseconds ?? 5000,
    });
    return List<Map<String, dynamic>>.from(result as List);
  }

  Future<bool> bleConnect(String address) async {
    final result = await _channel.invokeMethod('bleConnect', {
      'address': address,
    });
    return result as bool? ?? false;
  }

  Future<void> bleDisconnect(String address) async {
    await _channel.invokeMethod('bleDisconnect', {
      'address': address,
    });
  }

  Future<Map<String, dynamic>> bleReadCharacteristic({
    required String address,
    required String serviceUuid,
    required String characteristicUuid,
  }) async {
    final result = await _channel.invokeMethod('bleReadCharacteristic', {
      'address': address,
      'serviceUuid': serviceUuid,
      'characteristicUuid': characteristicUuid,
    });
    return Map<String, dynamic>.from(result as Map);
  }

  Future<bool> bleWriteCharacteristic({
    required String address,
    required String serviceUuid,
    required String characteristicUuid,
    required Uint8List data,
  }) async {
    final result = await _channel.invokeMethod('bleWriteCharacteristic', {
      'address': address,
      'serviceUuid': serviceUuid,
      'characteristicUuid': characteristicUuid,
      'data': data.toList(),
    });
    return result as bool? ?? false;
  }

  Future<bool> bleSubscribeNotifications({
    required String address,
    required String serviceUuid,
    required String characteristicUuid,
  }) async {
    final result = await _channel.invokeMethod('bleSubscribeNotifications', {
      'address': address,
      'serviceUuid': serviceUuid,
      'characteristicUuid': characteristicUuid,
    });
    return result as bool? ?? false;
  }

  // --- USB ---
  Future<List<Map<String, dynamic>>> usbList() async {
    final result = await _channel.invokeMethod('usbList');
    return List<Map<String, dynamic>>.from(result as List);
  }

  Future<bool> usbConnect(String devicePath) async {
    final result = await _channel.invokeMethod('usbConnect', {
      'devicePath': devicePath,
    });
    return result as bool? ?? false;
  }

  Future<void> usbDisconnect(String devicePath) async {
    await _channel.invokeMethod('usbDisconnect', {
      'devicePath': devicePath,
    });
  }

  Future<Uint8List> usbRead(String devicePath, int length) async {
    final result = await _channel.invokeMethod('usbRead', {
      'devicePath': devicePath,
      'length': length,
    });
    return Uint8List.fromList(List<int>.from(result as List));
  }

  Future<bool> usbWrite(String devicePath, Uint8List data) async {
    final result = await _channel.invokeMethod('usbWrite', {
      'devicePath': devicePath,
      'data': data.toList(),
    });
    return result as bool? ?? false;
  }

  // --- CAN ---
  Future<List<Map<String, dynamic>>> canListInterfaces() async {
    final result = await _channel.invokeMethod('canListInterfaces');
    return List<Map<String, dynamic>>.from(result as List);
  }

  Future<bool> canConnect(String interface) async {
    final result = await _channel.invokeMethod('canConnect', {
      'interface': interface,
    });
    return result as bool? ?? false;
  }

  Future<Map<String, dynamic>> canReadPid({
    required String interface,
    required int pid,
    int timeoutMs = 1000,
  }) async {
    final result = await _channel.invokeMethod('canReadPid', {
      'interface': interface,
      'pid': pid,
      'timeoutMs': timeoutMs,
    });
    return Map<String, dynamic>.from(result as Map);
  }

  Future<bool> canSendMessage({
    required String interface,
    required int id,
    required Uint8List data,
  }) async {
    final result = await _channel.invokeMethod('canSendMessage', {
      'interface': interface,
      'id': id,
      'data': data.toList(),
    });
    return result as bool? ?? false;
  }

  // --- WiFi ---
  Future<List<Map<String, dynamic>>> wifiScan() async {
    final result = await _channel.invokeMethod('wifiScan');
    return List<Map<String, dynamic>>.from(result as List);
  }

  Future<bool> wifiConnect(String ssid, String password) async {
    final result = await _channel.invokeMethod('wifiConnect', {
      'ssid': ssid,
      'password': password,
    });
    return result as bool? ?? false;
  }

  Future<void> wifiDisconnect() async {
    await _channel.invokeMethod('wifiDisconnect');
  }

  Future<Map<String, dynamic>> wifiStatus() async {
    final result = await _channel.invokeMethod('wifiStatus');
    return Map<String, dynamic>.from(result as Map);
  }

  // --- NFC ---
  Future<String?> nfcReadTag() async {
    final result = await _channel.invokeMethod('nfcReadTag');
    return result as String?;
  }

  Future<bool> nfcWriteTag(String uid, Map<String, String> ndefData) async {
    final result = await _channel.invokeMethod('nfcWriteTag', {
      'uid': uid,
      'ndefData': ndefData,
    });
    return result as bool? ?? false;
  }

  // ============================================================
  // ADB OPERATIONS
  // ============================================================

  Future<bool> adbConnect(String ip, {int port = 5555}) async {
    final result = await _channel.invokeMethod('adbConnect', {
      'ip': ip,
      'port': port,
    });
    return result as bool? ?? false;
  }

  Future<void> adbDisconnect() async {
    await _channel.invokeMethod('adbDisconnect');
  }

  Future<String> adbShell(String command) async {
    final result = await _channel.invokeMethod('adbShell', {
      'command': command,
    });
    return result as String? ?? '';
  }

  Future<List<String>> adbLogcat({String? filter}) async {
    final result = await _channel.invokeMethod('adbLogcat', {
      'filter': filter,
    });
    return List<String>.from(result as List);
  }

  // ============================================================
  // SERVICE DISCOVERY (mDNS)
  // ============================================================

  Future<List<Map<String, dynamic>>> mdnsDiscover({String? serviceType}) async {
    final result = await _channel.invokeMethod('mdnsDiscover', {
      'serviceType': serviceType ?? '_http._tcp.local.',
    });
    return List<Map<String, dynamic>>.from(result as List);
  }

  // ============================================================
  // DISPOSAL
  // ============================================================

  void dispose() {
    _channel.setMethodCallHandler(null);
    _hardwareStatusController.close();
    _deviceDiscoveryController.close();
    _telemetryController.close();
  }
}
