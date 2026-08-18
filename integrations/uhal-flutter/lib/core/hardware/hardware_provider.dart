// ============================================================
// File: lib/core/hardware/hardware_provider.dart
// Beschreibung: Riverpod Provider für Hardware-Zugriff
// Referenz-Integration (UHAL Automotive OS).
// ============================================================

import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'hardware_bridge.dart';

// ============================================================
// PROVIDERS
// ============================================================

final hardwareBridgeProvider = Provider<HardwareBridge>((ref) {
  return HardwareBridge();
});

// ─── Hardware Status ──────────────────────────────────────────

final hardwareStatusProvider = StreamProvider<Map<String, dynamic>>((ref) {
  final bridge = ref.watch(hardwareBridgeProvider);
  return bridge.hardwareStatusStream;
});

final bleDevicesProvider = FutureProvider<List<Map<String, dynamic>>>((ref) async {
  final bridge = ref.watch(hardwareBridgeProvider);
  return bridge.bleScan();
});

final usbDevicesProvider = FutureProvider<List<Map<String, dynamic>>>((ref) async {
  final bridge = ref.watch(hardwareBridgeProvider);
  return bridge.usbList();
});

final wifiNetworksProvider = FutureProvider<List<Map<String, dynamic>>>((ref) async {
  final bridge = ref.watch(hardwareBridgeProvider);
  return bridge.wifiScan();
});

final telemetryProvider = StreamProvider<Map<String, dynamic>>((ref) {
  final bridge = ref.watch(hardwareBridgeProvider);
  return bridge.telemetryStream;
});

// ─── ADB ──────────────────────────────────────────────────────

final adbStateProvider = StateProvider<bool>((ref) => false);
final adbLogProvider = StateProvider<List<String>>((ref) => []);

// ─── Selected Devices ─────────────────────────────────────────

final selectedBleDeviceProvider = StateProvider<String?>((ref) => null);
final selectedUsbDeviceProvider = StateProvider<String?>((ref) => null);
final selectedCanInterfaceProvider = StateProvider<String?>((ref) => null);

// ============================================================
// HARDWARE NOTIFIER
// ============================================================

class HardwareNotifier extends StateNotifier<HardwareState> {
  final HardwareBridge _bridge;

  HardwareNotifier(this._bridge) : super(HardwareState.initial());

  Future<void> scanBleDevices() async {
    state = state.copyWith(isScanning: true);
    try {
      final devices = await _bridge.bleScan();
      state = state.copyWith(
        bleDevices: devices,
        isScanning: false,
        lastScan: DateTime.now(),
      );
    } catch (e) {
      state = state.copyWith(
        isScanning: false,
        error: e.toString(),
      );
    }
  }

  Future<void> connectBleDevice(String address) async {
    state = state.copyWith(isConnecting: true);
    try {
      final success = await _bridge.bleConnect(address);
      if (success) {
        state = state.copyWith(
          connectedBleDevice: address,
          isConnecting: false,
        );
      }
    } catch (e) {
      state = state.copyWith(
        isConnecting: false,
        error: e.toString(),
      );
    }
  }

  Future<void> disconnectBleDevice() async {
    final address = state.connectedBleDevice;
    if (address != null) {
      await _bridge.bleDisconnect(address);
      state = state.copyWith(connectedBleDevice: null);
    }
  }

  Future<void> readBmsData(String address) async {
    try {
      final data = await _bridge.bleReadCharacteristic(
        address: address,
        serviceUuid: '0000ffe0-0000-1000-8000-00805f9b34fb',
        characteristicUuid: '0000ffe1-0000-1000-8000-00805f9b34fb',
      );
      state = state.copyWith(lastBmsData: data);
    } catch (e) {
      state = state.copyWith(error: e.toString());
    }
  }

  Future<void> scanWifiNetworks() async {
    state = state.copyWith(isScanning: true);
    try {
      final networks = await _bridge.wifiScan();
      state = state.copyWith(
        wifiNetworks: networks,
        isScanning: false,
      );
    } catch (e) {
      state = state.copyWith(
        isScanning: false,
        error: e.toString(),
      );
    }
  }

  Future<void> connectWifi(String ssid, String password) async {
    state = state.copyWith(isConnecting: true);
    try {
      final success = await _bridge.wifiConnect(ssid, password);
      if (success) {
        state = state.copyWith(
          connectedWifiSsid: ssid,
          isConnecting: false,
        );
      }
    } catch (e) {
      state = state.copyWith(
        isConnecting: false,
        error: e.toString(),
      );
    }
  }

  Future<void> adbConnect(String ip) async {
    state = state.copyWith(isConnecting: true);
    try {
      final success = await _bridge.adbConnect(ip);
      if (success) {
        state = state.copyWith(adbConnected: true, isConnecting: false);
        final logs = await _bridge.adbLogcat();
        state = state.copyWith(adbLogs: logs);
      }
    } catch (e) {
      state = state.copyWith(
        isConnecting: false,
        error: e.toString(),
      );
    }
  }

  void reset() {
    state = HardwareState.initial();
  }
}

final hardwareNotifierProvider = StateNotifierProvider<HardwareNotifier, HardwareState>((ref) {
  final bridge = ref.watch(hardwareBridgeProvider);
  return HardwareNotifier(bridge);
});

// ============================================================
// HARDWARE STATE
// ============================================================

class HardwareState {
  final bool isScanning;
  final bool isConnecting;
  final List<Map<String, dynamic>> bleDevices;
  final List<Map<String, dynamic>> usbDevices;
  final List<Map<String, dynamic>> wifiNetworks;
  final String? connectedBleDevice;
  final String? connectedWifiSsid;
  final bool adbConnected;
  final List<String> adbLogs;
  final Map<String, dynamic>? lastBmsData;
  final DateTime? lastScan;
  final String? error;

  const HardwareState({
    this.isScanning = false,
    this.isConnecting = false,
    this.bleDevices = const [],
    this.usbDevices = const [],
    this.wifiNetworks = const [],
    this.connectedBleDevice,
    this.connectedWifiSsid,
    this.adbConnected = false,
    this.adbLogs = const [],
    this.lastBmsData,
    this.lastScan,
    this.error,
  });

  factory HardwareState.initial() => const HardwareState();

  HardwareState copyWith({
    bool? isScanning,
    bool? isConnecting,
    List<Map<String, dynamic>>? bleDevices,
    List<Map<String, dynamic>>? usbDevices,
    List<Map<String, dynamic>>? wifiNetworks,
    String? connectedBleDevice,
    String? connectedWifiSsid,
    bool? adbConnected,
    List<String>? adbLogs,
    Map<String, dynamic>? lastBmsData,
    DateTime? lastScan,
    String? error,
  }) {
    return HardwareState(
      isScanning: isScanning ?? this.isScanning,
      isConnecting: isConnecting ?? this.isConnecting,
      bleDevices: bleDevices ?? this.bleDevices,
      usbDevices: usbDevices ?? this.usbDevices,
      wifiNetworks: wifiNetworks ?? this.wifiNetworks,
      connectedBleDevice: connectedBleDevice ?? this.connectedBleDevice,
      connectedWifiSsid: connectedWifiSsid ?? this.connectedWifiSsid,
      adbConnected: adbConnected ?? this.adbConnected,
      adbLogs: adbLogs ?? this.adbLogs,
      lastBmsData: lastBmsData ?? this.lastBmsData,
      lastScan: lastScan ?? this.lastScan,
      error: error ?? this.error,
    );
  }
}
