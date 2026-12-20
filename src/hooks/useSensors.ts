import { useState, useEffect, useCallback, useRef } from 'react';

export interface SensorData {
  alpha: number | null; beta: number | null; gamma: number | null;
  acceleration: { x: number; y: number; z: number } | null;
  rotationRate: { alpha: number | null; beta: number | null; gamma: number | null } | null;
  absolute: boolean; permissionGranted: boolean; error: string | null;
}
const THROTTLE_MS = 150;
export function useSensors() {
  const [data, setData] = useState<SensorData>({ alpha: null, beta: null, gamma: null, acceleration: null, rotationRate: null, absolute: false, permissionGranted: false, error: null });
  const lastOrientRef = useRef(0); const lastMotionRef = useRef(0);
  const requestPermission = useCallback(async () => {
    try {
      const doe = DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<'granted' | 'denied'> };
      if (typeof doe?.requestPermission === 'function') {
        const granted = (await doe.requestPermission()) === 'granted';
        setData((d) => ({ ...d, permissionGranted: granted, error: granted ? null : 'Sensor-Berechtigung verweigert' }));
      } else if (typeof window !== 'undefined' && 'DeviceOrientationEvent' in window) {
        setData((d) => ({ ...d, permissionGranted: true, error: null }));
      } else setData((d) => ({ ...d, permissionGranted: false, error: 'Gerätesensoren werden nicht unterstützt' }));
    } catch (e) {
      setData((d) => ({ ...d, permissionGranted: false, error: e instanceof Error ? e.message : 'Sensor-Zugriff abgelehnt' }));
    }
  }, []);
  useEffect(() => {
    const onOrient = (e: DeviceOrientationEvent) => {
      const now = Date.now(); if (now - lastOrientRef.current < THROTTLE_MS) return; lastOrientRef.current = now;
      setData((prev) => ({ ...prev, alpha: e.alpha, beta: e.beta, gamma: e.gamma, absolute: Boolean(e.absolute) }));
    };
    const onMotion = (e: DeviceMotionEvent) => {
      const now = Date.now(); if (now - lastMotionRef.current < THROTTLE_MS) return; lastMotionRef.current = now;
      setData((prev) => ({ ...prev, acceleration: e.acceleration ? { x: e.acceleration.x || 0, y: e.acceleration.y || 0, z: e.acceleration.z || 0 } : null, rotationRate: e.rotationRate ? { alpha: e.rotationRate.alpha ?? null, beta: e.rotationRate.beta ?? null, gamma: e.rotationRate.gamma ?? null } : null }));
    };
    window.addEventListener('deviceorientation', onOrient); window.addEventListener('devicemotion', onMotion);
    return () => { window.removeEventListener('deviceorientation', onOrient); window.removeEventListener('devicemotion', onMotion); };
  }, []);
  return { ...data, requestPermission };
}
