// ============================================================
// File: lib/features/ai_agent/presentation/pages/agentdock_screen.dart
// Beschreibung: AgentDock UI für UHAL Automotive OS
// Referenz-Integration (UHAL Automotive OS).
// ============================================================

import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../app/theme/app_colors.dart';
import '../../../../app/theme/app_dimensions.dart';
import '../providers/agentdock_provider.dart';

class AgentDockScreen extends ConsumerStatefulWidget {
  const AgentDockScreen({super.key});

  @override
  ConsumerState<AgentDockScreen> createState() => _AgentDockScreenState();
}

class _AgentDockScreenState extends ConsumerState<AgentDockScreen> {
  String _selectedVehicle = 'CT45P-001';
  final List<String> _vehicles = ['CT45P-001', 'CT45P-002', 'CT45P-003'];
  String _selectedWorkflow = 'battery_diagnose';
  final List<String> _workflows = [
    'battery_diagnose',
    'hv_safety_check',
    'factory_reset',
    'calibration',
  ];

  @override
  Widget build(BuildContext context) {
    final state = ref.watch(agentDockNotifierProvider);
    final useCases = ref.watch(agentDockUseCasesProvider);

    return Scaffold(
      appBar: AppBar(
        title: const Text('AgentDock - KI-Assistent'),
        actions: [
          IconButton(
            icon: const Icon(Icons.refresh),
            onPressed: () {
              ref.read(agentDockNotifierProvider.notifier).reset();
            },
          ),
        ],
      ),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(AppDimens.lg),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            // ─── Status ──────────────────────────────────────
            _buildStatusCard(state),

            const SizedBox(height: AppDimens.lg),

            // ─── Vehicle Selection ────────────────────────────
            _buildVehicleSelector(),

            const SizedBox(height: AppDimens.lg),

            // ─── Workflow Selection ───────────────────────────
            _buildWorkflowSelector(),

            const SizedBox(height: AppDimens.lg),

            // ─── Execute Button ──────────────────────────────
            _buildExecuteButton(useCases),

            const SizedBox(height: AppDimens.lg),

            // ─── Result ──────────────────────────────────────
            if (state.result != null) _buildResultCard(state.result!),
            if (state.error != null) _buildErrorCard(state.error!),
          ],
        ),
      ),
    );
  }

  Widget _buildStatusCard(AgentDockState state) {
    String statusText;
    Color statusColor;

    switch (state.status) {
      case WorkflowStatus.idle:
        statusText = 'Bereit';
        statusColor = Colors.green;
        break;
      case WorkflowStatus.running:
        statusText = '🔄 Wird ausgeführt...';
        statusColor = Colors.amber;
        break;
      case WorkflowStatus.completed:
        statusText = '✅ Abgeschlossen';
        statusColor = Colors.green;
        break;
      case WorkflowStatus.failed:
        statusText = '❌ Fehlgeschlagen';
        statusColor = Colors.red;
        break;
    }

    return Card(
      child: Padding(
        padding: const EdgeInsets.all(AppDimens.md),
        child: Row(
          children: [
            Container(
              width: 12,
              height: 12,
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                color: statusColor,
              ),
            ),
            const SizedBox(width: AppDimens.md),
            Text(
              statusText,
              style: Theme.of(context).textTheme.titleMedium,
            ),
            const Spacer(),
            if (state.sessionId != null)
              Text(
                'Session: ${state.sessionId!.substring(0, 8)}...',
                style: Theme.of(context).textTheme.bodySmall,
              ),
          ],
        ),
      ),
    );
  }

  Widget _buildVehicleSelector() {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(AppDimens.md),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              '🚗 Fahrzeug auswählen',
              style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16),
            ),
            const SizedBox(height: AppDimens.sm),
            Wrap(
              spacing: AppDimens.sm,
              children: _vehicles.map((vehicle) {
                final isSelected = vehicle == _selectedVehicle;
                return FilterChip(
                  label: Text(vehicle),
                  selected: isSelected,
                  onSelected: (_) {
                    setState(() => _selectedVehicle = vehicle);
                  },
                  backgroundColor: Colors.grey[800],
                  selectedColor: AppColors.primary,
                );
              }).toList(),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildWorkflowSelector() {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(AppDimens.md),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              '⚙️ Workflow auswählen',
              style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16),
            ),
            const SizedBox(height: AppDimens.sm),
            Wrap(
              spacing: AppDimens.sm,
              children: _workflows.map((workflow) {
                final isSelected = workflow == _selectedWorkflow;
                return FilterChip(
                  label: Text(_getWorkflowDisplayName(workflow)),
                  selected: isSelected,
                  onSelected: (_) {
                    setState(() => _selectedWorkflow = workflow);
                  },
                  backgroundColor: Colors.grey[800],
                  selectedColor: AppColors.primary,
                );
              }).toList(),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildExecuteButton(AgentDockUseCases useCases) {
    final state = ref.watch(agentDockNotifierProvider);
    final isRunning = state.status == WorkflowStatus.running;

    return SizedBox(
      width: double.infinity,
      child: ElevatedButton(
        onPressed: isRunning
            ? null
            : () async {
                final notifier = ref.read(agentDockNotifierProvider.notifier);
                await notifier.executeWorkflow(
                  _selectedWorkflow,
                  {'vehicleId': _selectedVehicle},
                );
              },
        style: ElevatedButton.styleFrom(
          padding: const EdgeInsets.symmetric(vertical: AppDimens.md),
          backgroundColor: isRunning ? Colors.grey : AppColors.primary,
        ),
        child: isRunning
            ? const Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  SizedBox(
                    width: 20,
                    height: 20,
                    child: CircularProgressIndicator(
                      strokeWidth: 2,
                      valueColor: AlwaysStoppedAnimation<Color>(Colors.white),
                    ),
                  ),
                  SizedBox(width: AppDimens.md),
                  Text('Wird ausgeführt...'),
                ],
              )
            : Text(
                '▶ Workflow starten (${_selectedVehicle})',
                style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600),
              ),
      ),
    );
  }

  Widget _buildResultCard(Map<String, dynamic> result) {
    return Card(
      color: AppColors.success.withOpacity(0.1),
      child: Padding(
        padding: const EdgeInsets.all(AppDimens.md),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              '✅ Ergebnis',
              style: TextStyle(
                fontWeight: FontWeight.bold,
                fontSize: 16,
                color: AppColors.success,
              ),
            ),
            const SizedBox(height: AppDimens.sm),
            Container(
              padding: const EdgeInsets.all(AppDimens.sm),
              decoration: BoxDecoration(
                color: Colors.black12,
                borderRadius: BorderRadius.circular(AppDimens.radiusSm),
              ),
              child: SelectableText(
                _formatResult(result),
                style: const TextStyle(
                  fontFamily: 'monospace',
                  fontSize: 11,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildErrorCard(String error) {
    return Card(
      color: AppColors.error.withOpacity(0.1),
      child: Padding(
        padding: const EdgeInsets.all(AppDimens.md),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              '❌ Fehler',
              style: TextStyle(
                fontWeight: FontWeight.bold,
                fontSize: 16,
                color: AppColors.error,
              ),
            ),
            const SizedBox(height: AppDimens.sm),
            Text(
              error,
              style: const TextStyle(color: AppColors.error),
            ),
          ],
        ),
      ),
    );
  }

  String _getWorkflowDisplayName(String workflow) {
    final names = {
      'battery_diagnose': '🔋 Batterie-Diagnose',
      'hv_safety_check': '⚡ HV-Sicherheitscheck',
      'factory_reset': '🔄 Factory Reset',
      'calibration': '🎯 Kalibrierung',
    };
    return names[workflow] ?? workflow;
  }

  String _formatResult(Map<String, dynamic> result) {
    const encoder = JsonEncoder.withIndent('  ');
    return encoder.convert(result);
  }
}
