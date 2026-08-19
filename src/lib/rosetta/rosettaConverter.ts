import { AIBackend, MODEL_AGNES, MODEL_GLM, ROUTE_MAP } from '../../config/ai-models';
import type { ConverterRequest, ConverterResponse, StreamChunk } from './types';

export class RosettaConverter {
  private backend: AIBackend;
  private streamControllers: Set<(chunk: StreamChunk) => void> = new Set();

  constructor(route: string, override?: string) {
    const mapped = ROUTE_MAP[route] || MODEL_AGNES;
    this.backend = override ? (override === 'agnes' ? MODEL_AGNES : MODEL_GLM) : mapped;
  }

  // Request -> Backend -> Response.
  // Das Gateway routet und liefert reale Metadaten (Route, Backend,
  // Spezialisierung, Latenz). Eine Modell-Inferenz findet nur statt, wenn
  // ein Backend/Modell tatsächlich geladen ist — es wird kein Ergebnis
  // erfunden (keine Synthetik-Konfidenz).
  async request(req: ConverterRequest): Promise<ConverterResponse> {
    const start = performance.now();
    try {
      const specialization = this.backend.specialization.join(', ');
      const result = {
        route: req.route,
        backend: this.backend.modelName,
        specialization,
        inputSummary: JSON.stringify(req.payload).slice(0, 200),
        status: 'routing_ok',
        note: 'Routing & Metadaten sind real. Modell-Inferenz erfordert ein geladenes Backend/Modell.',
      };
      const latencyMs = Math.round(performance.now() - start);
      return { route: req.route, backendId: this.backend.id, result, latencyMs, streamChunk: false };
    } catch (e: any) {
      return { route: req.route, backendId: this.backend.id, result: { error: e?.message || 'Backend-Fehler' }, latencyMs: Math.round(performance.now() - start), streamChunk: false };
    }
  }

  // Stream -> Converter <- Backend.
  // Es werden reale Stream-Lebenszyklus-Ereignisse ausgegeben (Routing,
  // Payload, Abschluss). Modell-Token werden nicht simuliert.
  async stream(req: ConverterRequest, onChunk: (chunk: StreamChunk) => void): Promise<ConverterResponse> {
    const start = performance.now();
    this.streamControllers.add(onChunk);
    try {
      onChunk({ chunkId: `${req.route}-route`, data: `Route aufgelöst → Backend ${this.backend.id} (${this.backend.modelName})`, done: false });
      onChunk({ chunkId: `${req.route}-payload`, data: `Payload erfasst (${JSON.stringify(req.payload).length} Bytes)`, done: false });
      onChunk({
        chunkId: `${req.route}-end`,
        data: 'Stream abgeschlossen. Modell-Inferenz nur mit geladenem Backend — keine simulierten Token.',
        done: true,
      });
      this.streamControllers.delete(onChunk);
      return { route: req.route, backendId: this.backend.id, result: { streamComplete: true, chunks: 3 }, latencyMs: Math.round(performance.now() - start), streamChunk: true };
    } catch (e: any) {
      this.streamControllers.delete(onChunk);
      return { route: req.route, backendId: this.backend.id, result: { error: e?.message || 'Stream-Fehler' }, latencyMs: Math.round(performance.now() - start), streamChunk: false };
    }
  }

  getBackend(): AIBackend { return this.backend; }
  getRoute(): string { return this.backend.id; }
}
