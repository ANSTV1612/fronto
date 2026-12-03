import { describe, expect, it } from 'vitest';
import { computeCalibration, PostureDetector, TiltDetector, type MotionSample } from '../src';

const G = 9.81;
/** Échantillon pour un pitch donné (degrés), paysage : gravité principalement sur x. */
function sample(pitch: number, t: number, gyro = 0.5, landscapeSign = 1): MotionSample {
  const r = (pitch * Math.PI) / 180;
  return { x: landscapeSign * G * Math.cos(r), y: 0, z: G * Math.sin(r), t, gyro };
}

/** Trace : liste de [pitch, durée ms] à 60 Hz. */
function trace(segments: [number, number][], opts: { gyro?: number; sign?: number; from?: number } = {}): MotionSample[] {
  const out: MotionSample[] = [];
  let t = opts.from ?? 0;
  let prev = segments[0]?.[0] ?? 0;
  for (const [pitch, dur] of segments) {
    const steps = Math.max(1, Math.round(dur / 16));
    for (let i = 0; i < steps; i++) {
      const p = prev + ((pitch - prev) * (i + 1)) / steps;
      out.push(sample(p, t, opts.gyro ?? 0.5, opts.sign ?? 1));
      t += 16;
    }
    prev = pitch;
  }
  return out;
}

function run(d: TiltDetector, samples: MotionSample[]) {
  return samples.map((s) => d.update(s)).filter(Boolean);
}

// Convention par défaut : downSign = -1 → « vers le bas » = pitch négatif.
describe('TiltDetector', () => {
  it('detects tilt down as CORRECT', () => {
    const d = new TiltDetector();
    d.reset(0, false);
    expect(run(d, trace([[0, 800], [-70, 150], [-70, 300], [0, 200], [0, 400]]))).toEqual(['CORRECT']);
  });
  it('detects tilt up as PASS', () => {
    const d = new TiltDetector();
    d.reset(0, false);
    expect(run(d, trace([[0, 800], [70, 150], [70, 300], [0, 400]]))).toEqual(['PASS']);
  });
  it('one trigger per tilt even if held long (anti double trigger)', () => {
    const d = new TiltDetector();
    d.reset(0, false);
    expect(run(d, trace([[0, 800], [-70, 100], [-70, 3000]]))).toEqual(['CORRECT']);
  });
  it('requires return to neutral + cooldown between two answers', () => {
    const d = new TiltDetector();
    d.reset(0, false);
    // bas, retour neutre bref (50ms) puis bas : ne doit compter qu'une fois
    expect(run(d, trace([[0, 800], [-70, 100], [-70, 200], [0, 60], [-70, 60], [-70, 300]]))).toEqual(['CORRECT']);
    // retour neutre long puis second mouvement : compte
    const d2 = new TiltDetector();
    d2.reset(0, false);
    expect(run(d2, trace([[0, 800], [-70, 100], [-70, 200], [0, 100], [0, 800], [-70, 100], [-70, 300]]))).toEqual(['CORRECT', 'CORRECT']);
  });
  it('ignores small head movements (laughing / nodding)', () => {
    const d = new TiltDetector();
    d.reset(0, false);
    const segs: [number, number][] = [[0, 500]];
    for (let i = 0; i < 10; i++) segs.push([25, 120], [-25, 120]);
    expect(run(d, trace(segs))).toEqual([]);
  });
  it('ignores violent shaking (gyro)', () => {
    const d = new TiltDetector();
    d.reset(0, false);
    expect(run(d, trace([[0, 500], [-70, 80], [-70, 200]], { gyro: 12 }))).toEqual([]);
  });
  it('ignores brief spikes shorter than holdMs', () => {
    const d = new TiltDetector({ lowPassAlpha: 1 });
    d.reset(0, false);
    expect(run(d, trace([[0, 500], [-70, 16], [0, 16], [0, 500]]))).toEqual([]);
  });
  it('immunity after reset ignores early tilt', () => {
    const d = new TiltDetector();
    d.reset(0, true);
    expect(run(d, trace([[-70, 16], [-70, 400]]))).toEqual([]);
  });
  it('works in both landscape orientations', () => {
    const d = new TiltDetector();
    d.reset(0, false);
    expect(run(d, trace([[0, 800], [-70, 150], [-70, 300]], { sign: -1 }))).toEqual(['CORRECT']);
  });
  it('respects calibration (inverted sign & neutral offset)', () => {
    const d = new TiltDetector({}, { neutralDeg: 10, downSign: 1 });
    d.reset(0, false);
    expect(run(d, trace([[10, 800], [70, 150], [70, 300]]))).toEqual(['CORRECT']);
  });
});

describe('computeCalibration', () => {
  it('computes sign and thresholds', () => {
    const r = computeCalibration([2, 3, 1, 2], -68, 62);
    expect(r.ok).toBe(true);
    expect(r.calibration.downSign).toBe(-1);
    expect(r.calibration.neutralDeg).toBe(2);
    expect(r.config.downThresholdDeg).toBe(46);
    expect(r.config.upThresholdDeg).toBe(39);
  });
  it('clamps thresholds', () => {
    const r = computeCalibration([0], 90, -90);
    expect(r.calibration.downSign).toBe(1);
    expect(r.config.downThresholdDeg).toBe(59);
  });
  it('fails on weak or same-direction movements', () => {
    expect(computeCalibration([0], -10, 50).ok).toBe(false);
    expect(computeCalibration([0], -60, -50).ok).toBe(false);
  });
});

describe('PostureDetector', () => {
  it('detects stable forehead posture after 1s', () => {
    const p = new PostureDetector();
    const res = trace([[0, 1200]]).map((s) => p.update(s));
    expect(res.at(-1)).toBe(true);
    expect(res[10]).toBe(false);
  });
  it('rejects flat phone', () => {
    const p = new PostureDetector();
    expect(trace([[85, 1500]]).map((s) => p.update(s)).some(Boolean)).toBe(false);
  });
});
