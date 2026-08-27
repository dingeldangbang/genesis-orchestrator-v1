import { defineConfig } from 'vitest/config';
import { fileURLToPath, URL } from 'node:url';

// Gleiche Alias-Behandlung wie vite.config.ts (transformers.js importiert
// onnxruntime-node nur für Node – Tests laufen über den Stub).
export default defineConfig({
  resolve: {
    alias: {
      'onnxruntime-node': fileURLToPath(new URL('./src/lib/agent/onnxRuntimeNodeStub.ts', import.meta.url)),
    },
  },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}'],
    globals: false,
    // Gatekeeper-/Geofence-Tests nutzen gefäkte Zeitstempel; deterministisch halten.
    sequence: { concurrent: false },
  },
});
