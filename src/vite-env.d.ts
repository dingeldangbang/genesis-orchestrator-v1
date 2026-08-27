/// <reference types="vite/client" />

/**
 * Build-Zeit-Umgebung (Vite). Genutzte Variablen:
 *
 *   VITE_API_BASE — Gateway-Basis-URL für die APK/Produktion
 *                  (docker build --build-arg VITE_API_BASE=… bzw. CI-Umgebung),
 *                  z. B. https://pi.dingelschwinng.local — alle Dienste laufen
 *                  dann hinter EINER Basis (deploy/nginx.conf). Leer/undefiniert
 *                  = gleicher Ursprung (Dev-Proxy).
 *   VITE_WS_BASE  — optionale separate WebSocket-Basis (falls WS anders
 *                  geroutet wird); ohne diese wird VITE_API_BASE genutzt.
 */
interface ImportMetaEnv {
  readonly VITE_API_BASE?: string;
  readonly VITE_WS_BASE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
