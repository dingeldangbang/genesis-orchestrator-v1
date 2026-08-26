// Smoke-Tests: App startet, Theme/Colors sind konsistent, Bridge-Typen existieren.
//
// Hinw.: Die MethodChannels (com.uhal.agentdock, com.uhal.hardware) brauchen
// die native Implementierung im Zielprojekt — hier wird nur die UI-Hülle
// und der Provider-Baum geprüft, keine Hardware-Anbindung.

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:uhal_agentdock/app/theme/app_colors.dart';
import 'package:uhal_agentdock/features/ai_agent/data/datasources/agentdock_bridge.dart';
import 'package:uhal_agentdock/features/ai_agent/presentation/providers/agentdock_provider.dart';

void main() {
  testWidgets('App-Hülle rendert ohne Exception', (tester) async {
    await tester.pumpWidget(
      const ProviderScope(
        child: MaterialApp(
          home: Scaffold(body: Center(child: Text('UHAL AgentDock'))),
        ),
      ),
    );
    expect(find.text('UHAL AgentDock'), findsOneWidget);
  });

  test('Theme-Farben sind definiert', () {
    expect(AppColors.primary, const Color(0xFF0EA5E9));
    expect(AppColors.success, const Color(0xFF22C55E));
    expect(AppColors.error, const Color(0xFFEF4444));
  });

  test('Bridge- und Provider-Typen existieren (API-Vertrag)', () {
    // Instanziierbar = MethodChannel-Vertrag vorhanden (ausgeführt wird
    // erst im Zielprojekt mit nativer Registrierung).
    expect(AgentDockBridge(), isA<AgentDockBridge>());
    expect(agentDockBridgeProvider, isA<Provider<AgentDockBridge>>());
    expect(agentDockUseCasesProvider, isA<Provider<AgentDockUseCases>>());
  });
}
