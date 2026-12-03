/**
 * Détection d'inclinaison « Devine-Tête », logique pure (testable sans capteurs).
 *
 * Entrée : vecteur accélération+gravité dans le repère de l'appareil (x, y, z), z = normale à l'écran.
 * Téléphone sur le front, écran vers les autres : l'écran est vertical → gz ≈ 0.
 * Incliner vers le bas (écran vers le sol) / vers le haut (écran vers le plafond) fait varier
 * l'angle de la normale par rapport à l'horizontale : pitch = asin(gz / |g|).
 * Cet angle ne dépend pas du sens du paysage (gauche/droite).
 */

export interface MotionSample {
  x: number;
  y: number;
  z: number;
  /** ms */
  t: number;
  /** norme de la vitesse angulaire (rad/s), optionnelle */
  gyro?: number;
}

export interface TiltConfig {
  downThresholdDeg: number;
  upThresholdDeg: number;
  rearmThresholdDeg: number;
  holdMs: number;
  rearmHoldMs: number;
  cooldownMs: number;
  immunityMs: number;
  maxGyro: number;
  lowPassAlpha: number;
}

export const DEFAULT_TILT_CONFIG: TiltConfig = {
  downThresholdDeg: 45,
  upThresholdDeg: 45,
  rearmThresholdDeg: 20,
  holdMs: 120,
  rearmHoldMs: 150,
  cooldownMs: 700,
  immunityMs: 600,
  maxGyro: 8,
  lowPassAlpha: 0.2,
};

export const TILT_LIMITS = {
  downThresholdDeg: [30, 70],
  upThresholdDeg: [30, 70],
  rearmThresholdDeg: [10, 30],
  holdMs: [60, 300],
  cooldownMs: [400, 1500],
  immunityMs: [300, 1200],
} as const;

export interface TiltCalibration {
  /** angle de pitch mesuré en posture neutre */
  neutralDeg: number;
  /** +1 si « vers le bas » augmente le pitch, -1 sinon */
  downSign: 1 | -1;
}

/** Convention Android par défaut : écran vers le sol → z négatif → pitch décroît. */
export const DEFAULT_CALIBRATION: TiltCalibration = { neutralDeg: 0, downSign: -1 };

export type TiltEvent = 'CORRECT' | 'PASS';

const RAD = 180 / Math.PI;

export function pitchDeg(x: number, y: number, z: number): number {
  const n = Math.sqrt(x * x + y * y + z * z);
  if (n < 1e-6) return 0;
  return Math.asin(Math.max(-1, Math.min(1, z / n))) * RAD;
}

type State =
  | { kind: 'ARMED' }
  | { kind: 'PENDING'; dir: TiltEvent; since: number }
  | { kind: 'TRIGGERED'; at: number; neutralSince: number | null };

export class TiltDetector {
  private cfg: TiltConfig;
  private cal: TiltCalibration;
  private state: State = { kind: 'ARMED' };
  private filtered: { x: number; y: number; z: number } | null = null;
  private immuneUntil = 0;
  private lastTriggerAt = -Infinity;
  private _relDeg = 0;

  constructor(cfg: Partial<TiltConfig> = {}, cal: TiltCalibration = DEFAULT_CALIBRATION) {
    this.cfg = { ...DEFAULT_TILT_CONFIG, ...cfg };
    this.cal = cal;
  }

  setConfig(cfg: Partial<TiltConfig>) {
    this.cfg = { ...this.cfg, ...cfg };
  }

  setCalibration(cal: TiltCalibration) {
    this.cal = cal;
  }

  /** Démarre une période d'immunité (ex. nouveau mot affiché) et exige un retour au neutre. */
  reset(now: number, requireNeutral = true) {
    this.immuneUntil = now + this.cfg.immunityMs;
    this.state = requireNeutral ? { kind: 'TRIGGERED', at: now, neutralSince: null } : { kind: 'ARMED' };
  }

  /** Angle relatif signé : positif = vers le bas, négatif = vers le haut. */
  get relativeDeg() {
    return this._relDeg;
  }

