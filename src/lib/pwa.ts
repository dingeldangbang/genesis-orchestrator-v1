// Service-Worker-Registrierung (Offline-Fähigkeit, Roadmap-Punkt 4).
// Nur im Produktions-Build aktiv – im Dev-Server wäre gecachte Auslieferung
// hinderlich. Die eigentliche Caching-Strategie liegt in public/sw.js.
export function registerServiceWorker(): void {
  const env = (import.meta as ImportMeta & { env?: { PROD?: boolean } }).env;
  if (env?.PROD !== true) return;
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;

  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js')
      .then((registration) => {
        // Web Periodic Background Sync (feature-detected, experimentell):
        // hält den App-Shell-Cache offline aktuell. Der Browser passt das
        // tatsächliche Intervall selbst an (Site-Engagement, Akku).
        return registerPeriodicSync(registration);
      })
      .catch((err: unknown) => {
        // Offline ist ein Komfort-Feature: Fehler nur melden, App läuft weiter.
        console.warn('Service-Worker-Registrierung fehlgeschlagen:', err);
      });
  });
}

export async function registerPeriodicSync(
  registration: ServiceWorkerRegistration,
): Promise<boolean> {
  try {
    const periodicSync = (registration as ServiceWorkerRegistration & {
      periodicSync?: { register: (tag: string, options: { minInterval: number }) => Promise<void> };
    }).periodicSync;
    if (!periodicSync) return false;

    if (typeof navigator !== 'undefined' && 'permissions' in navigator) {
      const status = await navigator.permissions.query({
        name: 'periodic-background-sync' as PermissionName,
      });
      if (status.state !== 'granted') return false;
    }

    await periodicSync.register('p3dkart-shell-sync', {
      minInterval: 60 * 60 * 1000, // Wunschintervall: 1 Stunde
    });
    return true;
  } catch {
    return false;
  }
}
