import { useEffect, useState } from 'react';
import NetworkDashboard from './components/NetworkDashboard';
import AppChrome from './components/AppChrome';
import RegulationGate from './components/RegulationGate';
import { Gatekeeper, checkPremises } from './lib/regulation';
import './i18n';
import './App.css';

function App() {
  // Reglementierter Zugang: ohne Betriebsgelände-Nachweis, EDM-Bindung
  // und Kenntnisnachweis bleibt die App gesperrt (fail-closed).
  const [granted, setGranted] = useState<boolean>(() => new Gatekeeper().quickCheck().granted);

  useEffect(() => {
    if (!granted) return;
    const onVisibility = () => {
      if (document.visibilityState !== 'visible') return;
      const gate = new Gatekeeper();
      const premises = gate.getPremises();
      if (!premises) return;
      void checkPremises(premises).then((geo) => {
        // Revoke only on a fresh, accurate fix that proves we are outside;
        // transient GPS errors or poor accuracy must not trigger a false lockout.
        if (geo.fix && geo.fix.accuracyM <= premises.radiusM && geo.distanceM !== undefined && geo.distanceM > premises.radiusM) {
          gate.closeSession('Betriebsgelände verlassen (automatische Prüfung)');
          setGranted(false);
        }
      });
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [granted]);

  if (!granted) {
    return <RegulationGate onGranted={() => setGranted(true)} />;
  }

  return (
    <>
      <NetworkDashboard />
      <AppChrome />
    </>
  );
}

export default App;
