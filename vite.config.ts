import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath, URL } from 'node:url'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      // transformers.js importiert onnxruntime-node nur für Node – im
      // Browser (und im Android-WebView) wird onnxruntime-web/WASM genutzt.
      'onnxruntime-node': fileURLToPath(new URL('./src/lib/agent/onnxRuntimeNodeStub.ts', import.meta.url)),
    },
  },
  server: {
    port: 5173,
    host: true,
    // Live-Preview-Umgebung: beliebige Preview-Hosts erlauben
    allowedHosts: true,
    // Verbindungsmatrix (README Abschnitt 9): REST + WS durch den Dev-Proxy.
    // Dieselbe Zuordnung wie deploy/nginx.conf (Produktion).
    proxy: {
      '/api/ws/terminal': { target: 'ws://127.0.0.1:8765', ws: true, changeOrigin: true },
      '/api/ws/discovery': { target: 'ws://127.0.0.1:8766', ws: true, changeOrigin: true },
      '/api/ws/status': { target: 'ws://127.0.0.1:8767', ws: true, changeOrigin: true },
      '/api': { target: 'http://127.0.0.1:5000', changeOrigin: true },
      // RollerGuard-Backend (FastAPI) unter /rg/ — Prefix wird abgenommen
      '/rg': {
        target: 'http://127.0.0.1:8000',
        ws: true,
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/rg/, ''),
      },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: true,
    minify: 'terser'
  }
})
