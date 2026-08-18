/**
 * AgentDock Core – gemeinsame Typen.
 *
 * UHAL Automotive OS × AgentDock Integration
 * (E-Mobility Service Werkstatt | Honeywell CT45P-X0N | Android 11).
 * Siehe docs/uhal-agentdock-integration.md.
 */

export interface NodeConfig {
  id: string;
  name: string;
  type?: string;
  category?: string;
  description?: string;
}

export interface NodeInput {
  [key: string]: any;
}

export interface NodeOutput {
  success: boolean;
  data?: any;
  error?: string;
  metadata?: Record<string, any>;
}

export interface ToolConfig {
  name?: string;
  description?: string;
  [key: string]: any;
}

export interface ToolResult {
  success: boolean;
  data?: any;
  error?: string;
  metadata?: Record<string, any>;
}

export interface AgentConfig {
  id?: string;
  name?: string;
  description?: string;
  [key: string]: any;
}

export interface AgentContext {
  sessionId?: string;
  vehicleId?: string;
  [key: string]: any;
}

export interface AgentResult {
  success: boolean;
  data?: any;
  error?: string;
  metadata?: Record<string, any>;
}

/** Einheitliche Fehlermeldung aus unknown-Exceptions. */
export function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/** ISO-Timestamp (Audit/Protokoll). */
export function nowIso(): string {
  return new Date().toISOString();
}
