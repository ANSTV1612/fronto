import { DEFAULT_CALIBRATION, type Player, type TiltCalibration, type TiltConfig } from '@fronto/shared';
import { useApp } from '../../store/app';

/** Neutre capturé pendant la préparation (posture sur le front), par manche. */
export const capturedNeutral = new Map<string, number>();

/**
 * Réglages du détecteur pour le devineur courant :
 * - seuils : profil personnel du devineur (mesuré sur son téléphone) sinon préférences de l'appareil ;
 * - signe : convention mesurée sur CET appareil, sinon celle du devineur, sinon défaut ;
 * - neutre : capturé quand le devineur a posé le téléphone sur son front.
 */
export function detectorSettings(guesser: Player | undefined, roundId: string): { cfg: Partial<TiltConfig>; cal: TiltCalibration } {
  const st = useApp.getState();
  const prof = guesser?.tiltProfile ?? null;
  const cfg: Partial<TiltConfig> = { ...st.prefs.tilt };
  if (prof) {
    cfg.downThresholdDeg = prof.downThresholdDeg;
    cfg.upThresholdDeg = prof.upThresholdDeg;
  }
  const downSign = st.deviceDownSign ?? prof?.downSign ?? DEFAULT_CALIBRATION.downSign;
  const neutralDeg = capturedNeutral.get(roundId) ?? prof?.neutralDeg ?? 0;
  return { cfg, cal: { neutralDeg, downSign } };
}
