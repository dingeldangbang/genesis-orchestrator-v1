import { useState, useEffect, useRef, useCallback } from 'react';
import { Html5QrcodeScanner } from 'html5-qrcode';
import { QrCode, Bluetooth, Waves, Wifi, ShieldCheck, Smartphone, Zap } from 'lucide-react';

export interface PairedDevice {
  id: string;
  name: string;
  method: 'qr' | 'ble' | 'nfc' | 'wifi';
  rssi: number | null;
  boundAt: string;
}
interface PairingPanelProps {
  onBind: (device: PairedDevice) => void;
  boundClients?: PairedDevice[];
}
function hashId(input: string): string {
  let h = 0;
  for (let i = 0; i < input.length; i++) h = (h * 31 + input.charCodeAt(i)) | 0;
  return Math.abs(h).toString(36);
}

export default function PairingPanel({ onBind, boundClients = [] }: PairingPanelProps) {
  const [scanningQR, setScanningQR] = useState(false);
  const [scanResult, setScanResult] = useState<string | null>(null);
  const [pairingMethod, setPairingMethod] = useState<'qr' | 'ble' | 'nfc' | 'wifi'>('qr');
  const [statusMsg, setStatusMsg] = useState('Bereit zur Kopplung');
  const scannerRef = useRef<Html5QrcodeScanner | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const nfcAbortRef = useRef<AbortController | null>(null);

  const clearScanner = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
    if (scannerRef.current) {
      void scannerRef.current.clear().catch(() => {});
      scannerRef.current = null;
    }
  }, []);
  useEffect(() => {
    if (!scanningQR) clearScanner();
    return () => { clearScanner(); nfcAbortRef.current?.abort(); };
  }, [scanningQR, clearScanner]);

  const startQR = useCallback(() => {
    if (scanningQR) return;
    setPairingMethod('qr'); setScanningQR(true); setScanResult(null);
    setStatusMsg('QR-Scan aktiv – bitte Kamera freigeben');
    timerRef.current = setTimeout(() => {
      try {
        const scanner = new Html5QrcodeScanner('qr-reader', { fps: 10, qrbox: { width: 220, height: 220 }, aspectRatio: 1 }, false);
        scannerRef.current = scanner;
        scanner.render((text) => {
          setScanResult(text); setStatusMsg('QR erkannt – Gerät verbunden');
          onBind({ id: `qr-${hashId(text)}`, name: text.slice(0, 24), method: 'qr', rssi: null, boundAt: new Date().toISOString() });
          setScanningQR(false);
        }, () => {});
      } catch { setStatusMsg('Kamera konnte nicht gestartet werden – bitte Berechtigung prüfen.'); setScanningQR(false); }
    }, 250);
  }, [onBind, scanningQR]);

  const bindMethod = (method: 'ble' | 'nfc' | 'wifi') => {
    setPairingMethod(method); nfcAbortRef.current?.abort();
    if (method === 'ble') {
      const bt = (navigator as Navigator & { bluetooth?: { requestDevice: (o: unknown) => Promise<{ id?: string; name?: string }> } }).bluetooth;
      if (!bt) { setStatusMsg('Bluetooth ist in diesem Browser nicht verfügbar – bitte Android-App nutzen.'); return; }
      setStatusMsg('Bluetooth-Auswahl wird geöffnet…');
      void bt.requestDevice({ acceptAllDevices: true, optionalServices: ['battery_service', 'device_information'] }).then((d) => {
        const name = d.name || 'Bluetooth-Gerät';
        onBind({ id: `ble-${hashId(d.id ?? name)}`, name, method: 'ble', rssi: null, boundAt: new Date().toISOString() });
        setStatusMsg('✅ Verbindung hergestellt – Gerät gespeichert.');
      }).catch(() => setStatusMsg('Bluetooth-Auswahl abgebrochen oder nicht möglich.'));
      return;
    }
    if (method === 'nfc') {
      const win = window as Window & { NDEFReader?: new () => { scan: (o?: { signal?: AbortSignal }) => Promise<void>; onreading: ((e: { serialNumber?: string }) => void) | null } };
      if (!win.NDEFReader) { setStatusMsg('NFC wird hier nicht unterstützt – bitte Android-App oder QR nutzen.'); return; }
      const controller = new AbortController(); nfcAbortRef.current = controller;
      const reader = new win.NDEFReader(); setStatusMsg('NFC bereit – Tag an die Rückseite des Handys halten…');
      reader.onreading = (e) => {
        const serial = e.serialNumber ?? 'nfc-token';
        onBind({ id: `nfc-${hashId(serial)}`, name: `NFC-Tag ${serial.slice(0, 8)}`, method: 'nfc', rssi: null, boundAt: new Date().toISOString() });
        setStatusMsg('✅ NFC-Tag erfolgreich gespeichert.'); controller.abort();
      };
      void reader.scan({ signal: controller.signal }).catch(() => setStatusMsg('NFC-Scan fehlgeschlagen – bitte NFC-Einstellungen prüfen.'));
      return;
    }
    setStatusMsg('WLAN-Kopplung erfordert die native Android-Brücke.');
  };

  const btn = 'touch-target flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-sm font-semibold bg-slate-800/70 text-slate-100';
  return <div className="flex flex-col gap-3">
    <section className="glass-card p-4 space-y-3">
      <h2 className="text-base font-bold text-cyan-200 flex items-center gap-2"><Zap className="w-5 h-5"/>Gerät koppeln</h2>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={startQR} aria-pressed={pairingMethod === 'qr'} className={`${btn} ${pairingMethod === 'qr' ? 'ring-2 ring-cyan-400' : ''}`}><QrCode className="w-4 h-4"/>QR-Code</button>
        <button type="button" onClick={() => bindMethod('ble')} className={btn}><Bluetooth className="w-4 h-4"/>Bluetooth</button>
        <button type="button" onClick={() => bindMethod('nfc')} className={btn}><Waves className="w-4 h-4"/>NFC-Tag</button>
        <button type="button" onClick={() => bindMethod('wifi')} className={btn}><Wifi className="w-4 h-4"/>WLAN</button>
      </div>
      <p className="text-xs text-slate-200">{statusMsg}</p>
      {scanningQR && <div className="relative rounded-xl overflow-hidden border border-cyan-500/40 bg-black min-h-[240px]"><div id="qr-reader"/><button type="button" onClick={() => setScanningQR(false)} className="touch-target absolute top-2 right-2 z-10 bg-slate-900 text-white px-3 rounded-lg">Abbrechen</button></div>}
      {scanResult && !scanningQR && <p className="text-xs text-emerald-200 flex gap-2"><ShieldCheck className="w-4 h-4"/>Verbunden: {scanResult}</p>}
    </section>
    <section className="glass-card p-4"><h3 className="text-sm font-bold text-slate-200 mb-2 flex gap-2"><Smartphone className="w-4 h-4"/>Gekoppelte Geräte ({boundClients.length})</h3><div id="bound-list" className="space-y-2">{boundClients.length ? boundClients.map((c) => <div key={c.id} className="rounded-xl bg-emerald-950/40 px-3 py-2 text-xs text-emerald-100 flex justify-between"><span className="truncate">{c.name}</span><span>{c.method}</span></div>) : <p className="text-xs text-slate-400">Noch kein Gerät gekoppelt.</p>}</div></section>
  </div>;
}
