// ============================================================
// File: lib/features/ai_agent/presentation/providers/agentdock_provider.dart
// Beschreibung: Riverpod Provider für AgentDock
// Referenz-Integration (UHAL Automotive OS).
// Hinweis: AgentDockUseCases ist hier definiert (statt separatem
// Domain-Import), damit die Datei eigenständig kompiliert.
// ============================================================

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../data/datasources/agentdock_bridge.dart';

// ============================================================
// PROVIDERS
// ============================================================

final agentDockBridgeProvider = Provider<AgentDockBridge>((ref) {
  return AgentDockBridge();
});

final agentDockUseCasesProvider = Provider<AgentDockUseCases>((ref) {
  final bridge = ref.watch(agentDockBridgeProvider);
  return AgentDockUseCases(bridge);
});

// ─── State Providers ──────────────────────────────────────────

final sessionProvider = StateProvider<String?>((ref) => null);

final workflowStatusProvider = StateProvider<WorkflowStatus>((ref) {
  return WorkflowStatus.idle;
});

final workflowProgressProvider = StateProvider<double>((ref) => 0.0);

// ─── Notifier Providers ───────────────────────────────────────

class AgentDockNotifier extends StateNotifier<AgentDockState> {
  final AgentDockBridge _bridge;

  AgentDockNotifier(this._bridge) : super(AgentDockState.initial());

  Future<void> executeWorkflow(String workflowName, Map<String, dynamic> params) async {
    state = state.copyWith(status: WorkflowStatus.running);

    try {
      final result = await _bridge.executeWorkflow(
        workflowName: workflowName,
        parameters: params,
      );

      state = state.copyWith(
        status: result['success'] == true ? WorkflowStatus.completed : WorkflowStatus.failed,
        result: result,
      );
    } catch (e) {
      state = state.copyWith(
        status: WorkflowStatus.failed,
        error: e.toString(),
      );
    }
  }

  Future<void> createSession(String vehicleId) async {
    final result = await _bridge.createSession(vehicleId: vehicleId);
    final sessionId = result['sessionId'];
    if (sessionId is String && sessionId.isNotEmpty) {
      state = state.copyWith(sessionId: sessionId);
    }
  }

  void reset() {
    state = AgentDockState.initial();
  }
}

final agentDockNotifierProvider = StateNotifierProvider<AgentDockNotifier, AgentDockState>((ref) {
  final bridge = ref.watch(agentDockBridgeProvider);
  return AgentDockNotifier(bridge);
});

// ============================================================
// STATES
// ============================================================

enum WorkflowStatus {
  idle,
  running,
  completed,
  failed,
}

class AgentDockState {
  final WorkflowStatus status;
  final String? sessionId;
  final Map<String, dynamic>? result;
  final String? error;

  const AgentDockState({
    this.status = WorkflowStatus.idle,
    this.sessionId,
    this.result,
    this.error,
  });

  factory AgentDockState.initial() => const AgentDockState();

  AgentDockState copyWith({
    WorkflowStatus? status,
    String? sessionId,
    Map<String, dynamic>? result,
    String? error,
  }) {
    return AgentDockState(
      status: status ?? this.status,
      sessionId: sessionId ?? this.sessionId,
      result: result ?? this.result,
      error: error ?? this.error,
    );
  }
}

// ============================================================
// USE CASES
// ============================================================

class AgentDockUseCases {
  final AgentDockBridge _bridge;

  AgentDockUseCases(this._bridge);

  Future<Map<String, dynamic>> diagnoseVehicle(String vehicleId) {
    return _bridge.executeDiagnoseNode(
      vehicleId: vehicleId,
      diagnoseType: 'full',
    );
  }

  Future<Map<String, dynamic>> performBatteryCheck(String vehicleId) {
    return _bridge.executeWorkflow(
      workflowName: 'battery_diagnose',
      parameters: {'vehicleId': vehicleId},
    );
  }

  Future<Map<String, dynamic>> performHvSafetyCheck(String vehicleId) {
    return _bridge.executeWorkflow(
      workflowName: 'hv_safety_check',
      parameters: {'vehicleId': vehicleId},
    );
  }

  Future<Map<String, dynamic>> performFactoryReset(String vehicleId, String token) {
    return _bridge.executeWorkflow(
      workflowName: 'factory_reset',
      parameters: {
        'vehicleId': vehicleId,
        'token': token,
      },
    );
  }

  Future<Map<String, dynamic>> performCalibration(String vehicleId) {
    return _bridge.executeWorkflow(
      workflowName: 'calibration',
      parameters: {'vehicleId': vehicleId},
    );
  }
}
