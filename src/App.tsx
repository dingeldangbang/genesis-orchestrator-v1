import { useState } from 'react';
import NetworkDashboard from './components/NetworkDashboard';
import AppChrome from './components/AppChrome';
import RegulationGate from './components/RegulationGate';
import { Gatekeeper } from './lib/regulation';
import './i18n';
import './App.css';

function App() {
  // Reglementierter Zugang: ohne Betriebsgelände-Nachweis, EDM-Bindung
  // und Kenntnisnachweis bleibt die App gesperrt (fail-closed).
  const [granted, setGranted] = useState<boolean>(() => new Gatekeeper().quickCheck().granted);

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
