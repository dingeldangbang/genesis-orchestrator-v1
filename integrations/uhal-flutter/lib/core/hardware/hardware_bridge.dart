// ============================================================
// File: lib/core/hardware/hardware_bridge.dart
// Beschreibung: Hardware-Bridge für UHAL Automotive OS
//              Verbindet Flutter mit Hardware-Agent
// Referenz-Integration (UHAL Automotive OS).
// ============================================================

import 'dart:async';
import 'package:flutter/services.dart';

import '../utils/logger.dart';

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
    try {
      final result = await _channel.invokeMethod('bleScan', {
        'timeout': timeout?.inMilliseconds ?? 5000,
      });
      return List<Map<String, dynamic>>.from(result as List);
    } catch (e) {
      AppLogger.error('[HardwareBridge] bleScan fehlgeschlagen: $e');
      return [];
    }
  }

  Future<bool> bleConnect(String address) async {
    try {
      final result = await _channel.invokeMethod('bleConnect', {
        'address': address,
      });
      return result as bool? ?? false;
    } catch (e) {
      AppLogger.error('[HardwareBridge] bleConnect fehlgeschlagen: $e');
      return false;
    }
  }

  Future<void> bleDisconnect(String address) async {
    try {
      await _channel.invokeMethod('bleDisconnect', {
        'address': address,
      });
    } catch (e) {
      AppLogger.error('[HardwareBridge] bleDisconnect fehlgeschlagen: $e');
    }
  }

  Future<Map<String, dynamic>> bleReadCharacteristic({
    required String address,
    required String serviceUuid,
    required String characteristicUuid,
  }) async {
    try {
      final result = await _channel.invokeMethod('bleReadCharacteristic', {
        'address': address,
        'serviceUuid': serviceUuid,
        'characteristicUuid': characteristicUuid,
      });
      return Map<String, dynamic>.from(result as Map);
    } catch (e) {
      AppLogger.error('[HardwareBridge] bleReadCharacteristic fehlgeschlagen: $e');
      return {};
    }
  }

  Future<bool> bleWriteCharacteristic({
    required String address,
    required String serviceUuid,
    required String characteristicUuid,
    required Uint8List data,
  }) async {
    try {
      final result = await _channel.invokeMethod('bleWriteCharacteristic', {
        'address': address,
        'serviceUuid': serviceUuid,
        'characteristicUuid': characteristicUuid,
        'data': data.toList(),
      });
      return result as bool? ?? false;
    } catch (e) {
      AppLogger.error('[HardwareBridge] bleWriteCharacteristic fehlgeschlagen: $e');
      return false;
    }
  }

  Future<bool> bleSubscribeNotifications({
    required String address,
    required String serviceUuid,
    required String characteristicUuid,
  }) async {
    try {
      final result = await _channel.invokeMethod('bleSubscribeNotifications', {
        'address': address,
        'serviceUuid': serviceUuid,
        'characteristicUuid': characteristicUuid,
      });
      return result as bool? ?? false;
    } catch (e) {
      AppLogger.error('[HardwareBridge] bleSubscribeNotifications fehlgeschlagen: $e');
      return false;
    }
  }

  // --- USB ---
  Future<List<Map<String, dynamic>>> usbList() async {
    try {
      final result = await _channel.invokeMethod('usbList');
      return List<Map<String, dynamic>>.from(result as List);
    } catch (e) {
      AppLogger.error('[HardwareBridge] usbList fehlgeschlagen: $e');
      return [];
    }
  }

  Future<bool> usbConnect(String devicePath) async {
    try {
      final result = await _channel.invokeMethod('usbConnect', {
        'devicePath': devicePath,
      });
      return result as bool? ?? false;
    } catch (e) {
      AppLogger.error('[HardwareBridge] usbConnect fehlgeschlagen: $e');
      return false;
    }
  }

  Future<void> usbDisconnect(String devicePath) async {
    try {
      await _channel.invokeMethod('usbDisconnect', {
        'devicePath': devicePath,
      });
    } catch (e) {
      AppLogger.error('[HardwareBridge] usbDisconnect fehlgeschlagen: $e');
    }
  }

  Future<Uint8List> usbRead(String devicePath, int length) async {
    try {
      final result = await _channel.invokeMethod('usbRead', {
        'devicePath': devicePath,
        'length': length,
      });
      return Uint8List.fromList(List<int>.from(result as List));
    } catch (e) {
      AppLogger.error('[HardwareBridge] usbRead fehlgeschlagen: $e');
      return Uint8List(0);
    }
  }

  Future<bool> usbWrite(String devicePath, Uint8List data) async {
    try {
      final result = await _channel.invokeMethod('usbWrite', {
        'devicePath': devicePath,
        'data': data.toList(),
      });
      return result as bool? ?? false;
    } catch (e) {
      AppLogger.error('[HardwareBridge] usbWrite fehlgeschlagen: $e');
      return false;
    }
  }

  // --- CAN ---
  Future<List<Map<String, dynamic>>> canListInterfaces() async {
    try {
      final result = await _channel.invokeMethod('canListInterfaces');
      return List<Map<String, dynamic>>.from(result as List);
    } catch (e) {
      AppLogger.error('[HardwareBridge] canListInterfaces fehlgeschlagen: $e');
      return [];
    }
  }

  Future<bool> canConnect(String interface) async {
    try {
      final result = await _channel.invokeMethod('canConnect', {
        'interface': interface,
      });
      return result as bool? ?? false;
    } catch (e) {
      AppLogger.error('[HardwareBridge] canConnect fehlgeschlagen: $e');
      return false;
    }
  }

  Future<Map<String, dynamic>> canReadPid({
    required String interface,
    required int pid,
    int timeoutMs = 1000,
  }) async {
    try {
      final result = await _channel.invokeMethod('canReadPid', {
        'interface': interface,
        'pid': pid,
        'timeoutMs': timeoutMs,
      });
      return Map<String, dynamic>.from(result as Map);
    } catch (e) {
      AppLogger.error('[HardwareBridge] canReadPid fehlgeschlagen: $e');
      return {};
    }
  }

  Future<bool> canSendMessage({
    required String interface,
    required int id,
    required Uint8List data,
  }) async {
    try {
      final result = await _channel.invokeMethod('canSendMessage', {
        'interface': interface,
        'id': id,
        'data': data.toList(),
      });
      return result as bool? ?? false;
    } catch (e) {
      AppLogger.error('[HardwareBridge] canSendMessage fehlgeschlagen: $e');
      return false;
    }
  }

  // --- WiFi ---
  Future<List<Map<String, dynamic>>> wifiScan() async {
    try {
      final result = await _channel.invokeMethod('wifiScan');
      return List<Map<String, dynamic>>.from(result as List);
    } catch (e) {
      AppLogger.error('[HardwareBridge] wifiScan fehlgeschlagen: $e');
      return [];
    }
  }

  Future<bool> wifiConnect(String ssid, String password) async {
    try {
      final result = await _channel.invokeMethod('wifiConnect', {
        'ssid': ssid,
        'password': password,
      });
      return result as bool? ?? false;
    } catch (e) {
      AppLogger.error('[HardwareBridge] wifiConnect fehlgeschlagen: $e');
      return false;
    }
  }

  Future<void> wifiDisconnect() async {
    try {
      await _channel.invokeMethod('wifiDisconnect');
    } catch (e) {
      AppLogger.error('[HardwareBridge] wifiDisconnect fehlgeschlagen: $e');
    }
  }

  Future<Map<String, dynamic>> wifiStatus() async {
    try {
      final result = await _channel.invokeMethod('wifiStatus');
      return Map<String, dynamic>.from(result as Map);
    } catch (e) {
      AppLogger.error('[HardwareBridge] wifiStatus fehlgeschlagen: $e');
      return {};
    }
  }

  // --- NFC ---
  Future<String?> nfcReadTag() async {
    try {
      final result = await _channel.invokeMethod('nfcReadTag');
      return result as String?;
    } catch (e) {
      AppLogger.error('[HardwareBridge] nfcReadTag fehlgeschlagen: $e');
      return null;
    }
  }

  Future<bool> nfcWriteTag(String uid, Map<String, String> ndefData) async {
    try {
      final result = await _channel.invokeMethod('nfcWriteTag', {
        'uid': uid,
        'ndefData': ndefData,
      });
      return result as bool? ?? false;
    } catch (e) {
      AppLogger.error('[HardwareBridge] nfcWriteTag fehlgeschlagen: $e');
      return false;
    }
  }

  // ============================================================
  // ADB OPERATIONS
  // ============================================================

  Future<bool> adbConnect(String ip, {int port = 5555}) async {
    try {
      final result = await _channel.invokeMethod('adbConnect', {
        'ip': ip,
        'port': port,
      });
      return result as bool? ?? false;
    } catch (e) {
      AppLogger.error('[HardwareBridge] adbConnect fehlgeschlagen: $e');
      return false;
    }
  }

  Future<void> adbDisconnect() async {
    try {
      await _channel.invokeMethod('adbDisconnect');
    } catch (e) {
      AppLogger.error('[HardwareBridge] adbDisconnect fehlgeschlagen: $e');
    }
  }

  Future<String> adbShell(String command) async {
    try {
      final result = await _channel.invokeMethod('adbShell', {
        'command': command,
      });
      return result as String? ?? '';
    } catch (e) {
      AppLogger.error('[HardwareBridge] adbShell fehlgeschlagen: $e');
      return '';
    }
  }

  Future<List<String>> adbLogcat({String? filter}) async {
    try {
      final result = await _channel.invokeMethod('adbLogcat', {
        'filter': filter,
      });
      return List<String>.from(result as List);
    } catch (e) {
      AppLogger.error('[HardwareBridge] adbLogcat fehlgeschlagen: $e');
      return [];
    }
  }

  // ============================================================
  // SERVICE DISCOVERY (mDNS)
  // ============================================================

  Future<List<Map<String, dynamic>>> mdnsDiscover({String? serviceType}) async {
    try {
      final result = await _channel.invokeMethod('mdnsDiscover', {
        'serviceType': serviceType ?? '_http._tcp.local.',
      });
      return List<Map<String, dynamic>>.from(result as List);
    } catch (e) {
      AppLogger.error('[HardwareBridge] mdnsDiscover fehlgeschlagen: $e');
      return [];
    }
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
