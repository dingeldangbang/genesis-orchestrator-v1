// ============================================================
// UHAL Automotive OS × AgentDock — Flutter-Referenz (main.dart)
//
// Zielgerät: Honeywell CT45P-X0N (Android 11). Die native
// MethodChannel-Implementierung (com.uhal.agentdock,
// com.uhal.hardware) liegt in android/UhalChannelRegistrar.kt;
// sie muss im Zielprojekt registriert werden.
// ============================================================

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'app/theme/app_colors.dart';
import 'features/ai_agent/presentation/pages/agentdock_screen.dart';

void main() {
  runApp(const ProviderScope(child: UhalAgentDockApp()));
}

class UhalAgentDockApp extends StatelessWidget {
  const UhalAgentDockApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'UHAL AgentDock',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        useMaterial3: true,
        colorScheme: ColorScheme.fromSeed(seedColor: AppColors.primary),
        brightness: Brightness.dark,
      ),
      home: const AgentDockScreen(),
    );
  }
}
