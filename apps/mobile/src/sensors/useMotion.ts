import type { MotionSample } from '@fronto/shared';
import { DeviceMotion } from 'expo-sensors';
import { useEffect, useRef, useState } from 'react';

const DEG2RAD = Math.PI / 180;

/** Disponibilité des capteurs (null = inconnu). */
export function useMotionAvailable() {
  const [ok, setOk] = useState<boolean | null>(null);
  useEffect(() => {
    DeviceMotion.isAvailableAsync()
      .then(setOk)
      .catch(() => setOk(false));
  }, []);
  return ok;
}

/**
 * Abonnement à DeviceMotion (60 Hz). Le callback reçoit un échantillon normalisé :
 * accélération+gravité (m/s²) et norme de la vitesse angulaire (rad/s).
 */
export function useMotion(enabled: boolean, onSample: (s: MotionSample) => void) {
  const cb = useRef(onSample);
  cb.current = onSample;
  useEffect(() => {
    if (!enabled) return;
    let sub: { remove(): void } | null = null;
    let cancelled = false;
    (async () => {
      try {
        if (!(await DeviceMotion.isAvailableAsync())) return;
        const perm = await DeviceMotion.getPermissionsAsync();
        if (!perm.granted && perm.canAskAgain) await DeviceMotion.requestPermissionsAsync();
      } catch {
        /* Android : pas de permission nécessaire */
      }
      if (cancelled) return;
      DeviceMotion.setUpdateInterval(16);
      sub = DeviceMotion.addListener((m) => {
        const g = m.accelerationIncludingGravity;
        if (!g) return;
        const rr = m.rotationRate;
        const gyro = rr ? Math.sqrt(rr.alpha * rr.alpha + rr.beta * rr.beta + rr.gamma * rr.gamma) * DEG2RAD : undefined;
        cb.current({ x: g.x, y: g.y, z: g.z, t: Date.now(), gyro });
      });
    })();
    return () => {
      cancelled = true;
      sub?.remove();
    };
  }, [enabled]);
}
