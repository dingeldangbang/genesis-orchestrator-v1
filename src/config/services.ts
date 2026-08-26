/**
 * Plattform-Dienste-Registry — die nötigen Dienste/Ports der App, zentral
 * gepflegt. Zwei Zugangswege:
 *
 *  1. **Gateway** (empfohlen, APK + Produktion): alle Routen an EINER
 *     Basis-URL (z. B. hinter NGINX, deploy/nginx.conf) — die App braucht
 *     nur die Gateway-URL, keine einzelnen Ports.
 *  2. **Direkt** (Dev ohne Gateway): Standard-Ports (5000/8765/8766/8767/8000).
 *
 * Die Erkennung (src/lib/platform/services.ts) prüft beide Wege
 * automatisch und meldet ehrliche Verfügbarkeit.
 */
export interface ServiceDef {
  id: 'auth' | 'pty' | 'discovery' | 'status' | 'rollerguard';
  label: string;
  icon: string;
  kind: 'http' | 'ws';
  /** Route unter dem Gateway (gleiche Basis-URL) */
  gatewayPath: string;
  /** Standard-Port ohne Gateway (direkter Zugriff) */
  directPort: number;
  /** Pfad beim direkten Zugriff */
  directPath: string;
  description: string;
}

export const PLATFORM_SERVICES: ServiceDef[] = [
  {
    id: 'auth',
    label: 'Auth (REST)',
    icon: '🔐',
    kind: 'http',
    gatewayPath: '/api/health',
    directPort: 5000,
    directPath: '/api/health',
    description: 'Login/JWT, RBAC, CRUD, WebAuthn, Audit (Flask)',
  },
  {
    id: 'pty',
    label: 'Terminal-Bridge',
    icon: '🖥️',
    kind: 'ws',
    gatewayPath: '/api/ws/terminal',
    directPort: 8765,
    directPath: '/ws/terminal',
    description: 'Echte serial-/SSH-Sessions hinter VID-Interlock (WS)',
  },
  {
    id: 'discovery',
    label: 'Discovery',
    icon: '📡',
    kind: 'ws',
    gatewayPath: '/api/ws/discovery',
    directPort: 8766,
    directPath: '/ws/discovery',
    description: 'Live-Scan: USB-Dongles (VID/PID), mDNS, BLE (WS)',
  },
  {
    id: 'status',
    label: 'Status-Board',
    icon: '📊',
    kind: 'ws',
    gatewayPath: '/api/ws/status',
    directPort: 8767,
    directPath: '/ws/status',
    description: 'Live-Präsenz + Device-/Service-Status (WS)',
  },
  {
    id: 'rollerguard',
    label: 'RollerGuard-Backend',
    icon: '🛴',
    kind: 'http',
    gatewayPath: '/rg/api/hardware',
    directPort: 8000,
    directPath: '/api/hardware',
    description: 'Globale Quellen, Suche, Aktionen, Log-Trace (FastAPI)',
  },
];

export const SERVICE_BY_ID: Record<string, ServiceDef> = Object.fromEntries(
  PLATFORM_SERVICES.map((s) => [s.id, s]),
);
