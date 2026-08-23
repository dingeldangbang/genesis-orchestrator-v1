import 'dart:async';
import 'dart:typed_data';

import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../utils/app_logger.dart';

/// BLE-spezifischer Adapter für die Stitch/UHAL-Oberfläche.
///
/// Verwendet bewusst den gemeinsamen Vertrag `com.uhal.hardware` und keine
/// Testgeräte. Die native Implementierung muss die angegebenen Methoden
/// registrieren; fehlt sie, wird der Fehler an die UI weitergereicht.
final uhalBleProvider = Provider<UhalBleAdapter>((ref) {
  final adapter = UhalBleAdapter();
  ref.onDispose(adapter.dispose);
  return adapter;
});

final class UhalBleAdapter {
  static const MethodChannel _channel = MethodChannel('com.uhal.hardware');
  static const EventChannel _eventChannel = EventChannel('com.uhal.hardware/events');

  final StreamController<BleDevice> _deviceController =
      StreamController<BleDevice>.broadcast();
  StreamSubscription<dynamic>? _events;

  Stream<BleDevice> get onDeviceDiscovered => _deviceController.stream;

  UhalBleAdapter() {
    _events = _eventChannel.receiveBroadcastStream().listen(
      (dynamic event) {
        if (event is Map) {
          _deviceController.add(BleDevice.fromMap(Map<String, dynamic>.from(event)));
        }
      },
      onError: (Object error, StackTrace stack) =>
          AppLogger.e('UHAL BLE Event Error: $error', error, stack),
    );
  }

  Future<List<BleDevice>> startScan({
    int duration = 10000,
    List<Map<String, dynamic>>? filters,
  }) async {
    try {
      AppLogger.i('UHAL: BLE-Scan startet (${duration}ms)');
      final result = await _channel.invokeMethod<List<dynamic>>('bleScan', {
        'timeout': duration,
        'filters': filters ?? const <Map<String, dynamic>>[],
      });
      return (result ?? const <dynamic>[])
          .whereType<Map>()
          .map((item) => BleDevice.fromMap(Map<String, dynamic>.from(item)))
          .toList(growable: false);
    } on PlatformException catch (error, stack) {
      AppLogger.e('UHAL BLE Scan Fehler: ${error.message}', error, stack);
      rethrow;
    }
  }

  Future<bool> connect(String address) async {
    try {
      final success = await _channel.invokeMethod<bool>('bleConnect', {'address': address});
      if (success == true) AppLogger.i('UHAL: BLE verbunden mit $address');
      return success ?? false;
    } catch (error, stack) {
      AppLogger.e('UHAL BLE Connection Fehler: $error', error, stack);
      return false;
    }
  }

  Future<Map<String, dynamic>> readCharacteristic({
    required String address,
    required String serviceUuid,
    required String characteristicUuid,
  }) async {
    try {
      final result = await _channel.invokeMethod<dynamic>('bleReadCharacteristic', {
        'address': address,
        'serviceUuid': serviceUuid,
        'characteristicUuid': characteristicUuid,
      });
      return result is Map ? Map<String, dynamic>.from(result) : <String, dynamic>{};
    } catch (error, stack) {
      AppLogger.e('UHAL BLE Read Fehler: $error', error, stack);
      rethrow;
    }
  }

  Future<bool> writeCharacteristic({
    required String address,
    required String serviceUuid,
    required String characteristicUuid,
    required Uint8List data,
  }) async {
    try {
      final success = await _channel.invokeMethod<bool>('bleWriteCharacteristic', {
        'address': address,
        'serviceUuid': serviceUuid,
        'characteristicUuid': characteristicUuid,
        'data': data,
      });
      return success ?? false;
    } catch (error, stack) {
      AppLogger.e('UHAL BLE Write Fehler: $error', error, stack);
      return false;
    }
  }

  Future<void> disconnect(String address) async {
    await _channel.invokeMethod<void>('bleDisconnect', {'address': address});
  }

  void dispose() {
    _events?.cancel();
    _deviceController.close();
  }
}

final class BleDevice {
  final String name;
  final String address;
  final int? rssi;
  final String type;

  const BleDevice({
    required this.name,
    required this.address,
    required this.rssi,
    required this.type,
  });

  factory BleDevice.fromMap(Map<String, dynamic> map) {
    final rawRssi = map['rssi'];
    return BleDevice(
      name: (map['name'] ?? 'Unbekannt').toString(),
      address: (map['address'] ?? map['mac'] ?? '').toString(),
      rssi: rawRssi is num ? rawRssi.toInt() : null,
      type: (map['type'] ?? 'GENERIC').toString(),
    );
  }
}