  update(s: MotionSample): TiltEvent | null {
    const a = this.cfg.lowPassAlpha;
    this.filtered = this.filtered
      ? {
          x: this.filtered.x + a * (s.x - this.filtered.x),
          y: this.filtered.y + a * (s.y - this.filtered.y),
          z: this.filtered.z + a * (s.z - this.filtered.z),
        }
      : { x: s.x, y: s.y, z: s.z };
    const p = pitchDeg(this.filtered.x, this.filtered.y, this.filtered.z);
    const rel = (p - this.cal.neutralDeg) * this.cal.downSign;
    this._relDeg = rel;

    const shaking = s.gyro !== undefined && s.gyro > this.cfg.maxGyro;
    const dir: TiltEvent | null =
      rel >= this.cfg.downThresholdDeg ? 'CORRECT' : rel <= -this.cfg.upThresholdDeg ? 'PASS' : null;
    const neutral = Math.abs(rel) < this.cfg.rearmThresholdDeg;

    switch (this.state.kind) {
      case 'TRIGGERED': {
        if (neutral) {
          const since = this.state.neutralSince ?? s.t;
          this.state = { ...this.state, neutralSince: since };
          if (s.t - since >= this.cfg.rearmHoldMs && s.t - this.lastTriggerAt >= this.cfg.cooldownMs) {
            this.state = { kind: 'ARMED' };
          }
        } else {
          this.state = { ...this.state, neutralSince: null };
        }
        return null;
      }
      case 'ARMED': {
        if (dir && !shaking && s.t >= this.immuneUntil) this.state = { kind: 'PENDING', dir, since: s.t };
        return null;
      }
      case 'PENDING': {
        if (shaking || dir !== this.state.dir || s.t < this.immuneUntil) {
          this.state = { kind: 'ARMED' };
          return null;
        }
        if (s.t - this.state.since >= this.cfg.holdMs) {
          const ev = this.state.dir;
          this.lastTriggerAt = s.t;
          this.state = { kind: 'TRIGGERED', at: s.t, neutralSince: null };
          return ev;
        }
        return null;
      }
    }
  }
}

/** Posture « sur le front » : écran quasi vertical, paysage, stable. */
export class PostureDetector {
  private since: number | null = null;
  private last: { x: number; y: number; z: number } | null = null;
  constructor(
    private readonly maxTiltDeg = 25,
    private readonly stableMs = 1000,
    private readonly maxJitter = 1.5,
  ) {}

  reset() {
    this.since = null;
    this.last = null;
  }

  /** Retourne true quand la posture est tenue `stableMs`. */
  update(s: MotionSample): boolean {
    const n = Math.sqrt(s.x * s.x + s.y * s.y + s.z * s.z) || 1;
    const vertical = Math.abs(pitchDeg(s.x, s.y, s.z)) <= this.maxTiltDeg;
    const landscape = Math.abs(s.x) / n > 0.75;
    const jitter = this.last ? Math.hypot(s.x - this.last.x, s.y - this.last.y, s.z - this.last.z) : 0;
    this.last = { x: s.x, y: s.y, z: s.z };
    if (vertical && landscape && jitter < this.maxJitter) {
      if (this.since === null) this.since = s.t;
      return s.t - this.since >= this.stableMs;
    }
    this.since = null;
    return false;
  }
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)] ?? 0;
}

/**
 * Calcul de calibration à partir de trois prises : neutre, bas, haut (pitch absolu en degrés).
 * Les seuils sont placés à ~65 % de l'amplitude naturelle, bornés.
 */
export function computeCalibration(
  neutralPitches: number[],
  downPeakPitch: number,
  upPeakPitch: number,
): { calibration: TiltCalibration; config: Partial<TiltConfig>; ok: boolean; reason?: string } {
  const neutralDeg = median(neutralPitches);
  const dDown = downPeakPitch - neutralDeg;
  const dUp = upPeakPitch - neutralDeg;
  if (Math.sign(dDown) === Math.sign(dUp) || Math.abs(dDown) < 20 || Math.abs(dUp) < 20) {
    return {
      calibration: { neutralDeg, downSign: DEFAULT_CALIBRATION.downSign },
      config: {},
      ok: false,
      reason: 'Mouvements trop faibles ou incohérents',
    };
  }
  const downSign: 1 | -1 = dDown > 0 ? 1 : -1;
  const clamp = (v: number, [lo, hi]: readonly [number, number]) => Math.max(lo, Math.min(hi, v));
  return {
    calibration: { neutralDeg, downSign },
    config: {
      downThresholdDeg: Math.round(clamp(Math.abs(dDown) * 0.65, TILT_LIMITS.downThresholdDeg)),
      upThresholdDeg: Math.round(clamp(Math.abs(dUp) * 0.65, TILT_LIMITS.upThresholdDeg)),
    },
    ok: true,
  };
}
